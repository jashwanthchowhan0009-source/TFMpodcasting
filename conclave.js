// TFM Startup Conclave — registration portal.
// Prices, date and venue live in content.js → conclave. The server keeps its own price list
// (backend/apps-script.gs → CONCLAVE_PRICES), so change both together.
import { booking, conclave as EV } from './content.js?v=20261230a';
import qrcode from './vendor/qrcode.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $('#app');
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
const SITE = 'https://thefoundermafia.com/conclave.html';
// /conclave?preview walks the whole flow without saving or paying and ends on a pass marked SAMPLE.
const PREVIEW = new URLSearchParams(location.search).has('preview');
const CLOSED = !!EV.opens && !PREVIEW; // content.js → conclave.opens

/* ── what each pass is, and what we need to know ── */

const STAGE = ['Idea', 'Prototype / POC', 'MVP', 'Launched', 'Earning revenue'];
const SECTOR = ['AI & software', 'Fintech', 'Health', 'Education', 'Food & agriculture', 'Consumer brand', 'Climate & energy', 'Hardware & deep tech', 'Media & creators', 'Other'];
const WHO = ['Student', 'Founder', 'Working professional', 'Investor', 'Other'];

const YOU = (org) => [
  { k: 'name', l: 'Full name', auto: 'name', max: 60, hint: 'As it should appear on your pass.' },
  { k: 'mobile', l: 'WhatsApp number', t: 'tel', auto: 'tel', max: 16 },
  { k: 'email', l: 'Email', t: 'email', auto: 'email', max: 120, hint: 'Your pass is sent here.' },
  { k: 'city', l: 'City', auto: 'address-level2', max: 60 },
  ...org,
];
const ONEPAGER = (req) => ({ k: 'file', l: 'One-pager', t: 'file', wide: 1, opt: !req, hint: 'PDF or image, up to 4 MB: the problem, your solution, where you are now and the team.' });

const TYPES = {
  attendee: {
    gate: 'attend', name: 'Attendee Pass', piece: 'pawn', word: 'guest', c: '#93032e', tint: '#a51840', on: '#f5ebd0',
    for: 'For students, founders and anyone who wants to be in the room.',
    ask: 'We’ll ask who you are and what you’re hoping to find.',
    you: YOU([{ k: 'who', l: 'You are a', t: 'pick', o: WHO, wide: 1 }]),
    more: { title: 'Your day', sub: 'This helps us introduce you to the right people.', f: [
      { k: 'org', l: 'College or company', opt: 1, max: 100, auto: 'organization' },
      { k: 'goal', l: 'What do you most want from the day?', t: 'select', o: ['Learn from founders', 'Find a co-founder or team', 'Meet investors', 'Find a job or internship', 'Meet clients or partners', 'Explore startups'] },
      { k: 'heard', l: 'How did you hear about us?', t: 'select', wide: 1, o: ['Instagram', 'LinkedIn', 'WhatsApp', 'A friend', 'My college', 'Partner community', 'Other'] },
    ] },
  },
  vip: {
    gate: 'attend', name: 'VIP Entry', piece: 'queen', word: 'vip', c: '#151515', tint: '#2a2727', on: '#f0b64a',
    for: 'VIP seating for invited guests, investors and business leaders.',
    ask: 'We’ll ask for your role, your company and who invited you.',
    you: YOU([{ k: 'role', l: 'Designation', max: 80, auto: 'organization-title' }, { k: 'org', l: 'Company or organisation', max: 100, auto: 'organization' }]),
    more: { title: 'Your visit', sub: 'So the team can receive you properly.', f: [
      { k: 'invited', l: 'Invited by', opt: 1, max: 80, hint: 'The TFM team member or partner who invited you.' },
      { k: 'link', l: 'LinkedIn or website', opt: 1, max: 200 },
      { k: 'goal', l: 'Who would you like to meet?', t: 'select', wide: 1, o: ['Early-stage founders', 'Growth-stage founders', 'Other investors', 'Student innovators', 'Corporate partners'] },
      { k: 'needs', l: 'Anything we should arrange for you?', t: 'area', opt: 1, wide: 1, max: 400, hint: 'Accessibility, a guest travelling with you, arrival time.' },
    ] },
  },
  startup: {
    gate: 'participate', name: 'Startup Stall', piece: 'rook', word: 'build', c: '#1f49d1', tint: '#3159db', on: '#ffffff',
    for: 'A stall to show your product to everyone who walks in.',
    ask: 'We’ll ask what you’re building, what you’ll show and what the stall needs.',
    you: YOU([{ k: 'org', l: 'Startup name', max: 100, auto: 'organization' }, { k: 'role', l: 'Your role', max: 80, auto: 'organization-title' }]),
    more: { title: 'Your stall', sub: 'We plan the floor from these answers.', f: [
      { k: 'oneline', l: 'What does your startup do?', wide: 1, max: 160, hint: 'One sentence.' },
      { k: 'stage', l: 'Stage', t: 'select', o: STAGE }, { k: 'sector', l: 'Sector', t: 'select', o: SECTOR },
      { k: 'show', l: 'What will you show at the stall?', t: 'area', wide: 1, max: 400, hint: 'Product, demo, screens, samples. Mention anything large or heavy.' },
      { k: 'people', l: 'People at the stall', t: 'pick', o: ['1', '2', '3', '4'] }, { k: 'power', l: 'Do you need electricity?', t: 'pick', o: ['Yes', 'No'] },
      { k: 'link', l: 'Website or Instagram', opt: 1, wide: 1, max: 200 }, ONEPAGER(false),
    ] },
  },
  food: {
    gate: 'participate', name: 'Food Stall', piece: 'bishop', word: 'serve', c: '#f2a320', tint: '#f7b445', on: '#151515',
    for: 'For food and beverage brands, cafés and home kitchens.',
    ask: 'We’ll ask for your menu, FSSAI number and what the stall needs.',
    you: YOU([{ k: 'org', l: 'Brand or outlet name', max: 100, auto: 'organization' }, { k: 'role', l: 'Your role', max: 80, auto: 'organization-title' }]),
    more: { title: 'Your stall', sub: 'We need these to place you safely and pass venue checks.', f: [
      { k: 'show', l: 'What will you serve?', t: 'area', wide: 1, max: 400, hint: 'Main items and rough prices.' },
      { k: 'veg', l: 'Menu', t: 'pick', o: ['Veg', 'Non-veg', 'Both'], wide: 1 },
      { k: 'fssai', l: 'FSSAI licence or registration number', wide: 1, max: 14, num: 14, hint: '14 digits, printed on your certificate.' },
      { k: 'people', l: 'People at the stall', t: 'pick', o: ['1', '2', '3', '4'] }, { k: 'power', l: 'What do you cook with?', t: 'pick', o: ['Electric', 'Gas', 'No cooking'] },
      { k: 'link', l: 'Instagram or website', opt: 1, wide: 1, max: 200 },
    ] },
  },
  pitch: {
    gate: 'participate', name: 'Startup Pitching', piece: 'knight', word: 'pitch', c: '#0b6b47', tint: '#1b7c57', on: '#ffffff',
    for: 'Present your startup on stage at the Conclave.',
    ask: 'We’ll ask for your stage, the problem you solve and a one-pager.',
    you: YOU([{ k: 'org', l: 'Startup name', max: 100, auto: 'organization', hint: 'A working name is fine.' }, { k: 'who', l: 'You are a', t: 'pick', o: ['Student', 'Startup'] }]),
    more: { title: 'Your pitch', sub: 'The team reads this before you go on stage.', f: [
      { k: 'oneline', l: 'What does your startup do?', wide: 1, max: 160, hint: 'One sentence.' },
      { k: 'stage', l: 'Stage', t: 'select', o: STAGE }, { k: 'sector', l: 'Sector', t: 'select', o: SECTOR },
      { k: 'show', l: 'What problem are you solving, and for whom?', t: 'area', wide: 1, max: 600 },
      { k: 'goal', l: 'What are you looking for?', t: 'select', o: ['Funding', 'Mentors', 'Customers', 'Partners', 'Feedback'] },
      { k: 'people', l: 'Team size', t: 'select', o: ['Just me', '2', '3 to 5', '6 to 10', 'More than 10'] },
      { k: 'link', l: 'Pitch deck, demo or website link', opt: 1, wide: 1, max: 200 }, ONEPAGER(true),
    ] },
  },
};
for (const [id, t] of Object.entries(TYPES)) { t.id = id; t.price = EV.prices[id]; }
const GATES = {
  attend: { title: ['Come and ', 'take a seat.'], sub: 'Two ways to be in the audience. Each person needs their own pass.' },
  participate: { title: ['Bring something ', 'to the table.'], sub: 'Three ways to take part. Pick the one that matches what you’re bringing.' },
};

