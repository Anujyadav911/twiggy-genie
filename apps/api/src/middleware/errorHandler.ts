import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { DomainError } from "../domain/errors.js";

interface PgLikeError {
  code?: string;
  errno?: string | number;
  message?: string;
  cause?: PgLikeError;
}

function extractPgCode(err: unknown): string | undefined {
  if (!err || typeof err !== "object") return undefined;
  const record = err as PgLikeError;
  if (typeof record.code === "string") return record.code;
  if (record.cause && typeof record.cause.code === "string") {
    return record.cause.code;
  }
  return undefined;
}

function isJsonSyntaxError(err: unknown): boolean {
  if (!(err instanceof SyntaxError)) return false;
  const record = err as SyntaxError & { status?: number; type?: string };
  return record.status === 400 || record.type === "entity.parse.failed";
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = req.requestId ?? "unknown";

  if (err instanceof DomainError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
        request_id: requestId,
        retryable: false,
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    const fields = err.issues.map((issue) => ({
      field: issue.path.join(".") || "body",
      message: issue.message,
    }));
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: `Invalid request: ${fields.map((f) => `${f.field} (${f.message})`).join("; ")}`,
        details: { fields },
        request_id: requestId,
        retryable: false,
      },
    });
    return;
  }

  if (isJsonSyntaxError(err)) {
    res.status(400).json({
      error: {
        code: "INVALID_JSON",
        message: "Malformed JSON in request body.",
        request_id: requestId,
        retryable: false,
      },
    });
    return;
  }

  const pgCode = extractPgCode(err);
  if (pgCode === "23505") {
    res.status(409).json({
      error: {
        code: "DUPLICATE_ENTRY",
        message: "A record with this unique value already exists.",
        request_id: requestId,
        retryable: false,
      },
    });
    return;
  }

  if (pgCode === "23503") {
    res.status(400).json({
      error: {
        code: "INVALID_REFERENCE",
        message: "Referenced record does not exist.",
        request_id: requestId,
        retryable: false,
      },
    });
    return;
  }

  if (
    pgCode &&
    (pgCode.startsWith("08") ||
      pgCode === "ECONNREFUSED" ||
      pgCode === "ENOTFOUND" ||
      pgCode === "ETIMEDOUT")
  ) {
    console.error(`[${requestId}] Database connectivity error (${pgCode}):`, err);
    res.status(503).json({
      error: {
        code: "DATABASE_UNAVAILABLE",
        message: "Database is temporarily unavailable. Please try again in a moment.",
        request_id: requestId,
        retryable: true,
      },
    });
    return;
  }

  console.error(`[${requestId}] Unhandled API error:`, err);
  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: `An unexpected server error occurred. Reference ID: ${requestId}`,
      request_id: requestId,
      retryable: true,
    },
  });
}
