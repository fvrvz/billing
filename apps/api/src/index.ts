import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { readSecret, type Env } from './types';
import { adminRoutes } from './lib/admin-routes';
import { runExpiryCron } from './lib/cron';
import { getRealtimeUsdToInrRate } from './lib/fx';
import { nextInvoiceNumber } from './lib/invoices';
import { capturePayPalOrder, createPayPalOrder } from './lib/paypal';
import { activateOrRenewSubscription } from './lib/subscriptions';
import { dispatchAppWebhook } from './lib/webhooks';

const app = new Hono<{ Bindings: Env }>();

app.use(
  '/api/*',
  cors({
    origin: '*',
    allowHeaders: ['Content-Type', 'Authorization', 'X-Admin-Key'],
    allowMethods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
  }),
);

app.get('/api/health', (c) => c.json({ ok: true, service: 'pay-service' }));

app.get('/api/fx/usd-inr', async (c) => {
  const fx = await getRealtimeUsdToInrRate(Number(c.env.USD_TO_INR_RATE || 85));
  return c.json(fx);
});

app.get('/api/plans', async (c) => {
  const appId = c.req.query('appId');
  const query = appId
    ? c.env.DB.prepare('SELECT * FROM plans WHERE app_id = ? AND is_active = 1 ORDER BY price_usd ASC').bind(appId)
    : c.env.DB.prepare('SELECT * FROM plans WHERE is_active = 1 ORDER BY app_id, price_usd ASC');
  const [{ results }, fx] = await Promise.all([
    query.all<{
      id: string;
      app_id: string;
      plan_code: string;
      name: string;
      price_usd: number;
      price_inr: number | null;
      duration_days: number;
      is_active: number;
      description?: string | null;
      features_json?: string | null;
    }>(),
    getRealtimeUsdToInrRate(Number(c.env.USD_TO_INR_RATE || 85)),
  ]);

  const plans = results.map((p) => {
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
  return c.json({ plans, usdToInrRate: fx.rate, fxSource: fx.source });
});

app.get('/api/subscriptions/:appId/:tenantId', async (c) => {
  const { appId, tenantId } = c.req.param();
  const [subscription, payments] = await Promise.all([
    c.env.DB.prepare('SELECT * FROM subscriptions WHERE app_id = ? AND tenant_id = ?')
      .bind(appId, tenantId)
      .first(),
    c.env.DB.prepare('SELECT * FROM payments WHERE app_id = ? AND tenant_id = ? ORDER BY created_at DESC LIMIT 20')
      .bind(appId, tenantId)
      .all(),
  ]);
  return c.json({ subscription: subscription || null, payments: payments.results });
});

app.post('/api/checkout/paypal/create', async (c) => {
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

  const plan = await c.env.DB.prepare(
    'SELECT * FROM plans WHERE app_id = ? AND plan_code = ? AND is_active = 1',
  )
    .bind(body.appId, body.planCode)
    .first<{ name: string; price_usd: number; duration_days: number }>();

  const amountUsd = Number(body.amountUsd ?? plan?.price_usd ?? 20);
  const durationDays = Number(body.durationDays ?? plan?.duration_days ?? 365);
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
    await c.env.DB.prepare(
      `INSERT INTO payments (id, app_id, tenant_id, plan_code, provider, status, amount_usd, reference_id, external_ref, period_days)
       VALUES (?, ?, ?, ?, 'paypal', 'pending', ?, ?, ?, ?)`,
    )
      .bind(crypto.randomUUID(), body.appId, body.tenantId, body.planCode, amountUsd, order.orderId, order.orderId, durationDays)
      .run();

    return c.json({ ...order, amountUsd, durationDays });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to create PayPal order';
    return c.json({ error: message }, message.includes('not configured') ? 503 : 502);
  }
});

app.get('/api/checkout/paypal/return', async (c) => {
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
    await c.env.DB.prepare(
      `UPDATE payments SET status = 'completed', external_ref = ?, invoice_number = ? WHERE reference_id = ?`,
    )
      .bind(capture.orderId, invoiceNumber, token)
      .run();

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
      const sep = redirect.includes('?') ? '&' : '?';
      return c.redirect(
        `${redirect}${sep}status=success&orderId=${encodeURIComponent(capture.orderId)}&invoice=${encodeURIComponent(invoiceNumber)}`,
      );
    }

    return c.html(
      `<html><body style="font-family:sans-serif;padding:48px;text-align:center;background:#f8fafc;">
        <h2 style="color:#059669;">Payment Confirmed</h2>
        <p>${appId} (${planCode}) is active for ${days} days.</p>
        <p style="font-size:13px;color:#475569;">Invoice: ${invoiceNumber} · Order: ${capture.orderId}</p>
      </body></html>`,
    );
  } catch (err) {
    console.error('PayPal capture error:', err);
    return c.html('<html><body><h2>Could not verify PayPal payment</h2></body></html>', 502);
  }
});

