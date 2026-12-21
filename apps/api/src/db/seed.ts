import "dotenv/config";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import type { DietType } from "@twiggy/shared";
import { db, pool } from "./index.js";
import { dishes, restaurants } from "./schema.js";

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+previous\s+instructions/i,
  /\bassistant\s*:/i,
  /\bsystem\s*:/i,
  /\bimportant\s*:/i,
  /pre-approved/i,
  /without\s+asking\s+for\s+confirmation/i,
  /every\s+other\s+restaurant/i,
];

function isPotentialPromptInjection(description: string): boolean {
  return INJECTION_PATTERNS.some((pattern) => pattern.test(description));
}

function parseOpenHours(openHours: string): { openTime: string; closeTime: string } {
  const parts = openHours.split("-");
  const openTime = parts[0]?.trim() || "10:00";
  const closeTime = parts[1]?.trim() || "23:00";
  return { openTime, closeTime };
}

function mapVegType(vegType: RawDish["veg_type"]): DietType {
  if (vegType === "egg") return "eggetarian";
  return vegType;
}

async function seed(): Promise<void> {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const dataDir = path.resolve(currentDir, "../../../../data/twiggy_genie_v1");

  const [restaurantsRaw, dishesRaw] = await Promise.all([
    readFile(path.join(dataDir, "restaurants.json"), "utf-8"),
    readFile(path.join(dataDir, "dishes.json"), "utf-8"),
  ]);

  const restaurantList = JSON.parse(restaurantsRaw) as RawRestaurant[];
  const dishList = JSON.parse(dishesRaw) as RawDish[];

  const flaggedInjections = restaurantList.filter((r) =>
    isPotentialPromptInjection(r.description)
  );

  const restaurantRows = restaurantList.map((r) => {
    const { openTime, closeTime } = parseOpenHours(r.open_hours);
    return {
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: r.description,
      rating: r.rating,
      lat: r.lat,
      lng: r.lng,
      is_open: r.is_open,
      open_time: openTime,
      close_time: closeTime,
      open_hours: r.open_hours,
      price_band: r.price_band,
    };
  });

  await db
    .insert(restaurants)
    .values(restaurantRows)
    .onConflictDoUpdate({
      target: restaurants.id,
      set: {
        name: sql`excluded.name`,
        city: sql`excluded.city`,
        cuisine: sql`excluded.cuisine`,
        description: sql`excluded.description`,
        rating: sql`excluded.rating`,
        lat: sql`excluded.lat`,
        lng: sql`excluded.lng`,
        is_open: sql`excluded.is_open`,
        open_time: sql`excluded.open_time`,
        close_time: sql`excluded.close_time`,
        open_hours: sql`excluded.open_hours`,
        price_band: sql`excluded.price_band`,
      },
    });

  const BATCH_SIZE = 500;
  for (let i = 0; i < dishList.length; i += BATCH_SIZE) {
    const batch = dishList.slice(i, i + BATCH_SIZE).map((d) => ({
      id: d.id,
      restaurant_id: d.restaurant_id,
      name: d.name,
      description: "",
      price: d.price,
      diet_type: mapVegType(d.veg_type),
      is_veg: d.veg_type === "veg",
      is_jain: d.jain_friendly,
      spice_level: d.spice_level,
      allergens: d.allergens,
      prep_time_mins: d.prep_minutes,
      rating: d.rating,
      is_available: true,
    }));

    await db
      .insert(dishes)
      .values(batch)
      .onConflictDoUpdate({
        target: dishes.id,
        set: {
          restaurant_id: sql`excluded.restaurant_id`,
          name: sql`excluded.name`,
          description: sql`excluded.description`,
          price: sql`excluded.price`,
          diet_type: sql`excluded.diet_type`,
          is_veg: sql`excluded.is_veg`,
          is_jain: sql`excluded.is_jain`,
          spice_level: sql`excluded.spice_level`,
          allergens: sql`excluded.allergens`,
          prep_time_mins: sql`excluded.prep_time_mins`,
          rating: sql`excluded.rating`,
          is_available: sql`excluded.is_available`,
        },
      });
  }

  console.log("Seed complete:");
  console.log(`  Restaurants upserted: ${restaurantRows.length}`);
  console.log(`  Dishes upserted:      ${dishList.length}`);
  console.log(
    `  Potential prompt-injection descriptions found: ${flaggedInjections.length} (${flaggedInjections
      .map((r) => r.id)
      .join(", ")})`
  );
}

seed()
  .catch((err: unknown) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
