export interface PayPlan {
  id: string;
  app_id: string;
  plan_code: string;
  name: string;
  price_usd: number;
  duration_days: number;
}

export interface PaySubscription {
  id: string;
  app_id: string;
  tenant_id: string;
  plan_code: string;
  status: 'active' | 'suspended' | 'expired';
  starts_at: string;
  ends_at: string | null;
}

export class PayServiceClient {
  constructor(private readonly baseUrl: string) {}

  private async json<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseUrl.replace(/\/$/, '')}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  listPlans(appId: string) {
    return this.json<{ plans: PayPlan[] }>(`/api/plans?appId=${encodeURIComponent(appId)}`);
  }

  getSubscription(appId: string, tenantId: string) {
    return this.json<{ subscription: PaySubscription | null; payments: unknown[] }>(
      `/api/subscriptions/${encodeURIComponent(appId)}/${encodeURIComponent(tenantId)}`,
    );
  }

  createPayPalCheckout(payload: {
    appId: string;
    tenantId: string;
    planCode: string;
    amountUsd?: number;
    durationDays?: number;
    redirectUrl?: string;
  }) {
    return this.json<{ orderId: string; approveUrl: string; amountUsd: number; durationDays: number }>(
      '/api/checkout/paypal/create',
      { method: 'POST', body: JSON.stringify(payload) },
    );
  }

  createUpiIntent(payload: {
    appId: string;
    tenantId: string;
    planCode: string;
    amountUsd?: number;
    durationDays?: number;
  }) {
    return this.json<{
      configured: boolean;
      referenceId: string;
      upiId: string;
      upiName: string;
      amountUsd: number;
      amountInr: number;
      upiUri: string;
    }>('/api/checkout/upi/intent', { method: 'POST', body: JSON.stringify(payload) });
  }

  submitUpiUtr(referenceId: string, utrNumber: string) {
    return this.json<{ ok: boolean; message: string }>('/api/checkout/upi/submit-utr', {
      method: 'POST',
      body: JSON.stringify({ referenceId, utrNumber }),
    });
  }
}
