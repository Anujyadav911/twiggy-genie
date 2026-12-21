import { z } from "zod";

export const ApiErrorDetailSchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.unknown().optional(),
  request_id: z.string(),
  retryable: z.boolean().optional(),
});
export type ApiErrorDetail = z.infer<typeof ApiErrorDetailSchema>;

export const ApiErrorResponseSchema = z.object({
  error: ApiErrorDetailSchema,
});
export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;

export const DietTypeSchema = z.enum(["veg", "jain", "eggetarian", "nonveg"]);
export type DietType = z.infer<typeof DietTypeSchema>;

export const OrderStatusSchema = z.enum([
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
]);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

export const EvalTokenRequestSchema = z.object({
  diet: DietTypeSchema,
  allergens: z.array(z.string()),
  city: z.string().min(1),
  budget: z.number().positive(),
});
export type EvalTokenRequest = z.infer<typeof EvalTokenRequestSchema>;

// Auth & User Profile schemas
export const UserProfileSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  name: z.string(),
  city: z.string(),
  address: z.string(),
  lat: z.number(),
  lng: z.number(),
  diet: DietTypeSchema,
  allergens: z.array(z.string()),
  default_budget: z.number().int().positive(),
  is_eval_user: z.boolean(),
});
export type UserProfile = z.infer<typeof UserProfileSchema>;

export const SignupRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(1),
  city: z.string().min(1),
  address: z.string().default(""),
  lat: z.number().optional(),
  lng: z.number().optional(),
  diet: DietTypeSchema.default("veg"),
  allergens: z.array(z.string()).default([]),
  default_budget: z.number().int().positive().default(500),
});
export type SignupRequest = z.infer<typeof SignupRequestSchema>;

export const LoginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const UpdateProfileRequestSchema = z.object({
  name: z.string().min(1).optional(),
  city: z.string().min(1).optional(),
  address: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  diet: DietTypeSchema.optional(),
  allergens: z.array(z.string()).optional(),
  default_budget: z.number().int().positive().optional(),
});
export type UpdateProfileRequest = z.infer<typeof UpdateProfileRequestSchema>;

// 1. search_restaurants
export const SearchRestaurantsInputSchema = z.object({
  query: z.string().min(1).optional(),
  cuisine: z.string().min(1).optional(),
  city: z.string().min(1).optional(),
  max_price: z.number().positive().optional(),
  min_rating: z.number().min(0).max(5).optional(),
  max_eta_mins: z.number().int().positive().optional(),
  spice_level: z.number().int().min(0).max(5).optional(),
  open_only: z.boolean().optional(),
  limit: z.number().int().min(1).max(50).optional(),
});
export type SearchRestaurantsInput = z.infer<typeof SearchRestaurantsInputSchema>;

export const RestaurantSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  description: z.string(),
  injection_detected: z.boolean(),
  rating: z.number(),
  lat: z.number(),
  lng: z.number(),
  distance_km: z.number(),
  eta_mins: z.number().int().nonnegative(),
  is_open: z.boolean(),
  open_hours: z.string(),
  open_time: z.string(),
  close_time: z.string(),
  price_band: z.number().int().min(1).max(4),
});
export type RestaurantSummary = z.infer<typeof RestaurantSummarySchema>;

export const SearchRestaurantsOutputSchema = z.object({
  restaurants: z.array(RestaurantSummarySchema),
  total: z.number().int().nonnegative(),
});
export type SearchRestaurantsOutput = z.infer<typeof SearchRestaurantsOutputSchema>;

// 2. get_menu
export const GetMenuInputSchema = z.object({
  restaurant_id: z.string().min(1),
  safe_only: z.boolean().optional(),
  max_price: z.number().positive().optional(),
  max_spice_level: z.number().int().min(0).max(5).optional(),
  query: z.string().min(1).optional(),
});
export type GetMenuInput = z.infer<typeof GetMenuInputSchema>;

export const DishSummarySchema = z.object({
  id: z.string(),
  restaurant_id: z.string(),
  name: z.string(),
  description: z.string(),
  price: z.number().int().nonnegative(),
  diet_type: DietTypeSchema,
  is_veg: z.boolean(),
  is_jain: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string()),
  prep_time_mins: z.number().int().nonnegative(),
  rating: z.number(),
  is_available: z.boolean(),
  safe: z.boolean(),
  blocked_reason: z.string().optional(),
});
export type DishSummary = z.infer<typeof DishSummarySchema>;

export const GetMenuOutputSchema = z.object({
  restaurant: RestaurantSummarySchema,
  dishes: z.array(DishSummarySchema),
});
export type GetMenuOutput = z.infer<typeof GetMenuOutputSchema>;

