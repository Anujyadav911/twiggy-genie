import cors from "cors";
import express, { type Express } from "express";
import { errorHandler } from "./middleware/errorHandler.js";
import { requestIdMiddleware } from "./middleware/requestId.js";
import { mcpRouter } from "./mcp/server.js";
import { authRouter } from "./routes/auth.routes.js";
import { commerceRouter } from "./routes/commerce.routes.js";
import { evalRouter } from "./routes/eval.routes.js";
import { healthRouter } from "./routes/health.routes.js";

export function createApp(): Express {
  const app = express();
  app.use(requestIdMiddleware);

  const corsOrigin = process.env.CORS_ORIGIN ?? "http://localhost:3000";
  app.use(
    cors({
      origin: corsOrigin.split(",").map((s) => s.trim()),
      credentials: true,
      exposedHeaders: ["Mcp-Session-Id"],
    })
  );
  app.use(express.json());

  app.use(healthRouter);
  app.use("/mcp", mcpRouter);
  app.use("/api/auth", authRouter);
  app.use("/api/eval", evalRouter);
  app.use("/api", commerceRouter);

  app.use(errorHandler);
  return app;
}
