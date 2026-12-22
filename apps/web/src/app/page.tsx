"use client";

import { useCallback, useEffect, useState } from "react";
import type { CartState, OrderStatus, TrackOrderOutput, UserProfile } from "@twiggy/shared";
import {
  LogOut,
  MapPin,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  Wallet,
} from "lucide-react";
import { AuthScreen } from "@/components/AuthScreen";
import { CartPanel } from "@/components/CartPanel";
import { ChatPanel } from "@/components/ChatPanel";
import { OrderTracker } from "@/components/OrderTracker";
import { ProfileModal } from "@/components/ProfileModal";
import {
  cancelOrderApi,
  clearCartApi,
  fetchActiveOrder,
  fetchCart,
  getMe,
  isAuthExpiredError,
  logout,
} from "@/lib/api";
import {
  clearStoredToken,
  getStoredToken,
  setStoredToken,
} from "@/lib/auth-storage";

export default function HomePage() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [profileOpen, setProfileOpen] = useState(false);

  const [cart, setCart] = useState<CartState | null>(null);
  const [clearingCart, setClearingCart] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);

  const [activeOrder, setActiveOrder] = useState<TrackOrderOutput | null>(null);
  const [cancellingOrder, setCancellingOrder] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);

  const handleAuthExpired = useCallback(() => {
    clearStoredToken();
    setToken(null);
    setUser(null);
    setCart(null);
    setActiveOrder(null);
  }, []);

  const refreshCart = useCallback(
    async (activeToken: string) => {
      try {
        const res = await fetchCart(activeToken);
        setCart(res.cart);
        setCartError(null);
      } catch (err) {
        if (isAuthExpiredError(err)) {
          handleAuthExpired();
          return;
        }
        setCartError(err instanceof Error ? err.message : "Failed to load cart.");
      }
    },
    [handleAuthExpired]
  );

  const refreshOrder = useCallback(
    async (activeToken: string, orderId?: string) => {
      try {
        const res = await fetchActiveOrder(activeToken, orderId);
        setActiveOrder(res);
        setOrderError(null);
      } catch (err) {
        if (isAuthExpiredError(err)) {
          handleAuthExpired();
          return;
        }
        setOrderError(err instanceof Error ? err.message : "Failed to load order.");
      }
    },
    [handleAuthExpired]
  );

  const refreshWorkspace = useCallback(
    async (activeToken: string) => {
      await Promise.all([refreshCart(activeToken), refreshOrder(activeToken)]);
    },
    [refreshCart, refreshOrder]
  );

  useEffect(() => {
    const stored = getStoredToken();
    if (!stored) {
      setBooting(false);
      return;
    }

    getMe(stored)
      .then(({ user: loadedUser }) => {
        setToken(stored);
        setUser(loadedUser);
        return refreshWorkspace(stored);
      })
      .catch(() => {
        clearStoredToken();
      })
      .finally(() => {
        setBooting(false);
      });
  }, [refreshWorkspace]);

  function handleAuthenticated(newToken: string, authedUser: UserProfile) {
    setStoredToken(newToken);
    setToken(newToken);
    setUser(authedUser);
    void refreshWorkspace(newToken);
  }

  async function handleLogout() {
    if (token) {
      await logout(token).catch(() => undefined);
    }
    clearStoredToken();
    setToken(null);
    setUser(null);
    setCart(null);
    setActiveOrder(null);
  }

  const handleToolsExecuted = useCallback(
    (toolNames: string[]) => {
      if (!token) return;
      const shouldRefreshCart = toolNames.some((n) =>
        ["add_to_cart", "view_cart", "place_order"].includes(n)
      );
      const shouldRefreshOrder = toolNames.some((n) =>
        ["place_order", "track_order", "cancel_order"].includes(n)
      );

      if (shouldRefreshCart) {
        void refreshCart(token);
      }
      if (shouldRefreshOrder) {
        void refreshOrder(token);
      }
    },
    [token, refreshCart, refreshOrder]
  );

  async function handleClearCart() {
    if (!token) return;
    setClearingCart(true);
    setCartError(null);
    try {
      await clearCartApi(token);
      setCart(null);
    } catch (err) {
      if (isAuthExpiredError(err)) {
        handleAuthExpired();
        return;
      }
      setCartError(err instanceof Error ? err.message : "Failed to clear cart.");
    } finally {
      setClearingCart(false);
    }
  }

  const handleOrderStatusUpdate = useCallback(
    (orderId: string, status: OrderStatus, updatedAt: string) => {
      setActiveOrder((prev) => {
        if (!prev || prev.order_id !== orderId) {
          if (token) {
            void refreshOrder(token, orderId);
          }
          return prev;
        }
        return { ...prev, status, updated_at: updatedAt };
      });
    },
    [token, refreshOrder]
  );

  async function handleCancelOrder(orderId: string) {
    if (!token) return;
    setCancellingOrder(true);
    setOrderError(null);
    try {
      const res = await cancelOrderApi(token, orderId);
      setActiveOrder((prev) =>
        prev && prev.order_id === res.order_id
          ? { ...prev, status: res.status }
          : prev
      );
    } catch (err) {
      if (isAuthExpiredError(err)) {
        handleAuthExpired();
        return;
      }
      setOrderError(err instanceof Error ? err.message : "Failed to cancel order.");
    } finally {
      setCancellingOrder(false);
    }
  }

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950 text-sm text-zinc-400">
        Loading Twiggy Genie...
      </div>
    );
  }

  if (!token || !user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100 lg:h-screen lg:overflow-hidden">
      {/* Top Bar */}
      <header className="shrink-0 flex items-center justify-between border-b border-zinc-800 px-5 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <span className="text-sm font-semibold tracking-tight">Twiggy Genie</span>
            {user.is_eval_user && (
              <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                Demo Session
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-700"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
            Edit Guardrails
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-800 px-3 py-1.5 text-xs text-zinc-400 transition hover:border-rose-500/40 hover:text-rose-300"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </header>

      {/* 3-Panel Workspace */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-4 p-4 lg:min-h-0 lg:grid-cols-12 lg:overflow-hidden">
        {/* Left Panel: Active Guardrails & Profile */}
        <aside className="space-y-4 lg:col-span-3 lg:h-full lg:overflow-y-auto">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-amber-400" />
              <h2 className="text-sm font-semibold">Active Profile</h2>
            </div>

            <div className="mt-3 space-y-2.5 text-xs">
              <div>
                <div className="text-zinc-500">Signed in as</div>
                <div className="font-medium text-zinc-200">{user.name}</div>
              </div>

              <div className="flex items-center gap-1.5 text-zinc-300">
                <MapPin className="h-3.5 w-3.5 text-zinc-500" />
                <span>{user.city}</span>
              </div>

              <div className="flex items-center gap-1.5 text-zinc-300">
                <Wallet className="h-3.5 w-3.5 text-zinc-500" />
                <span>Default budget: ₹{user.default_budget}</span>
              </div>

              <div className="pt-1">
                <div className="mb-1 text-zinc-500">Diet Firewall</div>
                <span className="inline-block rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-emerald-300">
                  {user.diet}
                </span>
              </div>

              <div className="pt-1">
                <div className="mb-1 flex items-center gap-1 text-zinc-500">
                  <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
                  <span>Blocked Allergens</span>
                </div>
                {user.allergens.length === 0 ? (
                  <span className="text-zinc-500">None</span>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {user.allergens.map((a) => (
                      <span
                        key={a}
                        className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] text-rose-300"
                      >
                        {a}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </aside>

        {/* Center Panel: Streaming Chat */}
        <div className="lg:col-span-6 lg:h-full lg:min-h-0">
          <ChatPanel
            token={token}
            onToolsExecuted={handleToolsExecuted}
            onAuthExpired={handleAuthExpired}
          />
        </div>

        {/* Right Panel: Cart & Live Order Tracker */}
        <aside className="space-y-4 lg:col-span-3 lg:h-full lg:overflow-y-auto">
          <CartPanel
            cart={cart}
            clearing={clearingCart}
            error={cartError}
            onClearCart={handleClearCart}
            onRetry={() => void refreshCart(token)}
            onDismissError={() => setCartError(null)}
          />
          <OrderTracker
            token={token}
            order={activeOrder}
            cancelling={cancellingOrder}
            error={orderError}
            onOrderStatusUpdate={handleOrderStatusUpdate}
            onCancelOrder={handleCancelOrder}
            onDismissError={() => setOrderError(null)}
            onAuthExpired={handleAuthExpired}
          />
        </aside>
      </main>

      {profileOpen && (
        <ProfileModal
          token={token}
          user={user}
          onClose={() => setProfileOpen(false)}
          onUpdated={(updated) => setUser(updated)}
        />
      )}
    </div>
  );
}