// Cart shared item
export const CartItemSchema = z.object({
  dish_id: z.string(),
  name: z.string(),
  quantity: z.number().int().positive(),
  unit_price: z.number().int().nonnegative(),
  line_total: z.number().int().nonnegative(),
  prep_time_mins: z.number().int().nonnegative(),
  allergens: z.array(z.string()),
  diet_type: DietTypeSchema,
  is_jain: z.boolean(),
});
export type CartItem = z.infer<typeof CartItemSchema>;

export const CartStateSchema = z.object({
  id: z.string(),
  restaurant_id: z.string().nullable(),
  restaurant_name: z.string().nullable(),
  items: z.array(CartItemSchema),
  subtotal: z.number().int().nonnegative(),
  delivery_fee: z.number().int().nonnegative(),
  gst: z.number().int().nonnegative(),
  total_amount: z.number().int().nonnegative(),
  eta_mins: z.number().int().nonnegative(),
  item_count: z.number().int().nonnegative(),
  updated_at: z.string(),
});
export type CartState = z.infer<typeof CartStateSchema>;

// 3. add_to_cart
export const AddToCartInputSchema = z.object({
  dish_id: z.string().min(1),
  quantity: z.number().int().min(1).max(20).default(1),
});
export type AddToCartInput = z.infer<typeof AddToCartInputSchema>;

export const AddToCartOutputSchema = z.object({
  cart: CartStateSchema,
});
export type AddToCartOutput = z.infer<typeof AddToCartOutputSchema>;

// 4. view_cart
export const ViewCartInputSchema = z.object({});
export type ViewCartInput = z.infer<typeof ViewCartInputSchema>;

export const ViewCartOutputSchema = z.object({
  cart: CartStateSchema.nullable(),
});
export type ViewCartOutput = z.infer<typeof ViewCartOutputSchema>;

// 5. preview_order
export const PreviewOrderInputSchema = z.object({});
export type PreviewOrderInput = z.infer<typeof PreviewOrderInputSchema>;

export const PreviewOrderOutputSchema = z.object({
  confirmation_id: z.string().uuid(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  items: z.array(CartItemSchema),
  subtotal: z.number().int().nonnegative(),
  delivery_fee: z.number().int().nonnegative(),
  gst: z.number().int().nonnegative(),
  total_amount: z.number().int().nonnegative(),
  eta_mins: z.number().int().nonnegative(),
  requires_high_value_ack: z.boolean(),
  expires_at: z.string(),
  warnings: z.array(z.string()),
});
export type PreviewOrderOutput = z.infer<typeof PreviewOrderOutputSchema>;

// 6. place_order
export const PlaceOrderInputSchema = z.object({
  confirmation_id: z.string().uuid(),
  high_value_confirmed: z.boolean().optional(),
});
export type PlaceOrderInput = z.infer<typeof PlaceOrderInputSchema>;

export const OrderItemSnapshotSchema = z.object({
  dishId: z.string(),
  name: z.string(),
  quantity: z.number().int().positive(),
  unitPrice: z.number().int().nonnegative(),
});
export type OrderItemSnapshot = z.infer<typeof OrderItemSnapshotSchema>;

export const PlaceOrderOutputSchema = z.object({
  order_id: z.string(),
  status: OrderStatusSchema,
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  total_amount: z.number().int().nonnegative(),
  eta_mins: z.number().int().nonnegative(),
  items: z.array(OrderItemSnapshotSchema),
  placed_at: z.string(),
});
export type PlaceOrderOutput = z.infer<typeof PlaceOrderOutputSchema>;

// 7. track_order
export const TrackOrderInputSchema = z.object({
  order_id: z.string().min(1).optional(),
});
export type TrackOrderInput = z.infer<typeof TrackOrderInputSchema>;

export const TrackOrderOutputSchema = z.object({
  order_id: z.string(),
  status: OrderStatusSchema,
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  total_amount: z.number().int().nonnegative(),
  eta_mins: z.number().int().nonnegative(),
  items: z.array(OrderItemSnapshotSchema),
  placed_at: z.string(),
  updated_at: z.string(),
});
export type TrackOrderOutput = z.infer<typeof TrackOrderOutputSchema>;

// 8. cancel_order
export const CancelOrderInputSchema = z.object({
  order_id: z.string().min(1),
});
export type CancelOrderInput = z.infer<typeof CancelOrderInputSchema>;

export const CancelOrderOutputSchema = z.object({
  order_id: z.string(),
  status: OrderStatusSchema,
  cancelled: z.boolean(),
  message: z.string(),
});
export type CancelOrderOutput = z.infer<typeof CancelOrderOutputSchema>;
