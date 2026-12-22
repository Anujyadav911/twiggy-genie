"use client";

import { useEffect, useState } from "react";
import type { OrderStatus, TrackOrderOutput } from "@twiggy/shared";
import {
  AlertCircle,
  CheckCircle2,
  Circle,
  Loader2,
  PackageCheck,
  RotateCcw,
  X,
  XCircle,
} from "lucide-react";
import { getApiUrl } from "@/lib/api";

const STEPS: ReadonlyArray<{ status: OrderStatus; label: string }> = [
  { status: "PLACED", label: "Order Placed" },
  { status: "ACCEPTED", label: "Accepted by Kitchen" },
  { status: "PREPARING", label: "Preparing Food" },
  { status: "OUT_FOR_DELIVERY", label: "Out for Delivery" },
  { status: "DELIVERED", label: "Delivered" },
];

type SseState = "live" | "reconnecting" | "disconnected";

interface OrderTrackerProps {
  token: string;
  order: TrackOrderOutput | null;
  cancelling: boolean;
  error?: string | null;
  onOrderStatusUpdate: (orderId: string, status: OrderStatus, updatedAt: string) => void;
  onCancelOrder: (orderId: string) => void;
  onDismissError?: () => void;
  onAuthExpired?: () => void;
}

export function OrderTracker({
  token,
  order,
  cancelling,
  error,
  onOrderStatusUpdate,
  onCancelOrder,
  onDismissError,
  onAuthExpired,
}: OrderTrackerProps) {
  const [sseState, setSseState] = useState<SseState>("reconnecting");
  const [sseError, setSseError] = useState<string | null>(null);
  const [reconnectTrigger, setReconnectTrigger] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    async function connectSse() {
      if (!active) return;
      setSseState("reconnecting");

      try {
        const res = await fetch(`${getApiUrl()}/api/orders/stream`, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        });

        if (res.status === 401) {
          setSseState("disconnected");
          setSseError("Session expired. Please sign in again.");
          onAuthExpired?.();
          return;
        }

        if (!res.ok || !res.body) {
          throw new Error(`Order stream unavailable (${res.status}).`);
        }

        attempt = 0;
        setSseState("live");
        setSseError(null);

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (active) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const events = buffer.split("\n\n");
          buffer = events.pop() ?? "";

          for (const rawEvent of events) {
            const dataLine = rawEvent
              .split("\n")
              .find((line) => line.startsWith("data:"));
            if (!dataLine) continue;

            const jsonStr = dataLine.slice(5).trim();
            try {
              const payload = JSON.parse(jsonStr) as {
                orderId: string;
                status: OrderStatus;
                updatedAt: string;
              };
              onOrderStatusUpdate(payload.orderId, payload.status, payload.updatedAt);
            } catch {
              // ignore malformed SSE chunk
            }
          }
        }

        if (active) {
          throw new Error("Order stream closed.");
        }
      } catch (err) {
        if (!active || controller.signal.aborted) return;

        attempt += 1;
        if (attempt > 3) {
          setSseState("disconnected");
          setSseError(
            err instanceof Error
              ? err.message
              : "Live order stream disconnected."
          );
          return;
        }

        setSseState("reconnecting");
        const delayMs = Math.min(2000 * 2 ** (attempt - 1), 16_000);
        retryTimer = setTimeout(() => {
          void connectSse();
        }, delayMs);
      }
    }

    void connectSse();
    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
      controller.abort();
    };
  }, [token, onOrderStatusUpdate, onAuthExpired, reconnectTrigger]);

  const currentStepIdx = order
    ? STEPS.findIndex((s) => s.status === order.status)
    : -1;
  const canCancel =
    order !== null && (order.status === "PLACED" || order.status === "ACCEPTED");

  const statusBadge =
    sseState === "live"
      ? { dot: "bg-emerald-400", text: "text-emerald-400", label: "Live" }
      : sseState === "reconnecting"
        ? { dot: "bg-amber-400", text: "text-amber-400", label: "Reconnecting..." }
        : { dot: "bg-rose-400", text: "text-rose-400", label: "Disconnected" };

  const displayedError = error ?? sseError;

  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <PackageCheck className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold text-zinc-100">Order Tracker</h2>
        </div>
        <div className="flex items-center gap-1.5">
          <span className={`flex items-center gap-1 text-[10px] font-medium ${statusBadge.text}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${statusBadge.dot}`} />
            {statusBadge.label}
          </span>
          {sseState === "disconnected" && (
            <button
              type="button"
              onClick={() => setReconnectTrigger((n) => n + 1)}
              className="rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-300 hover:border-amber-500/50 hover:text-amber-300"
              title="Reconnect SSE"
            >
              <RotateCcw className="inline h-2.5 w-2.5" />
            </button>
          )}
        </div>
      </div>

      {displayedError && (
        <div className="mt-3 flex items-start justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
          <div className="flex items-start gap-1.5">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
            <span>{displayedError}</span>
          </div>
          {error && onDismissError && (
            <button
              type="button"
              onClick={onDismissError}
              className="rounded p-1 text-rose-300 hover:bg-rose-500/20"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      )}

      {!order ? (
        <p className="mt-4 text-xs text-zinc-500">
          No active orders yet. Confirm a previewed order to watch live status updates.
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-zinc-200">{order.restaurant_name}</span>
            <span className="font-semibold text-zinc-100">₹{order.total_amount}</span>
          </div>

          {order.status === "CANCELLED" ? (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              <XCircle className="h-4 w-4" />
              Order Cancelled
            </div>
          ) : (
            <div className="space-y-2">
              {STEPS.map((step, idx) => {
                const done = idx < currentStepIdx || order.status === "DELIVERED";
                const current = idx === currentStepIdx && order.status !== "DELIVERED";
                return (
                  <div key={step.status} className="flex items-center gap-2.5 text-xs">
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    ) : current ? (
                      <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                    ) : (
                      <Circle className="h-4 w-4 text-zinc-700" />
                    )}
                    <span
                      className={
                        done
                          ? "text-emerald-300"
                          : current
                            ? "font-medium text-amber-300"
                            : "text-zinc-500"
                      }
                    >
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {canCancel && (
            <button
              type="button"
              disabled={cancelling}
              onClick={() => onCancelOrder(order.order_id)}
              className="w-full rounded-lg border border-rose-500/40 bg-rose-500/10 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
            >
              {cancelling ? "Cancelling..." : "Cancel Order"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
