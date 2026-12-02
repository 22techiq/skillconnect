# Configuration and deployment

## 1. Create the spreadsheet

Create a Google Sheet and copy its ID from its URL. The script creates these tabs:

- `Purchases`
- `PaymentEvents`

## 2. Add Apps Script

1. Open the spreadsheet.
2. Select Extensions → Apps Script.
3. Replace the editor contents with `Code.gs`.
4. Save.

## 3. Configure Script Properties

In Apps Script → Project Settings → Script Properties, add:

| Property | Value |
|---|---|
| `INTASEND_PUBLIC_KEY` | Your IntaSend publishable/public API key |
| `INTASEND_SECRET_KEY` | Your IntaSend secret API key (server only) |
| `INTASEND_VERIFY_URL` | Current invoice-status endpoint with `{invoice_id}` placeholder |

Do not put the secret key in the website embed code or GitHub repository.

## 4. Edit Code.gs

Set `CFG.SPREADSHEET_ID`.

In `PRODUCTS`, configure for each product:
- Unique project ID
- Display name
- Price in KES
- Exact permitted hostnames (no protocol or path)
- Private Google Drive ZIP file ID

Example:
`allowedHosts: ['myapp.example.com', 'www.myapp.example.com']`

The example domains and file IDs are placeholders.

## 5. Initialize

Select `initializeSystem` in the Apps Script editor and click Run. Authorize Sheets access.

## 6. Deploy as a web app

1. Deploy → New deployment → Web app.
2. Execute as: Me.
3. Who has access: Anyone (required for public checkout/webhooks).
4. Deploy and copy the `/exec` URL.

## 7. Embed in each application

Copy `embed.html` into the page where the source-code purchase button should appear.

Change:
- `PROJECT.id` to the matching product ID in `PRODUCTS`.
- `PROJECT.name` to the matching product name.
- `TRACKING_API` to your deployed Apps Script `/exec` URL.

## 8. IntaSend webhook and verification

Configure the IntaSend collection webhook to the deployed `/exec` URL as required by your IntaSend account.

Before live use:
1. Implement the current documented webhook signature/challenge validation.
2. Set `INTASEND_VERIFY_URL` to the correct invoice verification endpoint.
3. Adjust `verifyPaymentWithIntaSend_()` to the actual response fields.
4. Confirm the invoice is COMPLETE, the API reference matches, and amount/currency equal the server-side order.
5. Test duplicate, delayed, failed, and out-of-order webhook events.

The included webhook handler deliberately does not mark payments PAID unless
`verifyPaymentWithIntaSend_()` successfully verifies the invoice. This is a
safety measure: IntaSend API versions and response schemas can differ.

## 9. Configure private source files

Upload each project ZIP to Google Drive. Keep it private. Copy its file ID into
the corresponding product's `driveFileId`.

The Apps Script account must have permission to read those files.

## 10. Install delivery retries

After configuring and testing, run `installDeliveryRetryTrigger()` once.
It retries orders whose payment is PAID but email delivery failed.

## 11. Test

Use IntaSend sandbox credentials and a test product first. Confirm:
- Correct project ID and website saved.
- Correct server-controlled amount charged.
- Matching invoice verified server-side.
- Correct ZIP sent to buyer email.
- Delivery status changes to DELIVERED.
- Duplicate webhooks do not send duplicate files.

## Operational notes

- Gmail attachments have a 25 MB total message limit.
- A `DELIVERED` status means Gmail accepted the message for sending, not that
  the recipient opened or downloaded it.
- The browser-provided hostname is not strong proof of origin; it is an
  allowlist check, not authentication. Keep all prices and file IDs server-side.
- Add admin authentication and access controls before building an admin dashboard.
