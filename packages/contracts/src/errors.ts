export class DomainError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    code: string,
    status: number,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export class ValidationError extends DomainError {
  constructor(
    message: string,
    details?: Record<string, unknown>,
    code = "VALIDATION_ERROR",
  ) {
    super(message, code, 400, details);
  }
}

export class ForbiddenError extends DomainError {
  constructor(
    message = "Forbidden",
    details?: Record<string, unknown>,
    code = "FORBIDDEN",
  ) {
    super(message, code, 403, details);
  }
}

export class NotFoundError extends DomainError {
  constructor(
    message: string,
    details?: Record<string, unknown>,
    code = "NOT_FOUND",
  ) {
    super(message, code, 404, details);
  }
}

export class ConflictError extends DomainError {
  constructor(
    message: string,
    details?: Record<string, unknown>,
    code = "CONFLICT",
  ) {
    super(message, code, 409, details);
  }
}
