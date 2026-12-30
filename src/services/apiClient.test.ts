import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL } from '../config';
import { readBlobText } from '../test/helpers';
import {
  ApiError,
  apiDownload,
  apiRequest,
  buildQuery,
  getErrorMessage,
  isApiError,
} from './apiClient';
import {
  AUTH_UNAUTHORIZED_EVENT,
  clearStoredSession,
  getStoredToken,
  getStoredUser,
  setStoredSession,
} from './session';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

async function captureError(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    return error as ApiError;
  }
  throw new Error('Expected the promise to reject with an ApiError.');
}

describe('buildQuery', () => {
  it('returns an empty string when there is nothing to serialize', () => {
    expect(buildQuery()).toBe('');
    expect(buildQuery({})).toBe('');
    expect(buildQuery({ search: '', status: null, page: undefined })).toBe('');
  });

  it('serializes values, skips empty ones and encodes booleans as 1/0', () => {
    const query = buildQuery({
      page: 2,
      per_page: 25,
      search: 'infusion pump & filter',
      status: 'UNDER_REVIEW',
      organization_id: 4,
      overdue: true,
      due_soon: false,
      empty: '',
      missing: undefined,
      cleared: null,
    });

    expect(query).toBe(
      '?page=2&per_page=25&search=infusion+pump+%26+filter&status=UNDER_REVIEW&organization_id=4&overdue=1&due_soon=0',
    );
    const params = new URLSearchParams(query.slice(1));
    expect(params.get('overdue')).toBe('1');
    expect(params.get('due_soon')).toBe('0');
    expect(params.has('empty')).toBe(false);
    expect(params.has('missing')).toBe(false);
    expect(params.has('cleared')).toBe(false);
  });
});

