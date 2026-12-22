"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useChat } from "@ai-sdk/react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";

const STARTER_PROMPTS = [
  "Something spicy under ₹300 in 30 mins",
  "Show veg options with no peanuts",
  "Track my active order",
] as const;

interface ToolInvocationView {
  toolCallId: string;
  toolName: string;
  state: string;
  args?: unknown;
  result?: unknown;
}

function isBlockedResult(result: unknown): {
  blocked: boolean;
  code?: string;
  message?: string;
} {
  if (!result || typeof result !== "object") return { blocked: false };
  const record = result as Record<string, unknown>;
  if (record.isError === true || record.error || typeof record.code === "string") {
    const errObj =
      (record.error as { code?: string; message?: string } | undefined) ??
      (record as { code?: string; message?: string });
    return {
      blocked: true,
      code: errObj.code ?? "BLOCKED",
      message: errObj.message,
    };
  }
  return { blocked: false };
}

function ToolCallChip({ invocation }: { invocation: ToolInvocationView }) {
  const [expanded, setExpanded] = useState(false);
  const hasResult = invocation.state === "result";
  const status = hasResult ? isBlockedResult(invocation.result) : { blocked: false };

  const containerStyle = status.blocked
    ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
    : hasResult
      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
      : "border-zinc-700 bg-zinc-900 text-zinc-300";

  return (
    <div className={`rounded-lg border text-xs ${containerStyle}`}>
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left"
      >
        <div className="flex items-center gap-2">
          {!hasResult ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-400" />
          ) : status.blocked ? (
            <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
          )}
          <Wrench className="h-3 w-3 opacity-70" />
          <span className="font-mono font-medium">{invocation.toolName}</span>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
              !hasResult
                ? "bg-zinc-800 text-zinc-400"
                : status.blocked
                  ? "bg-rose-500/20 text-rose-300"
                  : "bg-emerald-500/20 text-emerald-300"
            }`}
          >
            {!hasResult ? "running" : status.blocked ? status.code ?? "blocked" : "ok"}
          </span>
        </div>
        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5 opacity-70" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 opacity-70" />
        )}
      </button>

      {status.blocked && status.message && (
        <div className="border-t border-amber-500/20 px-2.5 py-1.5 text-[11px] text-amber-200/90">
          {status.message}
        </div>
      )}

      {expanded && (
        <div className="space-y-2 border-t border-white/10 px-2.5 py-2 font-mono text-[11px]">
          <div>
            <div className="mb-0.5 text-[10px] uppercase tracking-wider opacity-60">
              Arguments
            </div>
            <pre className="max-h-40 overflow-auto rounded bg-black/40 p-2 text-zinc-200">
              {JSON.stringify(invocation.args ?? {}, null, 2)}
            </pre>
          </div>
          {hasResult && (
            <div>
              <div className="mb-0.5 text-[10px] uppercase tracking-wider opacity-60">
                Result
              </div>
              <pre className="max-h-56 overflow-auto rounded bg-black/40 p-2 text-zinc-200">
                {JSON.stringify(invocation.result ?? {}, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function renderFormattedLine(line: string, key: number): ReactNode {
  const unescaped = line.replace(/\\([*_`])/g, "$1");
  const parts = unescaped.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <span key={key}>
      {parts.map((part, idx) => {
        if (part.startsWith("**") && part.endsWith("**")) {
          return (
            <strong key={idx} className="font-semibold text-zinc-100">
              {part.slice(2, -2)}
            </strong>
          );
        }
        if (part.startsWith("`") && part.endsWith("`")) {
          return (
            <code
              key={idx}
              className="rounded bg-zinc-800 px-1 py-0.5 font-mono text-xs text-amber-300"
            >
              {part.slice(1, -1)}
            </code>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </span>
  );
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?$/.test(trimmed);
}

function MarkdownText({ content }: { content: string }) {
  const lines = content.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    // Markdown table detection
    if (
      trimmed.startsWith("|") &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1] ?? "")
    ) {
      const headers = parseTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith("|")) {
        rows.push(parseTableRow(lines[i] ?? ""));
        i++;
      }

      blocks.push(
        <div
          key={`table-${i}`}
          className="my-2 overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/70"
        >
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-900 text-zinc-300">
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="whitespace-nowrap px-3 py-2 font-semibold">
                    {renderFormattedLine(h, hIdx)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-zinc-800/40">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-3 py-1.5 text-zinc-200">
                      {renderFormattedLine(row[cIdx] ?? "", cIdx)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      blocks.push(
        <h4 key={i} className="pt-1 text-sm font-semibold text-amber-300">
          {renderFormattedLine(headingMatch[2] ?? "", i)}
        </h4>
      );
      i++;
      continue;
    }

    // Bullet lists
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      blocks.push(
        <div key={i} className="flex gap-2 pl-1">
          <span className="text-amber-400">•</span>
          <div>{renderFormattedLine(trimmed.slice(2), i)}</div>
        </div>
      );
      i++;
      continue;
    }

    // Numbered lists
    const numMatch = trimmed.match(/^(\d+)\.\s+(.+)$/);
    if (numMatch) {
      blocks.push(
        <div key={i} className="flex gap-2 pl-1">
          <span className="font-medium text-amber-400">{numMatch[1]}.</span>
          <div>{renderFormattedLine(numMatch[2] ?? "", i)}</div>
        </div>
      );
      i++;
      continue;
    }

    if (trimmed === "") {
      blocks.push(<div key={i} className="h-1" />);
      i++;
      continue;
    }

    blocks.push(<p key={i}>{renderFormattedLine(line, i)}</p>);
    i++;
  }

  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-zinc-200">
      {blocks}
    </div>
  );
}

