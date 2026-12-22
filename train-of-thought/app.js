/* Train of Thought — masterclasses made to order for the train.
   Make: topic → /plan (Claude researches, streamed) → /write per chapter (streamed) → /speak per chapter (ElevenLabs MP3).
   Everything you make stays on this device (IndexedDB), so it plays offline. The relay is a Cloudflare Worker (worker/). */
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LOGO = new URL('/logos/train-of-thought-512.png', location.href).href;

/* ---------------- settings ---------------- */
const DEFAULTS = {
  relay: 'https://train-of-thought.mvanpassel.workers.dev',
  key: '',
  voice: 'JBFqnCBsd6RMkjVDRZzb', voiceName: 'George',
  ttsModel: '', speed: 1,
  autoVoice: true,
  profile: '',
  level: 'informed', minutes: 25, language: 'en', depth: 'standard',
};
const store = {
  get(k, d) { try { const v = localStorage.getItem('tot.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('tot.' + k, JSON.stringify(v)); } catch { } },
  del(k) { try { localStorage.removeItem('tot.' + k); } catch { } },
};
let S = { ...DEFAULTS, ...store.get('settings', {}) };
const saveSettings = () => store.set('settings', S);
let lastStatus = store.get('status', null);          // {credits:{used,limit,resets}, ...}
let ttsModels = store.get('ttsModels', []);          // [{id,name,maxChars,cost}]
let voiceList = store.get('voices', []);

// Rough prices (USD per million tokens, December 2026) for the cost line after each lesson.
const PRICES = {
  'claude-sonnet-5-6': { in: 2, out: 10, cw: 2.5, cr: 0.1 },
  'claude-opus-5-6': { in: 4, out: 20, cw: 5, cr: 0.2 },
  'claude-fable-5-2': { in: 8, out: 40, cw: 10, cr: 0.2 },
  'claude-haiku-5-5': { in: 0.1, out: 0.5, cw: 0.125, cr: 0.01 },
};
const SEARCH_USD = 0.01;
const CHARS_PER_MIN = 880;   // ~150 spoken words a minute

/* ---------------- IndexedDB ---------------- */
const db = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open('train-of-thought', 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('episodes', { keyPath: 'id' }); d.createObjectStore('audio'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (name, mode, fn) => {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction(name, mode); const s = t.objectStore(name); const out = fn(s);
      t.oncomplete = () => res(out && 'result' in out ? out.result : out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  };
  return {
    all: () => tx('episodes', 'readonly', s => s.getAll()),
    get: id => tx('episodes', 'readonly', s => s.get(id)),
    put: ep => tx('episodes', 'readwrite', s => s.put(JSON.parse(JSON.stringify(ep)))),
    del: id => tx('episodes', 'readwrite', s => s.delete(id)),
    getAudio: k => tx('audio', 'readonly', s => s.get(k)),
    putAudio: (k, blob) => tx('audio', 'readwrite', s => s.put(blob, k)),
    delAudio: k => tx('audio', 'readwrite', s => s.delete(k)),
  };
})();

/* ---------------- MP3: strip headers, count frames ----------------
   ElevenLabs returns CBR MP3. Concatenating the chapters gives one file for robust background
   playback; we drop ID3 tags and the Xing/Info frame of each piece so players read the full length,
   and count frames for exact chapter start times. */
function parseMp3(u8) {
  let i = 0;
  if (u8[0] === 0x49 && u8[1] === 0x44 && u8[2] === 0x33) {
    const size = ((u8[6] & 0x7f) << 21) | ((u8[7] & 0x7f) << 14) | ((u8[8] & 0x7f) << 7) | (u8[9] & 0x7f);
    i = 10 + size + ((u8[5] & 0x10) ? 10 : 0);
  }
  const BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  const BR2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
  const SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
  const keep = []; let frames = 0, seconds = 0, first = true, bytes = 0;
  while (i + 4 <= u8.length) {
    if (u8[i] !== 0xff || (u8[i + 1] & 0xe0) !== 0xe0) { i++; continue; }
    const ver = (u8[i + 1] >> 3) & 3, layer = (u8[i + 1] >> 1) & 3;
    const bri = (u8[i + 2] >> 4) & 15, sri = (u8[i + 2] >> 2) & 3, pad = (u8[i + 2] >> 1) & 1, mode = (u8[i + 3] >> 6) & 3;
    if (ver === 1 || layer !== 1 || bri === 0 || bri === 15 || sri === 3) { i++; continue; }
    const br = (ver === 3 ? BR1 : BR2)[bri] * 1000, sr = SR[ver][sri];
    const len = Math.floor((ver === 3 ? 144 : 72) * br / sr) + pad;
    if (len < 24 || i + len > u8.length) break;
    if (first) {
      first = false;
      const side = ver === 3 ? (mode === 3 ? 17 : 32) : (mode === 3 ? 9 : 17);
      const tag = String.fromCharCode(...u8.subarray(i + 4 + side, i + 8 + side));
      const vbri = String.fromCharCode(...u8.subarray(i + 36, i + 40));
      if (tag === 'Xing' || tag === 'Info' || vbri === 'VBRI') { i += len; continue; }
    }
    keep.push(u8.subarray(i, i + len)); bytes += len;
    frames++; seconds += (ver === 3 ? 1152 : 576) / sr; i += len;
  }
  return { parts: keep, frames, seconds, bytes };
}

/* ---------------- relay ---------------- */
class RelayError extends Error { constructor(msg, status) { super(msg); this.status = status; } }
async function relay(path, { body, signal, method } = {}) {
  if (!S.relay) throw new RelayError('Add the relay address in Settings first.', 0);
  if (!S.key) throw new RelayError('Add your access key in Settings first.', 401);
  let r;
  try {
    r = await fetch(S.relay.replace(/\/$/, '') + path, {
      method: method || (body ? 'POST' : 'GET'), signal,
      headers: { 'x-access-key': S.key, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new RelayError(navigator.onLine ? 'Could not reach the relay. Check its address in Settings.' : 'You are offline. Lessons you already have still play.', 0);
  }
  if (!r.ok) {
    let msg = `The relay answered ${r.status}.`;
    try { const j = await r.json(); msg = j.error + (j.detail ? ` ${String(j.detail).slice(0, 220)}` : ''); } catch { }
    throw new RelayError(msg, r.status);
  }
  return r;
}
async function* readSSE(res) {
  const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true }).replace(/\r\n/g, '\n');
    let k;
    while ((k = buf.indexOf('\n\n')) >= 0) {
      const raw = buf.slice(0, k); buf = buf.slice(k + 2);
      let data = '';
      for (const line of raw.split('\n')) if (line.startsWith('data:')) data += line.slice(5).replace(/^ /, '');
      if (data) { try { yield JSON.parse(data); } catch { } }
    }
  }
}
function mergeUsage(into, u) {
  if (!u) return;
  for (const k of ['input_tokens', 'output_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens'])
    if (typeof u[k] === 'number') into[k] = Math.max(into[k] || 0, u[k]);
  const ws = u.server_tool_use && u.server_tool_use.web_search_requests;
  if (typeof ws === 'number') into.searches = Math.max(into.searches || 0, ws);
}
function addCost(ep, model, u) {
  ep.cost = ep.cost || { calls: [] };
  ep.cost.calls.push({ model, ...u });
}
function costOf(ep) {
  if (!ep.cost) return null;
  let usd = 0, tin = 0, tout = 0, searches = 0;
  for (const c of ep.cost.calls) {
    const p = PRICES[c.model] || PRICES['claude-sonnet-5-6'];
    usd += ((c.input_tokens || 0) * p.in + (c.output_tokens || 0) * p.out + (c.cache_creation_input_tokens || 0) * p.cw + (c.cache_read_input_tokens || 0) * p.cr) / 1e6;
    usd += (c.searches || 0) * SEARCH_USD;
    tin += (c.input_tokens || 0) + (c.cache_creation_input_tokens || 0) + (c.cache_read_input_tokens || 0);
    tout += c.output_tokens || 0; searches += c.searches || 0;
  }
  return { usd, tin, tout, searches };
}

/* ---------------- library ---------------- */
let seeds = [];          // from library/index.json
let mine = new Map();    // id → episode in IndexedDB (made, or seeds with audio)
let filter = 'all';

async function loadLibrary() {
  try {
    const r = await fetch('library/index.json', { cache: 'no-cache' });
    if (r.ok) seeds = (await r.json()).lessons || [];
  } catch { }
  try { (await db.all()).forEach(e => mine.set(e.id, e)); } catch (e) { console.warn(e); }
  renderList();
  // Warm the offline cache with every starter script (small JSON files).
  seeds.forEach(s => fetch(`library/${s.id}.json`).catch(() => { }));
}
async function getEpisode(id) {
  if (mine.has(id)) return mine.get(id);
  const s = seeds.find(x => x.id === id);
  if (!s) return null;
  const r = await fetch(`library/${id}.json`);
  if (!r.ok) throw new Error('Could not load this lesson. Are you offline?');
  return await r.json();
}
function statusOf(e) {
  if (e.audio && e.audio.done) return ['ready', 'Audio ready'];
  if (e.busy) return ['busy', 'Making…'];
  if (e.kind === 'made' && !(e.chapters && e.chapters.length && e.chapters.every(c => c.text))) return ['stuck', 'Unfinished'];
  if (e.audio && !e.audio.done) return ['stuck', 'Audio unfinished'];
  return ['script', 'Script only'];
}
const heard = id => store.get('heard.' + id, false);
const posOf = id => store.get('pos.' + id, 0);

function renderList() {
  const items = [];
  const made = [...mine.values()].filter(e => e.kind === 'made').sort((a, b) => (b.created || '').localeCompare(a.created || ''));
  made.forEach(e => items.push(e));
  seeds.forEach(s => items.push(mine.get(s.id) || { ...s, kind: 'seed' }));
  const shown = items.filter(e => filter === 'all' || (filter === 'mine' && e.kind === 'made') || (filter === 'seed' && e.kind === 'seed') || (filter === 'new' && !heard(e.id)));
  $('#list').innerHTML = shown.map(e => {
    const [cls, label] = statusOf(e);
    const total = e.audio && e.audio.total;
    const pct = total ? Math.min(100, (posOf(e.id) / total) * 100) : 0;
    const mins = total ? Math.round(total / 60) : e.minutes;
    return `<li class="ep"><button data-id="${esc(e.id)}">
      <span class="t">${esc(e.title || e.topic || 'Untitled')}</span>
      <span class="meta">${mins ? mins + ' min' : ''}<br><span class="badge ${cls}">${label}</span></span>
      <span class="s">${esc(e.subtitle || e.topic || '')}</span>
      ${pct > 0 || heard(e.id) ? `<span class="track"><b style="width:${heard(e.id) ? 100 : pct.toFixed(1)}%"></b></span>` : ''}
    </button></li>`;
  }).join('');
  const empty = $('#empty');
  empty.hidden = shown.length > 0;
  empty.textContent = filter === 'mine' ? 'Nothing made yet. Type a topic above and press Make the lesson.' : filter === 'new' ? 'You have heard everything here.' : 'No lessons yet.';
}
$('#list').addEventListener('click', e => { const b = e.target.closest('button[data-id]'); if (b) openSheet(b.dataset.id); });
$('#filters').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  filter = b.dataset.f; $$('#filters .chip').forEach(c => c.setAttribute('aria-pressed', String(c === b))); renderList();
});

/* ---------------- make form ---------------- */
const IDEAS = [
  'How does a storm surge barrier decide when to close?', 'Why is it so hard to make a universal flu vaccine?',
  'What actually happens in your brain when you learn a song?', 'How did double-entry bookkeeping change the world?',
  'Why do some languages have no word for "blue"?', 'How do tree rings tell us about past climate?',
  'What is the Overton window, and is it real?', 'How do noise-cancelling headphones work?',
  'Why did the Hanseatic League rise and fall?', 'How does a phage find its bacterium?',
  'What makes a melody memorable?', 'How do central banks decide on interest rates?',
  'Why do cities have heat islands, and what helps?', 'How did the printing press spread through Europe?',
  'What is CRISPR doing in medicine right now?', 'Why are some fungi so good at living in extreme places?',
  'How do satellites know where you are?', 'What happened to the Dutch tulip bubble, really?',
  'How do octopuses think without a centralised brain?', 'Why do bridges sometimes sway?',
  'How was the Rosetta Stone deciphered?', 'What makes a good negotiation in diplomacy?',
  'How do vaccines get to remote villages and stay cold?', 'Why does sourdough rise?',
  'How did the ozone treaty succeed when climate talks struggle?', 'What is the placebo effect, and how strong is it?',
  'How do tides work, and why two a day?', 'Why do we dream?',
  'How does a jazz musician improvise?', 'What did the Silk Road actually trade?',
];
function renderIdeas() {
  const pick = [...IDEAS].sort(() => Math.random() - .5).slice(0, 3);
  $('#ideas').innerHTML = pick.map(t => `<button type="button" class="idea">${esc(t)}</button>`).join('') +
    `<button type="button" class="idea" data-more aria-label="Other ideas">Other ideas</button>`;
}
$('#ideas').addEventListener('click', e => {
  const b = e.target.closest('.idea'); if (!b) return;
  if (b.hasAttribute('data-more')) return renderIdeas();
  $('#topic').value = b.textContent; $('#topic').focus(); updateEstimate();
});
function setRadio(name, v) { const el = $(`input[name="${name}"][value="${v}"]`); if (el) el.checked = true; }
function radio(name) { const el = $(`input[name="${name}"]:checked`); return el ? el.value : null; }
function initForm() {
  setRadio('level', S.level); setRadio('minutes', S.minutes); setRadio('language', S.language); setRadio('depth', S.depth);
  renderIdeas(); updateEstimate();
}
function currentModel() { return ttsModels.find(m => m.id === S.ttsModel) || null; }
function creditsLeft() { const c = lastStatus && lastStatus.credits; return c && c.limit ? Math.max(0, c.limit - c.used) : null; }
function updateEstimate() {
  const min = Number(radio('minutes') || S.minutes), deep = radio('depth') === 'deep';
  const m = currentModel(); const credits = Math.round(min * CHARS_PER_MIN * (m ? m.cost : 1) / 1000) * 1000;
  const left = creditsLeft();
  let s = `About ${deep ? '$0.80–2' : '$0.30–0.80'} for Claude`;
  if (S.autoVoice) s += ` and ${credits.toLocaleString('en-GB')} ElevenLabs credits` + (left != null ? ` (you have ${left.toLocaleString('en-GB')})` : '');
  s += '. Takes 3 to 6 minutes; keep this page open.';
  $('#estimate').textContent = s;
}
$('#makeForm').addEventListener('change', updateEstimate);
$('#topic').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#makeForm').requestSubmit(); } });
$('#makeForm').addEventListener('submit', async e => {
  e.preventDefault();
  const topic = $('#topic').value.trim();
  if (!topic) { $('#topic').focus(); return toast('Type a topic first.'); }
  if (!S.key) { toast('Add your access key first.'); return openSettings(); }
  if (making) return toast('One lesson at a time: wait for this one to finish.');
  const ep = {
    id: 'l' + Date.now().toString(36), kind: 'made', created: new Date().toISOString(),
    topic, notes: $('#notes').value.trim(),
    level: radio('level') || 'informed', minutes: Number(radio('minutes') || 25),
    language: radio('language') || 'en', depth: radio('depth') || 'standard',
    title: topic, subtitle: 'Researching…', chapters: [],
  };
  S.level = ep.level; S.minutes = ep.minutes; S.language = ep.language; S.depth = ep.depth; saveSettings();
  await saveEp(ep);
  $('#topic').value = ''; $('#notes').value = '';
  runMaking(ep);
});
async function saveEp(ep) { mine.set(ep.id, ep); await db.put(ep); renderList(); }

/* ---------------- making ---------------- */
let making = null;    // {ep, ctl}
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { }
}
document.addEventListener('visibilitychange', () => { if (making && document.visibilityState === 'visible') keepAwake(true); });

const panel = {
  log: [],
  show(ep) {
    this.log = [];
    const el = $('#making'); el.hidden = false;
    el.innerHTML = `<h3>${esc(ep.title)}</h3><p class="sub" id="mkSub"></p>
      <div class="stations" aria-hidden="true"><span class="done-line" id="mkLine" style="width:0"></span>
        <div class="st" id="st0"><i></i>Research</div><div class="st" id="st1"><i></i>Write</div><div class="st" id="st2"><i></i>Voice</div></div>
      <ul class="log" id="mkLog"></ul><p class="teleprompter" id="mkTele" hidden></p>
      <p class="err" id="mkErr" hidden></p>
      <div class="row" id="mkRow"><button class="ghost" id="mkStop" type="button">Stop</button></div>`;
    $('#mkStop').onclick = () => making && making.ctl.abort();
  },
  stage(n, sub) {
    for (let i = 0; i < 3; i++) { const s = $('#st' + i); if (!s) return; s.className = 'st' + (i < n ? ' done' : i === n ? ' now' : ''); }
    $('#mkLine').style.width = (Math.min(n, 2) * 33.33) + '%';
    if (sub != null) $('#mkSub').textContent = sub;
  },
  title(t) { const h = $('#making h3'); if (h) h.textContent = t; },
  sub(t) { const s = $('#mkSub'); if (s) s.textContent = t; },
  line(t) { this.log.push(t); const ul = $('#mkLog'); if (ul) ul.innerHTML = this.log.slice(-6).reverse().map(x => `<li>${esc(x)}</li>`).join(''); },
  tele(t) { const p = $('#mkTele'); if (!p) return; p.hidden = !t; p.textContent = t ? t.slice(-420) : ''; },
  error(msg, ep) {
    const p = $('#mkErr'); if (!p) return;
    p.hidden = false; p.textContent = msg;
    $('#mkRow').innerHTML = `<button class="primary" type="button" id="mkGo">Continue</button><button class="ghost" type="button" id="mkHide">Close</button>`;
    $('#mkGo').onclick = () => runMaking(ep);
    $('#mkHide').onclick = () => { $('#making').hidden = true; };
  },
  done(ep) {
    $('#mkRow').innerHTML = `<button class="primary" type="button" id="mkPlay">${ep.audio && ep.audio.done ? 'Play' : 'Open'}</button><button class="ghost" type="button" id="mkHide">Close</button>`;
    $('#mkPlay').onclick = () => { $('#making').hidden = true; ep.audio && ep.audio.done ? playEpisode(ep, { autoplay: true }) : openSheet(ep.id); };
    $('#mkHide').onclick = () => { $('#making').hidden = true; };
  },
};

function domainOf(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } }
function lessonBody(ep) { return { topic: ep.topic, notes: ep.notes, profile: S.profile, level: ep.level, minutes: ep.minutes, language: ep.language, depth: ep.depth }; }

