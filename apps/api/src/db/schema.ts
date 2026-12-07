import { sql } from 'drizzle-orm';
import { integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const apps = sqliteTable('apps', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  webhookUrl: text('webhook_url'),
  webhookSecret: text('webhook_secret'),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});

export const plans = sqliteTable(
  'plans',
  {
    id: text('id').primaryKey(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    planCode: text('plan_code').notNull(),
    name: text('name').notNull(),
    priceUsd: real('price_usd').notNull().default(0),
    priceInr: real('price_inr'),
    durationDays: integer('duration_days').notNull().default(365),
    description: text('description'),
    featuresJson: text('features_json'),
    isActive: integer('is_active').notNull().default(1),
  },
  (table) => [uniqueIndex('plans_app_code_unique').on(table.appId, table.planCode)],
);

export const subscriptions = sqliteTable(
  'subscriptions',
  {
    id: text('id').primaryKey(),
    appId: text('app_id').notNull(),
    tenantId: text('tenant_id').notNull(),
    planCode: text('plan_code').notNull(),
    status: text('status').notNull().default('active'),
    startsAt: text('starts_at')
      .notNull()
      .default(sql`(datetime('now'))`),
    endsAt: text('ends_at'),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [uniqueIndex('subscriptions_app_tenant_unique').on(table.appId, table.tenantId)],
);

export const payments = sqliteTable('payments', {
  id: text('id').primaryKey(),
  appId: text('app_id').notNull(),
  tenantId: text('tenant_id').notNull(),
  planCode: text('plan_code').notNull(),
  provider: text('provider').notNull(),
  status: text('status').notNull().default('pending'),
  amountUsd: real('amount_usd').notNull().default(0),
  amountInr: real('amount_inr').notNull().default(0),
  referenceId: text('reference_id').notNull(),
  externalRef: text('external_ref'),
  invoiceNumber: text('invoice_number'),
  notes: text('notes'),
  periodDays: integer('period_days').notNull().default(365),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});

export const invoiceCounters = sqliteTable('invoice_counters', {
  year: integer('year').primaryKey(),
  seq: integer('seq').notNull().default(0),
});

export const webhookDeliveries = sqliteTable('webhook_deliveries', {
  id: text('id').primaryKey(),
  appId: text('app_id').notNull(),
  event: text('event').notNull(),
  payload: text('payload').notNull(),
  statusCode: integer('status_code'),
  success: integer('success').notNull().default(0),
  attempts: integer('attempts').notNull().default(1),
  lastError: text('last_error'),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});
