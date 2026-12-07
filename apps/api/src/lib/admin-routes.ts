import { and, asc, desc, eq, isNotNull, sql, type SQL } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  apps,
  getDb,
  payments,
  plans,
  subscriptions,
  webhookDeliveries,
} from '../db';
import { readSecret, type Env } from '../types';
import {
  ADMIN_COOKIE_NAME,
  buildAdminCookie,
  getSigningSecret,
  readCookie,
  signAdminToken,
  timingSafeEqual,
  verifyAdminToken,
} from './admin-auth';
import { verifyCloudflareAccessJwt } from './cf-access';
import { runExpiryCron } from './cron';
import { nextInvoiceNumber } from './invoices';
import { activateOrRenewSubscription } from './subscriptions';
import { dispatchAppWebhook, retryWebhookDelivery } from './webhooks';

export const adminRoutes = new Hono<{ Bindings: Env }>();

const subscriptionSelect = {
  id: subscriptions.id,
  app_id: subscriptions.appId,
  tenant_id: subscriptions.tenantId,
  plan_code: subscriptions.planCode,
  status: subscriptions.status,
  starts_at: subscriptions.startsAt,
  ends_at: subscriptions.endsAt,
  updated_at: subscriptions.updatedAt,
};

const paymentSelect = {
  id: payments.id,
  app_id: payments.appId,
  tenant_id: payments.tenantId,
  plan_code: payments.planCode,
  provider: payments.provider,
  status: payments.status,
  amount_usd: payments.amountUsd,
  amount_inr: payments.amountInr,
  reference_id: payments.referenceId,
  external_ref: payments.externalRef,
  invoice_number: payments.invoiceNumber,
  notes: payments.notes,
  period_days: payments.periodDays,
  created_at: payments.createdAt,
};

const planSelect = {
  id: plans.id,
  app_id: plans.appId,
  plan_code: plans.planCode,
  name: plans.name,
  price_usd: plans.priceUsd,
  price_inr: plans.priceInr,
  duration_days: plans.durationDays,
  description: plans.description,
  features_json: plans.featuresJson,
  is_active: plans.isActive,
};

adminRoutes.post('/login', async (c) => {
  const body = await c.req.json<{ email?: string; password?: string }>().catch(() => ({} as { email?: string; password?: string }));
  const email = (body.email ?? '').trim().toLowerCase();
  const password = body.password ?? '';
  if (!email || !email.includes('@') || !password) {
    return c.json({ error: 'Valid email and password are required' }, 400);
  }

  const configuredEmail = (await readSecret(c.env.ADMIN_EMAIL)).toLowerCase();
  if (configuredEmail && !timingSafeEqual(email, configuredEmail)) {
    return c.json({ error: 'Invalid credentials' }, 401);
  }

  const adminPassword = await readSecret(c.env.ADMIN_PASSWORD);
  const adminKey = await readSecret(c.env.BILLING_ADMIN_KEY);
  const expectedPassword = adminPassword || adminKey;
  if (!expectedPassword || !timingSafeEqual(password, expectedPassword)) {
    return c.json({ error: 'Invalid credentials' }, 401);
  }

  const signingSecret = await getSigningSecret(c.env);
  const { token, expiresAt } = await signAdminToken(email, signingSecret);
  const isHttps = c.req.url.startsWith('https://');
  c.header('Set-Cookie', buildAdminCookie(token, isHttps));
  return c.json({ ok: true, token, email, expiresAt });
});

adminRoutes.post('/logout', (c) => {
  const isHttps = c.req.url.startsWith('https://');
  c.header('Set-Cookie', buildAdminCookie(null, isHttps));
  return c.json({ ok: true });
});

