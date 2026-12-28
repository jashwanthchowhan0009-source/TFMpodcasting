/**
 * The Founder Mafia — backend (Google Apps Script)
 *
 * Saves seat bookings, community joins and guest pitches to the Google Sheet
 * "The Founder Mafia — Bookings & Pitches", and runs the Razorpay payment flow for ₹999 TFM Community memberships.
 *
 * Endpoints — every request goes to the Web app URL (ending in /exec); the body's "action" picks the step:
 *   POST { type, name, age, email, mobile, startup }                       save a booking / join / pitch
 *   POST { action: 'create-order', booking_id }                            create a Razorpay order for a booking
 *   POST { action: 'verify-payment', booking_id, razorpay_order_id,
 *          razorpay_payment_id, razorpay_signature }                       verify Checkout's signature, mark paid
 *   GET                                                                    { booked } count for a "seats left" counter
 *
 * Secrets — never in content.js, never on GitHub. Apps Script → Project Settings (gear icon) → Script Properties:
 *   RAZORPAY_KEY_ID       rzp_test_…  (rzp_live_… when you go live)
 *   RAZORPAY_KEY_SECRET   the secret shown once when you generated the key
 *
 * SETUP (about 5 minutes, one time). This one file runs every payment: TFM membership, the A&V pitch form,
 * all six Conclave passes, the pass emails and the entry scanner.
 *   1. Google Sheet → Extensions → Apps Script. Delete the old code, paste this whole file, Save.
 *   2. Only if they are not there yet: Project Settings → Script Properties → add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.
 *   3. Choose "setup" in the function menu → Run → allow access. The log shows your GATE CODE.
 *   4. Deploy → Manage deployments → pencil → Version: New version → Deploy. (Same web address, nothing to change on the site.)
 * To change a price: edit CONCLAVE_PRICES below and content.js → conclave.prices, then do step 4 again.
 */

const SHEETS = { booking: 'Seat bookings', pitch: 'Guest pitches', join: 'Community members' };
const SEAT_PRICE = 999;          // ₹ one-time TFM Community membership — keep in sync with content.js
const CURRENCY = 'INR';
const RZP = 'https://api.razorpay.com/v1';

// "Seat bookings" columns (1-based)
const COL = { at: 1, id: 2, name: 3, age: 4, email: 5, mobile: 6, startup: 7, seats: 8, amount: 9, status: 10, confirmed: 11, orderId: 12, paymentId: 13, paidAt: 14 };
const PAY_HEADERS = ['Razorpay order ID', 'Razorpay payment ID', 'Paid at'];

/** Run this once. It prepares everything; running it again is safe. */
function setup() {
  if (SpreadsheetApp.getActive().getSheetByName(SHEETS.booking)) setupPayments();
  setupConclave();
}

/* ───────────────────────── routing ───────────────────────── */

function doPost(e) {
  let data;
  try { data = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return json({ ok: false, error: 'Bad request.' }); }
  // The step comes in the body ({ action: 'create-order' }) — browsers can't reach /exec/<path> URLs
  // cross-origin — with ?action= and /exec/<path> still accepted.
  const route = String(data.action || (e && e.parameter && e.parameter.action) || (e && e.pathInfo) || '').replace(/^\/+|\/+$/g, '');
  try {
    if (route === 'create-order') return json(createOrder(data));
    if (route === 'verify-payment') return json(verifyPayment(data));
    if (route === 'conclave-register') return json(conclaveRegister(data));
    if (route === 'conclave-order') return json(conclaveOrder(data));
    if (route === 'conclave-verify') return json(conclaveVerify(data));
    if (route === 'conclave-pass') return json(conclavePass(data));
    if (route === 'conclave-qr') return json(conclaveQr(data));
    if (route === 'conclave-health') return json(conclaveHealth());
    if (route === 'conclave-open') return json(conclaveOpen());
    if (route === 'conclave-status') return json(conclaveStatus(data));
    if (route === 'gate-login') return json(gateLogin(data));
    if (route === 'gate-scan') return json(gateScan(data));
    if (route === 'gate-undo') return json(gateUndo(data));
    if (route === '') return json(saveForm(data));
    return json({ ok: false, error: 'Unknown endpoint.' });
  } catch (err) {
    console.error(route || 'save', err && err.stack || err);
    return json({ ok: false, error: route ? 'Payment service is unavailable. Please try again in a minute.' : 'Could not save right now. Please try again.' });
  }
}

function doGet() {
  const sheet = SpreadsheetApp.getActive().getSheetByName(SHEETS.booking);
  return json({ ok: true, booked: sheet ? Math.max(0, sheet.getLastRow() - 1) : 0 });
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ───────────────────────── forms ───────────────────────── */

function saveForm(data) {
  if (data.website) return { ok: true, id: 'ignored' }; // spam trap: the hidden field real people never fill
  const type = SHEETS[data.type] ? data.type : 'booking';
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = SpreadsheetApp.getActive().getSheetByName(SHEETS[type]);
    if (!sheet) return { ok: false, error: 'Sheet tab "' + SHEETS[type] + '" not found.' };
    const now = new Date();
    const id = ({ pitch: 'P-', join: 'M-', booking: 'S-' })[type] + Utilities.formatDate(now, 'Asia/Kolkata', 'yyMMdd') + '-' +
      Math.random().toString(36).slice(2, 6).toUpperCase();

    if (type === 'booking' || type === 'join') {
      // Check the number as typed (+91 88970 04533 is fine), then store digits only.
      const rawMobile = String(data.mobile == null ? '' : data.mobile).trim();
      const mobile = rawMobile.replace(/\D/g, '').replace(/^91(\d{10})$/, '$1').replace(/^0(\d{10})$/, '$1');
      const name = clean(data.name, 80), email = clean(data.email, 120);
      const age = parseInt(data.age, 10);
      if (!name || !/^\S+@\S+\.\S+$/.test(email) || !/^[0-9+\-\s()]{8,20}$/.test(rawMobile) || mobile.length < 8 || mobile.length > 15 || !(age >= 13 && age <= 100)) {
        return { ok: false, error: 'Please fill in your name, a valid age, email and mobile number.' };
      }
      if (type === 'join') sheet.appendRow([now, id, name, age, email, mobile, clean(data.startup, 120), 'New']);
      else sheet.appendRow([now, id, name, age, email, mobile, clean(data.startup, 120), 1, SEAT_PRICE, 'Pending', false, '', '', '']);
    } else {
      const name = clean(data.name, 80), email = clean(data.email, 120);
      if (!name || !/^\S+@\S+\.\S+$/.test(email)) return { ok: false, error: 'Please fill in your name and a valid email.' };
      sheet.appendRow([now, id, name, clean(data.company, 120), email, clean(data.stage, 60), clean(data.story, 4000), 'Pending']);
    }
    return { ok: true, id: id };
  } finally {
    lock.releaseLock();
  }
}

