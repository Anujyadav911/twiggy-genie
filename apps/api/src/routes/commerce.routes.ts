import { Router, type Router as ExpressRouter } from "express";
import {
  AddToCartInputSchema,
  GetMenuInputSchema,
  PlaceOrderInputSchema,
  SearchRestaurantsInputSchema,
} from "@twiggy/shared";
import {
  addToCart,
  cancelOrder,
  clearCart,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from "../domain/commerce.service.js";
import { DomainError } from "../domain/errors.js";
import { orderSimulator, type OrderStatusEvent } from "../domain/simulator.js";
import { requireAuth } from "../middleware/auth.js";

export const commerceRouter: ExpressRouter = Router();

commerceRouter.use(requireAuth);

commerceRouter.get("/restaurants", async (req, res, next) => {
  try {
    const raw = req.query;
    const filters = SearchRestaurantsInputSchema.parse({
      query: typeof raw.query === "string" ? raw.query : undefined,
      cuisine: typeof raw.cuisine === "string" ? raw.cuisine : undefined,
      city: typeof raw.city === "string" ? raw.city : undefined,
      max_price: raw.max_price !== undefined ? Number(raw.max_price) : undefined,
      min_rating: raw.min_rating !== undefined ? Number(raw.min_rating) : undefined,
      max_eta_mins: raw.max_eta_mins !== undefined ? Number(raw.max_eta_mins) : undefined,
      spice_level: raw.spice_level !== undefined ? Number(raw.spice_level) : undefined,
      open_only: raw.open_only === "true" ? true : raw.open_only === "false" ? false : undefined,
      limit: raw.limit !== undefined ? Number(raw.limit) : undefined,
    });

    const result = await searchRestaurants(req.user!.id, filters);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

commerceRouter.get("/restaurants/:id/menu", async (req, res, next) => {
  try {
    const raw = req.query;
    const input = GetMenuInputSchema.parse({
      restaurant_id: req.params.id,
      safe_only: raw.safe_only === "true" ? true : raw.safe_only === "false" ? false : undefined,
      max_price: raw.max_price !== undefined ? Number(raw.max_price) : undefined,
      max_spice_level:
        raw.max_spice_level !== undefined ? Number(raw.max_spice_level) : undefined,
      query: typeof raw.query === "string" ? raw.query : undefined,
    });

    const result = await getMenu(req.user!.id, input);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

commerceRouter.post("/cart/items", async (req, res, next) => {
  try {
    const input = AddToCartInputSchema.parse(req.body);
    const cart = await addToCart(req.user!.id, input.dish_id, input.quantity);
    res.json({ cart });
  } catch (err) {
    next(err);
  }
});

commerceRouter.get("/cart", async (req, res, next) => {
  try {
    const cart = await viewCart(req.user!.id);
    res.json({ cart });
  } catch (err) {
    next(err);
  }
});

commerceRouter.delete("/cart", async (req, res, next) => {
  try {
    await clearCart(req.user!.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

commerceRouter.post("/orders/preview", async (req, res, next) => {
  try {
    const preview = await previewOrder(req.user!.id);
    res.json(preview);
  } catch (err) {
    next(err);
  }
});

commerceRouter.post("/orders", async (req, res, next) => {
  try {
    const input = PlaceOrderInputSchema.parse(req.body);
    const order = await placeOrder(
      req.user!.id,
      input.confirmation_id,
      input.high_value_confirmed
    );
    res.status(201).json(order);
  } catch (err) {
    next(err);
  }
});

commerceRouter.get("/orders/stream", (req, res) => {
  const userId = req.user!.id;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const onStatus = (event: OrderStatusEvent): void => {
    res.write(`event: order_status\ndata: ${JSON.stringify(event)}\n\n`);
  };

  const eventKey = `user:${userId}`;
  orderSimulator.on(eventKey, onStatus);

  const heartbeat = setInterval(() => {
    res.write(`: heartbeat\n\n`);
  }, 15_000);
  heartbeat.unref();

  req.on("close", () => {
    clearInterval(heartbeat);
    orderSimulator.off(eventKey, onStatus);
  });
});

commerceRouter.get("/orders/track", async (req, res, next) => {
  try {
    const orderId = typeof req.query.order_id === "string" ? req.query.order_id : undefined;
    const order = await trackOrder(req.user!.id, orderId);
    res.json(order);
  } catch (err) {
    if (
      !req.query.order_id &&
      err instanceof DomainError &&
      err.code === "ORDER_NOT_FOUND"
    ) {
      res.json(null);
      return;
    }
    next(err);
  }
});

commerceRouter.get("/orders/:id", async (req, res, next) => {
  try {
    const order = await trackOrder(req.user!.id, req.params.id);
    res.json(order);
  } catch (err) {
    next(err);
  }
});

commerceRouter.post("/orders/:id/cancel", async (req, res, next) => {
  try {
    const result = await cancelOrder(req.user!.id, req.params.id);
    res.json(result);
  } catch (err) {
    next(err);
  }
});