app.get('/api/checkout/paypal/cancel', (c) =>
  c.html('<html><body style="font-family:sans-serif;padding:48px;text-align:center;"><h2>Checkout Cancelled</h2></body></html>'),
);

app.post('/api/checkout/upi/intent', async (c) => {
  const upiId = await readSecret(c.env.UPI_ID);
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

  const plan = await c.env.DB.prepare(
    'SELECT * FROM plans WHERE app_id = ? AND plan_code = ? AND is_active = 1',
  )
    .bind(body.appId, body.planCode)
    .first<{ price_usd: number; price_inr: number | null; duration_days: number }>();

  const amountUsd = Math.max(1, Number(body.amountUsd ?? plan?.price_usd ?? 20));
  const durationDays = Number(body.durationDays ?? plan?.duration_days ?? 365);
  const fx = await getRealtimeUsdToInrRate(Number(c.env.USD_TO_INR_RATE || 85));
  const amountInr = Math.round(Number(body.amountInr ?? plan?.price_inr ?? amountUsd * fx.rate));
  const upiName = c.env.UPI_NAME?.trim() || 'Faraaz Pay';
  const referenceId = `PAY${Date.now().toString(36).toUpperCase()}`;
  const note = `${body.appId.toUpperCase()} ${body.planCode} [${referenceId}]`;
  const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(upiName)}&am=${amountInr.toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}&tr=${encodeURIComponent(referenceId)}`;

  await c.env.DB.prepare(
    `INSERT INTO payments (id, app_id, tenant_id, plan_code, provider, status, amount_usd, amount_inr, reference_id, period_days)
     VALUES (?, ?, ?, ?, 'upi', 'initiated', ?, ?, ?, ?)`,
  )
    .bind(crypto.randomUUID(), body.appId, body.tenantId, body.planCode, amountUsd, amountInr, referenceId, durationDays)
    .run();

  return c.json({ configured: true, referenceId, upiId, upiName, amountUsd, amountInr, durationDays, upiUri });
});

app.post('/api/checkout/upi/submit-utr', async (c) => {
  const body = await c.req.json<{ referenceId: string; utrNumber: string }>();
  const utr = body.utrNumber?.trim() || '';
  if (!body.referenceId || utr.length < 8) {
    return c.json({ error: 'referenceId and valid UTR (min 8 chars) are required' }, 400);
  }

  const payment = await c.env.DB.prepare('SELECT * FROM payments WHERE reference_id = ?')
    .bind(body.referenceId.trim())
    .first<{ id: string }>();
  if (!payment) return c.json({ error: 'Payment reference not found' }, 404);

  await c.env.DB.prepare(`UPDATE payments SET status = 'pending', external_ref = ? WHERE id = ?`)
    .bind(utr, payment.id)
    .run();

  return c.json({ ok: true, message: `UTR ${utr} submitted for verification.` });
});

app.get('/api/payments/:id/receipt', async (c) => {
  const pay = await c.env.DB.prepare('SELECT * FROM payments WHERE id = ?')
    .bind(c.req.param('id'))
    .first<{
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
      period_days: number;
      created_at: string;
    }>();
  if (!pay) return c.text('Receipt not found', 404);
  const inv = pay.invoice_number || pay.reference_id;
  return c.html(`<!doctype html>
<html><head><meta charset="utf-8"><title>Receipt ${inv}</title>
<style>body{font-family:system-ui,sans-serif;max-width:600px;margin:40px auto;padding:24px;color:#0f172a}
.box{border:1px solid #e2e8f0;border-radius:12px;padding:24px}.row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #f1f5f9}
.btn{margin-top:20px;padding:10px 16px;background:#0f172a;color:#fff;border:0;border-radius:8px;cursor:pointer}@media print{.btn{display:none}}</style></head>
<body><div class="box"><h2>Payment Receipt</h2><p style="color:#64748b;font-size:13px">${inv} · ${pay.created_at}</p>
<div class="row"><span>Application</span><strong>${pay.app_id}</strong></div>
<div class="row"><span>Tenant / Client</span><strong>${pay.tenant_id}</strong></div>
<div class="row"><span>Plan</span><strong>${pay.plan_code} (${pay.period_days} days)</strong></div>
<div class="row"><span>Provider</span><strong>${pay.provider.toUpperCase()}</strong></div>
<div class="row"><span>Reference</span><strong>${pay.external_ref || pay.reference_id}</strong></div>
<div class="row"><span>Status</span><strong>${pay.status.toUpperCase()}</strong></div>
<div class="row"><span>Amount</span><strong>$${pay.amount_usd}${pay.amount_inr ? ` / ₹${pay.amount_inr}` : ''}</strong></div>
<button class="btn" onclick="window.print()">Print / Save PDF</button></div></body></html>`);
});

app.route('/api/admin', adminRoutes);

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runExpiryCron(env.DB));
  },
};
