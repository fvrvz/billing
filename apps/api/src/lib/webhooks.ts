import { eq, sql } from 'drizzle-orm';
import { apps, getDb, webhookDeliveries } from '../db';

async function signPayload(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function dispatchAppWebhook(
  d1: D1Database,
  appId: string,
  payload: Record<string, unknown>,
  existingDeliveryId?: string,
): Promise<void> {
  const db = getDb(d1);
  const app = await db
    .select({ webhookUrl: apps.webhookUrl, webhookSecret: apps.webhookSecret })
    .from(apps)
    .where(eq(apps.id, appId))
    .get();

  const event = String(payload.event || 'billing.event');
  const body = JSON.stringify({ ...payload, timestamp: new Date().toISOString() });

  if (!app?.webhookUrl) {
    return;
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (app.webhookSecret) {
    const signature = await signPayload(app.webhookSecret, body);
    headers['X-Billing-Signature'] = `sha256=${signature}`;
    headers['X-Pay-Signature'] = signature;
  }

  let statusCode: number | null = null;
  let success = 0;
  let lastError: string | null = null;

  try {
    const res = await fetch(app.webhookUrl, { method: 'POST', headers, body });
    statusCode = res.status;
    success = res.ok ? 1 : 0;
    if (!res.ok) {
      lastError = `HTTP ${res.status}`;
    }
  } catch (err) {
    lastError = err instanceof Error ? err.message : 'Network error';
  }

  if (existingDeliveryId) {
    await db
      .update(webhookDeliveries)
      .set({
        statusCode,
        success,
        attempts: sql`${webhookDeliveries.attempts} + 1`,
        lastError,
      })
      .where(eq(webhookDeliveries.id, existingDeliveryId));
  } else {
    await db.insert(webhookDeliveries).values({
      id: crypto.randomUUID(),
      appId,
      event,
      payload: body,
      statusCode,
      success,
      attempts: 1,
      lastError,
    });
  }
}

export async function retryWebhookDelivery(
  d1: D1Database,
  deliveryId: string,
): Promise<{ ok: boolean; error?: string }> {
  const db = getDb(d1);
  const row = await db
    .select({
      id: webhookDeliveries.id,
      appId: webhookDeliveries.appId,
      payload: webhookDeliveries.payload,
    })
    .from(webhookDeliveries)
    .where(eq(webhookDeliveries.id, deliveryId))
    .get();

  if (!row) return { ok: false, error: 'Delivery not found' };

  const parsed = JSON.parse(row.payload) as Record<string, unknown>;
  await dispatchAppWebhook(d1, row.appId, parsed, row.id);

  const updated = await db
    .select({
      success: webhookDeliveries.success,
      lastError: webhookDeliveries.lastError,
    })
    .from(webhookDeliveries)
    .where(eq(webhookDeliveries.id, deliveryId))
    .get();

  return { ok: updated?.success === 1, error: updated?.lastError ?? undefined };
}
