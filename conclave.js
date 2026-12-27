// TFM Startup Conclave — registration portal.
// Prices, date and venue live in content.js → conclave. The server keeps its own price list
// (backend/apps-script.gs → CONCLAVE_PRICES), so change both together.
import { booking, conclave as EV } from './content.js?v=20261228b';
import qrcode from './vendor/qrcode.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $('#app');
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
const SITE = 'https://thefoundermafia.com/conclave.html';
// /conclave?preview walks the whole flow without saving or paying and ends on a pass marked SAMPLE.
const PREVIEW = new URLSearchParams(location.search).has('preview');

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
    gate: 'attend', name: 'Attendee Pass', piece: 'pawn', word: 'attend', c: '#93032e', tint: '#a51840', on: '#f5ebd0',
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
  speech: {
    gate: 'participate', name: 'Speeches', piece: 'king', word: 'speak', c: '#c9b6f2', tint: '#bba5ea', on: '#1d1233',
    for: 'Take the stage with a talk for founders and students.',
    ask: 'We’ll ask for your topic, what the room will learn and your background.',
    you: YOU([{ k: 'role', l: 'Designation', max: 80, auto: 'organization-title' }, { k: 'org', l: 'Company or organisation', max: 100, auto: 'organization' }]),
    more: { title: 'Your talk', sub: 'We build the stage schedule from this.', f: [
      { k: 'oneline', l: 'Topic', wide: 1, max: 160 },
      { k: 'show', l: 'What will the audience take away?', t: 'area', wide: 1, max: 600 },
      { k: 'lang', l: 'Language', t: 'pick', o: ['English', 'Telugu', 'Hindi'], wide: 1 },
      { k: 'power', l: 'Will you use slides?', t: 'pick', o: ['Yes', 'No'] },
      { k: 'link', l: 'LinkedIn', max: 200 },
      { k: 'past', l: 'Link to a past talk', opt: 1, wide: 1, max: 200 },
      { k: 'bio', l: 'Short introduction', t: 'area', wide: 1, max: 500, hint: 'Two or three sentences the host can read out.' },
    ] },
  },
};
for (const [id, t] of Object.entries(TYPES)) { t.id = id; t.price = EV.prices[id]; }
const GATES = {
  attend: { title: ['Come and ', 'take a seat.'], sub: 'Two ways to be in the audience. Each person needs their own pass.' },
  participate: { title: ['Bring something ', 'to the table.'], sub: 'Four ways to take part. Pick the one that matches what you’re bringing.' },
};

const state = { type: null, step: 0, v: {}, file: null, id: null, busy: false };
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
  const [piece, logo] = await Promise.all([load(`media/conclave/${t.piece}.webp`), load('img/tfm-logo.png'), fontsReady]);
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
  text(t.word, px - 16, py + 290, P(700)(370), t.tint, 'left', -24);
  text(t.word, px + pw + 22, py + 640, P(700)(370), t.tint, 'right', -24);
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
  const [vn, vs] = fit(EV.venue ? `${EV.venue}, ${EV.city}` : EV.city, room, 30, 22, P(600)); text(vn, left, 1158, P(600)(vs), '#4b423d');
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

function viewGates() {
  const li = (g) => list(g).map((t) => `<li><b>${inr(t.price)}</b><span>${esc(t.name)}</span></li>`).join('');
  const art = (ps) => ps.map(([p, h, x]) => `<img src="media/conclave/${p}.webp" alt="" width="560" height="1064" style="height:${h}%;right:${x}%">`).join('');
  show(`
    <div class="head"><h1><i>Choose your</i> pass.</h1><p>${esc(EV.name)}, ${esc(EV.city)}. Are you coming to watch, or coming to present?</p></div>
    <div class="gates">
      <a class="gate" href="#attend">
        <div class="gate-copy"><h2>Attendees Registration</h2><p>You’re in the audience. Listen to the pitches and talks, walk the stalls and meet founders.</p></div>
        <ul class="gate-list" aria-label="Passes inside">${li('attend')}</ul>
        <span class="btn gate-go">I’m attending ${arrow}</span>
        <div class="gate-art" aria-hidden="true">${art([['queen', 116, 2], ['pawn', 98, 40]])}</div>
      </a>
      <a class="gate is-sand" href="#participate">
        <div class="gate-copy"><h2>Participation &amp; Presenters</h2><p>You’re part of the show. Book a stall, pitch your startup or give a talk.</p></div>
        <ul class="gate-list" aria-label="Options inside">${li('participate')}</ul>
        <span class="btn gate-go">I’m taking part ${arrow}</span>
        <div class="gate-art" aria-hidden="true">${art([['knight', 104, 1], ['king', 116, 35]])}</div>
      </a>
    </div>`, 'Choose your pass');
}

