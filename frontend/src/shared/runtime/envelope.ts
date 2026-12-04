// Business response codes (matches backend Code type)
export const Code = {
  Success: 0, // Operation successful
  BadRequest: 1, // Invalid request parameters
  NotFound: 2, // Resource not found
  InternalError: 3, // Internal server error
  ValidationError: 4, // Validation failed
  Conflict: 5, // Resource conflict (e.g., duplicate)
  Unauthorized: 6, // Unauthorized access
  Forbidden: 7, // Forbidden operation
  ServiceError: 8, // External service error
  ConfigError: 9, // Configuration error
  OperationFailed: 10, // Operation failed
} as const

export type Code = (typeof Code)[keyof typeof Code]

// Standard response structure from backend
export interface BasicResponse<T = unknown> {
  code: Code
  data: T
  msg: string
}

// API Error class for handling non-success responses
export class ApiError extends Error {
  code: Code
  /**
   * The envelope's `data` on a failure. Usually null; a few errors carry a
   * structured body the UI acts on — a config pre-check failure lists the
   * broken settings (see utils/configProblems.ts).
   */
  data: unknown

  constructor(code: Code, message: string, data: unknown = null) {
    super(message)
    this.code = code
    this.data = data
    this.name = 'ApiError'
  }
}
