/**
 * McOwino Universal Source Code Sales & Delivery
 * Google Apps Script + Google Sheets + Drive + Gmail + IntaSend
 *
 * IMPORTANT:
 * - Set Script Properties before deploying.
 * - Configure real IntaSend webhook verification according to your account/docs.
 * - Do not treat a browser redirect or frontend callback as proof of payment.
 * - For production, verify invoice/payment status server-to-server with IntaSend
 *   before marking an order PAID. The webhook challenge alone is not sufficient.
 */

const CFG = {
  SPREADSHEET_ID: 'PASTE_GOOGLE_SHEET_ID',
  PURCHASES: 'Purchases',
  EVENTS: 'PaymentEvents',
  CURRENCY: 'KES',
  INTASEND_CHECKOUT_URL: 'https://payment.intasend.com/api/v1/checkout/',
  INTASEND_API_BASE: 'https://payment.intasend.com/api/v1'
};

// Replace domains and Drive file IDs. Prices are controlled by this server catalogue.
const PRODUCTS = {
  PDFMASTER001: {
    name: 'PDFMaster',
    amount: 5000,
    currency: 'KES',
    allowedHosts: ['pdfmaster.example.com'],
    driveFileId: 'REPLACE_WITH_PRIVATE_DRIVE_FILE_ID'
  },
  RENTFLOW001: {
    name: 'RentFlow',
    amount: 5000,
    currency: 'KES',
    allowedHosts: ['rentflow.example.com'],
    driveFileId: 'REPLACE_WITH_PRIVATE_DRIVE_FILE_ID'
  },
  EVENTHUB001: {
    name: 'EventHub',
    amount: 5000,
    currency: 'KES',
    allowedHosts: ['eventhub.example.com'],
    driveFileId: 'REPLACE_WITH_PRIVATE_DRIVE_FILE_ID'
  }
};

const PURCHASE_HEADERS = [
  'Order ID', 'API Reference', 'Project ID', 'Project Name',
  'Website', 'Purchase Page', 'Page Title', 'Amount', 'Currency',
  'Buyer Name', 'Buyer Email', 'Buyer Phone', 'Payment Provider',
  'Customer Account', 'Payment Status', 'Invoice ID',
  'Transaction Reference', 'Created At', 'Paid At',
  'Delivery Status', 'Delivered At', 'Browser', 'Admin Notes'
];

const EVENT_HEADERS = [
  'Received At', 'Invoice ID', 'API Reference', 'Event State',
  'Amount', 'Currency', 'Provider', 'Raw Event'
];

function initializeSystem() {
  const ss = SpreadsheetApp.openById(CFG.SPREADSHEET_ID);
  ensureSheet_(ss, CFG.PURCHASES, PURCHASE_HEADERS);
  ensureSheet_(ss, CFG.EVENTS, EVENT_HEADERS);
  return 'Initialized. Add products and verify Script Properties before going live.';
}

function ensureSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sh;
}

function doGet() {
  return HtmlService.createHtmlOutput(
    '<h2>McOwino Source Code Sales API</h2><p>Service is running.</p>'
  );
}

/**
 * The frontend submits a normal POST form with action=createOrder.
 * IntaSend webhooks are also POSTed to this URL.
 */
function doPost(e) {
  try {
    const params = (e && e.parameter) || {};
    if (params.action === 'createOrder') return createOrder_(params);

    const raw = e && e.postData && e.postData.contents;
    if (raw) {
      const event = JSON.parse(raw);
      if (event.topic === 'collection_event') {
        processWebhook_(event);
        return json_( { success: true } );
      }
    }
    return json_({ success: false, message: 'Unsupported request' });
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    return json_({ success: false, message: 'Request could not be processed' });
  }
}

