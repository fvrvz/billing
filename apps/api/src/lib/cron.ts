import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { getDb, subscriptions } from '../db';
import { dispatchAppWebhook } from './webhooks';

export async function runExpiryCron(d1: D1Database): Promise<{
  expiredCount: number;
  remindedCount: number;
}> {
  const db = getDb(d1);

  const expiredRows = await db
    .select({
      id: subscriptions.id,
      appId: subscriptions.appId,
      tenantId: subscriptions.tenantId,
      planCode: subscriptions.planCode,
      endsAt: subscriptions.endsAt,
    })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.status, 'active'),
        isNotNull(subscriptions.endsAt),
        sql`datetime(${subscriptions.endsAt}) <= datetime('now')`,
      ),
    )
    .all();

  for (const sub of expiredRows) {
    await db
      .update(subscriptions)
      .set({ status: 'expired', updatedAt: sql`datetime('now')` })
      .where(eq(subscriptions.id, sub.id));

    await dispatchAppWebhook(d1, sub.appId, {
      event: 'subscription.expired',
      appId: sub.appId,
      tenantId: sub.tenantId,
      planCode: sub.planCode,
      endsAt: sub.endsAt,
    });
  }

  const expiringSoon = await db
    .select({
      id: subscriptions.id,
      appId: subscriptions.appId,
      tenantId: subscriptions.tenantId,
      planCode: subscriptions.planCode,
      endsAt: subscriptions.endsAt,
    })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.status, 'active'),
        isNotNull(subscriptions.endsAt),
        sql`datetime(${subscriptions.endsAt}) > datetime('now')`,
        sql`datetime(${subscriptions.endsAt}) <= datetime('now', '+7 days')`,
      ),
    )
    .all();

  for (const sub of expiringSoon) {
    await dispatchAppWebhook(d1, sub.appId, {
      event: 'subscription.expiring_soon',
      appId: sub.appId,
      tenantId: sub.tenantId,
      planCode: sub.planCode,
      endsAt: sub.endsAt,
    });
  }

  return { expiredCount: expiredRows.length, remindedCount: expiringSoon.length };
}
