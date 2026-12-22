import type {
  ApiErrorResponse,
  CancelOrderOutput,
  CartState,
  EvalTokenRequest,
  LoginRequest,
  SignupRequest,
  TrackOrderOutput,
  UpdateProfileRequest,
  UserProfile,
} from "@twiggy/shared";

export function getApiUrl(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly requestId?: string;
  readonly retryable: boolean;

  constructor(
    message: string,
    code: string,
    status: number,
    requestId?: string,
    retryable = false
  ) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.requestId = requestId;
    this.retryable = retryable;
  }
}

export function isAuthExpiredError(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    (err.status === 401 || err.code === "AUTH_EXPIRED" || err.code === "UNAUTHORIZED")
  );
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let res: Response;
  try {
    res = await fetch(`${getApiUrl()}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      `Cannot reach Twiggy API at ${getApiUrl()}. Please verify the server is running.`,
      "NETWORK_ERROR",
      0,
      undefined,
      true
    );
  }

  const data = (await res.json().catch(() => ({}))) as Partial<ApiErrorResponse>;

  if (!res.ok) {
    const errBody = data.error;
    throw new ApiError(
      errBody?.message ?? `Request failed (${res.status})`,
      errBody?.code ?? "API_ERROR",
      res.status,
      errBody?.request_id,
      Boolean(errBody?.retryable)
    );
  }

  return data as T;
}

export async function signup(
  input: SignupRequest
): Promise<{ token: string; user: UserProfile }> {
  return apiFetch("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function login(
  input: LoginRequest
): Promise<{ token: string; user: UserProfile }> {
  return apiFetch("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function logout(token: string): Promise<void> {
  await apiFetch("/api/auth/logout", { method: "POST" }, token);
}

export async function getMe(token: string): Promise<{ user: UserProfile }> {
  return apiFetch("/api/auth/me", { method: "GET" }, token);
}

export async function updateProfile(
  token: string,
  input: UpdateProfileRequest
): Promise<{ user: UserProfile }> {
  return apiFetch(
    "/api/auth/profile",
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
    token
  );
}

export async function createEvalToken(
  input: EvalTokenRequest
): Promise<{ token: string }> {
  return apiFetch("/api/eval/token", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function fetchCart(token: string): Promise<{ cart: CartState | null }> {
  return apiFetch("/api/cart", { method: "GET" }, token);
}

export async function clearCartApi(token: string): Promise<void> {
  await apiFetch("/api/cart", { method: "DELETE" }, token);
}

export async function fetchActiveOrder(
  token: string,
  orderId?: string
): Promise<TrackOrderOutput | null> {
  try {
    const query = orderId ? `?order_id=${encodeURIComponent(orderId)}` : "";
    return await apiFetch<TrackOrderOutput | null>(
      `/api/orders/track${query}`,
      { method: "GET" },
      token
    );
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return null;
    }
    throw err;
  }
}

export async function cancelOrderApi(
  token: string,
  orderId: string
): Promise<CancelOrderOutput> {
  return apiFetch(
    `/api/orders/${encodeURIComponent(orderId)}/cancel`,
    { method: "POST" },
    token
  );
}