const state = { type: null, step: 0, v: {}, file: null, id: null, key: null, busy: false };
const isPhone = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (matchMedia('(pointer: coarse)').matches && innerWidth < 900);
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

$('[data-date]').textContent = EV.date;
$('[data-city]').textContent = EV.city;

/* ── the pass, drawn once and used everywhere: preview, screen and saved image ── */

const imgs = {};
const load = (src) => (imgs[src] ??= new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => { delete imgs[src]; res(null); }; i.src = src; }));
const fontsReady = Promise.all(['800 40px Poppins', '700 40px Poppins', '600 40px Poppins', 'italic 400 40px "DM Serif Display"'].map((f) => document.fonts.load(f).catch(() => {})));

async function drawCard(cv, d) {
  const t = TYPES[d.type];
  const turn = (cv._turn = (cv._turn || 0) + 1);
  const [piece, logo] = await Promise.all([load(`media/conclave/${t.piece}.webp`), load('img/tfm-badge-red.png'), fontsReady]);
  if (turn !== cv._turn) return;
  const W = 1000, H = 1480;
  if (cv.width !== W) { cv.width = W; cv.height = H; }
  const g = cv.getContext('2d');
  const ink = '#151515';
  g.clearRect(0, 0, W, H);
  const text = (s, x, y, font, color, align = 'left', sp = 0) => { g.font = font; g.fillStyle = color; g.textAlign = align; if ('letterSpacing' in g) g.letterSpacing = `${sp}px`; g.fillText(s, x, y); };
  const fit = (s, max, size, min, f) => { g.letterSpacing = '0px'; for (; size > min; size -= 2) { g.font = f(size); if (g.measureText(s).width <= max) break; } let out = s; g.font = f(size); while (g.measureText(out).width > max && out.length > 3) out = `${out.slice(0, -2).trimEnd()}…`; return [out, size]; };
  const P = (w) => (s) => `${w} ${s}px Poppins, sans-serif`;

  g.fillStyle = '#f5ebd0'; g.beginPath(); g.roundRect(0, 0, W, H, 62); g.fill();
  // corners, like a playing card
  const corner = () => { if (logo) { g.save(); g.beginPath(); g.roundRect(56, 46, 76, 74, 14); g.clip(); g.drawImage(logo, 56, 46, 76, 74); g.restore(); } text(t.name, W - 56, 96, P(700)(34), ink, 'right', -.5); };
  corner();
  // art panel
  const px = 104, py = 196, pw = W - 208, ph = 700;
  g.save(); g.beginPath(); g.rect(px, py, pw, ph); g.clip();
  g.fillStyle = t.c; g.fillRect(px, py, pw, ph);
  g.letterSpacing = '-20px'; g.font = P(700)(300);
  const big = Math.min(400, Math.round(300 * (pw + 60) / g.measureText(t.word).width));
  text(t.word, px - 18, py + 290, P(700)(big), t.tint, 'left', -20);
  text(t.word, px + pw + 34, py + 640, P(700)(big), t.tint, 'right', -20);
  g.restore();
  // the piece stands in the panel and breaks out of the top edge
  if (piece) {
    const crop = { pawn: .29, queen: .115, rook: .21, bishop: .155, knight: .01, king: .06 }[t.piece];
    const ih = piece.height * (1 - crop), iw = piece.width;
    const h = ph + 66 + 34, w = Math.min(620, iw * (h / ih));
    const hh = w * (ih / iw), top = py - 66 + (h - hh);
    g.save(); g.beginPath(); g.rect(0, 0, W, py + ph); g.clip();
    g.drawImage(piece, 0, piece.height * crop, iw, ih, (W - w) / 2, top, w, hh);
    g.restore();
  }
  // side lines
  for (const s of [-1, 1]) { g.save(); g.translate(W / 2 + s * (W / 2 - 52), py + ph / 2); g.rotate(s * Math.PI / 2); text(EV.name, 0, 9, P(600)(25), ink, 'center', 1); g.restore(); }

  // details
  const qx = 662, qy = 948, qs = 220, left = px, room = qx - left - 36;
  // long names take two lines, so the pass always carries the full name
  const full = d.name || 'Your name', words = full.split(/\s+/), nameInk = d.name ? ink : '#9a8d78';
  g.letterSpacing = '0px'; g.font = P(800)(50);
  let two = null;
  if (words.length > 1 && g.measureText(full).width > room) {
    let best = Infinity;
    for (let i = 1; i < words.length; i++) { const p = [words.slice(0, i).join(' '), words.slice(i).join(' ')]; const w = Math.max(...p.map((x) => g.measureText(x).width)); if (w < best) { best = w; two = p; } }
  }
  if (two) two.forEach((l, i) => { const [o, z] = fit(l, room, 46, 30, P(800)); text(o, left, 984 + i * 46, P(800)(z), nameInk, 'left', -1); });
  else { const [nm, ns] = fit(full, room, 74, 40, P(800)); text(nm, left, 1008, P(800)(ns), nameInk, 'left', -1.5); }
  const org = [d.role, d.org].filter(Boolean).join(', ');
  if (org) { const [o, s] = fit(org, room, 32, 21, P(600)); text(o, left, two ? 1070 : 1056, P(600)(s), '#4b423d'); }
  text(EV.date, left, 1118, P(700)(30), ink);
  const [vn, vs] = fit(`${EV.venue ? `${EV.venue}, ` : ''}${EV.city}${d.admits > 1 ? ` · Admits ${d.admits}` : ''}`, room, 30, 22, P(600)); text(vn, left, 1158, P(600)(vs), '#4b423d');
  // QR or its placeholder
  if (d.id) {
    const q = qrcode(0, 'M'); q.addData(d.url || SITE); q.make();
    const n = q.getModuleCount(), c = qs / n;
    g.fillStyle = '#fff'; g.fillRect(qx - 14, qy - 14, qs + 28, qs + 28); g.fillStyle = '#000';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect(qx + Math.floor(x * c), qy + Math.floor(y * c), Math.ceil(c), Math.ceil(c));
  } else {
    g.strokeStyle = '#8d8071'; g.lineWidth = 3; g.setLineDash([12, 10]); g.strokeRect(qx, qy, qs, qs); g.setLineDash([]);
    text('Your QR', qx + qs / 2, qy + 104, P(700)(28), '#6b6052', 'center'); text('after payment', qx + qs / 2, qy + 140, P(600)(24), '#6b6052', 'center');
  }
  // the colour band the gate team reads from a distance
  g.fillStyle = t.c; g.beginPath(); g.roundRect(px, 1212, pw, 128, 20); g.fill();
  const [bn, bs] = fit(t.name, d.id ? 470 : 700, 60, 34, P(800)); text(bn, px + 34, 1297, P(800)(bs), t.on, 'left', -1.5);
  if (d.id) text(d.id, px + pw - 30, 1290, P(700)(29), t.on, 'right', 0);
  // bottom corners, upside down
  g.save(); g.translate(W, H); g.rotate(Math.PI); corner(); g.restore();
  if (d.sample) { g.save(); g.translate(W / 2, 610); g.rotate(-.32); g.fillStyle = '#fff'; g.fillRect(-430, -86, 860, 150); text('SAMPLE, NOT VALID', 0, 12, P(800)(76), '#c1002b', 'center', -1); g.restore(); }
  cv.setAttribute('role', 'img');
  cv.setAttribute('aria-label', `${t.name}${d.name ? ` for ${d.name}` : ''}${d.id ? `, pass ${d.id}` : ''}`);
}

