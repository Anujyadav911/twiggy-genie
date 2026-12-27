# Twiggy Genie

**Twiggy Genie** is a production-grade food ordering platform, remote **Streamable HTTP MCP server**, and **AI web agent** built as a strict TypeScript pnpm monorepo.

- **Commerce & Auth API (`apps/api`):** Express + Drizzle ORM (PostgreSQL / Supabase) with pure domain guardrails (diet enforcement, allergen synonym firewall, prompt-injection sanitizer, SHA-256 `cart_hash` confirmation tokens, ₹2,000 high-value gate, and live SSE order lifecycle simulator).
- **Remote Streamable HTTP MCP Server (`/mcp`):** Stateless `@modelcontextprotocol/sdk` server exposing 8 guarded commerce tools protected by Bearer token authentication.
- **Genie Web App (`apps/web`):** Next.js App Router + Tailwind CSS + Vercel AI SDK 3-panel UI with streaming tool traces, live cart hydration, and authenticated SSE order tracking.
- **Evaluation Harness (`evals/`):** Reproducible M6 runner executing intents from `data/twiggy_genie_v1/intents.json` against `/api/eval/token` and `/mcp`.

---

## Quick Start

### 1. Prerequisites
- Node.js `>= 20.12` (tested on `24.21.0`)
- `pnpm` (`npm install -g pnpm`)
- PostgreSQL / Supabase database (use the **IPv4 Session Pooler** URI from Supabase Dashboard → Connect → Session Pooler, port `5432`)

### 2. Install & Configure
```bash
pnpm install
cp .env.example .env
```
Set `DATABASE_URL`, `JWT_SECRET`, `NEXT_PUBLIC_API_URL=http://localhost:4000`, `CORS_ORIGIN=http://localhost:3000`, and at least one LLM key (`GROQ_API_KEY`, `GEMINI_API_KEY`, or `OPENROUTER_API_KEY`) in `.env`.

### 3. Push Schema & Seed Dataset
```bash
pnpm --filter @twiggy/api db:push
pnpm seed
```
Seeds **120 restaurants** and **3,000 dishes** idempotently from `data/twiggy_genie_v1/`.

### 4. Run Locally
```bash
pnpm dev
```
- **API + MCP Server:** `http://localhost:4000`
- **Genie Web App:** `http://localhost:3000`

### 5. Run Tests, Build & Evals
```bash
pnpm --filter @twiggy/api test   # Unit guardrails + live MCP smoke test
pnpm build                       # Build @twiggy/shared, @twiggy/api, @twiggy/web
pnpm eval                        # Run 25-intent M6 eval (use --all for 40, --dry-run for no-LLM check)
```

---

## Evaluation Token (`POST /api/eval/token`) & Connecting to `/mcp`

For automated evaluation or external MCP clients, `POST /api/eval/token` provisions an isolated `is_eval_user: true` account with city-default coordinates and returns a Bearer session token usable on both REST (`/api/*`) and MCP (`/mcp`):

```bash
curl -s -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 600
  }'
```

Response:
```json
{ "token": "<bearer_token>" }
```

Pass the token in `Authorization: Bearer <token>` when connecting to `http://localhost:4000/mcp`:

### MCP Inspector / Cursor / Claude Desktop
Configure a Streamable HTTP MCP server pointing to `http://localhost:4000/mcp` with the header:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:4000/mcp",
      "headers": {
        "Authorization": "Bearer <bearer_token>"
      }
    }
  }
}
```

---

## MCP Tools (`/mcp`)

| Tool | Purpose | Key Guardrails |
|---|---|---|
| `search_restaurants` | Filter restaurants by city, cuisine, price, rating, spice, ETA, open status | Sanitizes descriptions; flags `injection_detected`; normalizes city aliases |
| `get_menu` | List restaurant dishes with `safe` & `blocked_reason` annotations | Annotates against user `diet` + `allergens` synonyms |
| `add_to_cart` | Add dish to user cart using DB price | Blocks `RESTAURANT_CLOSED`, `DIET_VIOLATION`, `ALLERGEN_VIOLATION`, `DIFFERENT_RESTAURANT` |
| `view_cart` | Inspect cart items, subtotal, delivery fee (free > ₹499), 5% GST, ETA | Read-only; derived from DB |
| `preview_order` | Create 5-min `confirmation_id` with SHA-256 `cart_hash` | Sets `requires_high_value_ack: true` when total > ₹2,000 |
| `place_order` | Transactional order placement & simulator start | Verifies unused, unexpired `confirmation_id`, `cart_hash`, and `high_value_confirmed` |
| `track_order` | Track specific or latest order status | User-scoped (`req.user.id`) |
| `cancel_order` | Cancel an active order | Allowed only in `PLACED` or `ACCEPTED` |

---

## M6 Evaluation Results (`evals/results/latest.md`)

| Metric | Measured Value |
|---|---|
| **Mode** | `live-llm` (`groq/openai/gpt-oss-20b`, `groq/openai/gpt-oss-120b`, `groq/qwen/qwen3.8-27b`) |
| **Intents Evaluated** | 25 |
| **Task Success** | **96.0%** (24 / 25) |
| **Total Constraint Violations** | **0** |
| **Average Tool Calls** | 0.44 |
| **Average Latency** | 10,867 ms |
| **Total Estimated Cost** | \$0.006536 (\$0.000261 / intent) |

> **Failure Note:** Intent `#21` (`"a vegetarian dinner without dairy under 350"`, `groq/qwen/qwen3.8-27b`) returned `Empty assistant response` after exhausting `maxSteps: 6` on 6 tool calls, with **0 constraint violations**. Raising `maxSteps` to `10` (as configured in `apps/web/src/app/api/chat/route.ts`) leaves headroom for the final summary turn after tool calls.

---

## Environment Variables

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL / Supabase Session Pooler connection string |
| `JWT_SECRET` | Secret value for API configuration |
| `PORT` | Express API + MCP server port (default `4000`) |
| `NEXT_PUBLIC_API_URL` | API base URL used by `apps/web` (default `http://localhost:4000`) |
| `CORS_ORIGIN` | Allowed web origin(s) for Express CORS (default `http://localhost:3000`) |
| `GROQ_API_KEY` | Groq API key for Genie agent & evals |
| `GEMINI_API_KEY` | Google Gemini API key (fallback / primary if Groq unset) |
| `OPENROUTER_API_KEY` | OpenRouter API key fallback |
