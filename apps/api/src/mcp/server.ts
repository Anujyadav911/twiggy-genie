import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Router, type Router as ExpressRouter } from "express";
import { requireAuth } from "../middleware/auth.js";
import { registerCommerceTools } from "./tools.js";

export const mcpRouter: ExpressRouter = Router();

mcpRouter.use(requireAuth);

mcpRouter.post("/", async (req, res, next) => {
  const userId = req.user!.id;
  const server = new McpServer({
    name: "twiggy-genie-mcp",
    version: "1.0.0",
  });
  registerCommerceTools(server, userId);

  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  res.on("close", () => {
    void transport.close();
    void server.close();
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    next(err);
  }
});

function methodNotAllowed(_req: unknown, res: { status: (code: number) => { json: (body: unknown) => void } }): void {
  res.status(405).json({
    jsonrpc: "2.0",
    error: {
      code: -32000,
      message: "Method not allowed in stateless MCP mode.",
    },
    id: null,
  });
}

mcpRouter.get("/", methodNotAllowed);
mcpRouter.delete("/", methodNotAllowed);
