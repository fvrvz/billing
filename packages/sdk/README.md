# @fvrvz/billing-sdk

Strict TypeScript client & HMAC-SHA256 webhook verification SDK for the FVRVZ central billing service (`pay-api.codefaraaz.workers.dev`).

## Usage

```ts
import { BillingClient, verifyWebhookSignature } from '@fvrvz/billing-sdk';

const billing = new BillingClient({
  baseUrl: 'https://pay-api.codefaraaz.workers.dev',
  hostedCheckoutBaseUrl: 'https://pay-app.codefaraaz.workers.dev',
  adminKey: env.BILLING_ADMIN_KEY,
});

const { plans } = await billing.listPlans('edai');
const checkoutUrl = billing.getHostedCheckoutUrl('edai', tenantId);
const valid = await verifyWebhookSignature(rawBody, signatureHeader, webhookSecret);
```