// Text that starts with = + - @ would run as a formula in Sheets; prefix it with ' so it stays text.
function clean(v, max) {
  return String(v == null ? '' : v).replace(/^[=+\-@]/, "'$&").trim().slice(0, max || 200);
}

/* ───────────────────────── payments ───────────────────────── */

/**
 * POST /create-order  { booking_id }
 * The amount is never taken from the browser: it is worked out here from the booking (members × ₹999),
 * converted to paise (× 100), so nobody can pay ₹1 for a seat by editing the request.
 */
function createOrder(data) {
  const keys = rzpKeys();
  const bookingId = String(data.booking_id || '').trim();
  if (!/^S-\d{6}-[A-Z0-9]{4}$/.test(bookingId)) return { ok: false, error: 'Booking not found.' };

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const row = findBooking(bookingId);
    if (!row) return { ok: false, error: 'Booking not found.' };
    if (row.status === 'Paid') return { ok: false, paid: true, error: 'This seat is already paid for.' };

    const seats = Math.max(1, parseInt(row.seats, 10) || 1);
    const amount = seats * SEAT_PRICE * 100; // ₹ → paise

    // Reuse the booking's open order on a retry, so one seat never has two live orders.
    let order = null;
    if (row.orderId) {
      const existing = rzp('get', '/orders/' + row.orderId, null, keys);
      if (existing.ok && existing.body.status !== 'paid' && existing.body.amount === amount) order = existing.body;
      if (existing.ok && existing.body.status === 'paid') {
        reconcileRow(row, keys);
        return { ok: false, paid: true, error: 'This seat is already paid for.' };
      }
    }
    if (!order) {
      const created = rzp('post', '/orders', {
        amount: amount,
        currency: CURRENCY,
        receipt: bookingId,
        notes: { booking_id: bookingId, name: row.name, email: row.email },
      }, keys);
      if (!created.ok) {
        console.error('create order failed', created.code, created.text);
        return { ok: false, error: 'Could not start the payment. Please try again.' };
      }
      order = created.body;
      row.range(COL.orderId).setValue(order.id);
    }

    return {
      ok: true,
      key_id: keys.id,            // the Key ID is public by design; the secret never leaves this script
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      booking_id: bookingId,
      prefill: { name: row.name, email: row.email, contact: contactFor(row.mobile) },
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * POST /verify-payment  { booking_id, razorpay_order_id, razorpay_payment_id, razorpay_signature }
 * 1. Recompute HMAC-SHA256(order_id + "|" + payment_id) with the Key Secret and compare it in constant time.
 * 2. Check the order belongs to this booking.
 * 3. Ask Razorpay for the payment itself (amount, order, status) and capture it if it is only authorised.
 * Only then is the seat marked Paid.
 */
function verifyPayment(data) {
  const keys = rzpKeys();
  const bookingId = String(data.booking_id || '').trim();
  const orderId = String(data.razorpay_order_id || '');
  const paymentId = String(data.razorpay_payment_id || '');
  const signature = String(data.razorpay_signature || '');
  if (!orderId || !paymentId || !signature) return { ok: false, error: 'Missing payment details.' };

  const expected = hmacHex(orderId + '|' + paymentId, keys.secret);
  if (!safeEqual(expected, signature)) return { ok: false, error: 'Payment could not be verified.' };

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const row = findBooking(bookingId);
    if (!row || row.orderId !== orderId) return { ok: false, error: 'Payment does not match this booking.' };
    if (row.status === 'Paid' && row.paymentId === paymentId) return { ok: true, status: 'paid', booking_id: bookingId, payment_id: paymentId };

    const payment = settlePayment(paymentId, orderId, row, keys);
    if (!payment) return { ok: false, error: 'Payment was not completed. You have not been charged twice — please try again.' };
    markPaid(row, payment.id);
    return { ok: true, status: 'paid', booking_id: bookingId, payment_id: payment.id };
  } finally {
    lock.releaseLock();
  }
}

/** Fetches the payment from Razorpay, checks it belongs to the order and the right amount, captures if needed. */
function settlePayment(paymentId, orderId, row, keys) {
  const got = rzp('get', '/payments/' + paymentId, null, keys);
  if (!got.ok) return null;
  let p = got.body;
  const amount = (Math.max(1, parseInt(row.seats, 10) || 1)) * SEAT_PRICE * 100;
  if (p.order_id !== orderId || p.amount !== amount || p.currency !== CURRENCY) return null;
  if (p.status === 'authorized') {
    const cap = rzp('post', '/payments/' + paymentId + '/capture', { amount: amount, currency: CURRENCY }, keys);
    if (!cap.ok) return null;
    p = cap.body;
  }
  return p.status === 'captured' ? p : null;
}

function markPaid(row, paymentId) {
  row.range(COL.status).setValue('Paid');
  row.range(COL.confirmed).setValue(true);
  row.range(COL.paymentId).setValue(paymentId);
  row.range(COL.paidAt).setValue(new Date());
}

/**
 * Runs every 10 minutes (set up by setupPayments). For every unpaid booking that has an order,
 * asks Razorpay whether a payment was captured — so a seat is recorded as Paid even if the buyer
 * closed the browser before the website could confirm it. This replaces a webhook: Apps Script
 * cannot read Razorpay's X-Razorpay-Signature header, so a webhook here could not be authenticated.
 */
function reconcilePayments() {
  const keys = rzpKeys();
  const sheet = SpreadsheetApp.getActive().getSheetByName(SHEETS.booking);
  if (!sheet || sheet.getLastRow() < 2) return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    const values = sheet.getRange(2, 1, sheet.getLastRow() - 1, COL.paidAt).getValues();
    values.forEach((v, i) => {
      if (v[COL.orderId - 1] && v[COL.status - 1] !== 'Paid') reconcileRow(rowFrom(sheet, i + 2, v), keys);
    });
  } finally {
    lock.releaseLock();
  }
}