adminRoutes.use('/*', async (c, next) => {
  const cfHeader = c.req.header('Cf-Access-Jwt-Assertion');
  const hostname = new URL(c.req.url).hostname.toLowerCase();
  const hasAccessConfig = Boolean(c.env.CF_ACCESS_TEAM_DOMAIN && c.env.CF_ACCESS_AUD);

  if (hasAccessConfig && (cfHeader || hostname === 'billing.byfaraaz.com')) {
    const cfAccess = await verifyCloudflareAccessJwt(
      cfHeader,
      c.env.CF_ACCESS_TEAM_DOMAIN,
      c.env.CF_ACCESS_AUD,
    );
    if (!cfAccess) {
      return c.json({ error: 'Cloudflare Access verification failed' }, 401);
    }
    c.set('adminEmail' as never, (cfAccess.email || 'admin') as never);
    return next();
  }

  const signingSecret = await getSigningSecret(c.env);
  if (!signingSecret) {
    return c.json({ error: 'Admin auth not configured' }, 500);
  }

  const cookieToken = readCookie(c.req.header('Cookie'), ADMIN_COOKIE_NAME);
  if (cookieToken) {
    const verified = await verifyAdminToken(cookieToken, signingSecret);
    if (verified) {
      c.set('adminEmail' as never, verified.sub as never);
      return next();
    }
  }

  const authHeader = c.req.header('Authorization') ?? '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const verified = await verifyAdminToken(token, signingSecret);
    if (verified) {
      c.set('adminEmail' as never, verified.sub as never);
      return next();
    }
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const expectedKey = await readSecret(c.env.BILLING_ADMIN_KEY);
  const providedKey = c.req.header('X-Admin-Key') ?? '';
  if (expectedKey && providedKey && timingSafeEqual(providedKey, expectedKey)) {
    c.set('adminEmail' as never, 'api-key' as never);
    return next();
  }

  return c.json({ error: 'Unauthorized' }, 401);
});

adminRoutes.get('/session', (c) => {
  const email = (c.get('adminEmail' as never) as string | undefined) || 'admin';
  return c.json({ authenticated: true, email });
});

adminRoutes.get('/overview', async (c) => {
  const db = getDb(c.env.DB);
  const [
    revenueRow,
    pendingRow,
    subCounts,
    expiringRow,
    byApp,
    monthlySeries,
    appsRows,
  ] = await Promise.all([
    db
      .select({
        total_usd: sql<number>`COALESCE(SUM(${payments.amountUsd}), 0)`,
        count: sql<number>`COUNT(*)`,
      })
      .from(payments)
      .where(eq(payments.status, 'completed'))
      .get(),
    db
      .select({ count: sql<number>`COUNT(*)` })
      .from(payments)
      .where(eq(payments.status, 'pending'))
      .get(),
    db
      .select({
        status: subscriptions.status,
        count: sql<number>`COUNT(*)`,
      })
      .from(subscriptions)
      .groupBy(subscriptions.status)
      .all(),
    db
      .select({ count: sql<number>`COUNT(*)` })
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.status, 'active'),
          isNotNull(subscriptions.endsAt),
          sql`datetime(${subscriptions.endsAt}) > datetime('now')`,
          sql`datetime(${subscriptions.endsAt}) <= datetime('now', '+7 days')`,
        ),
      )
      .get(),
    db
      .select({
        app_id: payments.appId,
        total_usd: sql<number>`COALESCE(SUM(${payments.amountUsd}), 0)`,
        payments_count: sql<number>`COUNT(*)`,
      })
      .from(payments)
      .where(eq(payments.status, 'completed'))
      .groupBy(payments.appId)
      .orderBy(desc(sql`COALESCE(SUM(${payments.amountUsd}), 0)`))
      .all(),
    db
      .select({
        month: sql<string>`substr(${payments.createdAt}, 1, 7)`,
        total_usd: sql<number>`COALESCE(SUM(${payments.amountUsd}), 0)`,
        count: sql<number>`COUNT(*)`,
      })
      .from(payments)
      .where(eq(payments.status, 'completed'))
      .groupBy(sql`substr(${payments.createdAt}, 1, 7)`)
      .orderBy(asc(sql`substr(${payments.createdAt}, 1, 7)`))
      .limit(12)
      .all(),
    db
      .select({
        id: apps.id,
        name: apps.name,
        webhook_url: apps.webhookUrl,
        created_at: apps.createdAt,
      })
      .from(apps)
      .orderBy(asc(apps.id))
      .all(),
  ]);

  const activeSubs = subCounts.find((r) => r.status === 'active')?.count ?? 0;
  const suspendedSubs = subCounts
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
    revenueByApp: byApp,
    monthlyRevenue: monthlySeries,
    apps: appsRows,
  });
});

adminRoutes.get('/subscriptions', async (c) => {
  const db = getDb(c.env.DB);
  const appId = c.req.query('appId');
  const status = c.req.query('status');
  const filters: SQL[] = [];
  if (appId) filters.push(eq(subscriptions.appId, appId));
  if (status) filters.push(eq(subscriptions.status, status));

  const results = await db
    .select(subscriptionSelect)
    .from(subscriptions)
    .where(filters.length > 0 ? and(...filters) : undefined)
    .orderBy(desc(subscriptions.updatedAt))
    .limit(200)
    .all();

  return c.json({ subscriptions: results });
});