function createOrder_(p) {
  const productId = String(p.projectId || '').trim();
  const product = PRODUCTS[productId];
  if (!product) return errorHtml_('Unknown product.');

  const email = String(p.email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return errorHtml_('Enter a valid email address.');
  }

  const siteUrl = String(p.siteUrl || '');
  const host = extractHost_(siteUrl);
  if (!host || product.allowedHosts.indexOf(host) < 0) {
    return errorHtml_('This website is not authorized for this product.');
  }

  const props = PropertiesService.getScriptProperties();
  const publicKey = props.getProperty('INTASEND_PUBLIC_KEY');
  if (!publicKey) return errorHtml_('Payment gateway is not configured.');

  const ss = SpreadsheetApp.openById(CFG.SPREADSHEET_ID);
  const sh = ss.getSheetByName(CFG.PURCHASES);
  if (!sh) return errorHtml_('Database not initialized.');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);

  const orderId = Utilities.getUuid();
  const apiRef = 'MCO-' + Utilities.getUuid().replace(/-/g, '').toUpperCase();
  const createdAt = new Date();
  let row;

  try {
    sh.appendRow([
      orderId, apiRef, productId, product.name, siteUrl,
      String(p.pageUrl || '').slice(0, 1500),
      String(p.pageTitle || '').slice(0, 250),
      product.amount, product.currency,
      String(p.name || '').slice(0, 120), email,
      String(p.phone || '').slice(0, 40),
      '', '', 'PENDING', '', '', createdAt, '',
      'NOT DELIVERED', '', String(p.userAgent || '').slice(0, 500), ''
    ]);
    row = sh.getLastRow();
  } finally {
    lock.releaseLock();
  }

  const redirect = siteUrl.replace(/\/$/, '') +
    '/?purchase=return&reference=' + encodeURIComponent(apiRef);

  // IntaSend API key format and checkout fields should be confirmed
  // against the current API version enabled on your merchant account.
  const payload = {
    amount: product.amount,
    currency: product.currency,
    email: email,
    first_name: String(p.name || 'Customer').slice(0, 45),
    phone_number: String(p.phone || ''),
    api_ref: apiRef,
    redirect_url: redirect
  };

  try {
    const response = UrlFetchApp.fetch(CFG.INTASEND_CHECKOUT_URL, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'X-IntaSend-Public-API-Key': publicKey },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });

    const status = response.getResponseCode();
    const result = JSON.parse(response.getContentText() || '{}');
    const checkoutUrl = result.url || result.checkout_url;

    if (status < 200 || status >= 300 || !checkoutUrl) {
      throw new Error('IntaSend checkout creation failed: ' + status);
    }

    sh.getRange(row, 16).setValue(result.id || result.invoice_id || '');
    return redirectHtml_(checkoutUrl);
  } catch (err) {
    sh.getRange(row, 15).setValue('CHECKOUT ERROR');
    sh.getRange(row, 23).setValue(String(err.message || err));
    return errorHtml_('Unable to start checkout. Please contact support.');
  }
}

/**
 * Webhook processing.
 *
 * IMPORTANT PRODUCTION REQUIREMENT:
 * Implement the exact webhook authentication/signature validation supported
 * by your IntaSend account, then query IntaSend's invoice status endpoint
 * using INTASEND_SECRET_KEY. Do not rely on a browser event.
 *
 * This handler intentionally does NOT mark a payment PAID until the
 * server-side verification function returns a verified COMPLETE result.
 */
function processWebhook_(event) {
  const apiRef = String(event.api_ref || '');
  const invoiceId = String(event.invoice_id || '');
  if (!apiRef || !invoiceId) throw new Error('Missing reference/invoice ID');

  const ss = SpreadsheetApp.openById(CFG.SPREADSHEET_ID);
  const sh = ss.getSheetByName(CFG.PURCHASES);
  const ev = ss.getSheetByName(CFG.EVENTS);
  const rows = sh.getDataRange().getValues();

  let rowNum = -1;
  let order;
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][1]) === apiRef) {
      rowNum = i + 1;
      order = rows[i];
      break;
    }
  }
  if (rowNum < 0) throw new Error('Unknown order reference');

  ev.appendRow([
    new Date(), invoiceId, apiRef, String(event.state || ''),
    event.value || '', event.currency || '', event.provider || '',
    JSON.stringify(event).slice(0, 45000)
  ]);

  // Do not accept webhook fields alone as authoritative payment proof.
  const verified = verifyPaymentWithIntaSend_(invoiceId, apiRef, order);
  if (!verified) return;

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const current = sh.getRange(rowNum, 1, 1, PURCHASE_HEADERS.length).getValues()[0];
    if (String(current[14]) === 'PAID') {
      // A duplicate webhook may be used to recover delivery only if not delivered.
      if (String(current[19]) !== 'DELIVERED') deliverSourceCode_(rowNum);
      return;
    }

    sh.getRange(rowNum, 13).setValue(event.provider || '');
    sh.getRange(rowNum, 14).setValue(event.account || '');
    sh.getRange(rowNum, 15).setValue('PAID');
    sh.getRange(rowNum, 16).setValue(invoiceId);
    sh.getRange(rowNum, 17).setValue(
      event.mpesa_reference || event.provider_ref || ''
    );
    sh.getRange(rowNum, 19).setValue(new Date());
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }

  deliverSourceCode_(rowNum);
}

/**
 * Server-to-server payment verification.
 * Configure endpoint to the current IntaSend invoice status API for your account.
 * This intentionally fails closed until the endpoint/response mapping is configured.
 */