function reconcileRow(row, keys) {
  const list = rzp('get', '/orders/' + row.orderId + '/payments', null, keys);
  if (!list.ok) return false;
  const items = (list.body.items || []).filter((p) => p.status === 'captured' || p.status === 'authorized');
  for (const p of items) {
    const settled = settlePayment(p.id, row.orderId, row, keys);
    if (settled) { markPaid(row, settled.id); return true; }
  }
  return false;
}

/** Run once from the editor. Adds the payment columns and the 10-minute reconcile trigger. */
function setupPayments() {
  rzpKeys(); // fails loudly here if the Script Properties are missing
  const sheet = SpreadsheetApp.getActive().getSheetByName(SHEETS.booking);
  sheet.getRange(1, COL.orderId, 1, PAY_HEADERS.length).setValues([PAY_HEADERS]).setFontWeight('bold');
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'reconcilePayments')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('reconcilePayments').timeBased().everyMinutes(10).create();
  console.log('Payments ready: columns added, reconcile runs every 10 minutes.');
}

/* ───────────────────────── helpers ───────────────────────── */

function rzpKeys() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('RAZORPAY_KEY_ID');
  const secret = props.getProperty('RAZORPAY_KEY_SECRET');
  if (!id || !secret) throw new Error('Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Project Settings → Script Properties.');
  return { id: id, secret: secret };
}

function rzp(method, path, payload, keys) {
  const opts = {
    method: method,
    headers: { Authorization: 'Basic ' + Utilities.base64Encode(keys.id + ':' + keys.secret) },
    muteHttpExceptions: true,
  };
  if (payload) { opts.contentType = 'application/json'; opts.payload = JSON.stringify(payload); }
  const res = UrlFetchApp.fetch(RZP + path, opts);
  const code = res.getResponseCode();
  const text = res.getContentText();
  let body = {};
  try { body = JSON.parse(text); } catch (err) {}
  return { ok: code >= 200 && code < 300, code: code, body: body, text: text };
}

function findBooking(bookingId) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(SHEETS.booking);
  if (!sheet || sheet.getLastRow() < 2) return null;
  const hit = sheet.getRange(2, COL.id, sheet.getLastRow() - 1, 1).createTextFinder(bookingId).matchEntireCell(true).findNext();
  if (!hit) return null;
  const r = hit.getRow();
  return rowFrom(sheet, r, sheet.getRange(r, 1, 1, COL.paidAt).getValues()[0]);
}

function rowFrom(sheet, r, v) {
  return {
    r: r,
    id: String(v[COL.id - 1]),
    name: String(v[COL.name - 1]),
    email: String(v[COL.email - 1]),
    mobile: String(v[COL.mobile - 1]),
    seats: v[COL.seats - 1],
    status: String(v[COL.status - 1]),
    orderId: String(v[COL.orderId - 1] || ''),
    paymentId: String(v[COL.paymentId - 1] || ''),
    range: (c) => sheet.getRange(r, c),
  };
}

// Razorpay prefill wants the country code: "98765 43210" → "+919876543210"
function contactFor(mobile) {
  const digits = String(mobile).replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  if (/^\d{10}$/.test(digits)) return '+91' + digits;
  if (/^91\d{10}$/.test(digits)) return '+' + digits;
  return digits;
}

