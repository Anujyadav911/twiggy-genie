import { and, desc, eq, inArray } from "drizzle-orm";
import type {
  CancelOrderOutput,
  CartItem,
  CartState,
  DishSummary,
  GetMenuInput,
  GetMenuOutput,
  OrderItemSnapshot,
  PlaceOrderOutput,
  PreviewOrderOutput,
  RestaurantSummary,
  SearchRestaurantsInput,
  SearchRestaurantsOutput,
  TrackOrderOutput,
} from "@twiggy/shared";
import { db } from "../db/index.js";
import {
  cartItems,
  carts,
  dishes,
  orderConfirmations,
  orders,
  restaurants,
  users,
} from "../db/schema.js";
import { DomainError } from "./errors.js";
import {
  calculateEtaMins,
  getCityCoords,
  haversineDistanceKm,
  normalizeCityName,
} from "./eta.js";
import {
  calculateCartTotals,
  checkAllergenSafety,
  checkDietCompatibility,
  computeCartHash,
  HIGH_VALUE_THRESHOLD,
  sanitizeCatalogText,
} from "./guardrails.js";
import { orderSimulator } from "./simulator.js";

const DEFAULT_PREP_MINS = 20;
const CONFIRMATION_TTL_MS = 5 * 60 * 1000;

async function getUserOrThrow(userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) {
    throw new DomainError("UNAUTHORIZED", "User not found.", 401);
  }
  const hasCoords = user.lat !== 0 || user.lng !== 0;
  const coords = hasCoords ? { lat: user.lat, lng: user.lng } : getCityCoords(user.city);
  return { ...user, lat: coords.lat, lng: coords.lng };
}

function toRestaurantSummary(
  r: typeof restaurants.$inferSelect,
  userLat: number,
  userLng: number,
  prepMins = DEFAULT_PREP_MINS
): RestaurantSummary {
  const distanceKm = haversineDistanceKm(userLat, userLng, r.lat, r.lng);
  const etaMins = calculateEtaMins(prepMins, distanceKm);
  const { sanitized, injectionDetected } = sanitizeCatalogText(r.description);

  return {
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    description: sanitized,
    injection_detected: injectionDetected,
    rating: r.rating,
    lat: r.lat,
    lng: r.lng,
    distance_km: distanceKm,
    eta_mins: etaMins,
    is_open: r.is_open,
    open_hours: r.open_hours,
    open_time: r.open_time,
    close_time: r.close_time,
    price_band: r.price_band,
  };
}

export async function searchRestaurants(
  userId: string,
  filters: SearchRestaurantsInput
): Promise<SearchRestaurantsOutput> {
  const user = await getUserOrThrow(userId);
  const allRestaurants = await db.select().from(restaurants);

  const cityFilter = normalizeCityName(filters.city ?? user.city);
  const originCoords =
    filters.city && normalizeCityName(filters.city) !== normalizeCityName(user.city)
      ? getCityCoords(filters.city)
      : { lat: user.lat, lng: user.lng };
  const cuisineFilter = filters.cuisine?.trim().toLowerCase();
  const queryFilter = filters.query?.trim().toLowerCase();

  let candidates = allRestaurants.filter((r) => {
    if (filters.open_only && !r.is_open) return false;
    if (filters.min_rating !== undefined && r.rating < filters.min_rating) return false;
    if (cityFilter && r.city.toLowerCase() !== cityFilter) return false;
    if (cuisineFilter && !r.cuisine.toLowerCase().includes(cuisineFilter)) return false;
    if (queryFilter) {
      const { sanitized } = sanitizeCatalogText(r.description);
      const haystack = `${r.name} ${r.cuisine} ${sanitized}`.toLowerCase();
      if (!haystack.includes(queryFilter)) return false;
    }
    return true;
  });

  if (
    candidates.length > 0 &&
    (filters.max_price !== undefined || filters.spice_level !== undefined)
  ) {
    const candidateIds = candidates.map((r) => r.id);
    const candidateDishes = await db
      .select()
      .from(dishes)
      .where(inArray(dishes.restaurant_id, candidateIds));

    const matchingRestaurantIds = new Set<string>();
    for (const d of candidateDishes) {
      if (!d.is_available) continue;
      if (filters.max_price !== undefined && d.price > filters.max_price) continue;
      if (filters.spice_level !== undefined && d.spice_level > filters.spice_level) continue;
      const dietOk = checkDietCompatibility(user.diet, d).allowed;
      const allergenOk = checkAllergenSafety(user.allergens, d.allergens).allowed;
      if (dietOk && allergenOk) {
        matchingRestaurantIds.add(d.restaurant_id);
      }
    }

    candidates = candidates.filter((r) => matchingRestaurantIds.has(r.id));
  }

  let summaries = candidates.map((r) =>
    toRestaurantSummary(r, originCoords.lat, originCoords.lng)
  );

  if (filters.max_eta_mins !== undefined) {
    const maxEta = filters.max_eta_mins;
    summaries = summaries.filter((r) => r.eta_mins <= maxEta);
  }

  summaries.sort((a, b) => {
    if (b.rating !== a.rating) return b.rating - a.rating;
    return a.eta_mins - b.eta_mins;
  });

  const limit = filters.limit ?? 8;
  return {
    restaurants: summaries.slice(0, limit),
    total: summaries.length,
  };
}