describe('apiRequest', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    expect(API_BASE_URL).toBe('http://api.test/api/v1');
    vi.stubGlobal('fetch', fetchMock);
    clearStoredSession();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    clearStoredSession();
  });

  it('sends the bearer token, encodes the query and parses the JSON envelope', async () => {
    setStoredSession('live-token-abc', { id: 7, name: 'Dr. Nadia Fahmy' });
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        success: true,
        message: 'Requests retrieved.',
        data: { items: [{ id: 1 }] },
        meta: { total: 1 },
      }),
    );

    const result = await apiRequest<{ items: Array<{ id: number }> }, { total: number }>('/requests', {
      query: { page: 2, status: 'NEW', live: true, blank: '' },
    });

    expect(result).toEqual({
      data: { items: [{ id: 1 }] },
      message: 'Requests retrieved.',
      meta: { total: 1 },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${API_BASE_URL}/requests?page=2&status=NEW&live=1`);
    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const headers = init.headers as Record<string, string>;
    expect(headers.Accept).toBe('application/json');
    expect(headers.Authorization).toBe('Bearer live-token-abc');
    expect(headers['Content-Type']).toBeUndefined();
  });

  it('falls back to an empty meta object and an OK message when the envelope omits them', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ success: true, data: [1, 2, 3] }));

    const result = await apiRequest<number[]>('/equipment/categories', { auth: false });

    expect(result).toEqual({ data: [1, 2, 3], message: 'OK', meta: {} });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBeUndefined();
  });

  it('serializes JSON bodies for write requests', async () => {
    setStoredSession('token-write', { id: 2 });
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ success: true, message: 'Created.', data: { id: 12 } }, 201),
    );

    await apiRequest('/requests', {
      method: 'POST',
      body: { branch_id: 1, equipment_ids: [4, 5], priority: 'HIGH' },
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${API_BASE_URL}/requests`);
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ branch_id: 1, equipment_ids: [4, 5], priority: 'HIGH' }));
    const headers = init.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers.Authorization).toBe('Bearer token-write');
  });

  it('sends FormData without overriding the multipart content type', async () => {
    setStoredSession('token-upload', { id: 2 });
    const form = new FormData();
    form.append('title', 'Service manual');
    form.append('file', new File(['hello'], 'manual.pdf', { type: 'application/pdf' }));
    fetchMock.mockResolvedValueOnce(jsonResponse({ success: true, message: 'Uploaded.', data: { id: 1 } }, 201));

    await apiRequest('/equipment/1/documents', { method: 'POST', body: form });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.body).toBe(form);
    const headers = init.headers as Record<string, string>;
    expect(headers['Content-Type']).toBeUndefined();
    expect(headers.Accept).toBe('application/json');
  });

  it('maps a Laravel error envelope to ApiError with field errors', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          success: false,
          message: 'The given data was invalid.',
          error: {
            code: 'VALIDATION_ERROR',
            details: {
              email: ['The email field is required.'],
              password: ['The password field is required.', 'Too short.'],
              nested: { not: 'a field error' },
              mixed: ['ok', 5],
            },
          },
        },
        422,
      ),
    );

    const error = await captureError(apiRequest('/auth/login', { method: 'POST', body: {}, auth: false }));

    expect(isApiError(error)).toBe(true);
    expect(error.status).toBe(422);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message).toBe('The given data was invalid.');
    expect(error.details).toMatchObject({ nested: { not: 'a field error' } });
    expect(error.fieldErrors).toEqual({
      email: ['The email field is required.'],
      password: ['The password field is required.', 'Too short.'],
    });
    expect(error.isUnauthorized).toBe(false);
    expect(error.isForbidden).toBe(false);
    expect(error.isNotFound).toBe(false);
    expect(getErrorMessage(error)).toBe('The given data was invalid.');
  });

  it('allows fieldErrors entries keyed by dotted paths from the API', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          success: false,
          message: 'The given data was invalid.',
          error: {
            code: 'VALIDATION_ERROR',
            details: { 'measurements.0.parameter_name': ['The parameter name is required.'] },
          },
        },
        422,
      ),
    );

    const error = await captureError(apiRequest('/reports', { method: 'POST', body: {} }));
    expect(error.fieldErrors['measurements.0.parameter_name']).toEqual(['The parameter name is required.']);
  });

  it('handles non-JSON error bodies and missing error blocks', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>Bad Gateway</html>', { status: 502 }));

    const error = await captureError(apiRequest('/dashboard/admin'));

    expect(error.status).toBe(502);
    expect(error.code).toBe('HTTP_502');
    expect(error.message).toBe('Request failed with status 502.');
    expect(error.details).toEqual({});
    expect(error.fieldErrors).toEqual({});
  });

  it('treats a 200 response with success: false as an error', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ success: false, message: 'Workflow blocked.' }, 200));

    const error = await captureError(apiRequest('/reports/3/submit', { method: 'POST' }));

    expect(error.status).toBe(200);
    expect(error.code).toBe('HTTP_200');
    expect(error.message).toBe('Workflow blocked.');
  });

  it('clears the stored session and notifies listeners on a 401', async () => {
    setStoredSession('expired-token', { id: 9, name: 'Former User' });
    const listener = vi.fn();
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, listener);
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        { success: false, message: 'Unauthenticated.', error: { code: 'UNAUTHENTICATED', details: {} } },
        401,
      ),
    );

    try {
      const error = await captureError(apiRequest('/auth/me'));

      expect(error.status).toBe(401);
      expect(error.code).toBe('UNAUTHENTICATED');
      expect(error.isUnauthorized).toBe(true);
      expect(getStoredToken()).toBeNull();
      expect(getStoredUser()).toBeNull();
      expect(listener).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, listener);
    }
  });

  it('leaves the session intact on a 401 when the unauthorized handler is skipped', async () => {
    setStoredSession('still-here', { id: 3 });
    const listener = vi.fn();
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, listener);
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        { success: false, message: 'Unauthenticated.', error: { code: 'UNAUTHENTICATED', details: {} } },
        401,
      ),
    );

    try {
      const error = await captureError(apiRequest('/auth/me', { skipUnauthorizedHandler: true }));
      expect(error.status).toBe(401);
      expect(getStoredToken()).toBe('still-here');
      expect(listener).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, listener);
    }
  });

  it('does not clear another session when an unauthenticated request (login) returns 401', async () => {
    const listener = vi.fn();
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, listener);
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          success: false,
          message: 'The provided email or password is incorrect.',
          error: { code: 'INVALID_CREDENTIALS', details: {} },
        },
        401,
      ),
    );

    try {
      const error = await captureError(
        apiRequest('/auth/login', { method: 'POST', body: { email: 'a@b.test', password: 'nope' }, auth: false }),
      );

      expect(error.status).toBe(401);
      expect(error.code).toBe('INVALID_CREDENTIALS');
      expect(error.message).toBe('The provided email or password is incorrect.');
      expect(listener).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, listener);
    }
  });

  it('reports network failures as NETWORK_ERROR without discarding the session', async () => {
    setStoredSession('keep-me', { id: 3 });
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    const error = await captureError(apiRequest('/equipment'));

    expect(error.status).toBe(0);
    expect(error.code).toBe('NETWORK_ERROR');
    expect(error.message).toBe('Unable to reach the server. Check your connection and try again.');
    expect(getStoredToken()).toBe('keep-me');
  });

  it('reports an aborted/timed out request as TIMEOUT', async () => {
    fetchMock.mockImplementationOnce((_url: unknown, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        const abort = () => reject(new DOMException('The operation was aborted.', 'AbortError'));
        if (signal?.aborted) abort();
        else signal?.addEventListener('abort', abort, { once: true });
      });
    });

    const controller = new AbortController();
    controller.abort();

    const error = await captureError(apiRequest('/requests', { signal: controller.signal }));

    expect(error.status).toBe(0);
    expect(error.code).toBe('TIMEOUT');
    expect(error.message).toBe('The request timed out. Check your connection and try again.');
  });
});

