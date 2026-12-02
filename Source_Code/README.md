# McOwino Universal Source Code Sales & Delivery

This package is a starter integration for selling multiple project ZIP files through
IntaSend, recording orders in Google Sheets, and emailing the corresponding ZIP
from private Google Drive storage after payment verification.

## Files

- `Code.gs` — Google Apps Script backend.
- `embed.html` — reusable purchase button snippet for each website.
- `CONFIGURATION.md` — setup and deployment instructions.

## Before going live

The package intentionally fails closed for payment verification. Configure
`INTASEND_VERIFY_URL` to the current invoice-status endpoint documented for your
IntaSend account and adjust `verifyPaymentWithIntaSend_()` to the exact response
schema. Do not mark an order paid from a browser redirect, checkout callback, or
unverified webhook payload.

Webhook authentication/signature validation must also match the current IntaSend
webhook documentation and account configuration. A shared challenge by itself
is not a substitute for server-side invoice verification.

Google Apps Script web apps have limitations around webhook responses and
cross-origin behavior. Test the exact IntaSend webhook flow in sandbox first.
For higher-volume production use, consider a Vercel serverless webhook endpoint
with signature verification and durable order locking.

Gmail attachments are limited in size (25 MB total message size). For larger
source-code archives, use expiring, order-specific download links instead of
email attachments.

## Setup

See `CONFIGURATION.md`.
