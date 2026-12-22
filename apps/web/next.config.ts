import path from "node:path";
import type { NextConfig } from "next";

try {
  process.loadEnvFile(path.resolve(process.cwd(), "../../.env"));
} catch {
  // Root .env is optional when env vars are provided via apps/web/.env.local or host environment
}

const nextConfig: NextConfig = {
  transpilePackages: ["@twiggy/shared"],
};

export default nextConfig;
