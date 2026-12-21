import { randomUUID } from "node:crypto";
import { Router, type Router as ExpressRouter } from "express";
import { EvalTokenRequestSchema } from "@twiggy/shared";
import { db } from "../db/index.js";
import { sessions, users } from "../db/schema.js";
import { getCityCoords } from "../domain/eta.js";
import { generateSessionToken, hashPassword, hashToken } from "../utils/crypto.js";

const EVAL_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export const evalRouter: ExpressRouter = Router();

evalRouter.post("/token", async (req, res, next) => {
  try {
    const input = EvalTokenRequestSchema.parse(req.body);
    const coords = getCityCoords(input.city);
    const evalId = randomUUID();

    const [createdUser] = await db
      .insert(users)
      .values({
        email: `eval-${evalId}@eval.twiggy.local`,
        password_hash: hashPassword(randomUUID()),
        name: `Eval User (${input.city})`,
        city: input.city,
        address: `${input.city} City Center`,
        lat: coords.lat,
        lng: coords.lng,
        diet: input.diet,
        allergens: input.allergens,
        default_budget: Math.round(input.budget),
        is_eval_user: true,
      })
      .returning({ id: users.id });

    const token = generateSessionToken();
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + EVAL_SESSION_TTL_MS);

    await db.insert(sessions).values({
      token_hash: tokenHash,
      user_id: createdUser!.id,
      expires_at: expiresAt,
    });

    res.json({ token });
  } catch (err) {
    next(err);
  }
});
