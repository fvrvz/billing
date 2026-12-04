import { Hono } from 'hono';
import { readSecret, type Env } from '../types';
import { runExpiryCron } from './cron';
import { nextInvoiceNumber } from './invoices';
import { activateOrRenewSubscription } from './subscriptions';
import { dispatchAppWebhook, retryWebhookDelivery } from './webhooks';

export const adminRoutes = new Hono<{ Bindings: Env }>();

adminRoutes.use('/*', async (c, next) => {
  const expected = await readSecret(c.env.BILLING_ADMIN_KEY);
  const provided = c.req.header('X-Admin-Key');
  if (!expected || provided !== expected) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  return next();
});

adminRoutes.get('/overview', async (c) => {
  const [
    revenueRow,
    pendingRow,
    subCounts,
    expiringRow,
    byApp,
    monthlySeries,
    appsRes,
  ] = await Promise.all([
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(amount_usd), 0) as total_usd, COUNT(*) as count
       FROM payments WHERE status = 'completed'`,
    ).first<{ total_usd: number; count: number }>(),
    c.env.DB.prepare(
      `SELECT COUNT(*) as count FROM payments WHERE status = 'pending'`,
    ).first<{ count: number }>(),
    c.env.DB.prepare(
      `SELECT status, COUNT(*) as count FROM subscriptions GROUP BY status`,
    ).all<{ status: string; count: number }>(),
    c.env.DB.prepare(
      `SELECT COUNT(*) as count FROM subscriptions
       WHERE status = 'active' AND ends_at IS NOT NULL
         AND datetime(ends_at) > datetime('now')
         AND datetime(ends_at) <= datetime('now', '+7 days')`,
    ).first<{ count: number }>(),
    c.env.DB.prepare(
      `SELECT app_id, COALESCE(SUM(amount_usd), 0) as total_usd, COUNT(*) as payments_count
       FROM payments WHERE status = 'completed' GROUP BY app_id ORDER BY total_usd DESC`,
    ).all<{ app_id: string; total_usd: number; payments_count: number }>(),
    c.env.DB.prepare(
      `SELECT substr(created_at, 1, 7) as month, COALESCE(SUM(amount_usd), 0) as total_usd, COUNT(*) as count
       FROM payments WHERE status = 'completed'
       GROUP BY substr(created_at, 1, 7) ORDER BY month ASC LIMIT 12`,
    ).all<{ month: string; total_usd: number; count: number }>(),
    c.env.DB.prepare('SELECT id, name, webhook_url, created_at FROM apps ORDER BY id').all(),
  ]);

  const activeSubs = subCounts.results.find((r) => r.status === 'active')?.count ?? 0;
  const suspendedSubs = subCounts.results
    .filter((r) => r.status === 'suspended' || r.status === 'expired')
    .reduce((sum, r) => sum + r.count, 0);

  return c.json({
    kpis: {
      totalRevenueUsd: revenueRow?.total_usd ?? 0,
      completedPayments: revenueRow?.count ?? 0,
      pendingApprovals: pendingRow?.count ?? 0,
      activeSubscriptions: activeSubs,
      inactiveSubscriptions: suspendedSubs,
      expiringSoon: expiringRow?.count ?? 0,
    },
    revenueByApp: byApp.results,
    monthlyRevenue: monthlySeries.results,
    apps: appsRes.results,
  });
});

adminRoutes.get('/subscriptions', async (c) => {
  const appId = c.req.query('appId');
  const status = c.req.query('status');
  const clauses: string[] = [];
  const binds: string[] = [];
  if (appId) {
    clauses.push('app_id = ?');
    binds.push(appId);
  }
  if (status) {
    clauses.push('status = ?');
    binds.push(status);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM subscriptions ${where} ORDER BY updated_at DESC LIMIT 200`,
  )
    .bind(...binds)
    .all();
  return c.json({ subscriptions: results });
});

