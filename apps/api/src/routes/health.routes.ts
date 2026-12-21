import { Router, type Router as ExpressRouter } from "express";
import { sql } from "drizzle-orm";
import { db } from "../db/index.js";

export const healthRouter: ExpressRouter = Router();

healthRouter.get("/health", async (_req, res, next) => {
  try {
    await db.execute(sql`SELECT 1`);
    res.json({ status: "ok", db: "connected" });
  } catch (err) {
    next(err);
  }
});
