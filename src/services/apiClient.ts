import { API_BASE_URL } from '../config';
import { clearStoredSession, getStoredToken, notifyUnauthorized } from './session';

export interface ApiEnvelope<T, M = Record<string, unknown>> {
  success: true;
  message: string;
  data: T;
  meta?: M;
}

export interface ApiResult<T, M = Record<string, unknown>> {
  data: T;
  message: string;
  meta: M;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;
  readonly fieldErrors: Record<string, string[]>;

  constructor(
    message: string,
    status = 0,
    code = 'UNKNOWN_ERROR',
    details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.fieldErrors = extractFieldErrors(details);
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  get isForbidden(): boolean {
    return this.status === 403;
  }

  get isNotFound(): boolean {
    return this.status === 404;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/** Flattens a first useful message from any thrown value. */
export function getErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

function extractFieldErrors(details: Record<string, unknown>): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const [field, value] of Object.entries(details)) {
    if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
      result[field] = value as string[];
    }
  }
  return result;
}

export type QueryValue = string | number | boolean | null | undefined;

export function buildQuery(query?: Record<string, QueryValue>): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    if (typeof value === 'boolean') {
      params.set(key, value ? '1' : '0');
    } else {
      params.set(key, String(value));
    }
  }
  const serialized = params.toString();
  return serialized ? `?${serialized}` : '';
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, QueryValue>;
  auth?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  skipUnauthorizedHandler?: boolean;
}

const DEFAULT_TIMEOUT_MS = 20_000;

/**
 * Low-level authenticated JSON request against Laravel.
 * Parses the standard { success, message, data, meta? } and error envelopes.
 */
export async function apiRequest<T, M = Record<string, unknown>>(
  path: string,
  options: RequestOptions = {},
): Promise<ApiResult<T, M>> {
  const {
    method = 'GET',
    body,
    query,
    auth = true,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal,
    skipUnauthorizedHandler = false,
  } = options;

  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = auth ? getStoredToken() : null;
  if (token) headers.Authorization = `Bearer ${token}`;

  let requestBody: BodyInit | undefined;
  if (body instanceof FormData) {
    requestBody = body;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    requestBody = JSON.stringify(body);
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onAbort);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}${buildQuery(query)}`, {
      method,
      headers,
      body: requestBody,
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError(
        'The request timed out. Check your connection and try again.',
        0,
        'TIMEOUT',
      );
    }
    throw new ApiError(
      'Unable to reach the server. Check your connection and try again.',
      0,
      'NETWORK_ERROR',
    );
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);
  }

  const rawText = await response.text();
  let payload: any = null;
  if (rawText) {
    try {
      payload = JSON.parse(rawText);
    } catch {
      payload = null;
    }
  }

  if (!response.ok || !payload || payload.success === false) {
    const message =
      (payload && typeof payload.message === 'string' && payload.message) ||
      `Request failed with status ${response.status}.`;
    const errorBlock = payload?.error ?? {};
    const code = typeof errorBlock.code === 'string' ? errorBlock.code : `HTTP_${response.status}`;
    const details =
      errorBlock.details && typeof errorBlock.details === 'object' && !Array.isArray(errorBlock.details)
        ? (errorBlock.details as Record<string, unknown>)
        : {};

    if (response.status === 401 && auth && !skipUnauthorizedHandler) {
      clearStoredSession();
      notifyUnauthorized();
    }

    throw new ApiError(message, response.status, code, details);
  }

  return {
    data: payload.data as T,
    message: typeof payload.message === 'string' ? payload.message : 'OK',
    meta: (payload.meta ?? {}) as M,
  };
}

function filenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      // fall through
    }
  }
  const plainMatch = /filename="?([^";]+)"?/i.exec(header);
  return plainMatch?.[1]?.trim() || fallback;
}

/** Authenticated binary download (certificates, equipment documents). */
export async function apiDownload(path: string, fallbackFilename: string): Promise<{ blob: Blob; filename: string }> {
  const token = getStoredToken();
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 60_000);

  let response: Response;
  try {
    const headers: Record<string, string> = { Accept: '*/*' };
    if (token) headers.Authorization = `Bearer ${token}`;
    response = await fetch(`${API_BASE_URL}${path}`, { headers, signal: controller.signal });
  } catch {
    throw new ApiError('Download failed. The server could not be reached.', 0, 'NETWORK_ERROR');
  } finally {
    window.clearTimeout(timeout);
  }

  if (!response.ok) {
    let message = `Download failed with status ${response.status}.`;
    let code = `HTTP_${response.status}`;
    try {
      const payload = await response.json();
      if (typeof payload?.message === 'string') message = payload.message;
      if (typeof payload?.error?.code === 'string') code = payload.error.code;
    } catch {
      // Keep generic download error.
    }
    if (response.status === 401) {
      clearStoredSession();
      notifyUnauthorized();
    }
    throw new ApiError(message, response.status, code);
  }

  return {
    blob: await response.blob(),
    filename: filenameFromDisposition(response.headers.get('Content-Disposition'), fallbackFilename),
  };
}

/** Saves a downloaded blob through a temporary object URL. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
