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
  db: D1Database,
  appId: string,
  payload: Record<string, unknown>,
  existingDeliveryId?: string,
): Promise<void> {
  const app = await db
    .prepare('SELECT webhook_url, webhook_secret FROM apps WHERE id = ?')
    .bind(appId)
    .first<{ webhook_url: string | null; webhook_secret: string | null }>();

  const event = String(payload.event || 'billing.event');
  const body = JSON.stringify({ ...payload, timestamp: new Date().toISOString() });

  if (!app?.webhook_url) {
    return;
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (app.webhook_secret) {
    headers['X-Pay-Signature'] = await signPayload(app.webhook_secret, body);
  }

  let statusCode: number | null = null;
  let success = 0;
  let lastError: string | null = null;

  try {
    const res = await fetch(app.webhook_url, { method: 'POST', headers, body });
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
      .prepare(
        `UPDATE webhook_deliveries
         SET status_code = ?, success = ?, attempts = attempts + 1, last_error = ?
         WHERE id = ?`,
      )
      .bind(statusCode, success, lastError, existingDeliveryId)
      .run();
  } else {
    await db
      .prepare(
        `INSERT INTO webhook_deliveries (id, app_id, event, payload, status_code, success, attempts, last_error)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      )
      .bind(crypto.randomUUID(), appId, event, body, statusCode, success, lastError)
      .run();
  }
}

export async function retryWebhookDelivery(
  db: D1Database,
  deliveryId: string,
): Promise<{ ok: boolean; error?: string }> {
  const row = await db
    .prepare('SELECT id, app_id, payload FROM webhook_deliveries WHERE id = ?')
    .bind(deliveryId)
    .first<{ id: string; app_id: string; payload: string }>();
  if (!row) return { ok: false, error: 'Delivery not found' };

  const parsed = JSON.parse(row.payload) as Record<string, unknown>;
  await dispatchAppWebhook(db, row.app_id, parsed, row.id);
  const updated = await db
    .prepare('SELECT success, last_error FROM webhook_deliveries WHERE id = ?')
    .bind(deliveryId)
    .first<{ success: number; last_error: string | null }>();
  return { ok: updated?.success === 1, error: updated?.last_error ?? undefined };
}
