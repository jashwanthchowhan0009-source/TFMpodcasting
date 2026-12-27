// TFM Gate — scans Conclave passes at the entrance.
// Every scan is decided by the server, so two gates can't let the same pass in twice. If the network drops,
// the guest list saved on this phone decides, and those entries are sent as soon as the connection is back.
import { booking } from '../content.js?v=20261228d';

const $ = (s, r = document) => r.querySelector(s);
const app = $('#app');
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const db = { get(k, d) { try { return JSON.parse(localStorage.getItem(`tfm-gate-${k}`)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(`tfm-gate-${k}`, JSON.stringify(v)); } catch {} }, del(k) { try { localStorage.removeItem(`tfm-gate-${k}`); } catch {} } };
const TYPES = {
  attendee: ['Attendee Pass', '#93032e', '#f5ebd0'], vip: ['VIP Entry', '#151515', '#f0b64a'], startup: ['Startup Stall', '#1f49d1', '#fff'],
  food: ['Food Stall', '#f2a320', '#151515'], pitch: ['Startup Pitching', '#0b6b47', '#fff'], speech: ['Speeches', '#c9b6f2', '#1d1233'],
};
const css = (t) => `--c:${(TYPES[t] || TYPES.attendee)[1]};--on:${(TYPES[t] || TYPES.attendee)[2]}`;
const S = { code: db.get('code', ''), gate: db.get('gate', ''), guests: db.get('guests', []), queue: db.get('queue', []), online: true, demo: false, busy: false, last: '', lastAt: 0 };
const save = () => { if (!S.demo) { db.set('guests', S.guests); db.set('queue', S.queue); } };
const clock = (ms) => (ms ? new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '');
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/* ── server ── */

async function send(action, data, ms = 9000) {
  if (S.demo) return demo(action, data);
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), ms);
  try {
    const res = await fetch(booking.endpoint, { method: 'POST', signal: stop.signal, body: JSON.stringify({ action, code: S.code, gate: S.gate, ...data }), headers: { 'Content-Type': 'text/plain;charset=utf-8' } });
    const r = JSON.parse(await res.text());
    if (r.ok === false && !r.denied && /service is unavailable/i.test(r.error || '')) throw new Error('busy');
    net(true);
    return r;
  } catch (e) { net(false); throw e; } finally { clearTimeout(t); }
}
function net(on) { S.online = on; const n = $('.net'); if (n) { n.classList.toggle('is-off', !on || S.queue.length > 0); $('span', n).textContent = S.demo ? 'Demo' : !on ? (S.queue.length ? `Offline, ${S.queue.length} to send` : 'Offline') : S.queue.length ? `Sending ${S.queue.length}` : 'Online'; } }

const patch = (g) => { const i = S.guests.findIndex((x) => x.id === g.id); if (i >= 0) S.guests[i] = { ...S.guests[i], ...g }; else S.guests.push(g); save(); tally(); };

let syncing = false;
async function sync() {
  if (syncing || S.demo || !S.code) return;
  syncing = true;
  try {
    while (S.queue.length) {
      const r = await send('gate-scan', { ...S.queue[0], offline: true });
      if (r.denied) { signIn(r.error); return; }
      if (r.guest) patch(r.guest);
      S.queue.shift(); save();
    }
    const r = await send('gate-login', {}, 20000);
    if (r.denied) { signIn(r.error); return; }
    if (r.ok) { S.guests = r.guests; save(); tally(); if ($('.rows')) rows(); }
  } catch { /* offline: try again on the next round */ } finally { syncing = false; net(S.online); }
}
setInterval(() => { if (S.code && !S.busy && !document.hidden) sync(); }, 45000);
addEventListener('online', sync);

/* ── deciding a scan ── */