/* ── views ── */

const arrow = '<span aria-hidden="true">→</span>';
const show = (html, title) => { app.innerHTML = `<div class="view">${html}</div>`; document.title = `${title} — ${EV.name}`; scrollTo(0, 0); };
const list = (g) => Object.values(TYPES).filter((t) => t.gate === g);

// Categories whose limit is reached. The server decides; this only saves people filling in a form for nothing.
let full = new Set();
function soldOut(id) {
  full.add(id); state.busy = false; state.id = null; stopWaiting();
  const t = TYPES[id], rest = list(t.gate).filter((x) => !full.has(x.id));
  show(`<div class="head"><a class="back" href="#"><span aria-hidden="true">←</span> All passes</a><p class="valid is-no">${esc(t.name)}</p><h1><i>Registrations</i> are full.</h1>
    <p>Every place for this category is taken, so we’ve paused new registrations. Nothing has been charged.${rest.length ? ' These are still open:' : ''}</p></div>
    <div class="acts">${rest.map((x) => `<a class="btn" href="#register/${x.id}">${esc(x.name)}</a>`).join('') || '<a class="btn" href="#">Back to all passes</a>'}</div>`, 'Registrations full');
}

function viewGates() {
  const li = (g) => list(g).map((t) => `<li>${esc(t.name)}${full.has(t.id) ? ' <em>Full</em>' : ''}</li>`).join('');
  const art = (ps) => ps.map(([p, h, x]) => `<img src="media/conclave/${p}.webp" alt="" width="560" height="1064" style="height:${h}%;right:${x}%">`).join('');
  const soon = CLOSED && `Opens ${esc(EV.opens)}`;
  const card = (g) => ` href="#${g}"`;
  show(`
    <div class="head">${soon ? `<h1><i>Registrations open</i> ${esc(EV.opens)}.</h1><p>${esc(EV.name)}, ${esc(EV.city)}. Here’s what you’ll be able to register for. Have a look around, then come back on ${esc(EV.opens)}.</p>` : `<h1><i>Choose your</i> pass.</h1><p>${esc(EV.name)}, ${esc(EV.city)}. Are you coming to watch, or coming to present?</p>`}</div>
    <div class="gates">
      <a class="gate"${card('attend')}>
        <div class="gate-copy"><h2>Attendees Registration</h2><p>You’re in the audience. Listen to the pitches and talks, walk the stalls and meet founders.</p></div>
        <ul class="gate-list" aria-label="Passes inside">${li('attend')}</ul>
        <span class="btn gate-go">I’m attending ${arrow}</span>
        <div class="gate-art" aria-hidden="true">${art([['queen', 116, 2], ['pawn', 98, 40]])}</div>
      </a>
      <a class="gate is-sand"${card('participate')}>
        <div class="gate-copy"><h2>Participation &amp; Presenters</h2><p>You’re part of the show. Book a stall or pitch your startup.</p></div>
        <ul class="gate-list" aria-label="Options inside">${li('participate')}</ul>
        <span class="btn gate-go">I’m taking part ${arrow}</span>
        <div class="gate-art" aria-hidden="true">${art([['knight', 104, 1], ['king', 116, 35]])}</div>
      </a>
    </div>`, soon ? `Registrations open ${EV.opens}` : 'Choose your pass');
}

