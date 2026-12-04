import { readSecret, type Env } from '../types';

async function getPayPalConfig(env: Env) {
  const [clientId, clientSecret, mode] = await Promise.all([
    readSecret(env.PAYPAL_CLIENT_ID),
    readSecret(env.PAYPAL_CLIENT_SECRET),
    readSecret(env.PAYPAL_ENV),
  ]);
  if (!clientId || !clientSecret) {
    throw new Error('PayPal is not configured in Cloudflare Secrets Store.');
  }
  const baseUrl =
    mode === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
  return { clientId, clientSecret, baseUrl };
}

async function getAccessToken(env: Env): Promise<{ token: string; baseUrl: string }> {
  const { clientId, clientSecret, baseUrl } = await getPayPalConfig(env);
  const res = await fetch(`${baseUrl}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new Error('PayPal authentication failed.');
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) throw new Error('Missing PayPal access token.');
  return { token: data.access_token, baseUrl };
}

export async function createPayPalOrder(params: {
  env: Env;
  origin: string;
  appId: string;
  tenantId: string;
  planCode: string;
  planName: string;
  amountUsd: number;
  durationDays: number;
  redirectUrl?: string;
}): Promise<{ orderId: string; approveUrl: string }> {
  const { token, baseUrl } = await getAccessToken(params.env);
  const returnParams = new URLSearchParams({
    appId: params.appId,
    tenantId: params.tenantId,
    planCode: params.planCode,
    days: String(params.durationDays),
  });
  if (params.redirectUrl) returnParams.set('redirect', params.redirectUrl);

  const res = await fetch(`${baseUrl}/v2/checkout/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [
        {
          custom_id: `${params.appId}:${params.tenantId}:${params.planCode}`,
          description: `${params.planName} (${params.durationDays} days)`,
          amount: {
            currency_code: 'USD',
            value: Math.max(1, params.amountUsd).toFixed(2),
          },
        },
      ],
      application_context: {
        return_url: `${params.origin}/api/checkout/paypal/return?${returnParams.toString()}`,
        cancel_url: `${params.origin}/api/checkout/paypal/cancel`,
      },
    }),
  });
  if (!res.ok) throw new Error('Failed to create PayPal order.');
  const json = (await res.json()) as {
    id?: string;
    links?: Array<{ rel?: string; href?: string }>;
  };
  const approveUrl = json.links?.find((l) => l.rel === 'approve')?.href;
  if (!json.id || !approveUrl) throw new Error('Missing PayPal approval URL.');
  return { orderId: json.id, approveUrl };
}

export async function capturePayPalOrder(
  env: Env,
  orderId: string,
): Promise<{ captured: boolean; status: string; orderId: string }> {
  const { token, baseUrl } = await getAccessToken(env);
  const res = await fetch(
    `${baseUrl}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    },
  );
  if (!res.ok) throw new Error('Failed to capture PayPal order.');
  const json = (await res.json()) as { id?: string; status?: string };
  return {
    captured: json.status === 'COMPLETED',
    status: json.status || 'UNKNOWN',
    orderId: json.id || orderId,
  };
}
