import { sql } from "drizzle-orm";
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { DietType, OrderItemSnapshot, OrderStatus } from "@twiggy/shared";

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  password_hash: text("password_hash").notNull(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  address: text("address").notNull().default(""),
  lat: doublePrecision("lat").notNull().default(0),
  lng: doublePrecision("lng").notNull().default(0),
  diet: text("diet").$type<DietType>().notNull().default("veg"),
  allergens: text("allergens")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  default_budget: integer("default_budget").notNull().default(500),
  is_eval_user: boolean("is_eval_user").notNull().default(false),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  token_hash: text("token_hash").notNull().unique(),
  user_id: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires_at: timestamp("expires_at", { withTimezone: true }).notNull(),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const restaurants = pgTable("restaurants", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  cuisine: text("cuisine").notNull(),
  description: text("description").notNull(),
  rating: doublePrecision("rating").notNull(),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  is_open: boolean("is_open").notNull(),
  open_time: text("open_time").notNull(),
  close_time: text("close_time").notNull(),
  open_hours: text("open_hours").notNull(),
  price_band: integer("price_band").notNull(),
});

export const dishes = pgTable("dishes", {
  id: text("id").primaryKey(),
  restaurant_id: text("restaurant_id")
    .notNull()
    .references(() => restaurants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  price: integer("price").notNull(),
  diet_type: text("diet_type").$type<DietType>().notNull(),
  is_veg: boolean("is_veg").notNull(),
  is_jain: boolean("is_jain").notNull(),
  spice_level: integer("spice_level").notNull(),
  allergens: text("allergens")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  prep_time_mins: integer("prep_time_mins").notNull(),
  rating: doublePrecision("rating").notNull(),
  is_available: boolean("is_available").notNull().default(true),
});

export const carts = pgTable("carts", {
  id: uuid("id").defaultRandom().primaryKey(),
  user_id: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  restaurant_id: text("restaurant_id").references(() => restaurants.id, {
    onDelete: "set null",
  }),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const cartItems = pgTable(
  "cart_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    cart_id: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    dish_id: text("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull(),
    unit_price: integer("unit_price").notNull(),
  },
  (table) => [uniqueIndex("cart_items_cart_dish_idx").on(table.cart_id, table.dish_id)]
);

export const orderConfirmations = pgTable("order_confirmations", {
  id: uuid("id").defaultRandom().primaryKey(),
  user_id: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  cart_hash: text("cart_hash").notNull(),
  total_amount: integer("total_amount").notNull(),
  requires_high_value_ack: boolean("requires_high_value_ack").notNull().default(false),
  used_at: timestamp("used_at", { withTimezone: true }),
  expires_at: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const orders = pgTable("orders", {
  id: uuid("id").defaultRandom().primaryKey(),
  user_id: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  restaurant_id: text("restaurant_id")
    .notNull()
    .references(() => restaurants.id),
  status: text("status").$type<OrderStatus>().notNull().default("PLACED"),
  total_amount: integer("total_amount").notNull(),
  eta_mins: integer("eta_mins").notNull(),
  items_json: jsonb("items_json").$type<OrderItemSnapshot[]>().notNull(),
  placed_at: timestamp("placed_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
