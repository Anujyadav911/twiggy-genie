import type { NextFunction, Request, Response } from "express";
import { and, eq, gt } from "drizzle-orm";
import type { UserProfile } from "@twiggy/shared";
import { db } from "../db/index.js";
import { sessions, users } from "../db/schema.js";
import { hashToken } from "../utils/crypto.js";

declare global {
  namespace Express {
    interface Request {
      user?: UserProfile;
      sessionTokenHash?: string;
    }
  }
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const requestId = req.requestId ?? "unknown";
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({
        error: {
          code: "UNAUTHORIZED",
          message: "Missing Bearer token.",
          request_id: requestId,
          retryable: false,
        },
      });
      return;
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({
        error: {
          code: "UNAUTHORIZED",
          message: "Empty Bearer token.",
          request_id: requestId,
          retryable: false,
        },
      });
      return;
    }

    const tokenHash = hashToken(token);
    const [row] = await db
      .select({
        user: users,
        session: sessions,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.user_id, users.id))
      .where(and(eq(sessions.token_hash, tokenHash), gt(sessions.expires_at, new Date())))
      .limit(1);

    if (!row) {
      res.status(401).json({
        error: {
          code: "AUTH_EXPIRED",
          message: "Invalid or expired session token. Please sign in again.",
          request_id: requestId,
          retryable: false,
        },
      });
      return;
    }

    req.user = {
      id: row.user.id,
      email: row.user.email,
      name: row.user.name,
      city: row.user.city,
      address: row.user.address,
      lat: row.user.lat,
      lng: row.user.lng,
      diet: row.user.diet,
      allergens: row.user.allergens,
      default_budget: row.user.default_budget,
      is_eval_user: row.user.is_eval_user,
    };
    req.sessionTokenHash = tokenHash;
    next();
  } catch (err) {
    next(err);
  }
}
