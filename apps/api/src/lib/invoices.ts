export async function nextInvoiceNumber(db: D1Database): Promise<string> {
  const year = new Date().getUTCFullYear();
  const row = await db
    .prepare(
      `INSERT INTO invoice_counters (year, seq) VALUES (?, 1)
       ON CONFLICT(year) DO UPDATE SET seq = seq + 1
       RETURNING seq`,
    )
    .bind(year)
    .first<{ seq: number }>();
  const seq = row?.seq ?? 1;
  return `INV-${year}-${String(seq).padStart(4, '0')}`;
}