function viewCats(g) {
  const G = GATES[g];
  const soon = CLOSED && `Opens ${esc(EV.opens)}`;
  show(`
    <div class="head"><a class="back" href="#"><span aria-hidden="true">←</span> Back</a><h1><i>${G.title[0]}</i>${G.title[1]}</h1><p>${G.sub}${soon ? ` <strong>Registrations open ${esc(EV.opens)}.</strong>` : ''}</p></div>
    <div class="cats">${list(g).map((t) => `
      <a class="cat${full.has(t.id) || soon ? ' is-full' : ''}" ${full.has(t.id) || soon ? 'aria-disabled="true"' : `href="#register/${t.id}"`} style="--c:${t.c};--on:${t.on}">
        <div class="cat-copy"><h2>${esc(t.name)}</h2><p>${esc(t.for)}</p><small>${esc(t.ask)}</small><span class="btn">${soon || (full.has(t.id) ? 'Registrations full' : `Register ${arrow}`)}</span></div>
        <div class="cat-art" aria-hidden="true"><img src="media/conclave/${t.piece}.webp" alt="" width="560" height="1064"></div>
      </a>`).join('')}</div>`, g === 'attend' ? 'Attendees Registration' : 'Participation & Presenters');
}

function field(f) {
  const id = `f-${f.k}`, v = state.v[f.k] || '', opt = f.opt ? ' <em>(optional)</em>' : '';
  const hint = f.hint ? `<p class="hint" id="${id}-h">${esc(f.hint)}</p>` : '';
  const err = `<p class="err" id="${id}-e"></p>`;
  const desc = `aria-describedby="${f.hint ? `${id}-h ` : ''}${id}-e"`;
  const cls = `f${f.wide ? ' wide' : ''}`;
  if (f.t === 'pick') return `<fieldset class="${cls}" data-k="${f.k}" ${desc}><legend>${esc(f.l)}${opt}</legend><div class="opts">${f.o.map((o) => `<label><input type="radio" name="${f.k}" value="${esc(o)}"${v === o ? ' checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div>${hint}${err}</fieldset>`;
  let c;
  if (f.t === 'select') c = `<select id="${id}" name="${f.k}" ${desc}><option value="">Choose one</option>${f.o.map((o) => `<option${v === o ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  else if (f.t === 'area') c = `<textarea id="${id}" name="${f.k}" maxlength="${f.max}" rows="3" ${desc}>${esc(v)}</textarea>`;
  else if (f.t === 'file') c = `<div class="drop"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg><b data-file>${state.file ? esc(state.file.name) : 'Tap to attach a file'}</b><input id="${id}" name="${f.k}" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" ${desc}></div>`;
  else c = `<input id="${id}" name="${f.k}" type="${f.t || 'text'}" value="${esc(v)}" maxlength="${f.max}"${f.auto ? ` autocomplete="${f.auto}"` : ''}${f.num ? ' inputmode="numeric"' : ''} ${desc}>`;
  return `<div class="${cls}" data-k="${f.k}"><label for="${id}">${esc(f.l)}${opt}</label>${c}${hint}${err}</div>`;
}

function check(f) {
  const v = String(state.v[f.k] || '').trim();
  if (f.t === 'file') return state.file || f.opt ? '' : 'Attach your one-pager to continue.';
  if (!v) return f.opt ? '' : (f.t === 'pick' || f.t === 'select') ? 'Choose one to continue.' : `Enter your ${/^(what|who|how|do|will)\b/i.test(f.l) ? 'answer' : f.l.replace(/^Your /, '').replace(/^(?!FSSAI|WhatsApp|LinkedIn)./, (c) => c.toLowerCase())}.`;
  if (f.t === 'email' && !/^\S+@\S+\.\S{2,}$/.test(v)) return 'Check the email address. It should look like name@example.com.';
  if (f.t === 'tel' && !/^[6-9]\d{9}$/.test(mobile(v)) && !/^\+(?!91)\d{8,15}$/.test(v.replace(/[\s-]/g, ''))) return 'Enter a 10-digit mobile number, or start with + and the country code.';
  if (f.num && v.replace(/\D/g, '').length !== f.num) return `This number has ${f.num} digits.`;
  return '';
}
const mobile = (v) => { const d = String(v).replace(/\D/g, ''); return d.length === 12 && d.startsWith('91') ? d.slice(2) : d.length === 11 && d.startsWith('0') ? d.slice(1) : d; };

function cardData() { const { name, org, role, people } = state.v; return { type: state.type, name: (name || '').trim(), org, role, admits: ['startup', 'food'].includes(state.type) ? Number(people) || 1 : 1 }; }

function viewForm(id) {
  const t = TYPES[id];
  if (state.type !== id || state.link) {
    const s = store.get('tfm-conclave') || {};
    state.type = id; state.step = 0; state.file = null; state.id = null; state.link = false;
    state.v = { ...(s.you || {}), ...(s[id] || {}) };
  }
  layout(t);
}
function layout(t) {
  show(`
    <div class="head"><a class="back" href="#${t.gate}"><span aria-hidden="true">←</span> All ${t.gate === 'attend' ? 'attendee passes' : 'participation options'}</a><h1><i>${t.gate === 'attend' ? 'Your' : 'Register:'}</i> ${esc(t.name)}</h1></div>
    <div class="desk2">
      <div class="live"><canvas class="card" width="1000" height="1480"></canvas><p>Your digital pass, filling in as you type.</p></div>
      <section class="paper" aria-live="off"></section>
    </div>`, t.name);
  drawCard($('.live canvas'), cardData());
  step();
}

function step(focus) {
  const t = TYPES[state.type], box = $('.paper'), n = state.step;
  stopWaiting();
  const names = ['You', t.more.title, 'Pay'];
  const head = `<ol class="steps">${names.map((s, i) => `<li class="${i === n ? 'is-now' : i < n ? 'is-done' : ''}"${i === n ? ' aria-current="step"' : ''}>${esc(s)}</li>`).join('')}</ol>`;
  if (n < 2) {
    const S = n === 0 ? { title: 'About you', sub: 'We use this to make your pass and reach you before the event.', f: t.you } : t.more;
    box.innerHTML = `${head}<form novalidate><h2 tabindex="-1">${esc(S.title)}</h2><p>${esc(S.sub)}</p><div class="grid">${S.f.map(field).join('')}</div>
      ${n === 0 ? '<label class="hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>' : ''}
      <div class="acts">${n ? '<button class="btn is-line" type="button" data-prev>Back</button>' : ''}<button class="btn" type="submit">${n ? 'Check your details' : 'Continue'}</button></div></form>`;
    const form = $('form', box);
    const mark = (f) => { const m = check(f), w = $(`[data-k="${f.k}"]`, form); w.classList.toggle('bad', !!m); $('.err', w).textContent = m; $$('input,select,textarea', w).forEach((e) => (m ? e.setAttribute('aria-invalid', 'true') : e.removeAttribute('aria-invalid'))); return m; };
    form.addEventListener('input', (e) => {
      const k = e.target.name;
      if (e.target.type === 'file') return;
      if (state.v[k] !== e.target.value) state.id = null; // changed details need a fresh registration
      state.v[k] = e.target.value;
      const f = S.f.find((x) => x.k === k);
      if (f && $(`[data-k="${k}"]`, form).classList.contains('bad')) mark(f);
      if (['name', 'org', 'role', 'people'].includes(k)) drawCard($('.live canvas'), cardData());
    });
    form.addEventListener('change', (e) => {
      if (e.target.type !== 'file') return;
      const file = e.target.files[0], w = e.target.closest('.f');
      if (!file) return;
      const bad = file.size > 4 * 1024 * 1024 ? 'That file is over 4 MB. Attach a smaller one.' : !/\.(pdf|png|jpe?g)$/i.test(file.name) ? 'Attach a PDF, PNG or JPG.' : '';
      w.classList.toggle('bad', !!bad); $('.err', w).textContent = bad;
      state.file = bad ? null : file; state.id = null;
      $('[data-file]', w).textContent = state.file ? file.name : 'Tap to attach a file';
    });
    $('[data-prev]', form)?.addEventListener('click', () => { state.step = 0; step(true); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const bad = S.f.filter(mark);
      if (bad.length) { $(`[data-k="${bad[0].k}"]`, form).querySelector('input,select,textarea').focus(); return; }
      remember();
      state.step += 1; step(true);
    });
  } else {
    const rows = [...t.you, ...t.more.f].map((f) => [f.l, f.t === 'file' ? state.file?.name : state.v[f.k]]).filter(([, v]) => v);
    box.innerHTML = `${head}${state.link ? `<h2 tabindex="-1">Finish your registration</h2><p>Complete the payment and your pass appears here.</p>` : `<h2 tabindex="-1">Check your details</h2><p>Your pass is issued with exactly these details.</p>`}
      <dl class="review">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      <div class="acts"><button class="btn is-line" type="button" data-prev${state.link ? ' hidden' : ''}>Edit</button><button class="btn" type="button" data-pay>${payLabel()}</button></div>
      <p class="status" role="status"></p>
      <p class="fine">${isPhone ? 'Pay with any UPI app, card or netbanking through Razorpay.' : 'A Razorpay QR opens here. Scan it with any UPI app, or pay by card or netbanking.'} Your pass appears on this page as soon as the payment is confirmed, and a link to it goes to your email.</p>`;
    $('[data-prev]', box).onclick = () => { state.step = 1; step(true); };
    $('[data-pay]', box).onclick = pay;
  }
  if (focus) { $('h2', box).focus({ preventScroll: true }); const y = box.getBoundingClientRect().top + scrollY - 16; if (scrollY > y) scrollTo(0, y); }
}

function remember() {
  const s = store.get('tfm-conclave') || {};
  const { name, mobile: m, email, city } = state.v;
  s.you = { name, mobile: m, email, city };
  s[state.type] = { ...state.v };
  store.set('tfm-conclave', s);
}

/* ── register → order → Razorpay → verify → pass ── */

async function send(action, data) {
  let res, text;
  try { res = await fetch(booking.endpoint, { method: 'POST', body: JSON.stringify({ action, ...data }), headers: { 'Content-Type': 'text/plain;charset=utf-8' } }); text = await res.text(); } catch { throw new Error('We couldn’t reach the registration desk. Check your connection and try again.'); }
  let r; try { r = JSON.parse(text); } catch { throw new Error('The registration desk gave an unexpected answer. Please try again in a minute.'); }
  // the backend hasn't been updated for the Conclave yet: nothing was saved or charged
  if (!r.ok && /Unknown endpoint|valid age/i.test(r.error || '')) throw new Error('Registrations open shortly. Nothing has been charged. Your details are kept on this device, so you won’t have to type them again.');
  return r;
}
const asBase64 = (file) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(new Error('We couldn’t read your file. Attach it again.')); r.readAsDataURL(file); });
let rzpLoad;
const checkout = () => (window.Razorpay ? Promise.resolve() : (rzpLoad ??= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = ok; s.onerror = () => { rzpLoad = null; no(new Error('The payment window couldn’t load. Turn off any ad-blocker for this site and try again.')); }; document.head.append(s); })));

