export const API_BASE =
  (import.meta.env.VITE_PAY_API_URL as string | undefined) ||
  (typeof window !== 'undefined' && window.location.hostname === 'billing.byfaraaz.com'
    ? ''
    : 'https://pay-api.codefaraaz.workers.dev');

export interface OverviewResponse {
  kpis: {
    totalRevenueUsd: number;
    completedPayments: number;
    pendingApprovals: number;
    activeSubscriptions: number;
    inactiveSubscriptions: number;
    expiringSoon: number;
  };
  revenueByApp: Array<{ app_id: string; total_usd: number; payments_count: number }>;
  monthlyRevenue: Array<{ month: string; total_usd: number; count: number }>;
  apps: Array<{ id: string; name: string; webhook_url: string | null; created_at: string }>;
}

export interface SubscriptionRow {
  id: string;
  app_id: string;
  tenant_id: string;
  plan_code: string;
  status: 'active' | 'suspended' | 'expired';
  starts_at: string;
  ends_at: string | null;
  updated_at: string;
}

export interface PaymentRow {
  id: string;
  app_id: string;
  tenant_id: string;
  plan_code: string;
  provider: string;
  status: string;
  amount_usd: number;
  amount_inr: number;
  reference_id: string;
  external_ref: string | null;
  invoice_number: string | null;
  notes: string | null;
  period_days: number;
  created_at: string;
}

export interface PlanRow {
  id: string;
  app_id: string;
  plan_code: string;
  name: string;
  price_usd: number;
  price_inr: number | null;
  effective_price_inr?: number;
  duration_days: number;
  description?: string | null;
  features_json?: string | null;
  features?: string[];
  is_active: number;
}

export interface WebhookDeliveryRow {
  id: string;
  app_id: string;
  event: string;
  status_code: number | null;
  success: number;
  attempts: number;
  last_error: string | null;
  created_at: string;
}

async function req<T>(
  path: string,
  adminToken?: string,
  init?: RequestInit,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(adminToken && adminToken !== 'cookie' ? { Authorization: `Bearer ${adminToken}` } : {}),
  };
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const billingApi = {
  login: (email: string, password: string) =>
    req<{ ok: boolean; email: string; expiresAt: string }>('/api/admin/login', undefined, {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  getSession: () => req<{ authenticated: boolean; email: string }>('/api/admin/session'),
  logout: () => req<{ ok: boolean }>('/api/admin/logout', undefined, { method: 'POST' }),
  getOverview: (key: string) => req<OverviewResponse>('/api/admin/overview', key),
  listSubscriptions: (key: string, appId = '', status = '') => {
    const q = new URLSearchParams();
    if (appId) q.set('appId', appId);
    if (status) q.set('status', status);
    const qs = q.toString();
    return req<{ subscriptions: SubscriptionRow[] }>(
      `/api/admin/subscriptions${qs ? `?${qs}` : ''}`,
      key,
    );
  },
  renewSubscription: (
    key: string,
    payload: {
      appId: string;
      tenantId: string;
      planCode: string;
      durationDays?: number;
      amountUsd?: number;
      notes?: string;
      status?: 'active' | 'suspended';
    },
  ) =>
    req<{ ok: boolean; subscription: SubscriptionRow }>('/api/admin/subscriptions/renew', key, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listPayments: (key: string, status = '') =>
    req<{ payments: PaymentRow[] }>(
      `/api/admin/payments${status ? `?status=${encodeURIComponent(status)}` : ''}`,
      key,
    ),
  verifyPayment: (key: string, id: string, approved: boolean, notes?: string) =>
    req<{ ok: boolean }>(`/api/admin/payments/${id}/verify`, key, {
      method: 'POST',
      body: JSON.stringify({ approved, notes }),
    }),
  listWebhooks: (key: string) =>
    req<{ deliveries: WebhookDeliveryRow[] }>('/api/admin/webhooks', key),
  retryWebhook: (key: string, id: string) =>
    req<{ ok: boolean; error?: string }>(`/api/admin/webhooks/${id}/retry`, key, {
      method: 'POST',
    }),
  saveApp: (
    key: string,
    payload: { id: string; name: string; webhookUrl?: string; webhookSecret?: string },
  ) =>
    req<{ ok: boolean }>('/api/admin/apps', key, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listAdminPlans: (key: string, appId = '') => {
    const q = appId ? `?appId=${encodeURIComponent(appId)}` : '';
    return req<{ plans: PlanRow[] }>(`/api/admin/plans${q}`, key);
  },
  savePlan: (
    key: string,
    payload: {
      appId: string;
      planCode: string;
      name: string;
      priceUsd: number;
      priceInr?: number | null;
      durationDays: number;
      description?: string | null;
      features?: string[];
      isActive?: boolean;
    },
  ) =>
    req<{ ok: boolean }>('/api/admin/plans', key, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updatePlan: (
    key: string,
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
  ) =>
    req<{ ok: boolean }>(`/api/admin/plans/${encodeURIComponent(planId)}`, key, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getFxRate: () => req<{ rate: number; source: string; updatedAt: string }>('/api/fx/usd-inr'),
  runCron: (key: string) =>
    req<{ ok: boolean; summary: { expiredCount: number; remindedCount: number } }>(
      '/api/admin/cron/run',
      key,
      { method: 'POST' },
    ),
  listPublicPlans: (appId: string) =>
    req<{ plans: PlanRow[]; usdToInrRate?: number }>(`/api/plans?appId=${encodeURIComponent(appId)}`),
  createPayPalCheckout: (payload: {
    appId: string;
    tenantId: string;
    planCode: string;
    redirectUrl?: string;
  }) =>
    req<{ orderId: string; approveUrl: string }>('/api/checkout/paypal/create', undefined, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  createUpiIntent: (payload: { appId: string; tenantId: string; planCode: string }) =>
    req<{
      configured: boolean;
      referenceId: string;
      upiId: string;
      upiName: string;
      amountUsd: number;
      amountInr: number;
      upiUri: string;
    }>('/api/checkout/upi/intent', undefined, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  submitUpiUtr: (referenceId: string, utrNumber: string) =>
    req<{ ok: boolean; message: string }>('/api/checkout/upi/submit-utr', undefined, {
      method: 'POST',
      body: JSON.stringify({ referenceId, utrNumber }),
    }),
};
