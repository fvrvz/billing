interface JwkKey {
  kid: string;
  kty: string;
  n?: string;
  e?: string;
  alg?: string;
}

interface JwksCacheEntry {
  keys: JwkKey[];
  fetchedAt: number;
}

const jwksCache = new Map<string, JwksCacheEntry>();
const JWKS_TTL_MS = 10 * 60 * 1000;

function fromBase64Url(input: string): Uint8Array<ArrayBuffer> | null {
  try {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function fetchAccessJwks(teamDomain: string): Promise<JwkKey[]> {
  const normalized = teamDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const cached = jwksCache.get(normalized);
  if (cached && Date.now() - cached.fetchedAt < JWKS_TTL_MS) {
    return cached.keys;
  }
  const res = await fetch(`https://${normalized}/cdn-cgi/access/certs`);
  if (!res.ok) return [];
  const data = (await res.json()) as { keys?: JwkKey[] };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  jwksCache.set(normalized, { keys, fetchedAt: Date.now() });
  return keys;
}

export async function verifyCloudflareAccessJwt(
  jwt: string | undefined,
  teamDomain: string | undefined,
  expectedAud: string | undefined,
): Promise<{ email?: string } | null> {
  if (!teamDomain || !expectedAud) {
    // Cloudflare Access not configured in this environment
    return {};
  }
  if (!jwt) return null;

  const parts = jwt.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;

  const headerBytes = fromBase64Url(headerB64);
  const payloadBytes = fromBase64Url(payloadB64);
  const sigBytes = fromBase64Url(sigB64);
  if (!headerBytes || !payloadBytes || !sigBytes) return null;

  let header: { kid?: string; alg?: string };
  let payload: { aud?: string[] | string; exp?: number; email?: string };
  try {
    header = JSON.parse(new TextDecoder().decode(headerBytes)) as { kid?: string; alg?: string };
    payload = JSON.parse(new TextDecoder().decode(payloadBytes)) as {
      aud?: string[] | string;
      exp?: number;
      email?: string;
    };
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || !header.kid) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= Math.floor(Date.now() / 1000)) return null;

  const audList = Array.isArray(payload.aud) ? payload.aud : payload.aud ? [payload.aud] : [];
  if (!audList.includes(expectedAud)) return null;

  const keys = await fetchAccessJwks(teamDomain);
  const jwk = keys.find((k) => k.kid === header.kid && k.kty === 'RSA');
  if (!jwk) return null;

  try {
    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk as JsonWebKey,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const verified = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      cryptoKey,
      sigBytes,
      new TextEncoder().encode(`${headerB64}.${payloadB64}`),
    );
    return verified ? { email: payload.email } : null;
  } catch {
    return null;
  }
}
