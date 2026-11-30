export const GOOGLE_ERROR_CODES = {
  INVALID_ARGUMENT: 400,
  UNAUTHENTICATED: 401,
  PERMISSION_DENIED: 403,
  NOT_FOUND: 404,
  RESOURCE_EXHAUSTED: 429,
  GENERIC: 500,
  UNAVAILABLE: 503
} as const;

export type GooglePlacesApiResponseError = {
  error: {
    code: number;
    message: string;
    status: string;
  };
};

export class GooglePlacesError extends Error {
  readonly durationMs: number;
  readonly name: string;
  readonly message: string;

  constructor(message: string, durationMs: number) {
    super();
    this.name = 'GooglePlacesError';
    this.message = message;
    this.durationMs = durationMs;
  }
}

export class InvalidArgumentError extends GooglePlacesError {
  constructor(durationMs: number) {
    super('google invalid argument', durationMs);
  }
}

export class UnauthenticatedError extends GooglePlacesError {
  constructor(durationMs: number) {
    super('google unauthenticated', durationMs);
  }
}

export class PermissionDeniedError extends GooglePlacesError {
  constructor(durationMs: number) {
    super('google permission denied', durationMs);
  }
}

export class NotFoundError extends GooglePlacesError {
  constructor(durationMs: number) {
    super('google request not found', durationMs);
  }
}

export class ResourceExhaustedError extends GooglePlacesError {
  constructor(durationMs: number) {
    super('google resource exhausted', durationMs);
  }
}

export class UnavailableError extends GooglePlacesError {
  constructor(durationMs: number) {
    super('google service unavailable', durationMs);
  }
}

export class TooManyPrimaryTypesError extends GooglePlacesError {
  constructor(durationMs: number) {
    super('google too many types included in primary types', durationMs);
  }
}

export class GenericError extends GooglePlacesError {
  constructor(durationMs: number) {
    super('google generic error', durationMs);
  }
}

export class GoogleGeocodeError extends Error {
  readonly durationMs: number;
  readonly name: string;
  readonly message: string;

  constructor(message: string, durationMs: number) {
    super();
    this.name = 'GoogleGeocodeError';
    this.message = message;
    this.durationMs = durationMs;
  }
}

export class GeocodeInvalidAddressError extends GoogleGeocodeError {
  constructor(durationMs: number) {
    super('google geocoding invalid address', durationMs);
  }
}

export class GeocodeUnavailableError extends GoogleGeocodeError {
  constructor(durationMs: number) {
    super('google geocoding service unavailable', durationMs);
  }
}

export class GeocodeUnexpectedError extends GoogleGeocodeError {
  constructor(durationMs: number) {
    super('google geocoding unexpected error', durationMs);
  }
}

export class GeocodeInvalidResponseError extends GoogleGeocodeError {
  constructor(durationMs: number) {
    super('google geocoding invalid response', durationMs);
  }
}

export class GeocodeResourceExhaustedError extends GoogleGeocodeError {
  constructor(durationMs: number) {
    super('google geocoding resource exhausted', durationMs);
  }
}

export class HistoryUnavailable extends Error {
  constructor(readonly diagnostics: { reason: string; operation?: string; status?: number; code?: string }) {
    super('Search history unavailable');
  }
}

export function mapGoogleHttpStatusToError(error: GooglePlacesApiResponseError, durationMs: number): GooglePlacesError {
  switch (error.error.code) {
    case GOOGLE_ERROR_CODES.INVALID_ARGUMENT:
      if (error.error.message.includes('Too many types in included_primary_types')) {
        return new TooManyPrimaryTypesError(durationMs);
      }
      return new InvalidArgumentError(durationMs);
    case GOOGLE_ERROR_CODES.UNAUTHENTICATED:
      return new UnauthenticatedError(durationMs);
    case GOOGLE_ERROR_CODES.PERMISSION_DENIED:
      return new PermissionDeniedError(durationMs);
    case GOOGLE_ERROR_CODES.NOT_FOUND:
      return new NotFoundError(durationMs);
    case GOOGLE_ERROR_CODES.RESOURCE_EXHAUSTED:
      return new ResourceExhaustedError(durationMs);
    case GOOGLE_ERROR_CODES.UNAVAILABLE:
      return new UnavailableError(durationMs);
    default:
      return new GenericError(durationMs);
  }
}

export type MappedFindPlacesError = {
  status: 400 | 500 | 502;
  body: { error: string };
};

export function mapFindPlacesError(error: unknown): MappedFindPlacesError {
  if (error instanceof GeocodeInvalidAddressError || error instanceof TooManyPrimaryTypesError) {
    return { status: 400, body: { error: error.message } };
  }

  if (error instanceof GooglePlacesError) {
    return { status: 502, body: { error: 'google places service unavailable' } };
  }

  if (error instanceof GoogleGeocodeError) {
    return { status: 502, body: { error: 'google geocoding service unavailable' } };
  }

  return { status: 500, body: { error: 'unknown error' } };
}

// Log diagnostic codes and known causes. Database error text can contain the submitted row.
export function mapSupabaseHistoryError(
  operation: string,
  status: number,
  error: { code: string; message: string }
): HistoryUnavailable {
  const code = /^(?:[A-Z0-9]{5}|PGRST[0-9X]{3})$/.test(error.code) ? error.code : undefined;
  let reason = 'Supabase rejected the history operation';
  if (code === 'PGRST106') reason = 'Expose public in the Supabase Data API settings';
  else if (status === 401)
    reason = 'Authentication failed; check SUPABASE_SECRET_KEY and SUPABASE_URL belong to the same project';
  else if (status === 403 || code === '42501')
    reason = 'Permission denied; check the backend key and the public table grants in migration 005';
  else if (code === '42P01' || code === '42703' || code === 'PGRST205' || code === 'PGRST204')
    reason = 'Missing table or column; check the public schema';
  else if (code?.startsWith('23')) reason = 'A database constraint rejected the search';
  else if (status === 0)
    reason = /timeout|abort/i.test(error.message)
      ? 'Supabase request timed out'
      : 'Connection to the Supabase Data API failed';
  return new HistoryUnavailable({ operation, status, code, reason });
}

export function mapSaveSearchHistoryError(error: unknown) {
  const diagnostics =
    error instanceof HistoryUnavailable ? error.diagnostics : { reason: 'Unexpected history save failure' };
  return { history: { status: 'unavailable' as const }, diagnostics };
}