const payLabel = () => 'Continue to payment';

async function pay() {
  if (state.busy) return;
  const t = TYPES[state.type], btn = $('[data-pay]'), prev = $('[data-prev]'), out = $('.status');
  const say = (m, bad) => { if (out.isConnected) { out.textContent = m; out.classList.toggle('is-bad', !!bad); } };
  const lock = (on, label) => { state.busy = on; btn.disabled = prev.disabled = on; btn.textContent = label || payLabel(); };
  if (PREVIEW) { payPanel({ ok: true, upi: `upi://pay?pa=sample@upi&pn=SAMPLE&am=${t.price}&cu=INR`, seconds: 1200 }); return; }
  lock(true, 'One moment…');
  try {
    if (!state.id) {
      say(state.file ? 'Sending your details and one-pager…' : 'Saving your details…');
      const v = { ...state.v, mobile: /^\s*\+(?!91)/.test(state.v.mobile) ? state.v.mobile : mobile(state.v.mobile) };
      const file = state.file ? { name: state.file.name, data: await asBase64(state.file) } : null;
      const r = await send('conclave-register', { ...v, category: t.id, file });
      if (r.full) { soldOut(t.id); return; }
      if (!r.ok) throw new Error(r.error || 'We couldn’t save your registration. Please try again.');
      state.id = r.id; state.key = r.key;
      store.set('tfm-conclave-open', { id: r.id, key: r.key, at: Date.now() });
    }
    // on a phone, Razorpay's window opens the UPI app directly; a QR on the same screen can't be scanned
    if (isPhone) { await openCheckout(say, lock); return; }
    say('Preparing your payment QR…');
    const q = await send('conclave-qr', me());
    if (q.paid) { issue(q.pass); return; }
    if (q.full) { soldOut(t.id); return; }
    lock(false);
    if (q.ok) { say(''); payPanel(q); return; }
    if (!q.noqr) throw new Error(q.error || 'We couldn’t start the payment. Please try again.');
    lock(true, 'One moment…');
    await openCheckout(say, lock);
  } catch (e) { lock(false); say(e.message, !/open shortly/.test(e.message)); }
}

