import { sql } from 'drizzle-orm';
import { getDb, invoiceCounters } from '../db';

export async function nextInvoiceNumber(d1: D1Database): Promise<string> {
  const db = getDb(d1);
  const year = new Date().getUTCFullYear();
  const [row] = await db
    .insert(invoiceCounters)
    .values({ year, seq: 1 })
    .onConflictDoUpdate({
      target: invoiceCounters.year,
      set: { seq: sql`${invoiceCounters.seq} + 1` },
    })
    .returning({ seq: invoiceCounters.seq });

  const seq = row?.seq ?? 1;
  return `INV-${year}-${String(seq).padStart(4, '0')}`;
}
