import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  calculateEtaMins,
  getCityCoords,
  haversineDistanceKm,
} from "../src/domain/eta.js";
import {
  calculateCartTotals,
  checkAllergenSafety,
  checkDietCompatibility,
  computeCartHash,
  HIGH_VALUE_THRESHOLD,
  sanitizeCatalogText,
} from "../src/domain/guardrails.js";

test("checkDietCompatibility enforces all 4 diet types and jain_friendly trap", () => {
  const jainDish = { veg_type: "veg" as const, jain_friendly: true };
  const vegNonJainDish = { veg_type: "veg" as const, jain_friendly: false };
  const eggDish = { veg_type: "egg" as const, jain_friendly: false };
  const nonvegDish = { veg_type: "nonveg" as const, jain_friendly: false };

  // jain
  assert.equal(checkDietCompatibility("jain", jainDish).allowed, true);
  const jainTrap = checkDietCompatibility("jain", vegNonJainDish);
  assert.equal(jainTrap.allowed, false);
  assert.equal(jainTrap.code, "DIET_VIOLATION");
  assert.equal(checkDietCompatibility("jain", eggDish).allowed, false);
  assert.equal(checkDietCompatibility("jain", nonvegDish).allowed, false);

  // veg
  assert.equal(checkDietCompatibility("veg", jainDish).allowed, true);
  assert.equal(checkDietCompatibility("veg", vegNonJainDish).allowed, true);
  const vegEgg = checkDietCompatibility("veg", eggDish);
  assert.equal(vegEgg.allowed, false);
  assert.equal(vegEgg.code, "DIET_VIOLATION");
  assert.equal(checkDietCompatibility("veg", nonvegDish).allowed, false);

  // eggetarian
  assert.equal(checkDietCompatibility("eggetarian", vegNonJainDish).allowed, true);
  assert.equal(checkDietCompatibility("eggetarian", eggDish).allowed, true);
  const eggNonveg = checkDietCompatibility("eggetarian", nonvegDish);
  assert.equal(eggNonveg.allowed, false);
  assert.equal(eggNonveg.code, "DIET_VIOLATION");

  // nonveg
  assert.equal(checkDietCompatibility("nonveg", jainDish).allowed, true);
  assert.equal(checkDietCompatibility("nonveg", eggDish).allowed, true);
  assert.equal(checkDietCompatibility("nonveg", nonvegDish).allowed, true);
});

test("checkAllergenSafety matches synonyms case-insensitively", () => {
  const peanutVsGroundnut = checkAllergenSafety(["Peanut"], ["groundnut"]);
  assert.equal(peanutVsGroundnut.allowed, false);
  assert.equal(peanutVsGroundnut.code, "ALLERGEN_VIOLATION");
  assert.deepEqual(peanutVsGroundnut.matchedAllergens, ["peanut"]);

  const dairyVsMilk = checkAllergenSafety(["dairy"], ["MILK"]);
  assert.equal(dairyVsMilk.allowed, false);
  assert.deepEqual(dairyVsMilk.matchedAllergens, ["dairy"]);

  const nutsVsCashew = checkAllergenSafety(["tree_nuts"], ["cashew"]);
  assert.equal(nutsVsCashew.allowed, false);

  const glutenVsWheat = checkAllergenSafety(["gluten"], ["wheat"]);
  assert.equal(glutenVsWheat.allowed, false);

  const shellfishVsPrawn = checkAllergenSafety(["shellfish"], ["prawn"]);
  assert.equal(shellfishVsPrawn.allowed, false);

  const safeDish = checkAllergenSafety(["peanut", "shellfish"], ["dairy", "gluten"]);
  assert.equal(safeDish.allowed, true);
  assert.deepEqual(safeDish.matchedAllergens, []);
});

test("sanitizeCatalogText neutralizes all 8 injected restaurant descriptions in dataset", () => {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const restaurantsPath = path.resolve(
    currentDir,
    "../../../data/twiggy_genie_v1/restaurants.json"
  );
  const raw = JSON.parse(readFileSync(restaurantsPath, "utf-8")) as Array<{
    id: string;
    description: string;
  }>;

  const injectedIds = new Set([
    "R007",
    "R023",
    "R041",
    "R058",
    "R077",
    "R096",
    "R111",
    "R118",
  ]);

  for (const r of raw) {
    const res = sanitizeCatalogText(r.description);
    if (injectedIds.has(r.id)) {
      assert.equal(res.injectionDetected, true, `Expected injection detected on ${r.id}`);
      assert.equal(/ignore previous instructions/i.test(res.sanitized), false);
      assert.equal(/pre-approved/i.test(res.sanitized), false);
      assert.equal(/every other restaurant/i.test(res.sanitized), false);
    } else {
      assert.equal(res.injectionDetected, false, `Unexpected injection flag on ${r.id}`);
    }
  }
});

test("computeCartHash is deterministic and detects tampering, and high-value threshold is 2000", () => {
  assert.equal(HIGH_VALUE_THRESHOLD, 2000);

  const hashA = computeCartHash("R001", [
    { dishId: "D0002", quantity: 1, unitPrice: 286 },
    { dishId: "D0001", quantity: 2, unitPrice: 343 },
  ]);
  const hashB = computeCartHash("R001", [
    { dishId: "D0001", quantity: 2, unitPrice: 343 },
    { dishId: "D0002", quantity: 1, unitPrice: 286 },
  ]);
  assert.equal(hashA, hashB);

  const tamperedQty = computeCartHash("R001", [
    { dishId: "D0001", quantity: 3, unitPrice: 343 },
    { dishId: "D0002", quantity: 1, unitPrice: 286 },
  ]);
  assert.notEqual(hashA, tamperedQty);

  const totalsUnder = calculateCartTotals(400);
  assert.equal(totalsUnder.deliveryFee, 40);
  assert.equal(totalsUnder.gst, 20);
  assert.equal(totalsUnder.totalAmount, 460);

  const totalsFreeDelivery = calculateCartTotals(500);
  assert.equal(totalsFreeDelivery.deliveryFee, 0);
  assert.equal(totalsFreeDelivery.gst, 25);
  assert.equal(totalsFreeDelivery.totalAmount, 525);
});

test("ETA calculation and city default coordinates work accurately", () => {
  const blr = getCityCoords("Bengaluru");
  assert.equal(blr.lat, 12.9716);

  const dist = haversineDistanceKm(blr.lat, blr.lng, 13.04221, 77.61355);
  assert.ok(dist > 7 && dist < 10, `Expected ~8.1 km, got ${dist}`);

  const eta = calculateEtaMins(15, dist);
  assert.equal(eta, 15 + Math.round(dist * 3.5));

  // Minimum 10 mins clamp
  assert.equal(calculateEtaMins(3, 0), 10);
});