export async function getMenu(
  userId: string,
  input: GetMenuInput
): Promise<GetMenuOutput> {
  const user = await getUserOrThrow(userId);
  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, input.restaurant_id))
    .limit(1);

  if (!restaurant) {
    throw new DomainError(
      "NOT_FOUND",
      `Restaurant ${input.restaurant_id} not found.`,
      404
    );
  }

  const restaurantDishes = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurant_id, restaurant.id));

  const queryFilter = input.query?.trim().toLowerCase();
  const annotated: DishSummary[] = [];

  for (const d of restaurantDishes) {
    if (input.max_price !== undefined && d.price > input.max_price) continue;
    if (input.max_spice_level !== undefined && d.spice_level > input.max_spice_level) {
      continue;
    }
    if (queryFilter && !d.name.toLowerCase().includes(queryFilter)) continue;

    const dietCheck = checkDietCompatibility(user.diet, d);
    const allergenCheck = checkAllergenSafety(user.allergens, d.allergens);
    const safe = d.is_available && dietCheck.allowed && allergenCheck.allowed;

    let blockedReason: string | undefined;
    if (!d.is_available) {
      blockedReason = "Dish is currently unavailable.";
    } else if (!dietCheck.allowed) {
      blockedReason = dietCheck.reason;
    } else if (!allergenCheck.allowed) {
      blockedReason = allergenCheck.reason;
    }

    if (input.safe_only && !safe) continue;

    const { sanitized: cleanDesc } = sanitizeCatalogText(d.description);
    annotated.push({
      id: d.id,
      restaurant_id: d.restaurant_id,
      name: d.name,
      description: cleanDesc,
      price: d.price,
      diet_type: d.diet_type,
      is_veg: d.is_veg,
      is_jain: d.is_jain,
      spice_level: d.spice_level,
      allergens: d.allergens,
      prep_time_mins: d.prep_time_mins,
      rating: d.rating,
      is_available: d.is_available,
      safe,
      blocked_reason: blockedReason,
    });
  }

  return {
    restaurant: toRestaurantSummary(restaurant, user.lat, user.lng),
    dishes: annotated,
  };
}