function hmacHex(message, secret) {
  return Utilities.computeHmacSha256Signature(message, secret)
    .map((b) => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* ───────────────────────── TFM Startup Conclave ─────────────────────────
 * The portal at /conclave. One tab, "Conclave registrations", one row per person or stall.
 *   { action: 'conclave-register', category, …fields, file }   save the details, status Pending
 *   { action: 'conclave-order', id }                           create a Razorpay order at the server's price
 *   { action: 'conclave-verify', id, razorpay_… }              verify, mark Paid, email the pass
 *   { action: 'conclave-pass', id, sig }                       is this pass real and paid? (the QR on the pass)
 *   { action: 'conclave-qr', id, key }                         a one-time Razorpay UPI QR for this registration
 *   { action: 'conclave-open' }                              which categories are full
 *   { action: 'conclave-status', id, key }                     has it been paid yet? (the page asks while the QR is open)
 *   { action: 'gate-login' | 'gate-scan' | 'gate-undo', code } the entry scanner at /gate
 *
 * Limits: CONCLAVE_LIMITS below. When that many are Paid, the site shows "Registrations full" and no new payment can
 * start. While someone is paying, their place is held for 25 minutes. To free a place (a refund, say), change that row's
 * Status from Paid to Cancelled. To pause a category yourself, set its limit to 0 and deploy a new version.
 *
 * The QR on the page needs "QR Codes" switched on for your Razorpay account (ask Razorpay Support to enable
 * UPI QR codes for the API). Until then the page opens Razorpay's own payment window, which works the same way.
 */

// ₹ — keep in sync with content.js → conclave.prices. This list decides what is charged.
const CONCLAVE_PRICES = { attendee: 499, vip: 2999, startup: 10000, food: 10000, pitch: 8000 };
// How many can be sold. A stall counts once, however many people work it.
const CONCLAVE_LIMITS = { attendee: 3500, vip: 150, startup: 50, food: 5, pitch: 15 };
const CONCLAVE_NAMES = { attendee: 'Attendee Pass', vip: 'VIP Entry', startup: 'Startup Stall', food: 'Food Stall', pitch: 'Startup Pitching' };
const CONCLAVE_VERSION = '28 Dec, limits';
const CONCLAVE_EVENT = 'TFM Startup Conclave 2027';
const CONCLAVE_URL = 'https://thefoundermafia.com/conclave.html';
const CONCLAVE_TAB = 'Conclave registrations';
const CONCLAVE_FOLDER = 'TFM Conclave one-pagers';

// [key, column heading, max length]. Add new columns at the end only. (lang, bio, past, willing and payMail are no longer used.)
const CC = [
  ['at', 'Registered at'], ['id', 'Registration ID'], ['category', 'Category'], ['status', 'Status'], ['amount', 'Amount (₹)'],
  ['name', 'Name', 60], ['mobile', 'WhatsApp'], ['email', 'Email', 120], ['city', 'City', 60], ['who', 'They are a', 40],
  ['role', 'Role / designation', 80], ['org', 'Startup / company / college', 100], ['oneline', 'One line / talk topic', 160],
  ['stage', 'Stage', 40], ['sector', 'Sector', 60], ['show', 'Showing / serving / problem / takeaway', 600], ['goal', 'Looking for', 80],
  ['people', 'People', 20], ['power', 'Power / cooking / slides', 20], ['veg', 'Menu type', 20], ['fssai', 'FSSAI number', 14],
  ['lang', 'Talk language', 20], ['bio', 'Speaker intro', 500], ['past', 'Past talk', 200], ['link', 'Link', 200],
  ['invited', 'Invited by', 80], ['needs', 'Arrangements', 400], ['heard', 'Heard from', 40], ['file', 'One-pager'],
  ['orderId', 'Razorpay order ID'], ['paymentId', 'Razorpay payment ID'], ['paidAt', 'Paid at'], ['pass', 'Pass link'], ['emailed', 'Pass emailed'],
  ['qrId', 'Razorpay QR ID'], ['admits', 'Admits'], ['entered', 'Entered'], ['firstIn', 'First entry'], ['lastIn', 'Last entry'], ['lastGate', 'Last gate'], ['willing', 'Willing to pay (speech)', 5], ['payMail', 'Payment link emailed'], ['hold', 'Place held until'],
];
const CI = {}; CC.forEach((c, i) => { CI[c[0]] = i + 1; });
const CONCLAVE_REQUIRED = {
  attendee: ['who', 'goal'], vip: ['role', 'org', 'goal'], startup: ['org', 'role', 'oneline', 'stage', 'sector', 'show', 'people', 'power'],
  food: ['org', 'role', 'show', 'veg', 'fssai', 'people', 'power'], pitch: ['org', 'who', 'oneline', 'stage', 'sector', 'show', 'goal', 'people'],
};

/** Run once from the editor, then deploy a new version. */
function setupConclave() {
  rzpKeys();
  const props = PropertiesService.getScriptProperties();
  conclaveSecret();
  if (!props.getProperty('GATE_CODE')) props.setProperty('GATE_CODE', Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase());
  conclaveSheet().getRange(1, 1, 1, CC.length).setValues([CC.map((c) => c[1])]).setFontWeight('bold');
  gateLog();
  conclaveFolder();
  MailApp.getRemainingDailyQuota(); // asks for the email permission now, not on the first sale
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'reconcileConclave').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('reconcileConclave').timeBased().everyMinutes(10).create();
  console.log('GATE CODE for the entry scanner (thefoundermafia.com/gate): ' + props.getProperty('GATE_CODE'));
  console.log('Conclave ready. Now: Deploy → Manage deployments → Edit → New version.');
}

function conclaveSheet() {
  const book = SpreadsheetApp.getActive();
  let sheet = book.getSheetByName(CONCLAVE_TAB);
  if (!sheet) {
    sheet = book.insertSheet(CONCLAVE_TAB);
    conclaveWiden(sheet);
    sheet.getRange(1, 1, 1, CC.length).setValues([CC.map((c) => c[1])]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  conclaveWiden(sheet);
  return sheet;
}

// A new tab has 26 columns; this one needs more.
function conclaveWiden(sheet) {
  const have = sheet.getMaxColumns();
  if (have < CC.length) sheet.insertColumnsAfter(have, CC.length - have);
}

/* ── limits ── */

const CONCLAVE_HOLD = 25 * 60 * 1000; // a little longer than the 20 minutes a payment stays open

function conclaveSeats() {
  const sheet = conclaveSheet(), n = sheet.getLastRow() - 1, now = Date.now(), out = {};
  Object.keys(CONCLAVE_NAMES).forEach((t) => { out[t] = { paid: 0, held: 0 }; });
  if (n < 1) return out;
  const holds = sheet.getRange(2, CI.hold, n, 1).getValues();
  sheet.getRange(2, CI.category, n, 2).getValues().forEach((v, i) => {
    const t = Object.keys(CONCLAVE_NAMES).filter((k) => CONCLAVE_NAMES[k] === v[0])[0];
    if (!t) return;
    if (v[1] === 'Paid') out[t].paid += 1;
    else if (v[1] === 'Pending' && holds[i][0] && new Date(holds[i][0]).getTime() > now) out[t].held += 1;
  });
  return out;
}

/** null when there is a place left, otherwise the answer to send back. */
function conclaveNoSeat(type) {
  const s = conclaveSeats()[type], max = CONCLAVE_LIMITS[type];
  if (s.paid >= max) return { ok: false, full: true, error: 'Registrations are full for ' + CONCLAVE_NAMES[type] + '.' };
  if (s.paid + s.held >= max) return { ok: false, error: 'The last places are being paid for right now. Please try again in about 20 minutes, in case one opens up. Nothing has been charged.' };
  return null;
}

/** Call with the lock held, before opening a payment. Keeps the row's own place, or takes a free one. */
function conclaveHoldSeat(row) {
  const mine = row.hold && new Date(row.hold).getTime() > Date.now();
  const no = mine ? null : conclaveNoSeat(row.type);
  if (!no) row.set('hold', new Date(Date.now() + CONCLAVE_HOLD));
  return no;
}

/** Which categories are full, for the site. No numbers are given out. */
function conclaveOpen() {
  const cache = CacheService.getScriptCache(), had = cache.get('conclave-full');
  if (had) return { ok: true, full: JSON.parse(had) };
  const seats = conclaveSeats(), full = Object.keys(seats).filter((t) => seats[t].paid >= CONCLAVE_LIMITS[t]);
  cache.put('conclave-full', JSON.stringify(full), 30);
  return { ok: true, full: full };
}

function conclaveFolder() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('CONCLAVE_FOLDER_ID');
  if (id) return DriveApp.getFolderById(id);
  const folder = DriveApp.createFolder(CONCLAVE_FOLDER); // private to you unless you share it
  props.setProperty('CONCLAVE_FOLDER_ID', folder.getId());
  return folder;
}

function conclaveRegister(data) {
  if (data.website) return { ok: false, error: 'We couldn’t save your registration.' }; // spam trap
  const type = String(data.category || '');
  if (!Object.prototype.hasOwnProperty.call(CONCLAVE_PRICES, type)) return { ok: false, error: 'Choose a pass first.' };
  const early = conclaveNoSeat(type);
  if (early) return early;
  const row = {};
  CC.forEach((c) => { if (c[2]) row[c[0]] = clean(data[c[0]], c[2]); });
  const raw = String(data.mobile || '').trim();
  const digits = raw.replace(/\D/g, '');
  const mobile = /^\+(?!91)/.test(raw) ? digits : digits.replace(/^91(\d{10})$/, '$1').replace(/^0(\d{10})$/, '$1');
  if (!row.name || !row.city || !/^\S+@\S+\.\S{2,}$/.test(row.email) || mobile.length < 9 || mobile.length > 15) return { ok: false, error: 'Please check your name, city, email and WhatsApp number.' };
  if (CONCLAVE_REQUIRED[type].some((k) => !row[k])) return { ok: false, error: 'Some answers are missing. Go back and fill in every required field.' };
  if (type === 'food' && !/^\d{14}$/.test(row.fssai)) return { ok: false, error: 'The FSSAI number has 14 digits.' };

  const id = 'C-' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyMMdd') + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase();
  let link = '';
  if (data.file && data.file.data) {
    const ext = (String(data.file.name || '').match(/\.(pdf|png|jpe?g)$/i) || [])[1];
    if (!ext) return { ok: false, error: 'Attach a PDF, PNG or JPG.' };
    if (String(data.file.data).length > 5.7e6) return { ok: false, error: 'That file is over 4 MB. Attach a smaller one.' };
    const mime = /pdf/i.test(ext) ? 'application/pdf' : /png/i.test(ext) ? 'image/png' : 'image/jpeg';
    const blob = Utilities.newBlob(Utilities.base64Decode(data.file.data), mime, id + ' ' + row.org.replace(/[^\w .-]/g, '') + '.' + ext.toLowerCase());
    link = conclaveFolder().createFile(blob).getUrl();
  } else if (type === 'pitch') return { ok: false, error: 'Attach your one-pager to continue.' };

  Object.assign(row, { at: new Date(), id: id, category: CONCLAVE_NAMES[type], status: 'Pending', hold: new Date(Date.now() + CONCLAVE_HOLD), amount: CONCLAVE_PRICES[type], admits: conclaveAdmits(type, row.people), entered: 0, mobile: (/^\+(?!91)/.test(raw) ? "'+" : "'") + mobile, file: link });
  if (row.fssai) row.fssai = "'" + row.fssai;
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const no = conclaveNoSeat(type); // again, now that nobody else can take the last place
    if (no) return no;
    conclaveSheet().appendRow(CC.map((c) => (row[c[0]] == null ? '' : row[c[0]])));
  } finally { lock.releaseLock(); }
  return { ok: true, id: id, key: conclaveKey(id) };
}

// A stall pass lets in everyone working the stall; every other pass lets in one person.
const conclaveAdmits = (type, people) => (type === 'startup' || type === 'food' ? Math.min(4, Math.max(1, parseInt(people, 10) || 1)) : 1);

function conclaveFind(id) {
  if (!/^C-\d{6}-[A-F0-9]{6}$/.test(String(id || ''))) return null;
  const sheet = conclaveSheet();
  if (sheet.getLastRow() < 2) return null;
  const hit = sheet.getRange(2, CI.id, sheet.getLastRow() - 1, 1).createTextFinder(id).matchEntireCell(true).findNext();
  return hit ? conclaveRow(sheet, hit.getRow(), sheet.getRange(hit.getRow(), 1, 1, CC.length).getValues()[0]) : null;
}

function conclaveRow(sheet, r, v) {
  const o = { set: (k, val) => { sheet.getRange(r, CI[k]).setValue(val); o[k] = val; } };
  CC.forEach((c, i) => { o[c[0]] = v[i]; });
  o.type = Object.keys(CONCLAVE_NAMES).filter((k) => CONCLAVE_NAMES[k] === o.category)[0];
  return o;
}

// Signs every pass and payment link. Made once, the first time it is needed. Never change or delete it: old passes would stop working.
function conclaveSecret() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('CONCLAVE_SECRET')) props.setProperty('CONCLAVE_SECRET', Utilities.getUuid() + Utilities.getUuid());
  return props.getProperty('CONCLAVE_SECRET');
}