async function planCall(ep, resume, signal) {
  const res = await relay('/plan', { body: { ...lessonBody(ep), resume }, signal });
  let model = res.headers.get('x-model') || ''; const usage = {}; const blocks = []; let stop = null; let planChars = 0;
  for await (const ev of readSSE(res)) {
    if (ev.type === 'message_start') { model = ev.message.model || model; mergeUsage(usage, ev.message.usage); }
    else if (ev.type === 'content_block_start') {
      const b = JSON.parse(JSON.stringify(ev.content_block));
      if (b.type === 'text') b.text = b.text || '';
      if (b.type === 'server_tool_use' || b.type === 'tool_use') b._json = '';
      blocks[ev.index] = b;
      if (b.type === 'web_search_tool_result') {
        if (Array.isArray(b.content)) {
          const doms = [...new Set(b.content.map(x => domainOf(x.url)).filter(Boolean))].slice(0, 4);
          panel.line(`Found ${b.content.length} pages${doms.length ? ': ' + doms.join(', ') : ''}`);
        } else panel.line('A search failed; carrying on.');
      }
      if (b.type === 'tool_use' && b.name === 'lesson_plan') panel.line('Drawing up the lesson plan');
    } else if (ev.type === 'content_block_delta') {
      const b = blocks[ev.index], d = ev.delta; if (!b) continue;
      if (d.type === 'text_delta') b.text += d.text;
      else if (d.type === 'input_json_delta') {
        b._json += d.partial_json;
        if (b.name === 'lesson_plan') { planChars = b._json.length; if (planChars % 40 < d.partial_json.length) panel.sub(`Planning the chapters (${Math.round(planChars / 1000)}k characters)`); }
      } else if (d.type === 'citations_delta') (b.citations = b.citations || []).push(d.citation);
    } else if (ev.type === 'content_block_stop') {
      const b = blocks[ev.index];
      if (b && '_json' in b) {
        try { b.input = b._json ? JSON.parse(b._json) : {}; } catch { b.input = {}; }
        delete b._json;
        if (b.type === 'server_tool_use' && b.input.query) panel.line(`Searching: ${b.input.query}`);
      }
    } else if (ev.type === 'message_delta') { if (ev.delta && ev.delta.stop_reason) stop = ev.delta.stop_reason; mergeUsage(usage, ev.usage); }
    else if (ev.type === 'error') throw new Error((ev.error && ev.error.message) || 'The research stream broke off.');
  }
  return { blocks: blocks.filter(Boolean), stop, usage, model };
}