describe('apiDownload', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    clearStoredSession();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    clearStoredSession();
  });

  it('downloads an authenticated binary file and prefers the RFC 5987 filename', async () => {
    setStoredSession('token-cert', { id: 7 });
    fetchMock.mockResolvedValueOnce(
      new Response('PDF-CONTENT', {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="fallback.pdf"; filename*=UTF-8''Calibration%20certificate%20%E2%9C%93.pdf`,
        },
      }),
    );

    const result = await apiDownload('/certificates/5/download', 'fallback.pdf');

    expect(result.filename).toBe('Calibration certificate ✓.pdf');
    expect(result.blob).toBeInstanceOf(Blob);
    expect(await readBlobText(result.blob)).toBe('PDF-CONTENT');

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${API_BASE_URL}/certificates/5/download`);
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer token-cert');
    expect(headers.Accept).toBe('*/*');
  });

  it('uses a plain filename parameter and otherwise falls back to the provided name', async () => {
    setStoredSession('token-cert', { id: 7 });
    fetchMock.mockResolvedValueOnce(
      new Response('data', { status: 200, headers: { 'Content-Disposition': 'attachment; filename="manual-2026.pdf"' } }),
    );
    fetchMock.mockResolvedValueOnce(new Response('data', { status: 200 }));

    const withPlain = await apiDownload('/equipment/documents/1/download', 'document.pdf');
    expect(withPlain.filename).toBe('manual-2026.pdf');

    const withoutHeader = await apiDownload('/equipment/documents/2/download', 'document.pdf');
    expect(withoutHeader.filename).toBe('document.pdf');
  });

  it('maps download errors to ApiError using the JSON error envelope', async () => {
    setStoredSession('token-cert', { id: 8 });
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        { success: false, message: 'This action is unauthorized.', error: { code: 'FORBIDDEN', details: {} } },
        403,
      ),
    );

    const error = await captureError(apiDownload('/equipment/documents/9/download', 'document.pdf'));

    expect(error.status).toBe(403);
    expect(error.code).toBe('FORBIDDEN');
    expect(error.message).toBe('This action is unauthorized.');
    expect(error.isForbidden).toBe(true);
    // Only a 401 ends the session.
    expect(getStoredToken()).toBe('token-cert');
  });

  it('clears the session when a download returns 401', async () => {
    setStoredSession('expired-download-token', { id: 8 });
    const listener = vi.fn();
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, listener);
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        { success: false, message: 'Unauthenticated.', error: { code: 'UNAUTHENTICATED', details: {} } },
        401,
      ),
    );

    try {
      const error = await captureError(apiDownload('/certificates/1/download', 'certificate.pdf'));
      expect(error.status).toBe(401);
      expect(error.code).toBe('UNAUTHENTICATED');
      expect(getStoredToken()).toBeNull();
      expect(listener).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, listener);
    }
  });

  it('keeps a generic error when an error response has no JSON body', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>Server error</html>', { status: 500 }));

    const error = await captureError(apiDownload('/certificates/1/download', 'certificate.pdf'));

    expect(error.status).toBe(500);
    expect(error.code).toBe('HTTP_500');
    expect(error.message).toBe('Download failed with status 500.');
  });

  it('reports network failures during download as NETWORK_ERROR', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    const error = await captureError(apiDownload('/certificates/1/download', 'certificate.pdf'));

    expect(error.status).toBe(0);
    expect(error.code).toBe('NETWORK_ERROR');
    expect(error.message).toBe('Download failed. The server could not be reached.');
  });
});

describe('getErrorMessage and isApiError', () => {
  it('flattens ApiError, Error and unknown values', () => {
    expect(getErrorMessage(new ApiError('Specific API message', 409, 'CONFLICT'))).toBe('Specific API message');
    expect(getErrorMessage(new Error('Plain failure'))).toBe('Plain failure');
    expect(getErrorMessage('unexpected')).toBe('Something went wrong. Please try again.');
    expect(getErrorMessage(null, 'Fallback text')).toBe('Fallback text');
    expect(isApiError(new ApiError('x'))).toBe(true);
    expect(isApiError(new Error('x'))).toBe(false);
  });
});