const read = (text) => { const m = String(text).match(/#pass=(C-\d{6}-[A-F0-9]{6})\.([a-f0-9]{16})\b/); return m ? { id: m[1], sig: m[2] } : null; };
const hash = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('');

async function onCode(text) {
  const now = Date.now();
  if (S.busy || (text === S.last && now - S.lastAt < 4000)) return; // the same pass still in front of the camera
  S.last = text; S.lastAt = now;
  const p = S.demo ? { id: demoId(text), sig: 'x' } : read(text);
  if (!p) { result({ result: 'invalid' }); return; }
  decide(p);
}

async function decide(p) {
  S.busy = true;
  const known = S.guests.find((g) => g.id === p.id);
  const scan = { id: p.id, sig: p.sig, manual: !!p.manual, scan: uid(), at: Date.now() };
  show('wait', known);
  let r;
  try {
    r = await send('gate-scan', scan);
    if (r.denied) { S.busy = false; signIn(r.error); return; }
    if (!r.ok) throw new Error(r.error);
    if (r.guest && r.result !== 'unpaid') patch(r.guest);
  } catch {
    const ok = known && (p.manual || (await hash(p.sig)) === known.h);
    if (!ok) r = { result: 'unknown' };
    else if (known.e >= known.a) r = { result: 'used', guest: known };
    else {
      const g = { ...known, e: known.e + 1, l: Date.now(), g: S.gate };
      S.queue.push(scan); patch(g); net(S.online);
      r = { result: 'in', guest: g, offline: true };
    }
  }
  result(r);
}

/* ── feedback you can hear and feel ── */

let audio;
const wakeAudio = () => { audio ??= new (window.AudioContext || window.webkitAudioContext)(); audio.resume?.(); };
function beep(ok) {
  navigator.vibrate?.(ok ? 90 : [160, 80, 160, 80, 160]);
  if (!audio) return;
  (ok ? [[880, 0, .1], [1320, .11, .16]] : [[220, 0, .22], [180, .27, .34]]).forEach(([f, at, len]) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
    o.type = ok ? 'sine' : 'square'; o.frequency.value = f; g.gain.setValueAtTime(ok ? .5 : .28, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + len);
  });
}

const ICON = {
  in: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12.8l5 5L19.5 7"/></svg>',
  no: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" aria-hidden="true"><path d="M5.5 5.5l13 13M18.5 5.5l-13 13"/></svg>',
  wait: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" aria-hidden="true"><path d="M6 12h.01M12 12h.01M18 12h.01"/></svg>',
};
let closing;
function show(kind, g, head = 'Checking…', why = '', extra = '') {
  clearTimeout(closing);
  $('.res')?.remove();
  const el = document.createElement('section');
  el.className = `res ${kind}`; el.setAttribute('role', 'alert');
  el.innerHTML = `${ICON[kind]}<h1>${head}</h1>${why ? `<p class="why">${why}</p>` : ''}
    ${g ? `<div class="who"><h2>${esc(g.n)}</h2>${g.o ? `<p>${esc(g.o)}</p>` : ''}<div class="chip" style="${css(g.t)}">${esc((TYPES[g.t] || TYPES.attendee)[0])}${g.a > 1 ? `<span>${kind === 'wait' ? `Admits ${g.a}` : `${g.e} of ${g.a} in`}</span>` : ''}</div></div>` : '<div class="who" style="visibility:hidden"></div>'}
    ${kind === 'wait' ? '' : `<div class="row">${extra}<button class="btn" type="button" data-next style="${extra ? '' : 'grid-column:1/-1'}">Next scan</button></div>`}`;
  app.append(el);
  if (kind === 'wait') return;
  $('[data-next]', el).onclick = next;
}
const next = () => { clearTimeout(closing); $('.res')?.remove(); S.busy = false; S.lastAt = Date.now(); if ($('.rows')) rows(); };

function result(r) {
  S.busy = true;
  const g = r.guest;
  if (r.result === 'in') {
    beep(true);
    show('in', g, 'Let in', g.a > 1 ? `Person ${g.e} of ${g.a} for this stall` : r.offline ? 'Checked with the list on this phone' : '', '<button class="btn is-ghost" type="button" data-undo>Undo</button>');
    $('[data-undo]').onclick = () => undo(g, r.offline);
    closing = setTimeout(next, 3500);
    return;
  }
  beep(false);
  const at = g && g.l ? ` at ${clock(g.l)}${g.g ? `, ${esc(g.g)}` : ''}` : '';
  const [h, w] = {
    used: ['Already entered', g?.a > 1 ? `All ${g.a} people on this pass are in. Last one${at}.` : `This pass was used${at}.`],
    unpaid: ['Not paid', 'This registration has no confirmed payment. Send them to the help desk.'],
    invalid: ['Not a valid pass', 'This QR is not a Conclave pass, or it has been changed.'],
    unknown: ['Can’t check it', 'No network, and this pass is not in the list on this phone. Get online and scan again.'],
  }[r.result];
  show('no', g, h, w);
}

async function undo(g, offline) {
  clearTimeout(closing);
  const b = $('[data-undo]'); b.disabled = true; b.textContent = 'Undoing…';
  if (offline) { const i = S.queue.findLastIndex((q) => q.id === g.id); if (i >= 0) { S.queue.splice(i, 1); patch({ ...g, e: g.e - 1 }); net(S.online); next(); return; } }
  try { const r = await send('gate-undo', { id: g.id }); if (!r.ok) throw new Error(r.error); patch({ ...g, e: r.e }); next(); } catch { b.disabled = false; b.textContent = 'Undo failed, retry'; }
}

/* ── camera ── */

let stream, detector, loopId = 0, lockScreen;
async function camera() {
  const v = $('video'), msg = $('.cam-msg'), my = ++loopId;
  msg.hidden = true;
  try {
    stream ??= await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
  } catch (e) {
    msg.hidden = false;
    $('p', msg).textContent = e.name === 'NotAllowedError' ? 'Camera access is off. Allow the camera for this site in your browser settings, then try again.' : 'No camera found. Close other apps that use it and try again.';
    return;
  }
  v.srcObject = stream; await v.play().catch(() => {});
  try { lockScreen = await navigator.wakeLock?.request('screen'); } catch {}
  const track = stream.getVideoTracks()[0], torch = $('.torch');
  if (track.getCapabilities?.().torch) { torch.hidden = false; torch.onclick = async () => { const on = torch.getAttribute('aria-pressed') !== 'true'; await track.applyConstraints({ advanced: [{ torch: on }] }); torch.setAttribute('aria-pressed', on); }; }
  if (detector === undefined) { detector = null; try { if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) detector = new BarcodeDetector({ formats: ['qr_code'] }); } catch {} }
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  const loop = async () => {
    if (my !== loopId || !v.isConnected) return;
    if (!S.busy && v.readyState >= 2 && v.videoWidth) {
      let text = '';
      if (detector) { try { text = (await detector.detect(v))[0]?.rawValue || ''; } catch { detector = null; } }
      if (!detector) {
        const side = Math.min(v.videoWidth, v.videoHeight), n = Math.min(640, side);
        cv.width = cv.height = n;
        cx.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, n, n);
        text = window.jsQR?.(cx.getImageData(0, 0, n, n).data, n, n, { inversionAttempts: 'dontInvert' })?.data || '';
      }
      if (text && my === loopId && !S.busy) onCode(text);
    }
    setTimeout(loop, 110);
  };
  loop();
}
const stopCamera = () => { loopId++; stream?.getTracks().forEach((t) => t.stop()); stream = null; lockScreen?.release?.().catch(() => {}); };
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (stream) stopCamera(); } else if ($('video')) { camera(); sync(); } });

