export async function activateOrRenewSubscription(
  db: D1Database,
  params: { appId: string; tenantId: string; planCode: string; durationDays: number },
) {
  await db
    .prepare(
      `INSERT INTO subscriptions (id, app_id, tenant_id, plan_code, status, starts_at, ends_at, updated_at)
       VALUES (?, ?, ?, ?, 'active', datetime('now'), datetime('now', '+' || ? || ' days'), datetime('now'))
       ON CONFLICT(app_id, tenant_id) DO UPDATE SET
         plan_code = excluded.plan_code,
         status = 'active',
         ends_at = CASE
           WHEN subscriptions.ends_at IS NOT NULL AND datetime(subscriptions.ends_at) > datetime('now')
             THEN datetime(subscriptions.ends_at, '+' || ? || ' days')
           ELSE datetime('now', '+' || ? || ' days')
         END,
         updated_at = datetime('now')`,
    )
    .bind(
      crypto.randomUUID(),
      params.appId,
      params.tenantId,
      params.planCode,
      params.durationDays,
      params.durationDays,
      params.durationDays,
    )
    .run();

  return db
    .prepare('SELECT * FROM subscriptions WHERE app_id = ? AND tenant_id = ?')
    .bind(params.appId, params.tenantId)
    .first();
}
