import { and, asc, desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { getDb, payments, plans, subscriptions } from './db';
import { readSecret, type Env } from './types';
import { adminRoutes } from './lib/admin-routes';
import { runExpiryCron } from './lib/cron';
import { getRealtimeUsdToInrRate } from './lib/fx';
import { nextInvoiceNumber } from './lib/invoices';
import { capturePayPalOrder, createPayPalOrder } from './lib/paypal';
import { activateOrRenewSubscription } from './lib/subscriptions';
import { dispatchAppWebhook } from './lib/webhooks';

const app = new Hono<{ Bindings: Env }>();

function isAllowedCorsOrigin(origin: string, allowedList?: string): string | null {
  if (!origin) return null;
  if (allowedList) {
    const allowed = allowedList.split(',').map((s) => s.trim()).filter(Boolean);
    return allowed.includes(origin) ? origin : null;
  }
  if (
    /^https:\/\/([a-z0-9-]+\.)?(fvrvz\.dev|byfaraaz\.com|codefaraaz\.workers\.dev|pages\.dev)$/i.test(origin) ||
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
  ) {
    return origin;
  }
  return null;
}

app.use(
  '/api/*',
  cors({
    origin: (origin, c) => isAllowedCorsOrigin(origin, c.env.ADMIN_ALLOWED_ORIGINS) ?? '',
    credentials: true,
    allowHeaders: ['Content-Type', 'Authorization', 'X-Admin-Key', 'Cf-Access-Jwt-Assertion'],
    allowMethods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
  }),
);

app.get('/api/health', (c) => c.json({ ok: true, service: 'pay-service' }));

app.get('/api/fx/usd-inr', async (c) => {
  const fx = await getRealtimeUsdToInrRate(Number(c.env.USD_TO_INR_RATE || 85));
  return c.json(fx);
});

app.get('/api/plans', async (c) => {
  const db = getDb(c.env.DB);
  const appId = c.req.query('appId');
  const whereClause = appId
    ? and(eq(plans.appId, appId), eq(plans.isActive, 1))
    : eq(plans.isActive, 1);

  const [results, fx] = await Promise.all([
    db
      .select({
        id: plans.id,
        app_id: plans.appId,
        plan_code: plans.planCode,
        name: plans.name,
        price_usd: plans.priceUsd,
        price_inr: plans.priceInr,
        duration_days: plans.durationDays,
        is_active: plans.isActive,
        description: plans.description,
        features_json: plans.featuresJson,
      })
      .from(plans)
      .where(whereClause)
      .orderBy(asc(plans.appId), asc(plans.priceUsd))
      .all(),
    getRealtimeUsdToInrRate(Number(c.env.USD_TO_INR_RATE || 85)),
  ]);

  const enriched = results.map((p) => {
    let features: string[] = [];
    if (p.features_json) {
      try {
        const parsed = JSON.parse(p.features_json) as unknown;
        if (Array.isArray(parsed)) {
          features = parsed.filter((item): item is string => typeof item === 'string');
        }
      } catch {
        features = [];
      }
    }
    const effectivePriceInr = p.price_inr ?? Math.round(p.price_usd * fx.rate);
    return {
      ...p,
      features,
      effective_price_inr: effectivePriceInr,
      pricing_mode: p.price_inr !== null ? 'fixed_inr' : 'realtime_fx',
    };
  });

  c.header('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
  return c.json({ plans: enriched, usdToInrRate: fx.rate, fxSource: fx.source });
});

app.get('/api/subscriptions/:appId/:tenantId', async (c) => {
  const db = getDb(c.env.DB);
  const { appId, tenantId } = c.req.param();
  const [subscription, paymentRows] = await Promise.all([
    db
      .select({
        id: subscriptions.id,
        app_id: subscriptions.appId,
        tenant_id: subscriptions.tenantId,
        plan_code: subscriptions.planCode,
        status: subscriptions.status,
        starts_at: subscriptions.startsAt,
        ends_at: subscriptions.endsAt,
        updated_at: subscriptions.updatedAt,
      })
      .from(subscriptions)
      .where(and(eq(subscriptions.appId, appId), eq(subscriptions.tenantId, tenantId)))
      .get(),
    db
      .select({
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
      })
      .from(payments)
      .where(and(eq(payments.appId, appId), eq(payments.tenantId, tenantId)))
      .orderBy(desc(payments.createdAt))
      .limit(20)
      .all(),
  ]);
  return c.json({ subscription: subscription || null, payments: paymentRows });
});

app.post('/api/checkout/paypal/create', async (c) => {
  const db = getDb(c.env.DB);
  const body = await c.req.json<{
    appId: string;
    tenantId: string;
    planCode: string;
    amountUsd?: number;
    durationDays?: number;
    redirectUrl?: string;
  }>();
  if (!body.appId || !body.tenantId || !body.planCode) {
    return c.json({ error: 'appId, tenantId, and planCode are required' }, 400);
  }

  const plan = await db
    .select()
    .from(plans)
    .where(and(eq(plans.appId, body.appId), eq(plans.planCode, body.planCode), eq(plans.isActive, 1)))
    .get();

  const amountUsd = Number(body.amountUsd ?? plan?.priceUsd ?? 20);
  const durationDays = Number(body.durationDays ?? plan?.durationDays ?? 365);
  const planName = plan?.name || `${body.appId} ${body.planCode}`;

  try {
    const order = await createPayPalOrder({
      env: c.env,
      origin: new URL(c.req.url).origin,
      appId: body.appId,
      tenantId: body.tenantId,
      planCode: body.planCode,
      planName,
      amountUsd,
      durationDays,
      redirectUrl: body.redirectUrl,
    });
    await db.insert(payments).values({
      id: crypto.randomUUID(),
      appId: body.appId,
      tenantId: body.tenantId,
      planCode: body.planCode,
      provider: 'paypal',
      status: 'pending',
      amountUsd,
      amountInr: 0,
      referenceId: order.orderId,
      externalRef: order.orderId,
      periodDays: durationDays,
    });

    return c.json({ ...order, amountUsd, durationDays });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to create PayPal order';
    return c.json({ error: message }, message.includes('not configured') ? 503 : 502);
  }
});

app.get('/api/checkout/paypal/return', async (c) => {
  const db = getDb(c.env.DB);
  const token = c.req.query('token');
  const appId = c.req.query('appId');
  const tenantId = c.req.query('tenantId');
  const planCode = c.req.query('planCode');
  const days = Math.max(1, Number(c.req.query('days') || 365));
  const redirect = c.req.query('redirect');

  if (!token || !appId || !tenantId || !planCode) {
    return c.html('<html><body><h2>Invalid checkout return</h2></body></html>', 400);
  }

  try {
    const capture = await capturePayPalOrder(c.env, token);
    if (!capture.captured) {
      return c.html('<html><body><h2>Payment not completed</h2></body></html>', 402);
    }

    const invoiceNumber = await nextInvoiceNumber(c.env.DB);
    await db
      .update(payments)
      .set({ status: 'completed', externalRef: capture.orderId, invoiceNumber })
      .where(eq(payments.referenceId, token));

    const sub = await activateOrRenewSubscription(c.env.DB, {
      appId,
      tenantId,
      planCode,
      durationDays: days,
    });

    c.executionCtx.waitUntil(
      dispatchAppWebhook(c.env.DB, appId, {
        event: 'subscription.renewed',
        appId,
        tenantId,
        planCode,
        provider: 'paypal',
        orderId: capture.orderId,
        invoiceNumber,
        subscription: sub,
      }),
    );

    if (redirect) {
      const target = new URL(redirect);
      target.searchParams.set('payment', 'success');
      target.searchParams.set('plan', planCode);
      target.searchParams.set('invoice', invoiceNumber);
      return c.redirect(target.toString());
    }
    return c.html(
      `<html><body style="font-family:system-ui;padding:32px;text-align:center"><h2>Payment Successful</h2><p>Invoice <strong>${invoiceNumber}</strong> — Subscription for <strong>${planCode}</strong> is now active.</p></body></html>`,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Capture failed';
    return c.html(`<html><body><h2>Payment Error</h2><p>${message}</p></body></html>`, 502);
  }
});

app.post('/api/checkout/upi/intent', async (c) => {
  const db = getDb(c.env.DB);
  const upiId = (await readSecret(c.env.UPI_ID))?.trim();
  if (!upiId) {
    return c.json({ configured: false, error: 'UPI_ID is not configured in Cloudflare Secrets Store.' }, 503);
  }
  const body = await c.req.json<{
    appId: string;
    tenantId: string;
    planCode: string;
    amountUsd?: number;
    amountInr?: number;
    durationDays?: number;
  }>();
  if (!body.appId || !body.tenantId || !body.planCode) {
    return c.json({ error: 'appId, tenantId, and planCode are required' }, 400);
  }

  const plan = await db
    .select()
    .from(plans)
    .where(and(eq(plans.appId, body.appId), eq(plans.planCode, body.planCode), eq(plans.isActive, 1)))
    .get();

  const amountUsd = Math.max(1, Number(body.amountUsd ?? plan?.priceUsd ?? 20));
  const durationDays = Number(body.durationDays ?? plan?.durationDays ?? 365);
  const fx = await getRealtimeUsdToInrRate(Number(c.env.USD_TO_INR_RATE || 85));
  const amountInr = Math.round(Number(body.amountInr ?? plan?.priceInr ?? amountUsd * fx.rate));
  const upiName = c.env.UPI_NAME?.trim() || 'Faraaz Pay';
  const referenceId = `PAY${Date.now().toString(36).toUpperCase()}`;
  const note = `${body.appId.toUpperCase()} ${body.planCode} [${referenceId}]`;
  const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(upiName)}&am=${amountInr.toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}&tr=${encodeURIComponent(referenceId)}`;

  await db.insert(payments).values({
    id: crypto.randomUUID(),
    appId: body.appId,
    tenantId: body.tenantId,
    planCode: body.planCode,
    provider: 'upi',
    status: 'initiated',
    amountUsd,
    amountInr,
    referenceId,
    periodDays: durationDays,
  });

  return c.json({ configured: true, referenceId, upiId, upiName, amountUsd, amountInr, durationDays, upiUri });
});

app.post('/api/checkout/upi/submit-utr', async (c) => {
  const db = getDb(c.env.DB);
  const body = await c.req.json<{ referenceId: string; utrNumber: string }>();
  const utr = body.utrNumber?.trim() || '';
  if (!body.referenceId || utr.length < 8) {
    return c.json({ error: 'referenceId and valid UTR (min 8 chars) are required' }, 400);
  }

  const payment = await db
    .select({ id: payments.id })
    .from(payments)
    .where(eq(payments.referenceId, body.referenceId.trim()))
    .get();
  if (!payment) return c.json({ error: 'Payment reference not found' }, 404);

  await db
    .update(payments)
    .set({ status: 'pending', externalRef: utr })
    .where(eq(payments.id, payment.id));

  return c.json({ ok: true, message: `UTR ${utr} submitted for verification.` });
});

app.get('/api/payments/:id/receipt', async (c) => {
  const db = getDb(c.env.DB);
  const pay = await db
    .select()
    .from(payments)
    .where(eq(payments.id, c.req.param('id')))
    .get();
  if (!pay) return c.text('Receipt not found', 404);

  const inv = pay.invoiceNumber || pay.referenceId;
  return c.html(`<!doctype html>
<html><head><meta charset="utf-8"><title>Receipt ${inv}</title>
<style>body{font-family:system-ui,sans-serif;max-width:600px;margin:40px auto;padding:24px;color:#0f172a}
.box{border:1px solid #e2e8f0;border-radius:12px;padding:24px}.row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #f1f5f9}
.btn{margin-top:20px;padding:10px 16px;background:#0f172a;color:#fff;border:0;border-radius:8px;cursor:pointer}@media print{.btn{display:none}}</style></head>
<body><div class="box"><h2>Payment Receipt</h2><p style="color:#64748b;font-size:13px">${inv} · ${pay.createdAt}</p>
<div class="row"><span>Application</span><strong>${pay.appId}</strong></div>
<div class="row"><span>Tenant / Client</span><strong>${pay.tenantId}</strong></div>
<div class="row"><span>Plan</span><strong>${pay.planCode} (${pay.periodDays} days)</strong></div>
<div class="row"><span>Provider</span><strong>${pay.provider.toUpperCase()}</strong></div>
<div class="row"><span>Reference</span><strong>${pay.externalRef || pay.referenceId}</strong></div>
<div class="row"><span>Status</span><strong>${pay.status.toUpperCase()}</strong></div>
<div class="row"><span>Amount</span><strong>$${pay.amountUsd}${pay.amountInr ? ` / ₹${pay.amountInr}` : ''}</strong></div>
<button class="btn" onclick="window.print()">Print / Save PDF</button></div></body></html>`);
});

app.route('/api/admin', adminRoutes);

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runExpiryCron(env.DB));
  },
};