/* ── screens ── */

function tally() {
  const el = $('[data-in]'); if (!el) return;
  const inside = S.guests.reduce((n, g) => n + g.e, 0), all = S.guests.reduce((n, g) => n + g.a, 0);
  el.textContent = `${inside} of ${all} in`;
}

function scanner() {
  app.innerHTML = `<div class="scan">
    <div class="top"><div><b data-in></b><span>${esc(S.gate)}${S.demo ? ', demo' : ''}</span></div><button class="net" type="button"><i aria-hidden="true"></i><span>Online</span></button></div>
    <div class="cam"><video playsinline muted></video><div class="frame" aria-hidden="true"></div><p class="cam-tip">${S.demo ? 'Demo: point at any QR code, then scan it again' : 'Point the camera at the QR on the pass'}</p>
      <button class="torch" type="button" aria-pressed="false" hidden>Light</button>
      <div class="cam-msg" hidden><p></p><button class="btn" type="button">Try again</button></div></div>
    <div class="bottom"><button class="btn is-dark" type="button" data-list>Find by name</button><button class="btn is-dark" type="button" data-out>${S.demo ? 'End demo' : 'Sign out'}</button></div>
  </div>`;
  tally(); net(S.online);
  $('.cam-msg button').onclick = camera;
  $('.net').onclick = sync;
  $('[data-list]').onclick = list;
  $('[data-out]').onclick = () => {
    if (S.queue.length && !confirm(`${S.queue.length} entries haven’t been sent yet. Sign out and lose them?`)) return;
    stopCamera(); S.code = ''; S.guests = S.demo ? db.get('guests', []) : []; S.queue = [];
    if (!S.demo) ['code', 'guests', 'queue'].forEach(db.del);
    S.demo = false; signIn();
  };
  camera();
}