function viewCats(g) {
  const G = GATES[g];
  show(`
    <div class="head"><a class="back" href="#"><span aria-hidden="true">←</span> Back</a><h1><i>${G.title[0]}</i>${G.title[1]}</h1><p>${G.sub}</p></div>
    <div class="cats">${list(g).map((t) => `
      <a class="cat" href="#register/${t.id}" style="--c:${t.c};--on:${t.on}">
        <div class="cat-copy"><h2>${esc(t.name)}</h2><p class="cat-price">${inr(t.price)}</p><p>${esc(t.for)}</p><small>${esc(t.ask)}</small><span class="btn">Register ${arrow}</span></div>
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

function cardData() { const { name, org, role } = state.v; return { type: state.type, name: (name || '').trim(), org, role }; }

function viewForm(id) {
  const t = TYPES[id];
  if (state.type !== id) {
    const s = store.get('tfm-conclave') || {};
    state.type = id; state.step = 0; state.file = null; state.id = null;
    state.v = { ...(s.you || {}), ...(s[id] || {}) };
  }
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
  const names = ['You', t.more.title, 'Pay'];
  const head = `<ol class="steps">${names.map((s, i) => `<li class="${i === n ? 'is-now' : i < n ? 'is-done' : ''}"${i === n ? ' aria-current="step"' : ''}>${esc(s)}</li>`).join('')}</ol>`;
  if (n < 2) {
    const S = n === 0 ? { title: 'About you', sub: 'We use this to make your pass and reach you before the event.', f: t.you } : t.more;
    box.innerHTML = `${head}<form novalidate><h2 tabindex="-1">${esc(S.title)}</h2><p>${esc(S.sub)}</p><div class="grid">${S.f.map(field).join('')}</div>
      ${n === 0 ? '<label class="hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>' : ''}
      <div class="acts">${n ? '<button class="btn is-line" type="button" data-prev>Back</button>' : ''}<button class="btn" type="submit">${n ? 'Review and pay' : 'Continue'}</button></div></form>`;
    const form = $('form', box);
    const mark = (f) => { const m = check(f), w = $(`[data-k="${f.k}"]`, form); w.classList.toggle('bad', !!m); $('.err', w).textContent = m; $$('input,select,textarea', w).forEach((e) => (m ? e.setAttribute('aria-invalid', 'true') : e.removeAttribute('aria-invalid'))); return m; };
    form.addEventListener('input', (e) => {
      const k = e.target.name;
      if (e.target.type === 'file') return;
      if (state.v[k] !== e.target.value) state.id = null; // changed details need a fresh registration
      state.v[k] = e.target.value;
      const f = S.f.find((x) => x.k === k);
      if (f && $(`[data-k="${k}"]`, form).classList.contains('bad')) mark(f);
      if (['name', 'org', 'role'].includes(k)) drawCard($('.live canvas'), cardData());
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
    box.innerHTML = `${head}<h2 tabindex="-1">Check your details</h2><p>Your pass is issued with exactly these details.</p>
      <dl class="review">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      <p class="total"><span>${esc(t.name)}</span><b>${inr(t.price)}</b></p>
      <div class="acts"><button class="btn is-line" type="button" data-prev>Edit</button><button class="btn" type="button" data-pay>Pay ${inr(t.price)}</button></div>
      <p class="status" role="status"></p>
      <p class="fine">You pay on Razorpay’s secure window: UPI, card or netbanking. Your pass appears here as soon as the payment is confirmed, and a copy goes to your email.</p>`;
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
  if (!r.ok && /Unknown endpoint|valid age/i.test(r.error || '')) throw new Error('Registrations open shortly. Nothing has been charged. Your details are kept on this phone, so come back and pay in one tap.');
  return r;
}
const asBase64 = (file) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(new Error('We couldn’t read your file. Attach it again.')); r.readAsDataURL(file); });
let rzpLoad;
const checkout = () => (window.Razorpay ? Promise.resolve() : (rzpLoad ??= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = ok; s.onerror = () => { rzpLoad = null; no(new Error('The payment window couldn’t load. Turn off any ad-blocker for this site and try again.')); }; document.head.append(s); })));

async function pay() {
  if (state.busy) return;
  const t = TYPES[state.type], btn = $('[data-pay]'), prev = $('[data-prev]'), out = $('.status');
  const say = (m, bad) => { if (out.isConnected) { out.textContent = m; out.classList.toggle('is-bad', !!bad); } };
  const lock = (on, label) => { state.busy = on; btn.disabled = prev.disabled = on; btn.textContent = label || `Pay ${inr(t.price)}`; };
  if (PREVIEW) { issue({ id: 'C-SAMPLE-0000', type: t.id, name: state.v.name, org: state.v.org, role: state.v.role, sample: true }); return; }
  lock(true, 'One moment…');
  try {
    if (!state.id) {
      say(state.file ? 'Sending your details and one-pager…' : 'Saving your details…');
      const v = { ...state.v, mobile: /^\s*\+(?!91)/.test(state.v.mobile) ? state.v.mobile : mobile(state.v.mobile) };
      const file = state.file ? { name: state.file.name, data: await asBase64(state.file) } : null;
      const r = await send('conclave-register', { ...v, category: t.id, file });
      if (!r.ok) throw new Error(r.error || 'We couldn’t save your registration. Please try again.');
      state.id = r.id;
    }
    say('Opening secure payment…');
    const [o] = await Promise.all([send('conclave-order', { id: state.id }), checkout()]);
    if (o.paid) { issue(o.pass); return; }
    if (!o.ok) throw new Error(o.error || 'We couldn’t start the payment. Please try again.');
    let settled = false;
    const rzp = new window.Razorpay({
      key: o.key_id, order_id: o.order_id, amount: o.amount, currency: o.currency,
      name: EV.name, description: `${t.name} · ${state.id}`, image: new URL('img/tfm-logo.png', location.href).href,
      prefill: o.prefill, notes: { registration_id: state.id }, theme: { color: '#93032e' },
      modal: { confirm_close: true, ondismiss: () => { if (!settled) { lock(false); say('Payment not completed. Your details are saved, so you can pay whenever you’re ready.'); } } },
      handler: async (resp) => {
        settled = true; say('Confirming your payment…');
        try {
          const r = await send('conclave-verify', { id: state.id, ...resp });
          if (!r.ok) throw new Error(r.error);
          issue(r.pass);
        } catch { lock(false, 'Check payment again'); say(`We couldn’t confirm the payment yet. If money was deducted, your pass is emailed within 10 minutes. Registration ID: ${state.id}`, true); }
      },
    });
    rzp.on('payment.failed', (r) => say(r?.error?.description ? `Payment failed: ${r.error.description}` : 'The payment didn’t go through. Try again or use another method.', true));
    say('Finish the payment in the Razorpay window.');
    rzp.open();
  } catch (e) { lock(false); say(e.message, !/open shortly/.test(e.message)); }
}

const passUrl = (p) => `${SITE}#pass=${p.id}.${p.sig}`;
let issued = null;
function issue(p) {
  state.busy = false; issued = p; state.type = null;
  if (!p.sample) store.set('tfm-conclave-pass', p);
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
          <p>${fresh ? 'Save this pass to your phone and show its QR code at the entrance. We’ve also emailed you a link to it.' : 'This registration is paid and confirmed.'}</p>
          <div class="facts"><span>${esc(EV.name)}</span><span>${esc(EV.date)}, ${esc(EV.city)}</span><span>${EV.venue ? esc(EV.venue) : 'Venue to be announced'}</span></div>
        </div>
        <div class="acts"><button class="btn" type="button" data-save>Save pass as image</button><a class="btn is-line" href="#">Register someone else</a></div>
      </div></div>`, `${t.name} pass`);
  const cv = $('.done canvas');
  drawCard(cv, { ...p, url: p.sample ? SITE : passUrl(p) });
  $('[data-save]').onclick = () => cv.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `TFM-Conclave-${p.id}.png`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/png');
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
  const h = decodeURIComponent(location.hash.slice(1));
  if (h === 'app') return;
  const reg = h.match(/^register\/(\w+)$/);
  if (h.startsWith('pass=')) viewPass(h.slice(5));
  else if (reg && Object.hasOwn(TYPES, reg[1])) viewForm(reg[1]);
  else if (Object.hasOwn(GATES, h)) viewCats(h);
  else viewGates();
  if (e) app.focus({ preventScroll: true });
}
addEventListener('hashchange', route);
route();