adminRoutes.post('/subscriptions/renew', async (c) => {
  const db = getDb(c.env.DB);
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
    await db
      .update(subscriptions)
      .set({ status: 'suspended', updatedAt: sql`datetime('now')` })
      .where(and(eq(subscriptions.appId, body.appId), eq(subscriptions.tenantId, body.tenantId)));

    const sub = await db
      .select(subscriptionSelect)
      .from(subscriptions)
      .where(and(eq(subscriptions.appId, body.appId), eq(subscriptions.tenantId, body.tenantId)))
      .get();

    c.executionCtx.waitUntil(
      dispatchAppWebhook(c.env.DB, body.appId, {
        event: 'subscription.suspended',
        appId: body.appId,
        tenantId: body.tenantId,
        subscription: sub,
      }),
    );
    return c.json({ ok: true, subscription: sub ?? null });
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
    await db.insert(payments).values({
      id: crypto.randomUUID(),
      appId: body.appId,
      tenantId: body.tenantId,
      planCode: body.planCode,
      provider: 'manual',
      status: 'completed',
      amountUsd: Number(body.amountUsd || 0),
      amountInr: 0,
      referenceId: `MAN${Date.now().toString(36).toUpperCase()}`,
      notes: body.notes?.trim() || null,
      periodDays: days,
      invoiceNumber,
    });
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

  return c.json({ ok: true, subscription: sub ?? null, invoiceNumber });
});

adminRoutes.get('/payments', async (c) => {
  const db = getDb(c.env.DB);
  const appId = c.req.query('appId');
  const status = c.req.query('status');
  const filters: SQL[] = [];
  if (appId) filters.push(eq(payments.appId, appId));
  if (status) filters.push(eq(payments.status, status));

  const results = await db
    .select(paymentSelect)
    .from(payments)
    .where(filters.length > 0 ? and(...filters) : undefined)
    .orderBy(desc(payments.createdAt))
    .limit(150)
    .all();

  return c.json({ payments: results });
});

adminRoutes.post('/payments/:id/verify', async (c) => {
  const db = getDb(c.env.DB);
  const id = c.req.param('id');
  const body = await c.req.json<{ approved: boolean; notes?: string }>();
  const payment = await db.select().from(payments).where(eq(payments.id, id)).get();
  if (!payment) return c.json({ error: 'Payment not found' }, 404);

  const nextStatus = body.approved ? 'completed' : 'rejected';
  const invoiceNumber = body.approved
    ? payment.invoiceNumber || (await nextInvoiceNumber(c.env.DB))
    : payment.invoiceNumber;

  await db
    .update(payments)
    .set({
      status: nextStatus,
      invoiceNumber,
      notes: body.notes?.trim() || payment.notes,
    })
    .where(eq(payments.id, id));

  let subscription = null;
  if (body.approved) {
    subscription = await activateOrRenewSubscription(c.env.DB, {
      appId: payment.appId,
      tenantId: payment.tenantId,
      planCode: payment.planCode,
      durationDays: payment.periodDays || 365,
    });
    c.executionCtx.waitUntil(
      dispatchAppWebhook(c.env.DB, payment.appId, {
        event: 'subscription.renewed',
        appId: payment.appId,
        tenantId: payment.tenantId,
        planCode: payment.planCode,
        provider: 'upi',
        utr: payment.externalRef,
        invoiceNumber,
        subscription,
      }),
    );
  }

  return c.json({ ok: true, status: nextStatus, invoiceNumber, subscription });
});

adminRoutes.get('/webhooks', async (c) => {
  const db = getDb(c.env.DB);
  const appId = c.req.query('appId');
  const results = await db
    .select({
      id: webhookDeliveries.id,
      app_id: webhookDeliveries.appId,
      event: webhookDeliveries.event,
      payload: webhookDeliveries.payload,
      status_code: webhookDeliveries.statusCode,
      success: webhookDeliveries.success,
      attempts: webhookDeliveries.attempts,
      last_error: webhookDeliveries.lastError,
      created_at: webhookDeliveries.createdAt,
    })
    .from(webhookDeliveries)
    .where(appId ? eq(webhookDeliveries.appId, appId) : undefined)
    .orderBy(desc(webhookDeliveries.createdAt))
    .limit(80)
    .all();

  return c.json({ deliveries: results });
});

