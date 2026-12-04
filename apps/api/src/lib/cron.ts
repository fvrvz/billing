import { dispatchAppWebhook } from './webhooks';

interface SubRow {
  id: string;
  app_id: string;
  tenant_id: string;
  plan_code: string;
  status: string;
  ends_at: string | null;
}

export async function runExpiryCron(db: D1Database): Promise<{
  expiredCount: number;
  remindedCount: number;
}> {
  const { results: expiredRows } = await db
    .prepare(
      `SELECT id, app_id, tenant_id, plan_code, status, ends_at
       FROM subscriptions
       WHERE status = 'active' AND ends_at IS NOT NULL AND datetime(ends_at) <= datetime('now')`,
    )
    .all<SubRow>();

  for (const sub of expiredRows) {
    await db
      .prepare(`UPDATE subscriptions SET status = 'expired', updated_at = datetime('now') WHERE id = ?`)
      .bind(sub.id)
      .run();
    await dispatchAppWebhook(db, sub.app_id, {
      event: 'subscription.expired',
      appId: sub.app_id,
      tenantId: sub.tenant_id,
      planCode: sub.plan_code,
      endsAt: sub.ends_at,
    });
  }

  const { results: expiringSoon } = await db
    .prepare(
      `SELECT id, app_id, tenant_id, plan_code, status, ends_at
       FROM subscriptions
       WHERE status = 'active'
         AND ends_at IS NOT NULL
         AND datetime(ends_at) > datetime('now')
         AND datetime(ends_at) <= datetime('now', '+7 days')`,
    )
    .all<SubRow>();

  for (const sub of expiringSoon) {
    await dispatchAppWebhook(db, sub.app_id, {
      event: 'subscription.expiring_soon',
      appId: sub.app_id,
      tenantId: sub.tenant_id,
      planCode: sub.plan_code,
      endsAt: sub.ends_at,
    });
  }

  return { expiredCount: expiredRows.length, remindedCount: expiringSoon.length };
}