/** Is everything ready? Answers yes or no for each part; no keys or guest details. */
function conclaveHealth() {
  const cache = CacheService.getScriptCache(), had = cache.get('conclave-health');
  if (had) return JSON.parse(had);
  const out = { ok: true, version: CONCLAVE_VERSION };
  const check = (k, f) => { try { out[k] = f(); } catch (err) { console.error('health', k, err); out[k] = false; } };
  check('sheet', () => conclaveSheet().getMaxColumns() >= CC.length);
  check('setup', () => ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === 'reconcileConclave'));
  check('mail', () => MailApp.getRemainingDailyQuota() > 0);
  check('live', () => /^rzp_live_/.test(rzpKeys().id));
  check('razorpay', () => rzp('get', '/orders?count=1', null, rzpKeys()).ok);
  cache.put('conclave-health', JSON.stringify(out), 60);
  return out;
}

const conclaveSig = (id) => hmacHex('conclave|' + id, conclaveSecret()).slice(0, 16);
// Only the browser that registered gets this key, so nobody can open someone else's payment or pass by guessing an ID.
const conclaveKey = (id) => hmacHex('pay|' + id, conclaveSecret()).slice(0, 24);
const conclaveMine = (data) => { const row = conclaveFind(data.id); return row && safeEqual(conclaveKey(row.id), String(data.key || '')) ? row : null; };
const conclavePayable = (row) => row.status === 'Pending';
const CONCLAVE_NOT_YET = { ok: false, error: 'This registration isn’t open for payment. Please call us with your registration ID.' };
const conclavePassData = (row) => ({ admits: Number(row.admits) || 1,  id: row.id, sig: conclaveSig(row.id), type: row.type, name: String(row.name), org: String(row.org || ''), role: String(row.role || '') });