adminRoutes.post('/webhooks/:id/retry', async (c) => {
  const result = await retryWebhookDelivery(c.env.DB, c.req.param('id'));
  return c.json(result, result.ok ? 200 : 502);
});

adminRoutes.post('/apps', async (c) => {
  const db = getDb(c.env.DB);
  const body = await c.req.json<{
    id: string;
    name: string;
    webhookUrl?: string;
    webhookSecret?: string;
  }>();
  if (!body.id || !body.name) return c.json({ error: 'id and name are required' }, 400);

  await db
    .insert(apps)
    .values({
      id: body.id.trim(),
      name: body.name.trim(),
      webhookUrl: body.webhookUrl?.trim() || null,
      webhookSecret: body.webhookSecret?.trim() || null,
    })
    .onConflictDoUpdate({
      target: apps.id,
      set: {
        name: body.name.trim(),
        webhookUrl: body.webhookUrl !== undefined ? body.webhookUrl.trim() || null : sql`${apps.webhookUrl}`,
        webhookSecret:
          body.webhookSecret !== undefined
            ? body.webhookSecret.trim() || null
            : sql`${apps.webhookSecret}`,
      },
    });

  return c.json({ ok: true });
});

adminRoutes.get('/plans', async (c) => {
  const db = getDb(c.env.DB);
  const appId = c.req.query('appId');
  const results = await db
    .select(planSelect)
    .from(plans)
    .where(appId ? eq(plans.appId, appId) : undefined)
    .orderBy(asc(plans.appId), asc(plans.priceUsd))
    .all();

  return c.json({ plans: results });
});

adminRoutes.post('/plans', async (c) => {
  const db = getDb(c.env.DB);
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
  const priceUsd = Number(body.priceUsd || 0);
  const priceInr = body.priceInr !== undefined && body.priceInr !== null ? Number(body.priceInr) : null;
  const durationDays = Number(body.durationDays || 365);

  await db
    .insert(plans)
    .values({
      id: `${body.appId}-${body.planCode}`,
      appId: body.appId,
      planCode: body.planCode,
      name: body.name,
      priceUsd,
      priceInr,
      durationDays,
      description: body.description?.trim() || null,
      featuresJson,
      isActive,
    })
    .onConflictDoUpdate({
      target: [plans.appId, plans.planCode],
      set: {
        name: body.name,
        priceUsd,
        priceInr,
        durationDays,
        description: body.description !== undefined ? body.description?.trim() || null : sql`${plans.description}`,
        featuresJson: featuresJson ?? sql`${plans.featuresJson}`,
        isActive,
      },
    });

  await dispatchAppWebhook(c.env.DB, body.appId, {
    event: 'plan.updated',
    appId: body.appId,
    planCode: body.planCode,
    name: body.name,
    priceUsd,
    priceInr,
    durationDays,
    isActive: isActive === 1,
    timestamp: new Date().toISOString(),
  });

  return c.json({ ok: true });
});

adminRoutes.patch('/plans/:id', async (c) => {
  const db = getDb(c.env.DB);
  const planId = c.req.param('id');
  const existing = await db.select().from(plans).where(eq(plans.id, planId)).get();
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
  const nextUsd = body.priceUsd !== undefined ? Number(body.priceUsd) : existing.priceUsd;
  const nextInr =
    body.priceInr === null
      ? null
      : body.priceInr !== undefined
        ? Number(body.priceInr)
        : existing.priceInr;
  const nextDays =
    body.durationDays !== undefined ? Math.max(1, Number(body.durationDays)) : existing.durationDays;
  const nextDesc =
    body.description !== undefined ? body.description?.trim() || null : existing.description;
  const nextFeatures =
    body.features !== undefined
      ? JSON.stringify(body.features.map((f) => f.trim()).filter(Boolean))
      : existing.featuresJson;
  const nextActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : existing.isActive;

  await db
    .update(plans)
    .set({
      name: nextName,
      priceUsd: nextUsd,
      priceInr: nextInr,
      durationDays: nextDays,
      description: nextDesc,
      featuresJson: nextFeatures,
      isActive: nextActive,
    })
    .where(eq(plans.id, planId));

  await dispatchAppWebhook(c.env.DB, existing.appId, {
    event: 'plan.updated',
    appId: existing.appId,
    planId,
    planCode: existing.planCode,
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