function normalizePlan(p) {
  const arr = v => Array.isArray(v) ? v : [];
  const s = v => typeof v === 'string' ? v.trim() : '';
  const plan = {
    title: s(p.title) || 'Untitled lesson', subtitle: s(p.subtitle), hook: s(p.hook), caveats: s(p.caveats),
    chapters: arr(p.chapters).filter(c => c && s(c.title)).slice(0, 8).map(c => ({
      title: s(c.title), purpose: s(c.purpose), beats: arr(c.beats).map(s).filter(Boolean),
      facts: arr(c.facts).filter(f => f && s(f.claim)).map(f => ({ claim: s(f.claim), source: Number(f.source) || null })),
      example: s(c.example),
    })),
    takeaways: arr(p.takeaways).map(s).filter(Boolean).slice(0, 7),
    glossary: arr(p.glossary).filter(g => g && s(g.term)).map(g => ({ term: s(g.term), def: s(g.def) })).slice(0, 10),
    questions: arr(p.questions).map(s).filter(Boolean).slice(0, 3),
    next: arr(p.next).filter(n => n && s(n.title)).map(n => ({ title: s(n.title), why: s(n.why) })).slice(0, 4),
    sources: arr(p.sources).filter(x => x && s(x.url)).map((x, i) => ({ n: Number(x.n) || i + 1, title: s(x.title) || domainOf(x.url), publisher: s(x.publisher), year: s(x.year), url: s(x.url) })),
  };
  if (plan.chapters.length < 3) throw new Error('The plan came back with too few chapters. Press Continue to try again.');
  return plan;
}