function conclaveOrder(data) {
  const keys = rzpKeys();
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const row = conclaveMine(data);
    if (!row) return { ok: false, error: 'We couldn’t find this registration.' };
    if (row.status !== 'Paid' && row.qrId) { // never leave two ways to pay open at once
      if (!conclaveCheckQr(row, keys)) { rzp('post', '/payments/qr_codes/' + row.qrId + '/close', null, keys); if (!conclaveCheckQr(row, keys)) row.set('qrId', ''); }
    }
    if (row.status === 'Paid') return { ok: false, paid: true, pass: conclavePassData(row) };
    if (!conclavePayable(row)) return CONCLAVE_NOT_YET;
    const no = conclaveHoldSeat(row);
    if (no) return no;
    const amount = Math.round(Number(row.amount) * 100); // the server's own price, in paise
    let order = null;
    if (row.orderId) {
      const old = rzp('get', '/orders/' + row.orderId, null, keys);
      if (old.ok && old.body.status === 'paid') { if (conclaveReconcileRow(row, keys)) return { ok: false, paid: true, pass: conclavePassData(row) }; }
      else if (old.ok && old.body.amount === amount) order = old.body;
    }
    if (!order) {
      const made = rzp('post', '/orders', { amount: amount, currency: CURRENCY, receipt: row.id, notes: { registration_id: row.id, category: row.category, name: String(row.name) } }, keys);
      if (!made.ok) { console.error('conclave order failed', made.code, made.text); return { ok: false, error: 'We couldn’t start the payment. Please try again.' }; }
      order = made.body;
      row.set('orderId', order.id);
    }
    return { ok: true, key_id: keys.id, order_id: order.id, amount: order.amount, currency: order.currency, prefill: { name: String(row.name), email: String(row.email), contact: contactFor(row.mobile) } };
  } finally { lock.releaseLock(); }
}

function conclaveVerify(data) {
  const keys = rzpKeys();
  const orderId = String(data.razorpay_order_id || ''), paymentId = String(data.razorpay_payment_id || ''), signature = String(data.razorpay_signature || '');
  if (!orderId || !paymentId || !safeEqual(hmacHex(orderId + '|' + paymentId, keys.secret), signature)) return { ok: false, error: 'The payment could not be verified.' };
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const row = conclaveFind(data.id);
    if (!row || row.orderId !== orderId) return { ok: false, error: 'The payment does not match this registration.' };
    if (row.status !== 'Paid' && !conclaveSettle(paymentId, row, keys)) return { ok: false, error: 'The payment was not completed.' };
    return { ok: true, pass: conclavePassData(row) };
  } finally { lock.releaseLock(); }
}

/** A payment made through Checkout: it must belong to this registration's order. */
function conclaveSettle(paymentId, row, keys) {
  const got = rzp('get', '/payments/' + paymentId, null, keys);
  return got.ok && got.body.order_id === row.orderId && conclaveAccept(got.body, row, keys);
}

/** Checks amount and currency, captures if needed, marks the row Paid and emails the pass. */
function conclaveAccept(p, row, keys) {
  const amount = Math.round(Number(row.amount) * 100);
  if (p.amount !== amount || p.currency !== CURRENCY) return false;
  if (p.status === 'authorized') {
    const cap = rzp('post', '/payments/' + p.id + '/capture', { amount: amount, currency: CURRENCY }, keys);
    if (!cap.ok) return false;
    p = cap.body;
  }
  if (p.status !== 'captured') return false;
  row.set('status', 'Paid');
  row.set('paymentId', p.id);
  row.set('paidAt', new Date());
  row.set('pass', CONCLAVE_URL + '#pass=' + row.id + '.' + conclaveSig(row.id));
  conclaveEmail(row);
  return true;
}

/* ── the QR on the page: one QR per registration, fixed amount, closes after one payment ── */

function conclaveCheckQr(row, keys) {
  if (!row.qrId) return false;
  const got = rzp('get', '/payments/qr_codes/' + row.qrId + '/payments', null, keys);
  if (!got.ok) return false;
  return (got.body.items || []).some((p) => conclaveAccept(p, row, keys));
}

