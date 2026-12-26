import { ApiErrorShape } from './types';

const TOKEN_KEY = 'firstgear_jwt';

export function getToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) sessionStorage.setItem(TOKEN_KEY, token);
  else sessionStorage.removeItem(TOKEN_KEY);
  clearApiCache();
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

interface RequestOptions extends RequestInit {
  idempotencyKey?: string;
  timeoutMs?: number;
  noCache?: boolean;
}

const DEFAULT_TIMEOUT_MS = 20_000;
const GET_CACHE_TTL_MS = 15_000;

const inflightGets = new Map<string, Promise<unknown>>();
const getResponseCache = new Map<string, { expiresAt: number; value: unknown }>();

export function clearApiCache(): void {
  getResponseCache.clear();
  inflightGets.clear();
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const {
    idempotencyKey,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal: externalSignal,
    noCache = false,
    ...fetchOptions
  } = options;
  const method = (fetchOptions.method || 'GET').toUpperCase();
  const isCacheableGet = method === 'GET' && !noCache && !externalSignal;
  const token = getToken();
  const cacheKey = isCacheableGet ? `${token || 'anon'}::${path}` : '';

  if (method !== 'GET') {
    // Invalidate cached GET data on any mutation so views always reflect updates immediately.
    getResponseCache.clear();
  } else if (isCacheableGet) {
    const cached = getResponseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as T;
    }
    const inflight = inflightGets.get(cacheKey);
    if (inflight) {
      return inflight as Promise<T>;
    }
  }

  const exec = (async (): Promise<T> => {
    const headers = new Headers(fetchOptions.headers || {});
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey);
    if (fetchOptions.body && !(fetchOptions.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
    if (externalSignal) {
      if (externalSignal.aborted) controller.abort();
      else externalSignal.addEventListener('abort', () => controller.abort(), { once: true });
    }

    let res: Response;
    try {
      res = await fetch(`/api/v1${path}`, {
        ...fetchOptions,
        headers,
        signal: controller.signal,
      });
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw new ApiError(408, 'TIMEOUT', 'Request timed out. Please check your connection and retry.');
      }
      throw err;
    } finally {
      window.clearTimeout(timeoutId);
    }

    if (res.status === 204) {
      return undefined as T;
    }

    const text = await res.text();
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }

    if (!res.ok) {
      const err = (data || {}) as Partial<ApiErrorShape>;
      throw new ApiError(
        res.status,
        err.code || `HTTP_${res.status}`,
        err.message || `Request failed with status ${res.status}`,
      );
    }

    if (isCacheableGet) {
      getResponseCache.set(cacheKey, {
        expiresAt: Date.now() + GET_CACHE_TTL_MS,
        value: data,
      });
    } else if (method !== 'GET' && typeof window !== 'undefined') {
      // Notify any mounted live views so they refresh without a manual browser reload.
      window.dispatchEvent(
        new CustomEvent('firstgear:data-changed', { detail: { path, method } }),
      );
    }

    return data as T;
  })();

  if (isCacheableGet) {
    inflightGets.set(cacheKey, exec);
    exec.finally(() => {
      inflightGets.delete(cacheKey);
    });
  }

  return exec;
}
