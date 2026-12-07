import type {
  AdminRenewPayload,
  BillingSecretBinding,
  LivePlansResponse,
  PayPayment,
  PayPlan,
  PaySubscription,
  PayPalCheckoutPayload,
  PayPalCheckoutResponse,
  UpiIntentPayload,
  UpiIntentResponse,
} from './types.js';

export async function readBillingSecret(
  val: string | BillingSecretBinding | undefined,
): Promise<string | undefined> {
  if (!val) return undefined;
  if (typeof val === 'string') return val;
  return await val.get();
}

export interface BillingClientOptions {
  baseUrl?: string;
  hostedCheckoutBaseUrl?: string;
  adminKey?: string;
}

export class BillingClient {
  private readonly baseUrl: string;
  private readonly hostedCheckoutBaseUrl: string;
  private readonly adminKey?: string;

  constructor(optionsOrUrl: string | BillingClientOptions = {}) {
    if (typeof optionsOrUrl === 'string') {
      this.baseUrl = optionsOrUrl.replace(/\/$/, '');
      this.hostedCheckoutBaseUrl = 'https://billing.byfaraaz.com';
    } else {
      this.baseUrl = (optionsOrUrl.baseUrl ?? 'https://pay-api.codefaraaz.workers.dev').replace(
        /\/$/,
        '',
      );
      this.hostedCheckoutBaseUrl = (
        optionsOrUrl.hostedCheckoutBaseUrl ?? 'https://billing.byfaraaz.com'
      ).replace(/\/$/, '');
      this.adminKey = optionsOrUrl.adminKey;
    }
  }

  private async json<T>(path: string, init?: RequestInit, requireAdmin = false): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init?.headers as Record<string, string> | undefined),
    };
    if (requireAdmin) {
      if (!this.adminKey) throw new Error('BillingClient adminKey is required for admin calls');
      headers['X-Admin-Key'] = this.adminKey;
    }
    const res = await fetch(`${this.baseUrl}${path}`, { ...init, headers });
    const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  getHostedCheckoutUrl(appId: string, tenantId: string): string {
    return `${this.hostedCheckoutBaseUrl}/pay/${encodeURIComponent(appId)}/${encodeURIComponent(tenantId)}`;
  }

  listPlans(appId: string): Promise<LivePlansResponse> {
    return this.json<LivePlansResponse>(`/api/plans?appId=${encodeURIComponent(appId)}`);
  }

  getFxRate(): Promise<{ rate: number; source: string; updatedAt: string }> {
    return this.json<{ rate: number; source: string; updatedAt: string }>('/api/fx/usd-inr');
  }

  getSubscription(
    appId: string,
    tenantId: string,
  ): Promise<{ subscription: PaySubscription | null; payments: PayPayment[] }> {
    return this.json<{ subscription: PaySubscription | null; payments: PayPayment[] }>(
      `/api/subscriptions/${encodeURIComponent(appId)}/${encodeURIComponent(tenantId)}`,
    );
  }

  createPayPalCheckout(payload: PayPalCheckoutPayload): Promise<PayPalCheckoutResponse> {
    return this.json<PayPalCheckoutResponse>('/api/checkout/paypal/create', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  capturePayPalOrder(orderId: string): Promise<{ ok: boolean; status: string; invoiceNumber?: string }> {
    return this.json<{ ok: boolean; status: string; invoiceNumber?: string }>(
      '/api/checkout/paypal/capture',
      { method: 'POST', body: JSON.stringify({ orderId }) },
    );
  }

  createUpiIntent(payload: UpiIntentPayload): Promise<UpiIntentResponse> {
    return this.json<UpiIntentResponse>('/api/checkout/upi/intent', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  submitUpiUtr(
    referenceId: string,
    utrNumber: string,
  ): Promise<{ ok: boolean; message: string; invoiceNumber?: string }> {
    return this.json<{ ok: boolean; message: string; invoiceNumber?: string }>(
      '/api/checkout/upi/submit-utr',
      { method: 'POST', body: JSON.stringify({ referenceId, utrNumber }) },
    );
  }

  adminUpdatePlan(
    planId: string,
    payload: {
      name?: string;
      priceUsd?: number;
      priceInr?: number | null;
      durationDays?: number;
      description?: string | null;
      features?: string[];
      isActive?: boolean;
    },
  ): Promise<{ ok: boolean }> {
    return this.json<{ ok: boolean }>(
      `/api/admin/plans/${encodeURIComponent(planId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      true,
    );
  }

  adminRenewSubscription(payload: AdminRenewPayload): Promise<{ ok: boolean; endsAt: string | null }> {
    return this.json<{ ok: boolean; endsAt: string | null }>(
      '/api/admin/subscriptions/renew',
      { method: 'POST', body: JSON.stringify(payload) },
      true,
    );
  }

  adminVerifyPayment(
    paymentId: string,
    approved: boolean,
    notes?: string,
  ): Promise<{ ok: boolean }> {
    return this.json<{ ok: boolean }>(
      `/api/admin/payments/${encodeURIComponent(paymentId)}/verify`,
      { method: 'POST', body: JSON.stringify({ approved, notes }) },
      true,
    );
  }
}

export { BillingClient as PayServiceClient };