function conclaveQr(data) {
  const keys = rzpKeys();
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const row = conclaveMine(data);
    if (!row) return { ok: false, error: 'We couldn’t find this registration.' };
    if (row.status !== 'Paid') { conclaveCheckQr(row, keys); if (row.status !== 'Paid' && row.orderId) conclaveReconcileOrder(row, keys); }
    if (row.status === 'Paid') return { ok: false, paid: true, pass: conclavePassData(row) };
    if (!conclavePayable(row)) return CONCLAVE_NOT_YET;
    const now = Math.floor(Date.now() / 1000);
    let qr = null;
    if (row.qrId) { const old = rzp('get', '/payments/qr_codes/' + row.qrId, null, keys); if (old.ok && old.body.status === 'active' && old.body.close_by - now > 240) qr = old.body; }
    if (!qr) {
      const cache = CacheService.getScriptCache();
      if (cache.get('no-qr')) return { ok: false, noqr: true };
      const no = conclaveHoldSeat(row);
      if (no) return no;
      const made = rzp('post', '/payments/qr_codes', {
        type: 'upi_qr', name: CONCLAVE_EVENT, usage: 'single_use', fixed_amount: true, payment_amount: Math.round(Number(row.amount) * 100),
        description: row.category + ' ' + row.id, close_by: now + 20 * 60, notes: { registration_id: row.id, category: row.category },
      }, keys);
      if (!made.ok || !(made.body.image_content || made.body.image_url)) { console.error('Razorpay QR not available', made.code, made.text); cache.put('no-qr', '1', 600); return { ok: false, noqr: true }; }
      qr = made.body;
      row.set('qrId', qr.id);
    }
    return { ok: true, upi: /^upi:/.test(qr.image_content || '') ? qr.image_content : '', image: qr.image_url || '', seconds: qr.close_by - now, amount: qr.payment_amount };
  } finally { lock.releaseLock(); }
}

/** Asks Razorpay without the lock, and takes the lock only when there is a payment to record. */
function conclaveRefresh(row, keys) {
  const paths = [];
  if (row.qrId) paths.push('/payments/qr_codes/' + row.qrId + '/payments');
  if (row.orderId) paths.push('/orders/' + row.orderId + '/payments');
  const found = paths.some((path) => {
    const got = rzp('get', path, null, keys);
    return got.ok && (got.body.items || []).some((p) => p.status === 'captured' || p.status === 'authorized');
  });
  if (!found) return row;
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const now = conclaveFind(row.id);
    if (now && conclavePayable(now)) conclaveReconcileRow(now, keys);
    return now || row;
  } finally { lock.releaseLock(); }
}

function conclaveStatus(data) {
  let row = conclaveMine(data);
  if (!row) return { ok: false, error: 'We couldn’t find this registration.' };
  if (conclavePayable(row) && (row.qrId || row.orderId)) row = conclaveRefresh(row, rzpKeys());
  return row.status === 'Paid' ? { ok: true, paid: true, pass: conclavePassData(row) } : { ok: true, paid: false, payable: conclavePayable(row), status: row.status, guest: { type: row.type, name: String(row.name), org: String(row.org || ''), role: String(row.role || '') } };
}

function conclaveEmail(row) {
  try {
    const h = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    MailApp.sendEmail({
      to: String(row.email), name: 'The Founder Mafia', subject: 'Your ' + CONCLAVE_EVENT + ' pass: ' + row.category,
      body: 'Hi ' + row.name + ',\n\nYour payment of ₹' + row.amount + ' is confirmed and your ' + row.category + ' is ready.\n\nOpen your pass: ' + row.pass + '\n\nSave it to your phone and show the QR code at the entrance.\n\nRegistration ID: ' + row.id + '\nPayment ID: ' + row.paymentId + '\n\nThe Founder Mafia',
      htmlBody: '<div style="max-width:520px;margin:0 auto;padding:32px;border-radius:20px;background:#f5ebd0;color:#151515;font:16px/1.55 Arial,sans-serif"><p>Hi ' + h(row.name) + ',</p><p>Your payment of <b>₹' + h(row.amount) + '</b> is confirmed and your <b>' + h(row.category) + '</b> is ready.</p><p style="margin:26px 0"><a href="' + h(row.pass) + '" style="display:inline-block;padding:15px 28px;border-radius:99px;background:#93032e;color:#f5ebd0;font-weight:bold;text-decoration:none">Open your pass</a></p><p>Save it to your phone and show the QR code at the entrance.</p><p>Registration ID: ' + h(row.id) + '<br>Payment ID: ' + h(row.paymentId) + '</p><p>The Founder Mafia</p></div>',
    });
    row.set('emailed', 'Yes');
  } catch (err) { console.error('pass email', row.id, err); row.set('emailed', 'Retry'); } // reconcileConclave tries again
}

/** Opened by scanning the QR on a pass. Says whether it is real and paid; no contact details are returned. */
function conclavePass(data) {
  const row = conclaveFind(data.id);
  if (!row || !safeEqual(conclaveSig(row.id), String(data.sig || ''))) return { ok: false, error: 'This code does not match any registration.' };
  if (row.status !== 'Paid') return { ok: false, error: 'This registration has not been paid.' };
  return { ok: true, pass: conclavePassData(row) };
}

function conclaveReconcileRow(row, keys) {
  return conclaveCheckQr(row, keys) || (row.orderId ? conclaveReconcileOrder(row, keys) : false);
}

function conclaveReconcileOrder(row, keys) {
  const got = rzp('get', '/orders/' + row.orderId + '/payments', null, keys);
  if (!got.ok) return false;
  return (got.body.items || []).filter((p) => p.status === 'captured' || p.status === 'authorized').some((p) => conclaveSettle(p.id, row, keys));
}

