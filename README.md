# Shared Payment & Subscription Service (`pay-service`)

Reusable multi-app Cloudflare Worker + D1 service for **PayPal**, **Direct UPI + UTR**, and **Subscription Lifecycle** across `edai`, `profilease`, `billease`, and future projects.

## Cloudflare Secrets Store (`default_secrets_store`)
This Worker binds secrets from your account-level Cloudflare Secrets Store (`8f5b2301a3844c98a2c5ec17c179b5c4`):
- `PAYPAL_CLIENT_ID`
- `PAYPAL_CLIENT_SECRET`
- `PAYPAL_ENV` (`sandbox` or `live`)
- `UPI_ID`
- `BILLING_ADMIN_KEY`

To add a secret to the vault:
```bash
npx wrangler secrets-store secret create 8f5b2301a3844c98a2c5ec17c179b5c4 \
  --name PAYPAL_CLIENT_ID --value "<value>" --scopes workers --remote
```