adminRoutes.post('/subscriptions/renew', async (c) => {
  const body = await c.req.json<{
    appId: string;
    tenantId: string;
    planCode: string;
    durationDays?: number;
    amountUsd?: number;
    notes?: string;
    status?: 'active' | 'suspended';
  }>();
  if (!body.appId || !body.tenantId || !body.planCode) {
    return c.json({ error: 'appId, tenantId, and planCode are required' }, 400);
  }

  if (body.status === 'suspended') {
    await c.env.DB.prepare(
      `UPDATE subscriptions SET status = 'suspended', updated_at = datetime('now') WHERE app_id = ? AND tenant_id = ?`,
    )
      .bind(body.appId, body.tenantId)
      .run();
    const sub = await c.env.DB.prepare('SELECT * FROM subscriptions WHERE app_id = ? AND tenant_id = ?')
      .bind(body.appId, body.tenantId)
      .first();
    c.executionCtx.waitUntil(
      dispatchAppWebhook(c.env.DB, body.appId, {
        event: 'subscription.suspended',
        appId: body.appId,
        tenantId: body.tenantId,
        subscription: sub,
      }),
    );
    return c.json({ ok: true, subscription: sub });
  }

  const days = Math.max(1, Number(body.durationDays || 365));
  const sub = await activateOrRenewSubscription(c.env.DB, {
    appId: body.appId,
    tenantId: body.tenantId,
    planCode: body.planCode,
    durationDays: days,
  });

  let invoiceNumber: string | null = null;
  if ((body.amountUsd ?? 0) > 0 || body.notes) {
    invoiceNumber = await nextInvoiceNumber(c.env.DB);
    await c.env.DB.prepare(
      `INSERT INTO payments (id, app_id, tenant_id, plan_code, provider, status, amount_usd, reference_id, notes, period_days, invoice_number)
       VALUES (?, ?, ?, ?, 'manual', 'completed', ?, ?, ?, ?, ?)`,
    )
      .bind(
        crypto.randomUUID(),
        body.appId,
        body.tenantId,
        body.planCode,
        Number(body.amountUsd || 0),
        `MAN${Date.now().toString(36).toUpperCase()}`,
        body.notes?.trim() || null,
        days,
        invoiceNumber,
      )
      .run();
  }

  c.executionCtx.waitUntil(
    dispatchAppWebhook(c.env.DB, body.appId, {
      event: 'subscription.renewed',
      appId: body.appId,
      tenantId: body.tenantId,
      planCode: body.planCode,
      provider: 'manual',
      invoiceNumber,
      subscription: sub,
    }),
  );

  return c.json({ ok: true, subscription: sub, invoiceNumber });
});

