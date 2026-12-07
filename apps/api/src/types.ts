export interface SecretStoreSecret {
  get(): Promise<string>;
}

export interface Env {
  DB: D1Database;
  UPI_NAME?: string;
  USD_TO_INR_RATE?: string;
  PAYPAL_CLIENT_ID?: SecretStoreSecret | string;
  PAYPAL_CLIENT_SECRET?: SecretStoreSecret | string;
  PAYPAL_ENV?: SecretStoreSecret | string;
  UPI_ID?: SecretStoreSecret | string;
  BILLING_ADMIN_KEY?: SecretStoreSecret | string;
  ADMIN_EMAIL?: SecretStoreSecret | string;
  ADMIN_PASSWORD?: SecretStoreSecret | string;
  AUTH_SECRET?: SecretStoreSecret | string;
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
  ADMIN_ALLOWED_ORIGINS?: string;
}

export async function readSecret(
  val: SecretStoreSecret | string | undefined,
): Promise<string> {
  if (!val) return '';
  if (typeof val === 'string') return val.trim();
  try {
    return (await val.get()).trim();
  } catch {
    return '';
  }
}
