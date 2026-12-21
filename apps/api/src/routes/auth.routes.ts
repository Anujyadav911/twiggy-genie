import { Router, type Router as ExpressRouter } from "express";
import { eq } from "drizzle-orm";
import {
  LoginRequestSchema,
  SignupRequestSchema,
  UpdateProfileRequestSchema,
} from "@twiggy/shared";
import { db } from "../db/index.js";
import { sessions, users } from "../db/schema.js";
import { DomainError } from "../domain/errors.js";
import { getCityCoords } from "../domain/eta.js";
import { requireAuth } from "../middleware/auth.js";
import {
  generateSessionToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "../utils/crypto.js";

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const authRouter: ExpressRouter = Router();

async function createSession(userId: string): Promise<string> {
  const token = generateSessionToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    token_hash: tokenHash,
    user_id: userId,
    expires_at: expiresAt,
  });

  return token;
}

function toPublicUser(u: typeof users.$inferSelect) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    city: u.city,
    address: u.address,
    lat: u.lat,
    lng: u.lng,
    diet: u.diet,
    allergens: u.allergens,
    default_budget: u.default_budget,
    is_eval_user: u.is_eval_user,
  };
}

authRouter.post("/signup", async (req, res, next) => {
  try {
    const input = SignupRequestSchema.parse(req.body);
    const email = input.email.trim().toLowerCase();

    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing) {
      throw new DomainError("CONFLICT", "An account with this email already exists.", 409);
    }

    const fallbackCoords = getCityCoords(input.city);
    const [created] = await db
      .insert(users)
      .values({
        email,
        password_hash: hashPassword(input.password),
        name: input.name,
        city: input.city,
        address: input.address,
        lat: input.lat ?? fallbackCoords.lat,
        lng: input.lng ?? fallbackCoords.lng,
        diet: input.diet,
        allergens: input.allergens,
        default_budget: input.default_budget,
        is_eval_user: false,
      })
      .returning();

    const token = await createSession(created!.id);
    res.status(201).json({ token, user: toPublicUser(created!) });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/login", async (req, res, next) => {
  try {
    const input = LoginRequestSchema.parse(req.body);
    const email = input.email.trim().toLowerCase();

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (!user || !verifyPassword(input.password, user.password_hash)) {
      throw new DomainError("UNAUTHORIZED", "Invalid email or password.", 401);
    }

    const token = await createSession(user.id);
    res.json({ token, user: toPublicUser(user) });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/logout", requireAuth, async (req, res, next) => {
  try {
    if (req.sessionTokenHash) {
      await db.delete(sessions).where(eq(sessions.token_hash, req.sessionTokenHash));
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

authRouter.patch("/profile", requireAuth, async (req, res, next) => {
  try {
    const input = UpdateProfileRequestSchema.parse(req.body);
    const userId = req.user!.id;

    const updates: Partial<typeof users.$inferInsert> = {};
    if (input.name !== undefined) updates.name = input.name;
    if (input.city !== undefined) {
      updates.city = input.city;
      if (input.lat === undefined && input.lng === undefined) {
        const coords = getCityCoords(input.city);
        updates.lat = coords.lat;
        updates.lng = coords.lng;
      }
    }
    if (input.address !== undefined) updates.address = input.address;
    if (input.lat !== undefined) updates.lat = input.lat;
    if (input.lng !== undefined) updates.lng = input.lng;
    if (input.diet !== undefined) updates.diet = input.diet;
    if (input.allergens !== undefined) updates.allergens = input.allergens;
    if (input.default_budget !== undefined) updates.default_budget = input.default_budget;

    if (Object.keys(updates).length === 0) {
      res.json({ user: req.user });
      return;
    }

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, userId))
      .returning();

    res.json({ user: toPublicUser(updated!) });
  } catch (err) {
    next(err);
  }
});