adminRoutes.get('/payments', async (c) => {
  const appId = c.req.query('appId');
  const status = c.req.query('status');
  const clauses: string[] = [];
  const binds: string[] = [];
  if (appId) {
    clauses.push('app_id = ?');
    binds.push(appId);
  }
  if (status) {
    clauses.push('status = ?');
    binds.push(status);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM payments ${where} ORDER BY created_at DESC LIMIT 150`,
  )
    .bind(...binds)
    .all();
  return c.json({ payments: results });
});

adminRoutes.post('/payments/:id/verify', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json<{ approved: boolean; notes?: string }>();
  const payment = await c.env.DB.prepare('SELECT * FROM payments WHERE id = ?')
    .bind(id)
    .first<{
      id: string;
      app_id: string;
      tenant_id: string;
      plan_code: string;
      period_days: number;
      external_ref: string | null;
      invoice_number: string | null;
    }>();
  if (!payment) return c.json({ error: 'Payment not found' }, 404);

  const nextStatus = body.approved ? 'completed' : 'rejected';
  const invoiceNumber =
    body.approved ? payment.invoice_number || (await nextInvoiceNumber(c.env.DB)) : payment.invoice_number;

  await c.env.DB.prepare(
    'UPDATE payments SET status = ?, invoice_number = ?, notes = COALESCE(?, notes) WHERE id = ?',
  )
    .bind(nextStatus, invoiceNumber, body.notes?.trim() || null, id)
    .run();

  let subscription = null;
  if (body.approved) {
    subscription = await activateOrRenewSubscription(c.env.DB, {
      appId: payment.app_id,
      tenantId: payment.tenant_id,
      planCode: payment.plan_code,
      durationDays: payment.period_days || 365,
    });
    c.executionCtx.waitUntil(
      dispatchAppWebhook(c.env.DB, payment.app_id, {
        event: 'subscription.renewed',
        appId: payment.app_id,
        tenantId: payment.tenant_id,
        planCode: payment.plan_code,
        provider: 'upi',
        utr: payment.external_ref,
        invoiceNumber,
        subscription,
      }),
    );
  }

  return c.json({ ok: true, status: nextStatus, invoiceNumber, subscription });
});

adminRoutes.get('/webhooks', async (c) => {
  const appId = c.req.query('appId');
  const query = appId
    ? c.env.DB.prepare('SELECT * FROM webhook_deliveries WHERE app_id = ? ORDER BY created_at DESC LIMIT 80').bind(appId)
    : c.env.DB.prepare('SELECT * FROM webhook_deliveries ORDER BY created_at DESC LIMIT 80');
  const { results } = await query.all();
  return c.json({ deliveries: results });
});

adminRoutes.post('/webhooks/:id/retry', async (c) => {
  const result = await retryWebhookDelivery(c.env.DB, c.req.param('id'));
  return c.json(result, result.ok ? 200 : 502);
});

adminRoutes.post('/apps', async (c) => {
  const body = await c.req.json<{ id: string; name: string; webhookUrl?: string; webhookSecret?: string }>();
  if (!body.id || !body.name) return c.json({ error: 'id and name are required' }, 400);
  await c.env.DB.prepare(
    `INSERT INTO apps (id, name, webhook_url, webhook_secret)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, webhook_url = COALESCE(excluded.webhook_url, apps.webhook_url), webhook_secret = COALESCE(excluded.webhook_secret, apps.webhook_secret)`,
  )
    .bind(body.id.trim(), body.name.trim(), body.webhookUrl?.trim() || null, body.webhookSecret?.trim() || null)
    .run();
  return c.json({ ok: true });
});

adminRoutes.get('/plans', async (c) => {
  const appId = c.req.query('appId');
  const query = appId
    ? c.env.DB.prepare('SELECT * FROM plans WHERE app_id = ? ORDER BY price_usd ASC').bind(appId)
    : c.env.DB.prepare('SELECT * FROM plans ORDER BY app_id, price_usd ASC');
  const { results } = await query.all();
  return c.json({ plans: results });
});

adminRoutes.post('/plans', async (c) => {
  const body = await c.req.json<{
    appId: string;
    planCode: string;
    name: string;
    priceUsd: number;
    priceInr?: number | null;
    durationDays?: number;
    description?: string | null;
    features?: string[];
    isActive?: boolean;
  }>();
  if (!body.appId || !body.planCode || !body.name) {
    return c.json({ error: 'appId, planCode, and name are required' }, 400);
  }
  const featuresJson = Array.isArray(body.features)
    ? JSON.stringify(body.features.map((f) => f.trim()).filter(Boolean))
    : null;
  const isActive = body.isActive === false ? 0 : 1;

  await c.env.DB.prepare(
    `INSERT INTO plans (id, app_id, plan_code, name, price_usd, price_inr, duration_days, description, features_json, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(app_id, plan_code) DO UPDATE SET
       name = excluded.name,
       price_usd = excluded.price_usd,
       price_inr = excluded.price_inr,
       duration_days = excluded.duration_days,
       description = COALESCE(excluded.description, plans.description),
       features_json = COALESCE(excluded.features_json, plans.features_json),
       is_active = excluded.is_active`,
  )
    .bind(
      `${body.appId}-${body.planCode}`,
      body.appId,
      body.planCode,
      body.name,
      Number(body.priceUsd || 0),
      body.priceInr !== undefined && body.priceInr !== null ? Number(body.priceInr) : null,
      Number(body.durationDays || 365),
      body.description?.trim() || null,
      featuresJson,
      isActive,
    )
    .run();

  await dispatchAppWebhook(c.env.DB, body.appId, {
    event: 'plan.updated',
    appId: body.appId,
    planCode: body.planCode,
    name: body.name,
    priceUsd: Number(body.priceUsd || 0),
    priceInr: body.priceInr !== undefined && body.priceInr !== null ? Number(body.priceInr) : null,
    durationDays: Number(body.durationDays || 365),
    isActive: isActive === 1,
    timestamp: new Date().toISOString(),
  });

  return c.json({ ok: true });
});

adminRoutes.patch('/plans/:id', async (c) => {
  const planId = c.req.param('id');
  const existing = await c.env.DB.prepare('SELECT * FROM plans WHERE id = ?')
    .bind(planId)
    .first<{
      id: string;
      app_id: string;
      plan_code: string;
      name: string;
      price_usd: number;
      price_inr: number | null;
      duration_days: number;
      description: string | null;
      features_json: string | null;
      is_active: number;
    }>();
  if (!existing) return c.json({ error: 'Plan not found' }, 404);

  const body = await c.req.json<{
    name?: string;
    priceUsd?: number;
    priceInr?: number | null;
    durationDays?: number;
    description?: string | null;
    features?: string[];
    isActive?: boolean;
  }>();

  const nextName = body.name?.trim() || existing.name;
  const nextUsd = body.priceUsd !== undefined ? Number(body.priceUsd) : existing.price_usd;
  const nextInr =
    body.priceInr === null
      ? null
      : body.priceInr !== undefined
        ? Number(body.priceInr)
        : existing.price_inr;
  const nextDays =
    body.durationDays !== undefined ? Math.max(1, Number(body.durationDays)) : existing.duration_days;
  const nextDesc =
    body.description !== undefined ? body.description?.trim() || null : existing.description;
  const nextFeatures =
    body.features !== undefined
      ? JSON.stringify(body.features.map((f) => f.trim()).filter(Boolean))
      : existing.features_json;
  const nextActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : existing.is_active;

  await c.env.DB.prepare(
    `UPDATE plans
     SET name = ?, price_usd = ?, price_inr = ?, duration_days = ?, description = ?, features_json = ?, is_active = ?
     WHERE id = ?`,
  )
    .bind(nextName, nextUsd, nextInr, nextDays, nextDesc, nextFeatures, nextActive, planId)
    .run();

  await dispatchAppWebhook(c.env.DB, existing.app_id, {
    event: 'plan.updated',
    appId: existing.app_id,
    planId,
    planCode: existing.plan_code,
    name: nextName,
    priceUsd: nextUsd,
    priceInr: nextInr,
    durationDays: nextDays,
    isActive: nextActive === 1,
    timestamp: new Date().toISOString(),
  });

  return c.json({ ok: true });
});

adminRoutes.post('/cron/run', async (c) => {
  const summary = await runExpiryCron(c.env.DB);
  return c.json({ ok: true, summary });
});