function parseChatError(err: Error): {
  code?: string;
  message: string;
  isAuthExpired: boolean;
} {
  try {
    const parsed = JSON.parse(err.message) as {
      error?: { code?: string; message?: string };
      code?: string;
      message?: string;
    };
    const code = parsed.error?.code ?? parsed.code;
    const message = parsed.error?.message ?? parsed.message ?? err.message;
    return {
      code,
      message,
      isAuthExpired: code === "AUTH_EXPIRED" || code === "UNAUTHORIZED",
    };
  } catch {
    const isAuth =
      err.message.includes("AUTH_EXPIRED") ||
      err.message.includes("Session expired") ||
      err.message.includes("401");
    return { message: err.message, isAuthExpired: isAuth };
  }
}

interface ChatPanelProps {
  token: string;
  onToolsExecuted: (toolNames: string[]) => void;
  onAuthExpired?: () => void;
}

export function ChatPanel({ token, onToolsExecuted, onAuthExpired }: ChatPanelProps) {
  const [dismissedErrorKey, setDismissedErrorKey] = useState<string | null>(null);
  const {
    messages,
    input,
    setInput,
    handleInputChange,
    handleSubmit,
    isLoading,
    error,
    append,
    reload,
  } = useChat({
    api: "/api/chat",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    onFinish: (message) => {
      const names = message.toolInvocations?.map((t) => t.toolName) ?? [];
      onToolsExecuted(names);
    },
    onError: (err) => {
      onToolsExecuted(["add_to_cart", "place_order"]);
      setDismissedErrorKey(null);
      const parsed = parseChatError(err);
      if (parsed.isAuthExpired && onAuthExpired) {
        onAuthExpired();
      }
    },
  });

  const parsedError = error ? parseChatError(error) : null;
  const showErrorBanner =
    parsedError !== null && dismissedErrorKey !== error?.message;

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const shouldAutoScrollRef = useRef(true);

  function handleScroll() {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    shouldAutoScrollRef.current = distanceFromBottom < 80;
  }

  useEffect(() => {
    if (shouldAutoScrollRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isLoading]);

  function sendStarter(prompt: string) {
    setInput("");
    void append({ role: "user", content: prompt });
  }

  return (
    <section className="flex h-full min-h-[540px] flex-col rounded-2xl border border-zinc-800 bg-zinc-900/60 lg:min-h-0">
      {/* Header */}
      <div className="shrink-0 flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-amber-400" />
          <h2 className="text-sm font-semibold text-zinc-100">Genie Assistant</h2>
        </div>
        <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-[11px] text-zinc-400">
          MCP Streamable HTTP
        </span>
      </div>

      {/* Messages */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="no-scrollbar flex-1 min-h-0 space-y-4 overflow-y-auto p-4"
      >
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-400">
              <Sparkles className="h-6 w-6" />
            </div>
            <h3 className="mt-3 text-base font-medium text-zinc-100">
              What are you craving today?
            </h3>
            <p className="mt-1 max-w-md text-xs text-zinc-400">
              Genie searches restaurants, enforces your diet and allergen firewall, and previews
              every order before placing it.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendStarter(prompt)}
                  className="rounded-full border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-300 transition hover:border-amber-500/60 hover:text-amber-300"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col gap-2 ${
              m.role === "user" ? "items-end" : "items-start"
            }`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${
                m.role === "user"
                  ? "bg-amber-500 text-sm font-medium text-zinc-950"
                  : "border border-zinc-800 bg-zinc-950/90"
              }`}
            >
              {m.role === "user" ? (
                <p className="whitespace-pre-wrap">{m.content}</p>
              ) : (
                <>
                  {m.toolInvocations && m.toolInvocations.length > 0 && (
                    <div className="mb-2.5 space-y-1.5">
                      {m.toolInvocations.map((inv) => (
                        <ToolCallChip
                          key={inv.toolCallId}
                          invocation={inv as ToolInvocationView}
                        />
                      ))}
                    </div>
                  )}
                  {m.content && <MarkdownText content={m.content} />}
                </>
              )}
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
            Genie is thinking...
          </div>
        )}

        {showErrorBanner && parsedError && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            <div className="space-y-1">
              {parsedError.code && (
                <span className="inline-block rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-300">
                  {parsedError.code}
                </span>
              )}
              <p>{parsedError.message}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {parsedError.isAuthExpired && onAuthExpired ? (
                <button
                  type="button"
                  onClick={onAuthExpired}
                  className="rounded-md bg-rose-500/25 px-2 py-1 font-medium text-rose-200 hover:bg-rose-500/35"
                >
                  Sign In Again
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void reload()}
                  className="flex items-center gap-1 rounded-md bg-rose-500/25 px-2 py-1 font-medium text-rose-200 hover:bg-rose-500/35"
                >
                  <RotateCcw className="h-3 w-3" />
                  Retry
                </button>
              )}
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => setDismissedErrorKey(error?.message ?? null)}
                className="rounded p-1 text-rose-300 hover:bg-rose-500/20"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 flex items-center gap-2 border-t border-zinc-800 p-3"
      >
        <input
          value={input}
          onChange={handleInputChange}
          placeholder="Ask Genie to find dishes, edit your cart, or track an order..."
          className="flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-amber-500"
        />
        <button
          type="submit"
          disabled={isLoading || !input.trim()}
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500 text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </section>
  );
}
