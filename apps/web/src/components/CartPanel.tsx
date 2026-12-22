"use client";

import type { CartState } from "@twiggy/shared";
import { AlertCircle, Clock, RotateCcw, ShoppingBag, Trash2, X } from "lucide-react";

interface CartPanelProps {
  cart: CartState | null;
  clearing: boolean;
  error?: string | null;
  onClearCart: () => void;
  onRetry?: () => void;
  onDismissError?: () => void;
}

export function CartPanel({
  cart,
  clearing,
  error,
  onClearCart,
  onRetry,
  onDismissError,
}: CartPanelProps) {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4 w-4 text-amber-400" />
          <h2 className="text-sm font-semibold text-zinc-100">Live Cart</h2>
        </div>
        {cart && cart.items.length > 0 && (
          <button
            type="button"
            disabled={clearing}
            onClick={onClearCart}
            className="flex items-center gap-1 rounded-lg border border-zinc-800 px-2 py-1 text-[11px] text-zinc-400 transition hover:border-rose-500/40 hover:text-rose-300 disabled:opacity-50"
          >
            <Trash2 className="h-3 w-3" />
            Clear
          </button>
        )}
      </div>

      {error && (
        <div className="mt-3 flex items-start justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
          <div className="flex items-start gap-1.5">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="rounded bg-rose-500/20 p-1 text-rose-200 hover:bg-rose-500/30"
                title="Retry"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            )}
            {onDismissError && (
              <button
                type="button"
                onClick={onDismissError}
                className="rounded p-1 text-rose-300 hover:bg-rose-500/20"
                title="Dismiss"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {!cart || cart.items.length === 0 ? (
        <p className="mt-4 text-xs text-zinc-500">
          Your cart is empty. Ask Genie to add safe dishes from a restaurant.
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-zinc-200">{cart.restaurant_name}</span>
            <span className="flex items-center gap-1 text-zinc-400">
              <Clock className="h-3 w-3" />
              {cart.eta_mins} mins
            </span>
          </div>

          <div className="space-y-2 border-y border-zinc-800 py-2.5">
            {cart.items.map((item) => (
              <div
                key={item.dish_id}
                className="flex items-center justify-between text-xs"
              >
                <div className="min-w-0 pr-2">
                  <div className="truncate font-medium text-zinc-200">
                    {item.quantity}x {item.name}
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    ₹{item.unit_price} each
                  </div>
                </div>
                <span className="font-medium text-zinc-100">₹{item.line_total}</span>
              </div>
            ))}
          </div>

          <div className="space-y-1 text-xs text-zinc-400">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>₹{cart.subtotal}</span>
            </div>
            <div className="flex justify-between">
              <span>Delivery Fee</span>
              <span>{cart.delivery_fee === 0 ? "Free" : `₹${cart.delivery_fee}`}</span>
            </div>
            <div className="flex justify-between">
              <span>GST (5%)</span>
              <span>₹{cart.gst}</span>
            </div>
            <div className="flex justify-between pt-1 text-sm font-semibold text-zinc-100">
              <span>Total</span>
              <span>₹{cart.total_amount}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
