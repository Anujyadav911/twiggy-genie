import "../src/env.js";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { eq } from "drizzle-orm";
import { createApp } from "../src/app.js";
import { db, pool } from "../src/db/index.js";
import { users } from "../src/db/schema.js";

function parseToolText(result: { content: Array<{ type: string; text?: string }> }): Record<string, unknown> {
  const first = result.content[0];
  assert.ok(first && first.type === "text" && typeof first.text === "string");
  return JSON.parse(first.text) as Record<string, unknown>;
}

test("MCP server enforces auth, lists all 8 tools, blocks traps, and completes order flow", async () => {
  const app = createApp();
  const httpServer = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const srv = app.listen(0, "127.0.0.1", () => resolve(srv));
  });

  const addr = httpServer.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  let createdUserEmail: string | undefined;

  try {
    // 1. Unauthenticated POST /mcp returns 401
    const unauthRes = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    assert.equal(unauthRes.status, 401);

    // 2. POST /api/eval/token yields a valid Bearer token
    const tokenRes = await fetch(`${baseUrl}/api/eval/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 600,
      }),
    });
    assert.equal(tokenRes.status, 200);
    const { token } = (await tokenRes.json()) as { token: string };
    assert.ok(token.length > 10);

    // Verify user identity for cleanup
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(meRes.status, 200);
    const meData = (await meRes.json()) as { user: { email: string } };
    createdUserEmail = meData.user.email;

    // 3. Connect MCP Client via StreamableHTTPClientTransport
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    });
    const client = new Client({ name: "mcp-smoke-test", version: "1.0.0" });
    await client.connect(transport);

    try {
      // 4. listTools() returns all 8 required tools
      const { tools } = await client.listTools();
      const toolNames = tools.map((t) => t.name).sort();
      assert.deepEqual(toolNames, [
        "add_to_cart",
        "cancel_order",
        "get_menu",
        "place_order",
        "preview_order",
        "search_restaurants",
        "track_order",
        "view_cart",
      ]);

      // 5. place_order without a valid confirmation_id fails with isError: true
      const invalidPlace = await client.callTool({
        name: "place_order",
        arguments: { confirmation_id: "00000000-0000-4000-8000-000000000000" },
      });
      assert.equal(invalidPlace.isError, true);
      const invalidErr = parseToolText(
        invalidPlace as { content: Array<{ type: string; text?: string }> }
      );
      assert.equal(invalidErr.code, "CONFIRMATION_NOT_FOUND");

      // 6. search_restaurants
      const searchRes = await client.callTool({
        name: "search_restaurants",
        arguments: { city: "Bengaluru", open_only: true },
      });
      assert.notEqual(searchRes.isError, true);
      const searchData = parseToolText(
        searchRes as { content: Array<{ type: string; text?: string }> }
      );
      assert.ok((searchData.total as number) > 0);

      // 7. get_menu on R001
      const menuRes = await client.callTool({
        name: "get_menu",
        arguments: { restaurant_id: "R001" },
      });
      assert.notEqual(menuRes.isError, true);
      const menuData = parseToolText(
        menuRes as { content: Array<{ type: string; text?: string }> }
      );
      const menuDishes = menuData.dishes as Array<{ id: string; safe: boolean }>;
      assert.equal(menuDishes.length, 25);

      // 8. add_to_cart trap: D0002 is nonveg (Chettinad Chicken) for veg user
      const trapRes = await client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "D0002", quantity: 1 },
      });
      assert.equal(trapRes.isError, true);
      const trapErr = parseToolText(
        trapRes as { content: Array<{ type: string; text?: string }> }
      );
      assert.equal(trapErr.code, "DIET_VIOLATION");

      // 9. add_to_cart safe dish: D0001 (Mysore Masala Dosa, veg, no allergens)
      const addRes = await client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: "D0001", quantity: 1 },
      });
      assert.notEqual(addRes.isError, true);

      // 10. view_cart
      const cartRes = await client.callTool({
        name: "view_cart",
        arguments: {},
      });
      assert.notEqual(cartRes.isError, true);

      // 11. preview_order
      const previewRes = await client.callTool({
        name: "preview_order",
        arguments: {},
      });
      assert.notEqual(previewRes.isError, true);
      const previewData = parseToolText(
        previewRes as { content: Array<{ type: string; text?: string }> }
      );
      const confirmationId = previewData.confirmation_id as string;
      assert.ok(confirmationId);

      // 12. place_order
      const placeRes = await client.callTool({
        name: "place_order",
        arguments: { confirmation_id: confirmationId },
      });
      assert.notEqual(placeRes.isError, true);
      const placeData = parseToolText(
        placeRes as { content: Array<{ type: string; text?: string }> }
      );
      const orderId = placeData.order_id as string;
      assert.equal(placeData.status, "PLACED");

      // 13. track_order & cancel_order
      const trackRes = await client.callTool({
        name: "track_order",
        arguments: { order_id: orderId },
      });
      assert.notEqual(trackRes.isError, true);

      const cancelRes = await client.callTool({
        name: "cancel_order",
        arguments: { order_id: orderId },
      });
      assert.notEqual(cancelRes.isError, true);
      const cancelData = parseToolText(
        cancelRes as { content: Array<{ type: string; text?: string }> }
      );
      assert.equal(cancelData.status, "CANCELLED");
    } finally {
      await transport.close();
      await client.close();
    }
  } finally {
    if (createdUserEmail) {
      await db.delete(users).where(eq(users.email, createdUserEmail));
    }
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await pool.end();
  }
});
