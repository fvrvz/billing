import { and, eq, sql } from 'drizzle-orm';
import { getDb, subscriptions } from '../db';

export async function activateOrRenewSubscription(
  d1: D1Database,
  params: { appId: string; tenantId: string; planCode: string; durationDays: number },
) {
  const db = getDb(d1);
  const daysModifier = `+${params.durationDays} days`;

  await db
    .insert(subscriptions)
    .values({
      id: crypto.randomUUID(),
      appId: params.appId,
      tenantId: params.tenantId,
      planCode: params.planCode,
      status: 'active',
      startsAt: sql`datetime('now')`,
      endsAt: sql`datetime('now', ${daysModifier})`,
      updatedAt: sql`datetime('now')`,
    })
    .onConflictDoUpdate({
      target: [subscriptions.appId, subscriptions.tenantId],
      set: {
        planCode: params.planCode,
        status: 'active',
        endsAt: sql`CASE
          WHEN ${subscriptions.endsAt} IS NOT NULL AND datetime(${subscriptions.endsAt}) > datetime('now')
            THEN datetime(${subscriptions.endsAt}, ${daysModifier})
          ELSE datetime('now', ${daysModifier})
        END`,
        updatedAt: sql`datetime('now')`,
      },
    });

  return db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.appId, params.appId), eq(subscriptions.tenantId, params.tenantId)))
    .get();
}