function verifyPaymentWithIntaSend_(invoiceId, apiRef, order) {
  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty('INTASEND_SECRET_KEY');
  const verifyUrl = props.getProperty('INTASEND_VERIFY_URL');

  if (!secret || !verifyUrl) {
    console.error('Set INTASEND_SECRET_KEY and INTASEND_VERIFY_URL before live use.');
    return false;
  }

  const url = verifyUrl.replace('{invoice_id}', encodeURIComponent(invoiceId));
  const resp = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: { 'Authorization': 'Bearer ' + secret },
    muteHttpExceptions: true
  });

  if (resp.getResponseCode() < 200 || resp.getResponseCode() >= 300) return false;

  const data = JSON.parse(resp.getContentText() || '{}');
  // Adjust these field names to the actual invoice verification response
  // documented for the API version enabled on your IntaSend account.
  const state = String(data.state || data.status || '').toUpperCase();
  const amount = Number(data.value != null ? data.value : data.amount);
  const currency = String(data.currency || '').toUpperCase();
  const ref = String(data.api_ref || data.reference || '');

  return state === 'COMPLETE' &&
    Math.abs(amount - Number(order[7])) < 0.001 &&
    currency === String(order[8]).toUpperCase() &&
    ref === apiRef;
}

/**
 * Send the purchased ZIP as an email attachment.
 * Gmail attachment limit applies (25 MB total message size).
 */
function deliverSourceCode_(rowNum) {
  const ss = SpreadsheetApp.openById(CFG.SPREADSHEET_ID);
  const sh = ss.getSheetByName(CFG.PURCHASES);
  const row = sh.getRange(rowNum, 1, 1, PURCHASE_HEADERS.length).getValues()[0];

  if (String(row[14]) !== 'PAID') throw new Error('Order is not paid.');
  if (String(row[19]) === 'DELIVERED') return;

  const product = PRODUCTS[String(row[2])];
  if (!product || !product.driveFileId ||
      product.driveFileId.indexOf('REPLACE_') === 0) {
    sh.getRange(rowNum, 20).setValue('DELIVERY FAILED');
    sh.getRange(rowNum, 23).setValue('Drive file ID not configured.');
    return;
  }

  const email = String(row[10] || '');
  if (!email) throw new Error('Buyer email missing.');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const status = String(sh.getRange(rowNum, 20).getValue());
    if (status === 'DELIVERED' || status === 'SENDING') return;
    sh.getRange(rowNum, 20).setValue('SENDING');
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }

  try {
    const file = DriveApp.getFileById(product.driveFileId);
    const blob = file.getBlob().setName(product.name + '-Source-Code.zip');

    GmailApp.sendEmail(
      email,
      'Your ' + product.name + ' source code - McOwino',
      'Hello ' + (row[9] || 'Customer') + ',\n\n' +
      'Your payment has been verified and your source code is attached.\n\n' +
      'Project: ' + product.name + '\n' +
      'Project ID: ' + row[2] + '\n' +
      'Website: ' + row[4] + '\n' +
      'Amount: ' + row[8] + ' ' + Number(row[7]).toLocaleString() + '\n' +
      'Payment reference: ' + row[1] + '\n' +
      'Invoice ID: ' + row[15] + '\n\n' +
      'Thank you for choosing McOwino.',
      { name: 'McOwino Source Code Sales', attachments: [blob] }
    );

    sh.getRange(rowNum, 20).setValue('DELIVERED');
    sh.getRange(rowNum, 21).setValue(new Date());
    sh.getRange(rowNum, 23).setValue('Emailed to ' + email);
  } catch (err) {
    sh.getRange(rowNum, 20).setValue('DELIVERY FAILED');
    sh.getRange(rowNum, 23).setValue(String(err.message || err));
    throw err;
  }
}

function retryFailedDeliveries() {
  const sh = SpreadsheetApp.openById(CFG.SPREADSHEET_ID).getSheetByName(CFG.PURCHASES);
  const rows = sh.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][14]) === 'PAID' &&
        String(rows[i][19]) === 'DELIVERY FAILED') {
      try { deliverSourceCode_(i + 1); } catch (err) { console.error(err); }
    }
  }
}

function installDeliveryRetryTrigger() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'retryFailedDeliveries') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('retryFailedDeliveries').timeBased().everyMinutes(15).create();
  return '15-minute delivery retry installed.';
}

function extractHost_(url) {
  const m = String(url).match(/^https?:\/\/([^/:?#]+)/i);
  return m ? m[1].toLowerCase() : '';
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function redirectHtml_(url) {
  const safe = JSON.stringify(url);
  return HtmlService.createHtmlOutput(
    '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Secure checkout</title><p>Redirecting to secure checkout...</p>' +
    '<script>location.replace(' + safe + ');</script>'
  );
}

function errorHtml_(message) {
  return HtmlService.createHtmlOutput(
    '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<h2>Unable to continue</h2><p>' +
    String(message).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])) +
    '</p>'
  );
}