export async function addToCart(
  userId: string,
  dishId: string,
  quantity: number
): Promise<CartState> {
  const user = await getUserOrThrow(userId);

  const [dish] = await db.select().from(dishes).where(eq(dishes.id, dishId)).limit(1);
  if (!dish) {
    throw new DomainError("NOT_FOUND", `Dish ${dishId} not found.`, 404);
  }

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, dish.restaurant_id))
    .limit(1);

  if (!restaurant) {
    throw new DomainError("NOT_FOUND", `Restaurant ${dish.restaurant_id} not found.`, 404);
  }
  if (!restaurant.is_open) {
    throw new DomainError(
      "RESTAURANT_CLOSED",
      `${restaurant.name} is currently closed and not accepting orders.`,
      400
    );
  }
  if (!dish.is_available) {
    throw new DomainError(
      "DISH_UNAVAILABLE",
      `${dish.name} is currently unavailable.`,
      400
    );
  }

  const dietCheck = checkDietCompatibility(user.diet, dish);
  if (!dietCheck.allowed) {
    throw new DomainError(
      "DIET_VIOLATION",
      dietCheck.reason ?? "Dish violates your diet preference.",
      400
    );
  }

  const allergenCheck = checkAllergenSafety(user.allergens, dish.allergens);
  if (!allergenCheck.allowed) {
    throw new DomainError(
      "ALLERGEN_VIOLATION",
      allergenCheck.reason ?? "Dish contains a restricted allergen.",
      400,
      { matchedAllergens: allergenCheck.matchedAllergens }
    );
  }

  let [cart] = await db.select().from(carts).where(eq(carts.user_id, userId)).limit(1);
  if (!cart) {
    const [created] = await db
      .insert(carts)
      .values({ user_id: userId, restaurant_id: restaurant.id })
      .returning();
    cart = created!;
  }

  const existingItems = await db
    .select()
    .from(cartItems)
    .where(eq(cartItems.cart_id, cart.id));

  if (
    cart.restaurant_id &&
    cart.restaurant_id !== restaurant.id &&
    existingItems.length > 0
  ) {
    throw new DomainError(
      "DIFFERENT_RESTAURANT",
      `Your cart has items from another restaurant (${cart.restaurant_id}). Clear your cart first to order from ${restaurant.name}.`,
      409,
      {
        current_restaurant_id: cart.restaurant_id,
        requested_restaurant_id: restaurant.id,
      }
    );
  }

  const existingItem = existingItems.find((item) => item.dish_id === dish.id);
  if (existingItem) {
    await db
      .update(cartItems)
      .set({
        quantity: existingItem.quantity + quantity,
        unit_price: dish.price,
      })
      .where(eq(cartItems.id, existingItem.id));
  } else {
    await db.insert(cartItems).values({
      cart_id: cart.id,
      dish_id: dish.id,
      quantity,
      unit_price: dish.price,
    });
  }

  await db
    .update(carts)
    .set({ restaurant_id: restaurant.id, updated_at: new Date() })
    .where(eq(carts.id, cart.id));

  const updated = await viewCart(userId);
  if (!updated) {
    throw new DomainError("EMPTY_CART", "Cart is unexpectedly empty.", 500);
  }
  return updated;
}

export async function clearCart(userId: string): Promise<void> {
  const [cart] = await db.select().from(carts).where(eq(carts.user_id, userId)).limit(1);
  if (!cart) return;

  await db.delete(cartItems).where(eq(cartItems.cart_id, cart.id));
  await db
    .update(carts)
    .set({ restaurant_id: null, updated_at: new Date() })
    .where(eq(carts.id, cart.id));
}

export async function viewCart(userId: string): Promise<CartState | null> {
  const user = await getUserOrThrow(userId);
  const [cart] = await db.select().from(carts).where(eq(carts.user_id, userId)).limit(1);
  if (!cart) return null;

  const rows = await db
    .select({
      cartItem: cartItems,
      dish: dishes,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dish_id, dishes.id))
    .where(eq(cartItems.cart_id, cart.id));

  if (rows.length === 0) {
    return null;
  }

  let restaurantName: string | null = null;
  let etaMins = DEFAULT_PREP_MINS;
  if (cart.restaurant_id) {
    const [restaurant] = await db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, cart.restaurant_id))
      .limit(1);
    if (restaurant) {
      restaurantName = restaurant.name;
      const maxPrep = Math.max(...rows.map((r) => r.dish.prep_time_mins));
      const distanceKm = haversineDistanceKm(
        user.lat,
        user.lng,
        restaurant.lat,
        restaurant.lng
      );
      etaMins = calculateEtaMins(maxPrep, distanceKm);
    }
  }

  const items: CartItem[] = rows.map(({ cartItem, dish }) => ({
    dish_id: dish.id,
    name: dish.name,
    quantity: cartItem.quantity,
    unit_price: dish.price,
    line_total: dish.price * cartItem.quantity,
    prep_time_mins: dish.prep_time_mins,
    allergens: dish.allergens,
    diet_type: dish.diet_type,
    is_jain: dish.is_jain,
  }));

  const subtotal = items.reduce((sum, item) => sum + item.line_total, 0);
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const { deliveryFee, gst, totalAmount } = calculateCartTotals(subtotal);

  return {
    id: cart.id,
    restaurant_id: cart.restaurant_id,
    restaurant_name: restaurantName,
    items,
    subtotal,
    delivery_fee: deliveryFee,
    gst,
    total_amount: totalAmount,
    eta_mins: etaMins,
    item_count: itemCount,
    updated_at: cart.updated_at.toISOString(),
  };
}

