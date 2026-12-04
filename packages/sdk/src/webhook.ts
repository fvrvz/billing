function toHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Verifies the `X-Billing-Signature` (`sha256=<hex>`) HMAC-SHA256 webhook signature
 * using Web Crypto API (compatible with Cloudflare Workers, Node 20+, Deno, and Bun).
 */
export async function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret: string,
): Promise<boolean> {
  if (!signatureHeader || !secret) return false;
  const normalized = signatureHeader.startsWith('sha256=')
    ? signatureHeader.slice('sha256='.length).trim().toLowerCase()
    : signatureHeader.trim().toLowerCase();
  if (!normalized) return false;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(rawBody));
  const expected = toHex(sig);
  return timingSafeEqualHex(normalized, expected);
}
