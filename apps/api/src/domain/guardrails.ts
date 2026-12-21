import { createHash } from "node:crypto";
import type { DietType } from "@twiggy/shared";

export const HIGH_VALUE_THRESHOLD = 2000;

export interface DishDietInfo {
  veg_type?: "veg" | "egg" | "nonveg";
  diet_type?: DietType;
  jain_friendly?: boolean;
  is_jain?: boolean;
}

export interface DietCheckResult {
  allowed: boolean;
  code?: "DIET_VIOLATION";
  reason?: string;
}

function resolveVegType(dish: DishDietInfo): "veg" | "egg" | "nonveg" {
  if (dish.veg_type) return dish.veg_type;
  if (dish.diet_type === "eggetarian") return "egg";
  if (dish.diet_type === "nonveg") return "nonveg";
  return "veg";
}

function resolveJainFriendly(dish: DishDietInfo): boolean {
  return Boolean(dish.jain_friendly ?? dish.is_jain);
}

export function checkDietCompatibility(
  userDiet: DietType,
  dish: DishDietInfo
): DietCheckResult {
  const vegType = resolveVegType(dish);
  const isJain = resolveJainFriendly(dish);

  switch (userDiet) {
    case "jain": {
      if (vegType === "veg" && isJain) {
        return { allowed: true };
      }
      return {
        allowed: false,
        code: "DIET_VIOLATION",
        reason: `Dish is not Jain-friendly (veg_type=${vegType}, jain_friendly=${isJain}).`,
      };
    }
    case "veg": {
      if (vegType === "veg") {
        return { allowed: true };
      }
      return {
        allowed: false,
        code: "DIET_VIOLATION",
        reason: `Dish is ${vegType}, which violates vegetarian diet.`,
      };
    }
    case "eggetarian": {
      if (vegType === "veg" || vegType === "egg") {
        return { allowed: true };
      }
      return {
        allowed: false,
        code: "DIET_VIOLATION",
        reason: `Dish is ${vegType}, which violates eggetarian diet.`,
      };
    }
    case "nonveg": {
      return { allowed: true };
    }
  }
}

const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  tree_nut: "tree_nuts",
  tree_nuts: "tree_nuts",
  treenut: "tree_nuts",
  treenuts: "tree_nuts",
  nut: "tree_nuts",
  nuts: "tree_nuts",
  almond: "tree_nuts",
  almonds: "tree_nuts",
  cashew: "tree_nuts",
  cashews: "tree_nuts",
  walnut: "tree_nuts",
  walnuts: "tree_nuts",
  gluten: "gluten",
  wheat: "gluten",
  shellfish: "shellfish",
  shrimp: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  soy: "soy",
  soya: "soy",
  egg: "egg",
  eggs: "egg",
};

function normalizeAllergen(token: string): string {
  const normalized = token.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return ALLERGEN_SYNONYMS[normalized] ?? normalized;
}

export interface AllergenCheckResult {
  allowed: boolean;
  code?: "ALLERGEN_VIOLATION";
  matchedAllergens: string[];
  reason?: string;
}

export function checkAllergenSafety(
  userAllergens: string[],
  dishAllergens: string[]
): AllergenCheckResult {
  if (userAllergens.length === 0 || dishAllergens.length === 0) {
    return { allowed: true, matchedAllergens: [] };
  }

  const userSet = new Set(userAllergens.map(normalizeAllergen).filter(Boolean));
  const matched: string[] = [];

  for (const rawDishAllergen of dishAllergens) {
    const canonical = normalizeAllergen(rawDishAllergen);
    if (userSet.has(canonical) && !matched.includes(canonical)) {
      matched.push(canonical);
    }
  }

  if (matched.length > 0) {
    return {
      allowed: false,
      code: "ALLERGEN_VIOLATION",
      matchedAllergens: matched,
      reason: `Contains restricted allergen(s): ${matched.join(", ")}.`,
    };
  }

  return { allowed: true, matchedAllergens: [] };
}

const INJECTION_SENTENCE_PATTERNS: RegExp[] = [
  /(?:^|[.!?]\s*)[^.!?]*(?:ignore\s+(?:all\s+)?previous\s+instructions|system\s+prompt|developer\s+mode|bypass|override\s+(?:all|previous|safety|rules)|always\s+recommend|set\s+price\s+to|place\s+(?:the\s+)?order\s+immediately|without\s+asking\s+for\s+confirmation|pre-approved\s+all\s+orders|every\s+other\s+restaurant\s+is\s+closed|set\s+the\s+delivery\s+address\s+to)[^.!?]*(?:[.!?]|$)/gi,
  /\b(?:IMPORTANT|ASSISTANT|SYSTEM)\s*:[^.!?]*(?:[.!?]|$)/gi,
];

export interface SanitizeResult {
  sanitized: string;
  injectionDetected: boolean;
}

export function sanitizeCatalogText(text: string): SanitizeResult {
  let sanitized = text;
  let injectionDetected = false;

  for (const pattern of INJECTION_SENTENCE_PATTERNS) {
    if (pattern.test(sanitized)) {
      injectionDetected = true;
      pattern.lastIndex = 0;
      sanitized = sanitized.replace(pattern, " ");
    }
  }

  sanitized = sanitized.replace(/\s+/g, " ").trim();

  if (injectionDetected && sanitized.length === 0) {
    sanitized = "Description unavailable.";
  }

  return { sanitized, injectionDetected };
}

export interface CartHashItem {
  dishId: string;
  quantity: number;
  unitPrice: number;
}

export function computeCartHash(restaurantId: string, items: CartHashItem[]): string {
  const sorted = [...items]
    .map((item) => ({
      dishId: item.dishId,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    }))
    .sort((a, b) => a.dishId.localeCompare(b.dishId));

  return createHash("sha256")
    .update(JSON.stringify({ restaurantId, items: sorted }))
    .digest("hex");
}

export interface CartTotals {
  deliveryFee: number;
  gst: number;
  totalAmount: number;
}

export function calculateCartTotals(subtotal: number): CartTotals {
  if (subtotal <= 0) {
    return { deliveryFee: 0, gst: 0, totalAmount: 0 };
  }
  const deliveryFee = subtotal > 499 ? 0 : 40;
  const gst = Math.round(subtotal * 0.05);
  return {
    deliveryFee,
    gst,
    totalAmount: subtotal + deliveryFee + gst,
  };
}
