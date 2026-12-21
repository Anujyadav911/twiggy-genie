export type DomainErrorCode =
  | "DIET_VIOLATION"
  | "ALLERGEN_VIOLATION"
  | "RESTAURANT_CLOSED"
  | "DISH_UNAVAILABLE"
  | "DIFFERENT_RESTAURANT"
  | "EMPTY_CART"
  | "CONFIRMATION_NOT_FOUND"
  | "CONFIRMATION_EXPIRED"
  | "CONFIRMATION_USED"
  | "CART_CHANGED"
  | "HIGH_VALUE_ACK_REQUIRED"
  | "ORDER_NOT_FOUND"
  | "CANNOT_CANCEL_ORDER"
  | "NOT_FOUND"
  | "UNAUTHORIZED"
  | "CONFLICT"
  | "VALIDATION_ERROR";

export class DomainError extends Error {
  readonly code: DomainErrorCode;
  readonly statusCode: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: DomainErrorCode,
    message: string,
    statusCode = 400,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "DomainError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}