function list() {
  stopCamera();
  const count = Object.keys(TYPES).map((t) => { const g = S.guests.filter((x) => x.t === t); return g.length ? `<li style="${css(t)}">${TYPES[t][0]} ${g.reduce((n, x) => n + x.e, 0)}/${g.reduce((n, x) => n + x.a, 0)}</li>` : ''; }).join('');
  app.innerHTML = `<div class="list"><header><input type="search" aria-label="Find a guest" placeholder="Name, ID or last 4 digits" autocomplete="off"><button class="btn is-dark" type="button">Scan</button></header><ul class="tally">${count}</ul><div class="rows"></div></div>`;
  $('.list header button').onclick = scanner;
  $('.list input').oninput = rows;
  rows();
}
function rows() {
  const q = $('.list input').value.trim().toLowerCase();
  const hit = S.guests.filter((g) => !q || `${g.n} ${g.o} ${g.id} ${g.m || ''}`.toLowerCase().includes(q)).sort((a, b) => a.n.localeCompare(b.n)).slice(0, 80);
  $('.rows').innerHTML = hit.map((g) => `<button class="g" type="button" data-id="${esc(g.id)}" style="${css(g.t)}"><i aria-hidden="true"></i><span><b>${esc(g.n)}</b><small>${esc((TYPES[g.t] || TYPES.attendee)[0])}${g.o ? `, ${esc(g.o)}` : ''}</small></span><em class="${g.e ? 'y' : ''}">${g.a > 1 ? `${g.e} of ${g.a} in` : g.e ? `In ${clock(g.l)}` : 'Not in yet'}</em></button>`).join('')
    || `<p class="empty">${S.guests.length ? 'No paid guest matches that. Check the spelling or try the registration ID.' : 'No paid registrations yet.'}</p>`;
  $('.rows').onclick = (e) => {
    const b = e.target.closest('.g'); if (!b) return;
    const g = S.guests.find((x) => x.id === b.dataset.id);
    if (g.e >= g.a) { result({ result: 'used', guest: g }); return; }
    if (confirm(`Let in ${g.n} without scanning? Check their ID first.`)) { wakeAudio(); decide({ id: g.id, sig: '', manual: true }); }
  };
}

function signIn(err = '') {
  stopCamera(); S.busy = false; $('.res')?.remove();
  app.innerHTML = `<div class="login"><img src="icon-192.png" alt="" width="192" height="192"><div><h1>TFM Gate</h1><p>Entry scanner for the Startup Conclave</p></div>
    <form><label>Gate code<input name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" required></label><label>Which gate is this?<input name="gate" value="${esc(S.gate || 'Gate 1')}" maxlength="40" required></label><p class="err" role="alert">${esc(err)}</p><button class="btn" type="submit">Start scanning</button></form>
    <button class="link" type="button" data-demo>Try a demo without a code</button></div>`;
  $('form').onsubmit = async (e) => {
    e.preventDefault(); wakeAudio();
    const f = e.target, b = $('.btn', f), out = $('.err', f);
    S.code = f.code.value.trim().toUpperCase(); S.gate = f.gate.value.trim();
    b.disabled = true; b.textContent = 'Loading the guest list…'; out.textContent = '';
    try {
      const r = await send('gate-login', {}, 25000);
      if (!r.ok) { S.code = ''; out.textContent = /Unknown endpoint|valid age/i.test(r.error || '') ? 'The registration backend hasn’t been updated yet. Deploy the new Apps Script first.' : r.error; }
      else { S.guests = r.guests; db.set('code', S.code); db.set('gate', S.gate); save(); scanner(); return; }
    } catch { S.code = ''; out.textContent = 'Couldn’t reach the server. Check the connection and try again.'; }
    b.disabled = false; b.textContent = 'Start scanning';
  };
  $('[data-demo]').onclick = () => { wakeAudio(); S.demo = true; S.gate = S.gate || 'Gate 1'; S.queue = []; S.guests = DEMO.map((g) => ({ ...g })); demoMap.clear(); scanner(); };
}

/* ── demo: any QR code stands in for a pass ── */

const DEMO = [['Asha Rao', 'attendee', 'Sample College', 1], ['Vikram Shah', 'vip', 'Sample Capital', 1], ['Neha Verma', 'startup', 'Sample Labs', 3], ['Imran Ali', 'food', 'Sample Kitchen', 2], ['Divya Nair', 'pitch', 'Sample Robotics', 1], ['Arun Das', 'speech', 'Sample Foundation', 1]].map(([n, t, o, a], i) => ({ id: `C-SAMPLE-000${i + 1}`, n, t, o, a, e: 0, l: 0, g: '', m: `000${i}` }));
const demoMap = new Map();
const demoId = (text) => { if (!demoMap.has(text)) demoMap.set(text, DEMO[demoMap.size % DEMO.length].id); return demoMap.get(text); };
async function demo(action, d) {
  await new Promise((r) => setTimeout(r, 350));
  if (action === 'gate-login') return { ok: true, guests: S.guests };
  const g = { ...S.guests.find((x) => x.id === d.id) };
  if (action === 'gate-undo') return { ok: true, e: g.e - 1 };
  if (g.e >= g.a) return { ok: true, result: 'used', guest: g };
  return { ok: true, result: 'in', guest: { ...g, e: g.e + 1, l: Date.now(), g: S.gate } };
}

if (S.code) { scanner(); sync(); } else signIn();
addEventListener('pointerdown', wakeAudio, { once: true });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