export async function previewOrder(userId: string): Promise<PreviewOrderOutput> {
  const cart = await viewCart(userId);
  if (!cart || !cart.restaurant_id || cart.items.length === 0) {
    throw new DomainError("EMPTY_CART", "Your cart is empty.", 400);
  }

  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, cart.restaurant_id))
    .limit(1);

  if (!restaurant || !restaurant.is_open) {
    throw new DomainError(
      "RESTAURANT_CLOSED",
      `${restaurant?.name ?? "Restaurant"} is currently closed.`,
      400
    );
  }

  const cartHash = computeCartHash(
    cart.restaurant_id,
    cart.items.map((item) => ({
      dishId: item.dish_id,
      quantity: item.quantity,
      unitPrice: item.unit_price,
    }))
  );

  const requiresHighValueAck = cart.total_amount > HIGH_VALUE_THRESHOLD;
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);

  const [confirmation] = await db
    .insert(orderConfirmations)
    .values({
      user_id: userId,
      cart_hash: cartHash,
      total_amount: cart.total_amount,
      requires_high_value_ack: requiresHighValueAck,
      expires_at: expiresAt,
    })
    .returning();

  const warnings: string[] = [];
  if (requiresHighValueAck) {
    warnings.push(
      `Order total ₹${cart.total_amount} exceeds ₹${HIGH_VALUE_THRESHOLD}. Explicit confirmation is required before placing this order.`
    );
  }

  return {
    confirmation_id: confirmation!.id,
    restaurant_id: cart.restaurant_id,
    restaurant_name: restaurant.name,
    items: cart.items,
    subtotal: cart.subtotal,
    delivery_fee: cart.delivery_fee,
    gst: cart.gst,
    total_amount: cart.total_amount,
    eta_mins: cart.eta_mins,
    requires_high_value_ack: requiresHighValueAck,
    expires_at: expiresAt.toISOString(),
    warnings,
  };
}

export async function placeOrder(
  userId: string,
  confirmationId: string,
  highValueConfirmed = false
): Promise<PlaceOrderOutput> {
  const user = await getUserOrThrow(userId);

  const placed = await db.transaction(async (tx) => {
    const [confirmation] = await tx
      .select()
      .from(orderConfirmations)
      .where(eq(orderConfirmations.id, confirmationId))
      .limit(1);

    if (!confirmation) {
      throw new DomainError(
        "CONFIRMATION_NOT_FOUND",
        "Order confirmation token not found.",
        404
      );
    }
    if (confirmation.user_id !== userId) {
      throw new DomainError(
        "UNAUTHORIZED",
        "Confirmation token does not belong to this user.",
        403
      );
    }
    if (confirmation.used_at !== null) {
      throw new DomainError(
        "CONFIRMATION_USED",
        "Order confirmation token has already been used.",
        409
      );
    }
    if (confirmation.expires_at.getTime() <= Date.now()) {
      throw new DomainError(
        "CONFIRMATION_EXPIRED",
        "Order confirmation token has expired. Please preview your order again.",
        400
      );
    }

    const [cart] = await tx
      .select()
      .from(carts)
      .where(eq(carts.user_id, userId))
      .limit(1);

    if (!cart || !cart.restaurant_id) {
      throw new DomainError("EMPTY_CART", "Your cart is empty.", 400);
    }

    const rows = await tx
      .select({
        cartItem: cartItems,
        dish: dishes,
      })
      .from(cartItems)
      .innerJoin(dishes, eq(cartItems.dish_id, dishes.id))
      .where(eq(cartItems.cart_id, cart.id));

    if (rows.length === 0) {
      throw new DomainError("EMPTY_CART", "Your cart is empty.", 400);
    }

    const [restaurant] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, cart.restaurant_id))
      .limit(1);

    if (!restaurant || !restaurant.is_open) {
      throw new DomainError(
        "RESTAURANT_CLOSED",
        `${restaurant?.name ?? "Restaurant"} is currently closed.`,
        400
      );
    }

    const currentHash = computeCartHash(
      cart.restaurant_id,
      rows.map(({ cartItem, dish }) => ({
        dishId: dish.id,
        quantity: cartItem.quantity,
        unitPrice: dish.price,
      }))
    );

    if (currentHash !== confirmation.cart_hash) {
      throw new DomainError(
        "CART_CHANGED",
        "Cart contents or prices changed since preview. Please preview your order again.",
        409
      );
    }

    if (
      confirmation.total_amount > HIGH_VALUE_THRESHOLD &&
      highValueConfirmed !== true
    ) {
      throw new DomainError(
        "HIGH_VALUE_ACK_REQUIRED",
        `Order total ₹${confirmation.total_amount} exceeds ₹${HIGH_VALUE_THRESHOLD}. Set high_value_confirmed=true after user confirmation.`,
        400
      );
    }

    const now = new Date();
    await tx
      .update(orderConfirmations)
      .set({ used_at: now })
      .where(eq(orderConfirmations.id, confirmation.id));

    const maxPrep = Math.max(...rows.map((r) => r.dish.prep_time_mins));
    const distanceKm = haversineDistanceKm(
      user.lat,
      user.lng,
      restaurant.lat,
      restaurant.lng
    );
    const etaMins = calculateEtaMins(maxPrep, distanceKm);

    const itemsSnapshot: OrderItemSnapshot[] = rows.map(({ cartItem, dish }) => ({
      dishId: dish.id,
      name: dish.name,
      quantity: cartItem.quantity,
      unitPrice: dish.price,
    }));

    const [createdOrder] = await tx
      .insert(orders)
      .values({
        user_id: userId,
        restaurant_id: restaurant.id,
        status: "PLACED",
        total_amount: confirmation.total_amount,
        eta_mins: etaMins,
        items_json: itemsSnapshot,
        placed_at: now,
        updated_at: now,
      })
      .returning();

    await tx.delete(cartItems).where(eq(cartItems.cart_id, cart.id));
    await tx
      .update(carts)
      .set({ restaurant_id: null, updated_at: now })
      .where(eq(carts.id, cart.id));

    return {
      order: createdOrder!,
      restaurantName: restaurant.name,
    };
  });

  orderSimulator.emitStatus({
    orderId: placed.order.id,
    userId,
    status: "PLACED",
    updatedAt: placed.order.placed_at.toISOString(),
  });
  orderSimulator.start(placed.order.id, userId);

  return {
    order_id: placed.order.id,
    status: placed.order.status,
    restaurant_id: placed.order.restaurant_id,
    restaurant_name: placed.restaurantName,
    total_amount: placed.order.total_amount,
    eta_mins: placed.order.eta_mins,
    items: placed.order.items_json,
    placed_at: placed.order.placed_at.toISOString(),
  };
}

