export interface FxRateResult {
  rate: number;
  source: 'frankfurter' | 'er-api' | 'fallback';
  updatedAt: string;
}

const CACHE_TTL_MS = 60 * 60 * 1000;
let cachedFx: { result: FxRateResult; expiresAt: number } | null = null;

async function fetchWithTimeout(url: string, timeoutMs = 4000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function getRealtimeUsdToInrRate(fallbackRate = 85): Promise<FxRateResult> {
  const safeFallback = Number.isFinite(fallbackRate) && fallbackRate > 0 ? fallbackRate : 85;
  if (cachedFx && Date.now() < cachedFx.expiresAt) {
    return cachedFx.result;
  }

  try {
    const res = await fetchWithTimeout('https://api.frankfurter.app/latest?from=USD&to=INR');
    if (res.ok) {
      const data = (await res.json()) as { rates?: { INR?: number } };
      const rate = data.rates?.INR;
      if (typeof rate === 'number' && Number.isFinite(rate) && rate > 0) {
        const result: FxRateResult = {
          rate,
          source: 'frankfurter',
          updatedAt: new Date().toISOString(),
        };
        cachedFx = { result, expiresAt: Date.now() + CACHE_TTL_MS };
        return result;
      }
    }
  } catch {
    // Fall through to secondary provider
  }

  try {
    const res = await fetchWithTimeout('https://open.er-api.com/v6/latest/USD');
    if (res.ok) {
      const data = (await res.json()) as { rates?: { INR?: number } };
      const rate = data.rates?.INR;
      if (typeof rate === 'number' && Number.isFinite(rate) && rate > 0) {
        const result: FxRateResult = {
          rate,
          source: 'er-api',
          updatedAt: new Date().toISOString(),
        };
        cachedFx = { result, expiresAt: Date.now() + CACHE_TTL_MS };
        return result;
      }
    }
  } catch {
    // Fall through to env/static fallback
  }

  return {
    rate: safeFallback,
    source: 'fallback',
    updatedAt: new Date().toISOString(),
  };
}
