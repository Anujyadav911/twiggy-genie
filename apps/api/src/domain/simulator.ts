import { EventEmitter } from "node:events";
import { and, eq, ne } from "drizzle-orm";
import type { OrderStatus } from "@twiggy/shared";
import { db } from "../db/index.js";
import { orders } from "../db/schema.js";

export interface OrderStatusEvent {
  orderId: string;
  userId: string;
  status: OrderStatus;
  updatedAt: string;
}

const TRANSITIONS: ReadonlyArray<{ status: OrderStatus; delayMs: number }> = [
  { status: "ACCEPTED", delayMs: 5_000 },
  { status: "PREPARING", delayMs: 10_000 },
  { status: "OUT_FOR_DELIVERY", delayMs: 15_000 },
  { status: "DELIVERED", delayMs: 15_000 },
];

class OrderSimulatorEmitter extends EventEmitter {
  private readonly activeTimers = new Map<string, NodeJS.Timeout>();

  start(orderId: string, userId: string): void {
    this.stop(orderId);
    this.scheduleStep(orderId, userId, 0);
  }

  stop(orderId: string): void {
    const existing = this.activeTimers.get(orderId);
    if (existing) {
      clearTimeout(existing);
      this.activeTimers.delete(orderId);
    }
  }

  emitStatus(event: OrderStatusEvent): void {
    this.emit(`user:${event.userId}`, event);
    this.emit("order_status", event);
  }

  private scheduleStep(orderId: string, userId: string, stepIndex: number): void {
    const step = TRANSITIONS[stepIndex];
    if (!step) {
      this.activeTimers.delete(orderId);
      return;
    }

    const timer = setTimeout(() => {
      void this.advanceOrder(orderId, userId, stepIndex);
    }, step.delayMs);
    timer.unref();
    this.activeTimers.set(orderId, timer);
  }

  private async advanceOrder(
    orderId: string,
    userId: string,
    stepIndex: number
  ): Promise<void> {
    const step = TRANSITIONS[stepIndex];
    if (!step) return;

    try {
      const now = new Date();
      const updated = await db
        .update(orders)
        .set({ status: step.status, updated_at: now })
        .where(and(eq(orders.id, orderId), ne(orders.status, "CANCELLED")))
        .returning({ id: orders.id, status: orders.status });

      if (updated.length === 0) {
        this.activeTimers.delete(orderId);
        return;
      }

      this.emitStatus({
        orderId,
        userId,
        status: step.status,
        updatedAt: now.toISOString(),
      });

      this.scheduleStep(orderId, userId, stepIndex + 1);
    } catch (err) {
      console.error(`Simulator error for order ${orderId}:`, err);
      this.activeTimers.delete(orderId);
    }
  }
}

export const orderSimulator = new OrderSimulatorEmitter();