function cleanScript(t, title) {
  let s = t.replace(/\r/g, '');
  s = s.replace(/^\s*#+\s.*$/gm, '').replace(/\*\*|__/g, '').replace(/^\s*[-*•]\s+/gm, '');
  s = s.replace(/\s?\[(\d+([,–-]\s*\d+)*)\]/g, '');
  s = s.split('\n').map(x => x.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const firstLine = s.split('\n')[0];
  if (title && firstLine.replace(/[^a-z0-9]/gi, '').toLowerCase() === title.replace(/[^a-z0-9]/gi, '').toLowerCase()) s = s.slice(firstLine.length).trim();
  return s;
}

async function writeChapter(ep, k, signal) {
  const prev = k > 0 ? ep.chapters[k - 1].text || '' : '';
  const res = await relay('/write', { body: { ...lessonBody(ep), plan: ep.plan, index: k, prevTail: prev.slice(-1500) }, signal });
  let model = res.headers.get('x-model') || ''; const usage = {}; let text = '', stop = null;
  for await (const ev of readSSE(res)) {
    if (ev.type === 'message_start') { model = ev.message.model || model; mergeUsage(usage, ev.message.usage); }
    else if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') { text += ev.delta.text; panel.tele(text); }
    else if (ev.type === 'message_delta') { stop = ev.delta && ev.delta.stop_reason; mergeUsage(usage, ev.usage); }
    else if (ev.type === 'error') throw new Error((ev.error && ev.error.message) || 'The writing stream broke off.');
  }
  addCost(ep, model, usage);
  text = cleanScript(text, ep.plan.chapters[k].title);
  if (text.split(/\s+/).length < 120) throw new Error(`Chapter ${k + 1} came back too short${stop ? ` (${stop})` : ''}. Press Continue to retry it.`);
  return text;
}

function chapterSources(c) { return [...new Set((c.facts || []).map(f => f.source).filter(Boolean))].sort((a, b) => a - b); }

async function runMaking(ep) {
  if (making) return toast('One lesson at a time.');
  const ctl = new AbortController(); making = { ep, ctl };
  ep.busy = true; await saveEp(ep);
  panel.show(ep); keepAwake(true);
  try {
    // 1. Research and plan
    if (!ep.plan) {
      panel.stage(0, 'Searching the web and reading sources');
      let resume = [];
      for (let round = 0; round < 4 && !ep.plan; round++) {
        const r = await planCall(ep, resume.length ? resume : undefined, ctl.signal);
        addCost(ep, r.model, r.usage);
        const pb = r.blocks.find(b => b.type === 'tool_use' && b.name === 'lesson_plan');
        if (pb) { ep.plan = normalizePlan(pb.input || {}); break; }
        if (r.stop === 'pause_turn') {
          resume = resume.concat(r.blocks.filter(b => !(b.type === 'text' && !b.text)));
          panel.line('Still researching…'); continue;
        }
        throw new Error(r.stop === 'max_tokens' ? 'The plan ran out of room. Press Continue to try again.' : 'The research finished without a plan. Press Continue to try again.');
      }
      if (!ep.plan) throw new Error('The research took too many rounds. Press Continue to try again.');
      const p = ep.plan;
      Object.assign(ep, { title: p.title, subtitle: p.subtitle, takeaways: p.takeaways, glossary: p.glossary, questions: p.questions, next: p.next, sources: p.sources });
      ep.chapters = p.chapters.map(c => ({ title: c.title, text: '', sources: chapterSources(c) }));
      await saveEp(ep); panel.title(ep.title);
      panel.line(`Plan ready: ${ep.chapters.length} chapters, ${ep.sources.length} sources`);
    }
    // 2. Write the chapters
    panel.stage(1);
    for (let k = 0; k < ep.chapters.length; k++) {
      if (ep.chapters[k].text) continue;
      panel.sub(`Writing chapter ${k + 1} of ${ep.chapters.length}: ${ep.chapters[k].title}`);
      ep.chapters[k].text = await writeChapter(ep, k, ctl.signal);
      await saveEp(ep);
      panel.line(`Chapter ${k + 1} written (${ep.chapters[k].text.split(/\s+/).length} words)`);
    }
    panel.tele('');
    // 3. Voice
    if (S.autoVoice || (ep.audio && !ep.audio.done)) {
      panel.stage(2, 'Recording the voice');
      await voiceEpisode(ep, ctl.signal, (k, n) => panel.sub(`Recording chapter ${k + 1} of ${n}`));
      panel.stage(3, 'Ready to play, also offline.');
    } else {
      panel.stage(2, 'Script ready. Add the voice from the lesson notes when you like.');
    }
    ep.busy = false; await saveEp(ep);
    const c = costOf(ep);
    if (c) panel.line(`Claude cost about $${c.usd.toFixed(2)} (${c.searches} searches)`);
    panel.done(ep); notifyDone(ep);
  } catch (e) {
    ep.busy = false; await saveEp(ep);
    panel.tele('');
    panel.error(e.name === 'AbortError' ? 'Stopped. Everything done so far is kept: press Continue to pick up from here.' : e.message, ep);
  } finally {
    making = null; keepAwake(false);
  }
}
function notifyDone(ep) {
  toast(`“${ep.title}” is ready.`);
  if (document.visibilityState !== 'visible' && 'Notification' in window && Notification.permission === 'granted') {
    try { new Notification('Train of Thought', { body: `${ep.title} is ready.`, icon: LOGO }); } catch { }
  }
}

/* ---------------- voice ---------------- */
function splitText(text, max) {
  if (text.length <= max) return [text];
  const out = []; let cur = '';
  for (const para of text.split(/\n\n+/)) {
    if ((cur + '\n\n' + para).length > max && cur) { out.push(cur); cur = ''; }
    if (para.length > max) {
      for (const sent of para.match(/[^.!?]+[.!?]+["”’)]*\s*|[^.!?]+$/g) || [para]) {
        if ((cur + sent).length > max && cur) { out.push(cur.trim()); cur = ''; }
        cur += sent;
      }
    } else cur = cur ? cur + '\n\n' + para : para;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function voiceChars(ep) { return (ep.chapters || []).reduce((n, c) => n + (c.text || '').length, 0); }

async function voiceEpisode(ep, signal, onChapter) {
  if (!ep.chapters.every(c => c.text)) throw new Error('The script is not finished yet.');
  const m = currentModel();
  const model = S.ttsModel || (m && m.id) || 'eleven_multilingual_v2';
  const max = Math.min((m && m.maxChars) || 9000, 9000);
  const need = Math.round(voiceChars(ep) * ((m && m.cost) || 1));
  const left = creditsLeft();
  if (left != null && !(ep.audio && ep.audio.segments && ep.audio.segments.some(Boolean)) && need > left)
    throw new Error(`This lesson needs about ${need.toLocaleString('en-GB')} ElevenLabs credits and you have ${left.toLocaleString('en-GB')}. Pick a cheaper voice model in Settings, or wait for your credits to reset.`);
  if (!ep.audio || ep.audio.voice !== S.voice || ep.audio.model !== model) {
    if (ep.audio) for (let k = 0; k < ep.chapters.length; k++) await db.delAudio(`${ep.id}:${k}`);
    ep.audio = { voice: S.voice, voiceName: S.voiceName, model, speed: S.speed, segments: [], prevIds: [], done: false };
  }
  if (!mine.has(ep.id) || ep.kind === 'seed') await saveEp(ep);
  const n = ep.chapters.length;
  for (let k = 0; k < n; k++) {
    if (ep.audio.segments[k]) continue;
    onChapter && onChapter(k, n);
    const parts = []; let seconds = 0, frames = 0, bytes = 0;
    for (const piece of splitText(ep.chapters[k].text, max)) {
      let res, tries = 0;
      for (;;) {
        try {
          res = await relay('/speak', { body: { text: piece, voice: S.voice, model, speed: S.speed, previous_request_ids: ep.audio.prevIds.slice(-3) }, signal });
          break;
        } catch (e) {
          if (e.name === 'AbortError' || ++tries > 2 || (e.status && e.status < 500)) throw e;
          await sleep(1500 * tries);
        }
      }
      const rid = res.headers.get('request-id');
      const u8 = new Uint8Array(await res.arrayBuffer());
      const p = parseMp3(u8);
      if (!p.frames) throw new Error('The voice came back empty. Press Continue to retry.');
      parts.push(...p.parts); seconds += p.seconds; frames += p.frames; bytes += p.bytes;
      if (rid) ep.audio.prevIds = [...ep.audio.prevIds, rid].slice(-3);
    }
    await db.putAudio(`${ep.id}:${k}`, new Blob(parts, { type: 'audio/mpeg' }));
    ep.audio.segments[k] = { seconds, frames, bytes };
    await saveEp(ep);
  }
  ep.audio.total = ep.audio.segments.reduce((t, s) => t + s.seconds, 0);
  ep.audio.done = true; ep.audio.made = new Date().toISOString();
  await saveEp(ep);
  refreshStatus(true);
}

/* ---------------- player ---------------- */
const audio = new Audio(); audio.preload = 'auto';
let P = null;   // {ep, url, offsets[], total, chapter}
const SPEEDS = [1, 1.1, 1.25, 1.5, 0.9];
let rate = store.get('rate', 1);

async function playEpisode(ep, { autoplay = true, chapter = null, at = null } = {}) {
  if (reader.on) reader.stop();
  if (!ep.audio || !ep.audio.done) return toast('This lesson has no audio yet.');
  if (P && P.ep.id === ep.id) {
    if (chapter != null) seek(P.offsets[chapter] + 0.01);
    else if (at != null) seek(at);
    if (autoplay) audio.play().catch(() => { });
    return;
  }
  const blobs = [];
  for (let k = 0; k < ep.chapters.length; k++) {
    const b = await db.getAudio(`${ep.id}:${k}`);
    if (!b) return toast('Part of the audio is missing on this device. Make the audio again from the notes.');
    blobs.push(b);
  }
  if (P) { savePos(); URL.revokeObjectURL(P.url); }
  const url = URL.createObjectURL(new Blob(blobs, { type: 'audio/mpeg' }));
  const offsets = []; let t = 0;
  ep.audio.segments.forEach(s => { offsets.push(t); t += s.seconds; });
  P = { ep, url, offsets, total: t, chapter: -1 };
  store.set('last', ep.id);
  audio.src = url; audio.playbackRate = rate;
  let start = chapter != null ? offsets[chapter] : at != null ? at : Math.max(0, posOf(ep.id) - 3);
  if (start > t - 5) start = 0;
  audio.addEventListener('loadedmetadata', () => { try { audio.currentTime = start; } catch { } audio.playbackRate = rate; }, { once: true });
  showDock();
  if (autoplay) { try { await audio.play(); } catch { } }
  updatePlayerUI(true);
}
function seek(t) { if (!P) return; audio.currentTime = Math.max(0, Math.min(P.total - 0.2, t)); updatePlayerUI(); }
function chapterAt(t) { if (!P) return 0; let k = 0; P.offsets.forEach((o, i) => { if (t >= o - 0.05) k = i; }); return k; }
function fmt(t) { t = Math.max(0, Math.round(t)); const m = Math.floor(t / 60), s = t % 60; return `${m}:${String(s).padStart(2, '0')}`; }
let lastSave = 0;
function savePos() { if (P) store.set('pos.' + P.ep.id, audio.currentTime || 0); }
audio.addEventListener('timeupdate', () => {
  if (!P) return;
  const now = Date.now();
  if (now - lastSave > 4000) { lastSave = now; savePos(); }
  if (audio.currentTime > P.total - 25 && !heard(P.ep.id)) { store.set('heard.' + P.ep.id, true); renderList(); }
  updatePlayerUI();
});
audio.addEventListener('play', () => updatePlayerUI(true));
audio.addEventListener('pause', () => { savePos(); updatePlayerUI(true); renderList(); });
audio.addEventListener('ended', () => { store.set('pos.' + P.ep.id, 0); store.set('heard.' + P.ep.id, true); updatePlayerUI(true); renderList(); });

const ICON = {
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4.5" width="4.2" height="15" rx="1"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 3.5v4h4"/><text x="12" y="15.2" font-size="7" text-anchor="middle" fill="currentColor" stroke="none" font-family="system-ui" font-weight="700">15</text></svg>',
  fwd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 3.5v4h-4"/><text x="12" y="15.2" font-size="7" text-anchor="middle" fill="currentColor" stroke="none" font-family="system-ui" font-weight="700">30</text></svg>',
  prev: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="2.4" height="14" rx="1"/><path d="M19 5v14L8.5 12z"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="16.6" y="5" width="2.4" height="14" rx="1"/><path d="M5 5v14l10.5-7z"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
};

function showDock() {
  const d = $('#dock'); d.hidden = false;
  document.documentElement.style.setProperty('--dock-h', d.offsetHeight + 'px');
}
function updatePlayerUI(full) {
  if (!P || reader.on) return;
  const t = audio.currentTime || 0, k = chapterAt(t), playing = !audio.paused;
  const ch = P.ep.chapters[k];
  $('#dockTitle').textContent = P.ep.title;
  $('#dockSub').textContent = `${fmt(P.total - t)} left, in ${ch ? ch.title : ''}`;
  $('#dockLine b').style.width = (t / P.total * 100).toFixed(2) + '%';
  if (full || !$('#dockLine i')) $('#dockLine').innerHTML = '<b style="width:' + (t / P.total * 100).toFixed(2) + '%"></b>' + P.offsets.slice(1).map(o => `<i style="left:${(o / P.total * 100).toFixed(2)}%"></i>`).join('');
  const pb = $('#dockPlay'); pb.innerHTML = playing ? ICON.pause : ICON.play; pb.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  if (k !== P.chapter) { P.chapter = k; setMediaSession(); full = true; }
  // sheet, when it shows the playing lesson
  const sh = $('#sheet');
  if (sh.open && sh.dataset.id === P.ep.id) {
    drawRoute($('#route'), t);
    const now = $('#pNow'); if (now) now.innerHTML = `<b>${esc(ch ? ch.title : '')}</b><span>${fmt(t)} / ${fmt(P.total)}</span>`;
    const sp = $('#pPlay'); if (sp) { sp.innerHTML = playing ? ICON.pause : ICON.play; sp.setAttribute('aria-label', playing ? 'Pause' : 'Play'); }
    $$('#stops li').forEach((li, i) => { li.className = i < k ? 'past' : i === k ? 'now' : ''; });
    highlightParagraph(k, t);
  }
  if ('mediaSession' in navigator && navigator.mediaSession.setPositionState && isFinite(P.total)) {
    try { navigator.mediaSession.setPositionState({ duration: P.total, playbackRate: audio.playbackRate, position: Math.min(t, P.total) }); } catch { }
  }
}
function highlightParagraph(k, t) {
  const ps = $$(`#transcript p[data-ch="${k}"]`); if (!ps.length) return;
  const start = P.offsets[k], dur = P.ep.audio.segments[k].seconds, frac = (t - start) / dur;
  const lens = ps.map(p => p.textContent.length), total = lens.reduce((a, b) => a + b, 0);
  let acc = 0, idx = 0; for (let i = 0; i < lens.length; i++) { if (frac * total >= acc) idx = i; acc += lens[i]; }
  const cur = $('#transcript p.reading'); const want = ps[idx];
  if (cur !== want) { cur && cur.classList.remove('reading'); want.classList.add('reading'); }
}
function drawRoute(svg, t) {
  if (!svg || !P) return;
  const W = svg.clientWidth || 320, H = 52, pad = 12, y = 22, x = s => pad + (W - 2 * pad) * (s / P.total);
  const k = chapterAt(t);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = `<line class="rail" x1="${pad}" y1="${y}" x2="${W - pad}" y2="${y}"/>
    <line class="run" x1="${pad}" y1="${y}" x2="${x(t).toFixed(1)}" y2="${y}"/>
    ${P.offsets.map((o, i) => `<circle class="stop${i <= k ? ' past' : ''}" cx="${x(o).toFixed(1)}" cy="${y}" r="5.5"/>`).join('')}
    <circle class="stop" cx="${W - pad}" cy="${y}" r="5.5"/>
    <circle class="here" cx="${x(t).toFixed(1)}" cy="${y}" r="8"/>`;
}
function routeSeek(e) {
  const svg = e.currentTarget, r = svg.getBoundingClientRect(), pad = 12;
  const f = Math.min(1, Math.max(0, (e.clientX - r.left - pad) / (r.width - 2 * pad)));
  seek(f * P.total);
}
function setMediaSession() {
  if (!('mediaSession' in navigator) || !P) return;
  const ch = P.ep.chapters[P.chapter] || {};
  navigator.mediaSession.metadata = new MediaMetadata({
    title: ch.title || P.ep.title, artist: P.ep.title, album: 'Train of Thought',
    artwork: [{ src: LOGO, sizes: '512x512', type: 'image/png' }],
  });
}
if ('mediaSession' in navigator) {
  const h = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch { } };
  h('play', () => audio.play()); h('pause', () => audio.pause());
  h('seekbackward', d => seek(audio.currentTime - ((d && d.seekOffset) || 15)));
  h('seekforward', d => seek(audio.currentTime + ((d && d.seekOffset) || 30)));
  h('seekto', d => { if (d && d.seekTime != null) seek(d.seekTime); });
  h('previoustrack', () => prevChapter()); h('nexttrack', () => nextChapter());
}
function togglePlay() { if (!P) return; audio.paused ? audio.play().catch(() => { }) : audio.pause(); }
function prevChapter() { if (!P) return; const t = audio.currentTime, k = chapterAt(t); seek(t - P.offsets[k] > 4 || k === 0 ? P.offsets[k] : P.offsets[k - 1]); }
function nextChapter() { if (!P) return; const k = chapterAt(audio.currentTime); if (k < P.offsets.length - 1) seek(P.offsets[k + 1]); }
$('#dockPlay').onclick = () => reader.on ? reader.toggle() : togglePlay();
$('#dockBack').onclick = () => reader.on ? reader.prev() : seek(audio.currentTime - 15);
$('#dockWhat').onclick = () => { const id = reader.on ? reader.ep.id : P && P.ep.id; if (id) openSheet(id); };
window.addEventListener('pagehide', savePos);

/* ---------------- read aloud on this device (no audio file) ---------------- */
const reader = {
  on: false, ep: null, k: 0, p: 0, paras: [],
  start(ep, k = 0) {
    if (!('speechSynthesis' in window)) return toast('This browser cannot read aloud.');
    if (P && !audio.paused) audio.pause();
    this.ep = ep; this.on = true; this.k = k; this.p = 0; this.speak();
    $('#dock').hidden = false; showDock(); this.ui();
  },
  voice() {
    const lang = this.ep.language === 'nl' ? 'nl' : 'en';
    const vs = speechSynthesis.getVoices().filter(v => v.lang.toLowerCase().startsWith(lang));
    const score = v => (/premium|enhanced|natural|neural/i.test(v.name) ? 4 : 0) + (/en-GB|nl-NL/i.test(v.lang) ? 2 : 0) + (v.localService ? 1 : 0);
    return vs.sort((a, b) => score(b) - score(a))[0] || null;
  },
  speak() {
    speechSynthesis.cancel();
    const ch = this.ep.chapters[this.k]; if (!ch) return this.stop();
    this.paras = ch.text.split(/\n\n+/);
    if (this.p >= this.paras.length) { this.k++; this.p = 0; return this.speak(); }
    const u = new SpeechSynthesisUtterance(this.paras[this.p]);
    const v = this.voice(); if (v) { u.voice = v; u.lang = v.lang; }
    u.rate = rate;
    u.onend = () => { if (!this.on || this.paused) return; this.p++; this.speak(); };
    speechSynthesis.speak(u); this.paused = false; this.ui();
  },
  toggle() { if (this.paused) { this.paused = false; this.speak(); } else { this.paused = true; speechSynthesis.cancel(); } this.ui(); },
  prev() { this.p = Math.max(0, this.p - 1); this.speak(); },
  stop() { this.on = false; speechSynthesis.cancel(); if (!P) $('#dock').hidden = true; else updatePlayerUI(true); this.ui(); },
  ui() {
    if (!this.on) return;
    const ch = this.ep.chapters[this.k];
    $('#dockTitle').textContent = this.ep.title;
    $('#dockSub').textContent = `Device voice, in ${ch ? ch.title : ''}`;
    $('#dockPlay').innerHTML = this.paused ? ICON.play : ICON.pause;
    $$('#transcript p.reading').forEach(p => p.classList.remove('reading'));
    const p = $(`#transcript p[data-ch="${this.k}"][data-p="${this.p}"]`); if (p) p.classList.add('reading');
  },
};

/* ---------------- lesson sheet ---------------- */
async function openSheet(id) {
  let ep;
  try { ep = await getEpisode(id); } catch (e) { return toast(e.message); }
  if (!ep) return;
  const sh = $('#sheet'); sh.dataset.id = id;
  renderSheet(ep);
  if (!sh.open) sh.showModal();
  $('#sheetBody').scrollTop = 0; sh.scrollTop = 0;
  updatePlayerUI(true);
}
function renderSheet(ep) {
  const isP = P && P.ep.id === ep.id;
  const [cls, label] = statusOf(ep);
  const ready = ep.audio && ep.audio.done;
  const scriptDone = ep.chapters && ep.chapters.length && ep.chapters.every(c => c.text);
  const c = costOf(ep);
  const segs = ready ? ep.audio.segments : null;
  const mins = ready ? Math.round(ep.audio.total / 60) : ep.minutes;
  const words = (ep.chapters || []).reduce((n, x) => n + (x.text ? x.text.split(/\s+/).length : 0), 0);
  const m = currentModel(); const need = Math.round(voiceChars(ep) * ((m && m.cost) || 1));
  let actions = '';
  if (ready) actions += `<button class="primary" id="aPlay">${isP ? 'Playing' : posOf(ep.id) > 10 && !heard(ep.id) ? 'Resume' : 'Play'}</button>`;
  else if (scriptDone && !ep.busy) actions += `<button class="primary" id="aVoice">${ep.audio ? 'Finish the audio' : 'Make the audio'}</button>`;
  if (ep.kind === 'made' && !scriptDone && !ep.busy) actions += `<button class="primary" id="aContinue">Continue making</button>`;
  if (scriptDone) actions += `<button class="ghost" id="aRead">Read aloud with the device voice</button>`;
  const voiceNote = !ready && scriptDone ? `<p class="note">The audio uses about ${need.toLocaleString('en-GB')} ElevenLabs credits with ${esc(S.voiceName || 'your voice')}${creditsLeft() != null ? `; you have ${creditsLeft().toLocaleString('en-GB')}` : ''}.</p>` : '';

  $('#sheetBody').innerHTML = `
    <div class="sheet-top"><button class="icon-btn" id="sheetClose" aria-label="Close">${ICON.close}</button></div>
    <h2 id="sheetTitle">${esc(ep.title || ep.topic)}</h2>
    ${ep.subtitle ? `<p class="lede">${esc(ep.subtitle)}</p>` : ''}
    <p class="facts">${mins ? `${mins} minute${mins === 1 ? '' : 's'}` : ''}${ep.kind === 'seed' ? ', from the starter set' : ''}${ready ? `, read by ${esc(ep.audio.voiceName || 'ElevenLabs')}` : ''}. <span class="badge ${cls}">${label}</span></p>
    ${ready ? `<div class="player" id="playerBox">
      <svg class="route" id="route" role="slider" aria-label="Position in the lesson" tabindex="0"></svg>
      <div class="p-now" id="pNow"></div>
      <div class="controls">
        <button class="round" id="pPrev" aria-label="Previous chapter">${ICON.prev}</button>
        <button class="round" id="pBack" aria-label="Back 15 seconds">${ICON.back}</button>
        <button class="round play" id="pPlay" aria-label="Play">${ICON.play}</button>
        <button class="round" id="pFwd" aria-label="Forward 30 seconds">${ICON.fwd}</button>
        <button class="round" id="pNext" aria-label="Next chapter">${ICON.next}</button>
        <button class="speed" id="pSpeed" aria-label="Playback speed">${rate}×</button>
      </div></div>` : ''}
    <div class="actions">${ready && isP ? '' : actions}</div>${voiceNote}
    ${ep.chapters && ep.chapters.length ? `<h3>Stops on this line</h3><ol class="stops" id="stops">${ep.chapters.map((ch, i) => `<li><button data-ch="${i}"><span class="ct">${esc(ch.title)}</span><span class="cd">${segs && segs[i] ? fmt(segs[i].seconds) : ch.text ? `${ch.text.split(/\s+/).length} words` : 'not written yet'}</span></button></li>`).join('')}</ol>` : ''}
    ${ep.takeaways && ep.takeaways.length ? `<h3>What to take away</h3><ul class="takeaways">${ep.takeaways.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    ${ep.questions && ep.questions.length ? `<h3>To think about</h3><ul class="questions">${ep.questions.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    ${ep.next && ep.next.length ? `<h3>Where to go next</h3><ul class="next">${ep.next.map((n, i) => `<li><div><b>${esc(n.title)}</b><span>${esc(n.why)}</span></div><button class="ghost" data-next="${i}">Make this</button></li>`).join('')}</ul>` : ''}
    ${ep.glossary && ep.glossary.length ? `<h3>Words</h3><dl class="gloss">${ep.glossary.map(g => `<dt>${esc(g.term)}</dt><dd>${esc(g.def)}</dd>`).join('')}</dl>` : ''}
    ${ep.sources && ep.sources.length ? `<h3>Sources</h3><ol class="sources">${ep.sources.map(s => `<li value="${Number(s.n) || ''}"><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>${s.publisher || s.year ? `, ${esc([s.publisher, s.year].filter(Boolean).join(', '))}` : ''}</li>`).join('')}</ol>` : ''}
    ${words ? `<h3>Transcript</h3><div class="transcript" id="transcript">${ep.chapters.map((ch, i) => `<h4>${esc(ch.title)}</h4>${(ch.text || '').split(/\n\n+/).filter(Boolean).map((p, j) => `<p data-ch="${i}" data-p="${j}">${esc(p)}</p>`).join('')}`).join('')}</div>` : ''}
    <p class="small-print">${words ? `${words.toLocaleString('en-GB')} words. ` : ''}${c ? `Claude cost about $${c.usd.toFixed(2)}: ${c.searches} searches, ${Math.round(c.tin / 1000)}k tokens read, ${Math.round(c.tout / 1000)}k written. ` : ''}${ep.created ? `Made ${new Date(ep.created).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.` : ''}${ep.topic && ep.topic !== ep.title ? ` Asked as: “${esc(ep.topic)}”.` : ''}</p>
    <div class="foot">
      ${ready ? `<button class="ghost" id="aDownload">Download MP3</button>` : ''}
      ${ep.kind === 'made' ? `<button class="ghost danger" id="aDelete">Delete lesson</button>` : ready || ep.audio ? `<button class="ghost danger" id="aDelete">Remove the audio</button>` : ''}
    </div>`;

  $('#sheetClose').onclick = () => $('#sheet').close();
  const on = (id, f) => { const el = $('#' + id); if (el) el.onclick = f; };
  on('aPlay', () => playEpisode(ep, { autoplay: true }).then(() => renderSheet(ep)).then(() => updatePlayerUI(true)));
  on('aVoice', () => makeAudio(ep));
  on('aContinue', () => { $('#sheet').close(); runMaking(ep); window.scrollTo({ top: 0, behavior: 'smooth' }); });
  on('aRead', () => reader.start(ep, 0));
  on('aDownload', () => downloadMp3(ep));
  on('aDelete', () => deleteLesson(ep));
  if (ready) {
    const svg = $('#route');
    svg.addEventListener('pointerdown', e => { if (!isPlaying(ep)) return playEpisode(ep, { autoplay: true }).then(() => renderSheet(ep)); routeSeek(e); svg.setPointerCapture(e.pointerId); });
    svg.addEventListener('pointermove', e => { if (e.buttons && isPlaying(ep)) routeSeek(e); });
    svg.addEventListener('keydown', e => { if (!isPlaying(ep)) return; if (e.key === 'ArrowRight') seek(audio.currentTime + 30); if (e.key === 'ArrowLeft') seek(audio.currentTime - 15); });
    on('pPlay', () => isPlaying(ep) ? togglePlay() : playEpisode(ep, { autoplay: true }).then(() => renderSheet(ep)));
    on('pBack', () => isPlaying(ep) && seek(audio.currentTime - 15));
    on('pFwd', () => isPlaying(ep) && seek(audio.currentTime + 30));
    on('pPrev', () => isPlaying(ep) && prevChapter());
    on('pNext', () => isPlaying(ep) && nextChapter());
    on('pSpeed', () => { rate = SPEEDS[(SPEEDS.indexOf(rate) + 1) % SPEEDS.length]; store.set('rate', rate); audio.playbackRate = rate; $('#pSpeed').textContent = rate + '×'; });
    if (!isPlaying(ep)) { $('#pNow').innerHTML = `<b>${esc(ep.chapters[0].title)}</b><span>${fmt(ep.audio.total)}</span>`; drawStaticRoute(ep); }
  }
  $$('#stops button').forEach(b => b.onclick = () => {
    const i = Number(b.dataset.ch);
    if (ready) playEpisode(ep, { autoplay: true, chapter: i }).then(() => renderSheet(ep)).then(() => updatePlayerUI(true));
    else if (reader.on && reader.ep.id === ep.id) { reader.k = i; reader.p = 0; reader.speak(); }
    else { const h = $$('#transcript h4')[i]; h && h.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  });
  $$('[data-next]').forEach(b => b.onclick = () => {
    const n = ep.next[Number(b.dataset.next)];
    $('#sheet').close(); $('#topic').value = n.title; $('#notes').value = `A follow-up to the lesson “${ep.title}”. ${n.why}`;
    setRadio('level', ep.level || 'informed'); $('#more').open = true; updateEstimate();
    window.scrollTo({ top: 0, behavior: 'smooth' }); $('#topic').focus();
  });
  if (reader.on && reader.ep.id === ep.id) reader.ui();
}
const isPlaying = ep => P && P.ep.id === ep.id;
function drawStaticRoute(ep) {
  const svg = $('#route'); if (!svg) return;
  const saved = posOf(ep.id); const offs = []; let t = 0; ep.audio.segments.forEach(s => { offs.push(t); t += s.seconds; });
  const keep = P; P = { ep, offsets: offs, total: t }; drawRoute(svg, Math.min(saved, t)); P = keep;
}
async function makeAudio(ep) {
  if (making) return toast('Wait until the lesson being made is finished.');
  if (!S.key) { toast('Add your access key first.'); return openSettings(); }
  const ctl = new AbortController(); making = { ep, ctl };
  const btn = $('#aVoice'); if (btn) { btn.disabled = true; btn.textContent = 'Recording…'; }
  keepAwake(true);
  try {
    if (ep.kind === 'seed' && !mine.has(ep.id)) { ep = JSON.parse(JSON.stringify(ep)); }
    await voiceEpisode(ep, ctl.signal, (k, n) => { const b = $('#aVoice'); if (b) b.textContent = `Recording chapter ${k + 1} of ${n}…`; });
    toast('Audio ready.');
    if ($('#sheet').open && $('#sheet').dataset.id === ep.id) renderSheet(ep);
  } catch (e) {
    toast(e.name === 'AbortError' ? 'Stopped.' : e.message, 7000);
    if ($('#sheet').open && $('#sheet').dataset.id === ep.id) renderSheet(ep);
  } finally { making = null; keepAwake(false); }
}
async function downloadMp3(ep) {
  const blobs = [];
  for (let k = 0; k < ep.chapters.length; k++) { const b = await db.getAudio(`${ep.id}:${k}`); if (b) blobs.push(b); }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(blobs, { type: 'audio/mpeg' }));
  a.download = (ep.title || 'lesson').replace(/[^\p{L}\p{N} _.-]/gu, '').trim() + '.mp3';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
async function deleteLesson(ep) {
  const made = ep.kind === 'made';
  if (!confirmTwice(made ? 'Delete this lesson from this device?' : 'Remove the audio from this device? The script stays.')) return;
  if (P && P.ep.id === ep.id) { audio.pause(); URL.revokeObjectURL(P.url); P = null; $('#dock').hidden = true; document.documentElement.style.setProperty('--dock-h', '0px'); }
  for (let k = 0; k < (ep.chapters || []).length; k++) await db.delAudio(`${ep.id}:${k}`);
  await db.del(ep.id); mine.delete(ep.id);
  store.del('pos.' + ep.id); store.del('heard.' + ep.id);
  renderList();
  if (made) $('#sheet').close(); else openSheet(ep.id);
  toast(made ? 'Lesson deleted.' : 'Audio removed.');
}
function confirmTwice(q) { return window.confirm(q); }
$('#sheet').addEventListener('click', e => { if (e.target === $('#sheet')) $('#sheet').close(); });

/* ---------------- settings ---------------- */
async function openSettings() {
  const left = creditsLeft();
  const st = lastStatus;
  $('#setBody').innerHTML = `
    <div class="sheet-top"><button class="icon-btn" id="setClose" aria-label="Close">${ICON.close}</button></div>
    <h2 id="setTitle">Settings</h2>
    <p class="note">Everything here stays in this browser. The relay is your own Cloudflare Worker (see the README in the repo's train-of-thought/worker folder).</p>
    <label class="field"><span>Relay address</span><input type="url" id="sRelay" value="${esc(S.relay)}" spellcheck="false"></label>
    <label class="field"><span>Access key</span><input type="password" id="sKey" value="${esc(S.key)}" autocomplete="off" spellcheck="false" placeholder="The ACCESS_KEY passphrase you set in Cloudflare"></label>
    <div class="inline"><button class="ghost" id="sCheck" type="button">Check the connection</button></div>
    <div class="status ${st && st.ok ? 'ok' : ''}" id="sStatus">${st && st.ok ? statusText(st) : 'Not checked yet.'}</div>

    <h3>Voice</h3>
    <label class="field"><span>Voice</span><div class="inline"><select id="sVoice">${voiceOptions()}</select><button class="ghost" id="sPreview" type="button">Hear it</button></div>
      <small>Your own voices and the ElevenLabs library voices in your account. The default is George, a warm British narrator.</small></label>
    <label class="field"><span>Voice model</span><select id="sModel">${modelOptions()}</select>
      <small>Eleven v4 sounds best for long narration; Flash costs half the credits.</small></label>
    <label class="field"><span>Speaking speed: <b id="sSpeedV">${S.speed.toFixed(2)}</b></span><input type="range" id="sSpeed" min="0.85" max="1.15" step="0.05" value="${S.speed}">
      <small>Changes how the voice is recorded. You can also speed up playback in the player.</small></label>
    <label class="check"><input type="checkbox" id="sAuto" ${S.autoVoice ? 'checked' : ''}><span>Record the voice straight after writing<br><small class="note">Off: you get the script first and add the voice later from the lesson notes.</small></span></label>

    <h3>You, the listener</h3>
    <label class="field"><span>About you (optional, sent with every topic)</span><textarea id="sProfile" rows="3" maxlength="800" placeholder="e.g. what you do, what you already know well, what bores you">${esc(S.profile)}</textarea>
      <small>Helps pitch the lessons: Claude skips what you know and picks examples you will recognise.</small></label>

    <h3>This device</h3>
    <p class="note" id="sStore">Checking storage…</p>
    <div class="actions">
      <button class="ghost" id="sPersist" type="button">Keep my lessons safe from clean-ups</button>
      <button class="ghost" id="sExport" type="button">Export scripts</button>
      <label class="ghost" style="cursor:pointer">Import scripts<input type="file" id="sImport" accept="application/json" hidden></label>
    </div>
    <p class="small-print">The prompts and the style guide for the lessons are in the repo, in train-of-thought/STYLE.md and worker/worker.js.</p>`;
  const dlg = $('#settings'); if (!dlg.open) dlg.showModal();
  $('#setClose').onclick = () => dlg.close();
  const commit = () => {
    S.relay = $('#sRelay').value.trim(); S.key = $('#sKey').value.trim();
    S.voice = $('#sVoice').value || S.voice; S.voiceName = ($('#sVoice').selectedOptions[0] || {}).dataset?.name || S.voiceName;
    S.ttsModel = $('#sModel').value || S.ttsModel; S.speed = Number($('#sSpeed').value); S.autoVoice = $('#sAuto').checked;
    S.profile = $('#sProfile').value.trim(); saveSettings(); updateEstimate();
  };
  $$('#setBody input, #setBody select, #setBody textarea').forEach(el => el.addEventListener('change', commit));
  $('#sSpeed').addEventListener('input', e => $('#sSpeedV').textContent = Number(e.target.value).toFixed(2));
  $('#sCheck').onclick = async () => { commit(); await refreshStatus(false, true); };
  $('#sPreview').onclick = () => {
    const v = voiceList.find(x => x.id === $('#sVoice').value);
    if (!v || !v.preview) return toast('No preview for this voice. Check the connection first.');
    new Audio(v.preview).play().catch(() => toast('Could not play the preview.'));
  };
  $('#sPersist').onclick = async () => {
    if (navigator.storage && navigator.storage.persist) { const ok = await navigator.storage.persist(); toast(ok ? 'Your lessons are kept until you delete them.' : 'This browser decides for itself. On iPhone, adding the page to your Home Screen helps.'); showStorage(); }
  };
  $('#sExport').onclick = exportScripts;
  $('#sImport').onchange = importScripts;
  showStorage();
  if (S.key && !st) refreshStatus(false, true);
}
function statusText(st) {
  const c = st.credits;
  const parts = [`Connected. Claude: ${st.anthropic ? 'ready' : 'no key'}. ElevenLabs: ${st.elevenlabs ? 'ready' : 'no key'}.`];
  if (c && c.limit) parts.push(`Voice credits: ${(c.limit - c.used).toLocaleString('en-GB')} of ${c.limit.toLocaleString('en-GB')} left${c.resets ? `, resets ${new Date(c.resets * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ''}.`);
  if (st.creditsError) parts.push(st.creditsError);
  return parts.join(' ');
}
function voiceOptions() {
  const list = voiceList.length ? voiceList : [{ id: S.voice, name: S.voiceName || 'George', category: '' }];
  const own = list.filter(v => ['cloned', 'generated', 'professional'].includes(v.category));
  const rest = list.filter(v => !own.includes(v));
  const opt = v => `<option value="${esc(v.id)}" data-name="${esc(v.name)}" ${v.id === S.voice ? 'selected' : ''}>${esc(v.name)}${v.labels && (v.labels.accent || v.labels.description) ? ` (${esc([v.labels.accent, v.labels.description || v.labels.descriptive].filter(Boolean).join(', '))})` : ''}</option>`;
  return (own.length ? `<optgroup label="Your voices">${own.map(opt).join('')}</optgroup>` : '') + `<optgroup label="Library voices">${rest.map(opt).join('')}</optgroup>`;
}
function modelOptions() {
  if (!ttsModels.length) return `<option value="">Check the connection to load the models</option>`;
  return ttsModels.map(m => `<option value="${esc(m.id)}" ${m.id === S.ttsModel ? 'selected' : ''}>${esc(m.name || m.id)}${m.cost && m.cost !== 1 ? ` (${m.cost}× credits)` : ''}</option>`).join('');
}
function pickDefaultModel() {
  if (S.ttsModel && ttsModels.some(m => m.id === S.ttsModel)) return;
  const pref = ['eleven_v4', 'eleven_multilingual_v2', 'eleven_v3', 'eleven_flash_v2_5'];
  const m = pref.map(id => ttsModels.find(x => x.id === id)).find(Boolean) || ttsModels[0];
  if (m) { S.ttsModel = m.id; saveSettings(); }
}
async function refreshStatus(quiet, full) {
  const box = $('#sStatus');
  if (box && !quiet) { box.className = 'status'; box.textContent = 'Checking…'; }
  try {
    const st = await (await relay('/status')).json();
    lastStatus = st; store.set('status', st);
    if (full) {
      try { voiceList = (await (await relay('/voices')).json()).voices || []; store.set('voices', voiceList); } catch { }
      try { ttsModels = (await (await relay('/tts-models')).json()).models || []; store.set('ttsModels', ttsModels); pickDefaultModel(); } catch { }
      if (!voiceList.some(v => v.id === S.voice)) {
        const g = voiceList.find(v => v.name && /^george/i.test(v.name)) || voiceList.find(v => v.category === 'premade');
        if (g) { S.voice = g.id; S.voiceName = g.name; saveSettings(); }
      }
      if ($('#settings').open) { $('#sVoice').innerHTML = voiceOptions(); $('#sModel').innerHTML = modelOptions(); }
    }
    if (box) { box.className = 'status ok'; box.textContent = statusText(st); }
    updateEstimate();
  } catch (e) {
    if (box) { box.className = 'status bad'; box.textContent = e.message; }
  }
}
async function showStorage() {
  const el = $('#sStore'); if (!el) return;
  try {
    const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
    const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false;
    const n = [...mine.values()].filter(e => e.audio && e.audio.done).length;
    el.textContent = `${n} lesson${n === 1 ? '' : 's'} with audio on this device` + (est ? `, using ${(est.usage / 1e6).toFixed(0)} MB` : '') + (persisted ? '. Kept safe from clean-ups.' : '.');
  } catch { el.textContent = ''; }
}
function exportScripts() {
  const out = [...mine.values()].filter(e => e.kind === 'made').map(e => { const x = { ...e }; delete x.audio; delete x.busy; return x; });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'train-of-thought', version: 1, lessons: out }, null, 1)], { type: 'application/json' }));
  a.download = `train-of-thought-scripts-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
}
async function importScripts(e) {
  const f = e.target.files[0]; if (!f) return;
  try {
    const j = JSON.parse(await f.text()); let n = 0;
    for (const x of (j.lessons || [])) { if (x && x.id && Array.isArray(x.chapters) && !mine.has(x.id)) { x.kind = 'made'; delete x.audio; await saveEp(x); n++; } }
    toast(`Imported ${n} lesson${n === 1 ? '' : 's'}.`); showStorage();
  } catch { toast('That file is not a Train of Thought export.'); }
}
$('#openSettings').onclick = openSettings;

/* ---------------- toast, boot ---------------- */
let toastTimer;
function toast(msg, ms = 3500) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}
async function boot() {
  initForm();
  await loadLibrary();
  // Unfinished lessons from an interrupted session: no longer busy.
  for (const e of mine.values()) if (e.busy) { e.busy = false; await db.put(e); }
  renderList();
  const last = store.get('last', null);
  if (last && mine.has(last) && mine.get(last).audio && mine.get(last).audio.done) playEpisode(mine.get(last), { autoplay: false });
  if (S.key) refreshStatus(true, !ttsModels.length);
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => { });
}
boot();
