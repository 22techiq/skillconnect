# SkillConnect by McOwino

A global freelance marketplace starter built with GitHub Pages, Vercel serverless API gateway, Google Apps Script, Google Sheets and IntaSend.

## Included
- Responsive public marketplace landing page
- Registration/login UI for client and freelancer roles
- Project browsing, search, project posting and proposal submission
- Basic dashboard
- Apps Script backend and Sheets schema initializer
- Vercel API gateway and webhook endpoint
- Payment initiation and payment-event processing scaffolding
- Commission calculation, withdrawal requests, audit logs and notifications schema

## Important implementation status
This repository is a working foundation, not a production-certified escrow marketplace. Before public launch, complete the production checklist below. In particular, webhook authenticity verification, contract acceptance flow, delivery upload handling, admin moderation UI, messaging UI, password reset, rate limiting, account verification and provider-approved payout/escrow arrangements must be implemented and tested. Do not represent a browser redirect as proof of payment. Do not release funds automatically based solely on the client.

## 1. Create Google Sheet
Create a blank Google Sheet. Copy its ID from the URL. In Apps Script attached to the project (or standalone), paste `apps-script/Code.gs`.

In **Project Settings → Script Properties**, add:
- `SPREADSHEET_ID` = your spreadsheet ID
- `GATEWAY_SECRET` = a long random secret (32+ random bytes recommended)
- `INTASEND_SECRET_KEY` = your live IntaSend secret key (keep private)
- `INTASEND_BASE_URL` = `https://api.intasend.com`
- `PLATFORM_COMMISSION_RATE` = `0.10`
- `ADMIN_EMAILS` = comma-separated administrator emails

Run `setup()` once and authorize it.

Deploy Apps Script as a Web App:
- Execute as: **Me**
- Who has access: **Anyone**
The gateway secret is checked by Apps Script. Restrict access further if your deployment model supports it.

## 2. Deploy Vercel gateway
Import this repository into Vercel. Set:
- `APPS_SCRIPT_URL` = deployed Apps Script Web App URL ending `/exec`
- `GATEWAY_SECRET` = same value as Apps Script property
- `ALLOWED_ORIGIN` = your GitHub Pages origin, e.g. `https://YOURNAME.github.io`

Deploy. Your API base is `https://YOUR-VERCEL-PROJECT.vercel.app/api`.

Update `API_BASE` at the top of `public/app.js` to that exact base URL. For a custom domain, use its exact origin in `ALLOWED_ORIGIN`.

## 3. Deploy frontend
Push the `public/` contents to your GitHub Pages repository root (or configure Pages to publish `/public` through your deployment workflow). The `api/` folder and `vercel.json` must be deployed to Vercel from the repository root.

## 4. Configure IntaSend
Use the current IntaSend merchant dashboard/API documentation to configure collection credentials and webhook delivery to:
`https://YOUR-VERCEL-PROJECT.vercel.app/api/webhook`

The sample webhook handler is deliberately conservative. Before accepting real money, implement and verify the exact signature/authentication mechanism documented for your IntaSend account and test event types. Confirm the provider's current collection payload and status fields; do not assume all webhook payload versions are identical.

## 5. Smoke test
1. Register a client account.
2. Sign in and publish a project.
3. Register a separate freelancer account.
4. Submit a proposal.
5. Check the corresponding rows in Sheets.
6. Test IntaSend in the provider's approved test environment before enabling live collections.
7. Verify webhook idempotency, duplicate events, invalid signatures, failed payments and reconciliation.

## Security and production checklist
- Use a password KDF suitable for production (e.g. Argon2id/bcrypt in a trusted backend). Apps Script's SHA-256 example is a demo baseline and is not adequate for high-value production authentication.
- Add rate limiting, brute-force protection, email verification and password reset.
- Add strict CORS origin allowlist and CSRF protections where applicable.
- Implement server-side schema validation and authorization on every action.
- Implement idempotency keys and a payment reconciliation job.
- Store file uploads in controlled storage with type/size validation and malware scanning.
- Implement accepted proposals → contract creation and client approval flow.
- Implement delivery upload, revision requests, dispute resolution and admin moderation.
- Restrict sheet access to trusted administrators; do not share the database sheet publicly.
- Implement real provider-approved payout/escrow handling. Commission accounting is not itself escrow.
- Add privacy notice, terms, refund/dispute policy and applicable tax/compliance review.

## Data model
`setup()` creates Users, Sessions, Projects, Proposals, Contracts, Payments, Messages, Deliveries, Reviews, Withdrawals, Notifications, Disputes and AuditLogs tabs.
