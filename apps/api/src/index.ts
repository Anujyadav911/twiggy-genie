import "./env.js";
import { createApp } from "./app.js";
import { pool } from "./db/index.js";

const port = Number(process.env.PORT ?? 4000);
const app = createApp();

const server = app.listen(port, () => {
  console.log(`Twiggy Genie API listening on http://localhost:${port}`);
});

async function shutdown(signal: string, exitCode: number): Promise<void> {
  console.error(`[API] Shutting down (${signal})...`);
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
  await pool.end().catch(() => undefined);
  process.exit(exitCode);
}

process.on("unhandledRejection", (reason: unknown) => {
  console.error("[API] Unhandled promise rejection:", reason);
});

process.on("uncaughtException", (err: Error) => {
  console.error("[API] Uncaught exception:", err);
  void shutdown("uncaughtException", 1);
});