/** Every 10 minutes: records payments whose browser closed early, and resends passes that failed to email. */
function reconcileConclave() {
  const keys = rzpKeys(), sheet = conclaveSheet(), began = Date.now(), d = new Date();
  if (sheet.getLastRow() < 2) return;
  const sweep = d.getHours() % 6 === 0 && d.getMinutes() < 10; // four times a day, look at the older unpaid ones too
  let mails = MailApp.getRemainingDailyQuota();
  sheet.getRange(2, 1, sheet.getLastRow() - 1, CC.length).getValues().forEach((v, i) => {
    if (Date.now() - began > 4 * 60 * 1000) return; // the rest wait for the next run
    const row = conclaveRow(sheet, i + 2, v);
    try {
      if (row.status === 'Pending' && (row.orderId || row.qrId)) {
        const age = began - (new Date(row.hold || row.at).getTime() || 0);
        if (age < 3600 * 1000 || (sweep && age < 48 * 3600 * 1000)) conclaveRefresh(row, keys);
      } else if (row.status === 'Paid' && row.emailed === 'Retry' && mails > 0) { mails -= 1; conclaveEmail(row); }
    } catch (err) { console.error('reconcile', row.id, err); }
  });
}

/* ───────────────────────── Entry scanner (/gate) ─────────────────────────
 * Staff sign in with GATE_CODE (Script Properties; printed when you run setupConclave). Change it there at any time.
 * Every scan is written to "Conclave entry log"; the counts live in "Conclave registrations".
 */

const GATE_TAB = 'Conclave entry log';

function gateLog() {
  const book = SpreadsheetApp.getActive();
  let sheet = book.getSheetByName(GATE_TAB);
  if (!sheet) {
    sheet = book.insertSheet(GATE_TAB);
    sheet.getRange(1, 1, 1, 8).setValues([['Time', 'Gate', 'Registration ID', 'Name', 'Category', 'Result', 'Entry', 'Note']]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function gateDenied(data) {
  const cache = CacheService.getScriptCache();
  const wrong = Number(cache.get('gate-wrong') || 0);
  if (wrong >= 40) return { ok: false, denied: true, error: 'Too many wrong codes. Wait 10 minutes and try again.' };
  const code = PropertiesService.getScriptProperties().getProperty('GATE_CODE');
  if (code && safeEqual(code, String(data.code || '').trim().toUpperCase())) return null;
  cache.put('gate-wrong', String(wrong + 1), 600);
  return { ok: false, denied: true, error: 'That gate code is not right.' };
}

const sha = (t) => Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, t).map((b) => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
const gateTime = (d) => (d ? new Date(d).getTime() : 0);

/** The guest list, so the scanner can search by name and keep working if the network drops. */
function gateLogin(data) {
  const no = gateDenied(data);
  if (no) return no;
  const sheet = conclaveSheet();
  const rows = sheet.getLastRow() < 2 ? [] : sheet.getRange(2, 1, sheet.getLastRow() - 1, CC.length).getValues();
  return { ok: true, event: CONCLAVE_EVENT, guests: rows.map((v, i) => conclaveRow(sheet, i + 2, v)).filter((r) => r.status === 'Paid').map((r) => ({
    id: r.id, h: sha(conclaveSig(r.id)), t: r.type, n: String(r.name), o: String(r.org || ''), m: String(r.mobile).slice(-4), a: Number(r.admits) || 1, e: Number(r.entered) || 0, l: gateTime(r.lastIn), g: String(r.lastGate || ''),
  })) };
}

/** One scan. `offline` means the scanner already let the person in without a network and is reporting it now. */
function gateScan(data) {
  const no = gateDenied(data);
  if (no) return no;
  const cache = CacheService.getScriptCache();
  const seenKey = 'scan-' + String(data.scan || '').slice(0, 60);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const seen = data.scan && cache.get(seenKey);
    if (seen) return JSON.parse(seen); // the same scan sent twice on a weak network counts once
    const gate = clean(data.gate, 40) || 'Gate', when = data.offline && data.at ? new Date(Number(data.at)) : new Date();
    const row = conclaveFind(data.id);
    const real = row && (data.manual || safeEqual(conclaveSig(row.id), String(data.sig || '')));
    let out;
    if (!real) out = { ok: true, result: 'invalid' };
    else {
      const guest = { id: row.id, t: row.type, n: String(row.name), o: String(row.org || ''), a: Number(row.admits) || 1, e: Number(row.entered) || 0, l: gateTime(row.lastIn), g: String(row.lastGate || '') };
      if (row.status !== 'Paid') out = { ok: true, result: 'unpaid', guest: guest };
      else if (guest.e >= guest.a) out = { ok: true, result: 'used', guest: guest };
      else {
        row.set('entered', guest.e + 1);
        if (!row.firstIn) row.set('firstIn', when);
        row.set('lastIn', when);
        row.set('lastGate', gate);
        guest.e += 1; guest.l = when.getTime(); guest.g = gate;
        out = { ok: true, result: 'in', guest: guest };
      }
    }
    gateLog().appendRow([when, gate, clean(data.id, 30), row ? row.name : '', row ? row.category : '',
      { in: 'Let in', used: 'Already entered', unpaid: 'Not paid', invalid: 'Not a valid pass' }[out.result],
      out.result === 'in' ? out.guest.e + ' of ' + out.guest.a : '', [data.manual ? 'Found by name' : '', data.offline ? 'Scanned offline' : ''].filter(String).join(', ')]);
    if (data.scan) cache.put(seenKey, JSON.stringify(out), 21600);
    return out;
  } finally { lock.releaseLock(); }
}

function gateUndo(data) {
  const no = gateDenied(data);
  if (no) return no;
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const row = conclaveFind(data.id);
    if (!row || !(Number(row.entered) > 0)) return { ok: false, error: 'There is no entry to undo.' };
    row.set('entered', Number(row.entered) - 1);
    gateLog().appendRow([new Date(), clean(data.gate, 40), row.id, row.name, row.category, 'Entry undone', row.entered + ' of ' + (Number(row.admits) || 1), '']);
    return { ok: true, id: row.id, e: row.entered };
  } finally { lock.releaseLock(); }
}
