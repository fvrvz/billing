export type SubscriptionStatus = 'active' | 'suspended' | 'expired';

export type PaymentStatus =
  | 'created'
  | 'pending_verification'
  | 'completed'
  | 'rejected'
  | 'failed';

export type BillingWebhookEventType =
  | 'payment.completed'
  | 'payment.rejected'
  | 'subscription.renewed'
  | 'subscription.updated'
  | 'subscription.expired'
  | 'subscription.expiring_soon'
  | 'plan.updated';

export interface PayPlan {
  id: string;
  app_id: string;
  plan_code: string;
  name: string;
  price_usd: number;
  price_inr: number | null;
  effective_price_inr?: number;
  pricing_mode?: 'fixed_inr' | 'realtime_fx';
  duration_days: number;
  description?: string | null;
  features?: string[];
  is_active?: number;
}

export interface PaySubscription {
  id: string;
  app_id: string;
  tenant_id: string;
  plan_code: string;
  status: SubscriptionStatus;
  starts_at: string;
  ends_at: string | null;
  current_period_end?: string | null;
}

export interface PayPayment {
  id: string;
  app_id: string;
  tenant_id: string;
  plan_code: string;
  provider: string;
  status: PaymentStatus;
  amount_usd: number;
  amount_inr: number | null;
  invoice_number: string | null;
  utr_number: string | null;
  created_at: string;
}

export interface PayPalCheckoutPayload {
  appId: string;
  tenantId: string;
  planCode: string;
  amountUsd?: number;
  durationDays?: number;
  redirectUrl?: string;
}

export interface PayPalCheckoutResponse {
  orderId: string;
  approveUrl: string;
  amountUsd: number;
  durationDays: number;
}

export interface UpiIntentPayload {
  appId: string;
  tenantId: string;
  planCode: string;
  amountUsd?: number;
  durationDays?: number;
}

export interface UpiIntentResponse {
  configured: boolean;
  referenceId: string;
  upiId: string;
  upiName: string;
  amountUsd: number;
  amountInr: number;
  upiUri: string;
}

export interface AdminRenewPayload {
  appId: string;
  tenantId: string;
  planCode: string;
  durationDays?: number;
  amountUsd?: number;
  notes?: string;
  status?: SubscriptionStatus;
}

export interface BillingSecretBinding {
  get(): Promise<string>;
}

export interface LivePlansResponse {
  plans: PayPlan[];
  usdToInrRate: number;
  fxSource: string;
}

export interface BillingWebhookEvent {
  event: BillingWebhookEventType;
  appId: string;
  tenantId: string;
  planCode?: string;
  status?: SubscriptionStatus;
  endsAt?: string | null;
  paymentId?: string;
  invoiceNumber?: string | null;
  timestamp: string;
}