const me = () => ({ id: state.id, key: state.key });

/* the Razorpay QR, on the page. It is for one payment of the exact amount, and we ask the server until it is paid. */
let waiting = null;
function stopWaiting() { if (waiting) { clearTimeout(waiting.timer); clearInterval(waiting.clock); document.removeEventListener('visibilitychange', waiting.wake); waiting = null; } }

function qrSvg(data) {
  const q = qrcode(0, 'M'); q.addData(data); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="Payment QR code" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path d="${d}"/></svg>`;
}

function payPanel(q) {
  stopWaiting();
  const t = TYPES[state.type], box = $('.paper');
  const pic = q.upi ? qrSvg(q.upi) : `<img src="${esc(q.image)}" alt="Payment QR code">`;
  box.innerHTML = `<ol class="steps"><li class="is-done">You</li><li class="is-done">${esc(t.more.title)}</li><li class="is-now" aria-current="step">Pay</li></ol>
    <div class="payqr${q.upi ? '' : ' is-image'}">
      <div class="payqr-pic">${pic}</div>
      <div class="payqr-copy">
        <h2 tabindex="-1">${isPhone && q.upi ? 'Pay to get your pass' : 'Scan to pay'}</h2>
        <p class="payqr-sum">${inr(t.price)}</p>
        <p>${isPhone ? (q.upi ? 'Open your UPI app below, or scan this QR from another phone.' : 'Scan this QR from another phone, or use the button below.') : 'Open any UPI app on your phone and scan this QR. The amount is already filled in.'}</p>
        <p class="payqr-wait" role="status"><i aria-hidden="true"></i><span>${PREVIEW ? 'Preview: this QR is a sample' : 'Waiting for your payment'}</span></p>
        <div class="acts">${isPhone && q.upi ? `<a class="btn" href="${esc(q.upi)}">Open UPI app</a>` : ''}${PREVIEW ? '<button class="btn" type="button" data-fake>See the pass after payment</button>' : `<button class="btn${isPhone && !q.upi ? '' : ' is-line'}" type="button" data-other>${isPhone ? 'Other ways to pay' : 'Pay by card or netbanking'}</button>`}</div>
      </div>
    </div>
    <p class="status" role="status"></p>
    <p class="fine">Payment through Razorpay. This QR works once and is valid for <b data-left></b>. Keep this page open; your pass appears here.${state.id ? ` Registration ID: ${esc(state.id)}` : ''}</p>`;
  // Razorpay's picture is a tall poster; show just the card with the QR on it
  const poster = $('.payqr-pic img', box);
  if (poster) { const trim = () => { if (Math.abs(poster.naturalHeight / poster.naturalWidth - 1644 / 674) < .02) poster.parentElement.classList.add('is-poster'); }; if (poster.complete) trim(); poster.onload = trim; }
  $('h2', box).focus({ preventScroll: true });
  const y = box.getBoundingClientRect().top + scrollY - 16; if (scrollY > y) scrollTo(0, y);
  if (PREVIEW) { $('[data-left]', box).textContent = '20:00'; $('[data-fake]', box).onclick = () => issue({ ...cardData(), id: 'C-SAMPLE-0000', sample: true }); return; }

  const end = Date.now() + q.seconds * 1000, started = Date.now(), mine = {};
  waiting = mine;
  const left = () => { const s = Math.max(0, Math.round((end - Date.now()) / 1000)); const el = $('[data-left]', box); if (el) el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  left(); mine.clock = setInterval(left, 1000);
  const again = (msg) => {
    stopWaiting(); step();
    const s = $('.status'); s.textContent = msg;
  };
  const ask = async () => {
    clearTimeout(mine.timer);
    if (mine.asking || waiting !== mine) return;
    mine.asking = true;
    try { const r = await send('conclave-status', me()); if (waiting !== mine) return; if (r.paid) { stopWaiting(); issue(r.pass); return; } } catch { /* a dropped request: the next one tries again */ }
    mine.asking = false;
    if (waiting !== mine) return;
    if (Date.now() > end + 20000) { again('That QR has expired. Continue to payment for a new one.'); return; }
    mine.timer = setTimeout(ask, Date.now() - started < 180000 ? 4000 : 8000);
  };
  mine.wake = () => { if (!document.hidden) ask(); };
  document.addEventListener('visibilitychange', mine.wake); // back from the UPI app: ask straight away
  mine.timer = setTimeout(ask, 5000);

  $('[data-other]', box).onclick = async (e) => {
    const b = e.currentTarget, out = $('.status', box), label = b.textContent;
    const say = (m, bad) => { if (out.isConnected) { out.textContent = m; out.classList.toggle('is-bad', !!bad); } };
    stopWaiting(); b.disabled = true; b.textContent = 'One moment…';
    $('.payqr', box).classList.add('is-off');
    const lock = (on) => { state.busy = on; if (!on && box.contains(b)) again(''); };
    try { await openCheckout(say, lock); } catch (err) { state.busy = false; b.disabled = false; b.textContent = label; step(); const s = $('.status'); s.textContent = err.message; s.classList.add('is-bad'); }
  };
}

/* Razorpay's own window: card, netbanking, and UPI when the page QR isn't available */
async function openCheckout(say, lock) {
  const t = TYPES[state.type];
  say('Opening secure payment…');
  const [o] = await Promise.all([send('conclave-order', me()), checkout()]);
  if (o.paid) { issue(o.pass); return; }
  if (o.full) { soldOut(t.id); return; }
  if (!o.ok) throw new Error(o.error || 'We couldn’t start the payment. Please try again.');
  let settled = false;
  const confirm = async (resp) => {
    settled = true; say('Confirming your payment…');
    for (let i = 0; i < 4; i++) {
      try { const r = await send('conclave-verify', { id: state.id, ...resp }); if (r.ok) { issue(r.pass); return; } } catch { /* try again */ }
      await new Promise((r) => setTimeout(r, 2500));
    }
    state.busy = false;
    say(`We couldn’t confirm the payment yet. If money was deducted, your pass is emailed within 10 minutes. Registration ID: ${state.id}`, true);
  };
  const rzp = new window.Razorpay({
    key: o.key_id, order_id: o.order_id, amount: o.amount, currency: o.currency,
    name: EV.name, description: `${t.name} · ${state.id}`, image: new URL('img/tfm-badge-red.png', location.href).href,
    prefill: o.prefill, notes: { registration_id: state.id }, theme: { color: '#93032e' },
    // on a computer the UPI QR comes first; every other method stays available below it
    ...(isPhone ? {} : { config: { display: { blocks: { qr: { name: 'Scan and pay with any UPI app', instruments: [{ method: 'upi', flows: ['qr'] }] } }, sequence: ['block.qr'], preferences: { show_default_blocks: true } } } }),
    timeout: 1200, // seconds: the place is held a little longer than this
    modal: { confirm_close: true, ondismiss: () => { if (!settled) { lock(false); const s = $('.status'); if (s) { s.classList.remove('is-bad'); s.textContent = 'Payment not completed. Your details are saved, so you can pay whenever you’re ready.'; } } } },
    handler: confirm,
  });
  rzp.on('payment.failed', (r) => say(r?.error?.description ? `Payment failed: ${r.error.description}` : 'The payment didn’t go through. Try again or use another method.', true));
  say('Finish the payment in the Razorpay window.');
  rzp.open();
}

const passUrl = (p) => `${SITE}#pass=${p.id}.${p.sig}`;
let issued = null;
function issue(p) {
  stopWaiting();
  state.busy = false; issued = p; state.type = null;
  if (!p.sample) { store.set('tfm-conclave-pass', p); store.set('tfm-conclave-open', null); }
  const h = p.sample ? '#pass=sample' : `#pass=${p.id}.${p.sig}`;
  location.hash = h;
}

const tick = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const cross = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

function renderPass(p, fresh) {
  const t = TYPES[p.type];
  show(`<div class="done">
      <canvas class="card" width="1000" height="1480"></canvas>
      <div class="pass-copy">
        <div class="head">
          <p class="valid">${tick}${p.sample ? 'Sample pass' : fresh ? 'Payment confirmed' : 'Valid pass'}</p>
          <h1>${fresh ? `<i>See you there,</i> ${esc((p.name || '').trim().split(/\s+/)[0])}.` : `<i>${esc(t.name)}</i><br>${esc(p.name)}`}</h1>
          <p>${fresh ? `Save this pass to your phone and show its QR code at the entrance. We’ve also emailed you a link to it.${p.admits > 1 ? ` It lets in all ${p.admits} people working your stall.` : ''}` : 'This registration is paid and confirmed.'}</p>
          <div class="facts"><span>${esc(EV.name)}</span><span>${esc(EV.date)}, ${esc(EV.city)}</span><span>${EV.venue ? esc(EV.venue) : 'Venue to be announced'}</span></div>
        </div>
        <div class="acts"><button class="btn" type="button" data-save>Save pass as image</button><a class="btn is-line" href="#">Register someone else</a></div>
      </div></div>`, `${t.name} pass`);
  const cv = $('.done canvas');
  drawCard(cv, { ...p, url: p.sample ? SITE : passUrl(p) });
  $('[data-save]').onclick = () => cv.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `TFM-Conclave-${p.id}.png`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/png');
}

// A private link the team can send someone to finish paying: /conclave.html#pay=ID.key
async function viewPay(token) {
  show('<div class="head"><h1><i>Opening</i> your registration…</h1></div>', 'Payment');
  const [id, key] = token.split('.');
  const here = () => location.hash === `#pay=${token}`;
  const stop = (h, p) => show(`<div class="head"><h1>${h}</h1><p>${p}</p></div><a class="btn" href="#">Go to registration</a>`, 'Payment');
  try {
    const r = await send('conclave-status', { id, key });
    if (!here()) return;
    if (!r.ok) { stop('<i>This link</i> doesn’t work.', 'Open the newest link from your email, or call us with your registration ID.'); return; }
    if (r.paid) { state.id = id; issue(r.pass); return; }
    if (!r.payable) { stop('<i>Not open</i> for payment yet.', 'Call us with your registration ID and we’ll help.'); return; }
    Object.assign(state, { type: r.guest.type, step: 2, v: { name: r.guest.name, org: r.guest.org, role: r.guest.role }, id, key, link: true, file: null });
    layout(TYPES[r.guest.type]);
  } catch (e) { if (here()) stop('<i>Couldn’t open</i> your registration.', esc(e.message)); }
}

async function viewPass(token) {
  if (issued && (issued.sample ? token === 'sample' : token === `${issued.id}.${issued.sig}`)) { renderPass(issued, true); return; }
  if (token === 'sample') { location.hash = ''; return; }
  show('<div class="head"><h1><i>Checking</i> this pass…</h1></div>', 'Checking pass');
  const [id, sig] = token.split('.');
  const here = () => location.hash === `#pass=${token}`;
  try {
    const r = await send('conclave-pass', { id, sig });
    if (!here()) return;
    if (r.ok) { renderPass(r.pass, false); return; }
    show(`<div class="head"><p class="valid is-no">${cross}Not valid</p><h1><i>This pass</i> isn’t valid.</h1><p>${esc(r.error || 'We have no paid registration for it.')} If you paid, call us with your registration ID and we’ll sort it out.</p></div><a class="btn" href="#">Go to registration</a>`, 'Pass not valid');
  } catch (e) {
    if (!here()) return;
    show(`<div class="head"><h1><i>Couldn’t check</i> this pass.</h1><p>${esc(e.message)}</p></div><button class="btn" type="button" data-again>Try again</button>`, 'Pass check');
    $('[data-again]').onclick = () => viewPass(token);
  }
}

function route(e) {
  stopWaiting(); state.busy = false;
  const h = decodeURIComponent(location.hash.slice(1));
  if (h === 'app') return;
  const reg = h.match(/^register\/(\w+)$/);
  if (h.startsWith('pass=')) viewPass(h.slice(5));
  else if (h.startsWith('pay=')) viewPay(h.slice(4));
  else if (CLOSED && reg) viewCats(Object.hasOwn(TYPES, reg[1]) ? TYPES[reg[1]].gate : 'attend'); // the form stays shut
  else if (CLOSED) (Object.hasOwn(GATES, h) ? viewCats : viewGates)(h);
  else if (reg && Object.hasOwn(TYPES, reg[1])) (full.has(reg[1]) ? soldOut : viewForm)(reg[1]);
  else if (reg) viewCats('participate');
  else if (Object.hasOwn(GATES, h)) viewCats(h);
  else viewGates();
  if (e) app.focus({ preventScroll: true });
}
addEventListener('hashchange', route);
route();

(async () => {
  if (PREVIEW || CLOSED) return;
  try {
    const r = await send('conclave-open');
    if (!r.ok || !r.full.length) return;
    full = new Set(r.full.filter((t) => Object.hasOwn(TYPES, t)));
    const h = location.hash.slice(1), reg = h.match(/^register\/(\w+)$/);
    if (!h || Object.hasOwn(GATES, h) || (reg && full.has(reg[1]) && !state.busy && !waiting)) route();
  } catch { /* the server checks again before anyone pays */ }
})();

// Paid in another app and the browser reloaded the page? Pick the registration back up and show the pass.
(async () => {
  const open = store.get('tfm-conclave-open');
  if (!open || PREVIEW || /^#(pass|pay)=/.test(location.hash) || Date.now() - open.at > 864e5) return;
  try { const r = await send('conclave-status', { id: open.id, key: open.key }); if (r.paid && !state.busy && !/^#(pass|pay)=/.test(location.hash)) { state.id = open.id; issue(r.pass); } } catch { /* nothing to pick up */ }
})();