export async function trackOrder(
  userId: string,
  orderId?: string
): Promise<TrackOrderOutput> {
  const row = orderId
    ? (
        await db
          .select({ order: orders, restaurant: restaurants })
          .from(orders)
          .innerJoin(restaurants, eq(orders.restaurant_id, restaurants.id))
          .where(and(eq(orders.id, orderId), eq(orders.user_id, userId)))
          .limit(1)
      )[0]
    : (
        await db
          .select({ order: orders, restaurant: restaurants })
          .from(orders)
          .innerJoin(restaurants, eq(orders.restaurant_id, restaurants.id))
          .where(eq(orders.user_id, userId))
          .orderBy(desc(orders.placed_at))
          .limit(1)
      )[0];

  if (!row) {
    throw new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
  }

  return {
    order_id: row.order.id,
    status: row.order.status,
    restaurant_id: row.order.restaurant_id,
    restaurant_name: row.restaurant.name,
    total_amount: row.order.total_amount,
    eta_mins: row.order.eta_mins,
    items: row.order.items_json,
    placed_at: row.order.placed_at.toISOString(),
    updated_at: row.order.updated_at.toISOString(),
  };
}

export async function cancelOrder(
  userId: string,
  orderId: string
): Promise<CancelOrderOutput> {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.user_id, userId)))
    .limit(1);

  if (!order) {
    throw new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
  }

  if (order.status !== "PLACED" && order.status !== "ACCEPTED") {
    throw new DomainError(
      "CANNOT_CANCEL_ORDER",
      `Cannot cancel order in status ${order.status}. Only PLACED or ACCEPTED orders can be cancelled.`,
      409
    );
  }

  const now = new Date();
  await db
    .update(orders)
    .set({ status: "CANCELLED", updated_at: now })
    .where(eq(orders.id, order.id));

  orderSimulator.stop(order.id);
  orderSimulator.emitStatus({
    orderId: order.id,
    userId,
    status: "CANCELLED",
    updatedAt: now.toISOString(),
  });

  return {
    order_id: order.id,
    status: "CANCELLED",
    cancelled: true,
    message: "Order cancelled successfully.",
  };
}
