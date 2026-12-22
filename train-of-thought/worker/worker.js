// Train of Thought relay — Cloudflare Worker
//
// The Train of Thought page (mvanpassel-cmyk.github.io/train-of-thought/) turns a topic into a
// 20–30 minute spoken lesson in three steps, all through this Worker:
//   POST /plan   Claude researches the topic on the web and returns a lesson plan (streamed).
//   POST /write  Claude scripts one chapter from that plan (streamed).
//   POST /speak  ElevenLabs reads one chapter aloud (MP3).
// plus GET /status, /voices and /tts-models for the settings screen.
//
// The prompts live here, so the page can only send a topic and a few choices.
// Streams are passed straight through (no parsing here), which keeps the Worker
// inside the free plan's CPU budget even for long lessons.
//
// Secrets (Settings → Variables and Secrets, type Secret):
//   ANTHROPIC_API_KEY   your Anthropic API key
//   ELEVENLABS_API_KEY  your ElevenLabs API key
//   ACCESS_KEY          any passphrase you make up; the page asks for it once.
//                       Without it, anyone who finds the page could spend your credits.
// Optional plain variables: MODEL_STANDARD, MODEL_DEEP, SEARCH_TOOL.
// Setup: see README.md next to this file.

const ALLOWED_ORIGINS = ['https://mvanpassel-cmyk.github.io'];
const DEFAULT_MODELS = { standard: 'claude-sonnet-5-6', deep: 'claude-opus-5-6' };
const SEARCHES = { standard: 6, deep: 10 };
const DEFAULT_SEARCH_TOOL = 'web_search_20250305';
const ANTHROPIC = 'https://api.anthropic.com/v1/messages';
const ELEVEN = 'https://api.elevenlabs.io';
const MAX_SPEAK_CHARS = 12000;

const LEVELS = {
  newcomer: 'a curious newcomer: smart, but new to this field. Build up from the ground, define every term, favour stories and analogies.',
  informed: 'an informed listener: educated, reads widely, knows the basics of neighbouring fields but is not a specialist here. Skip the obvious, explain the newer and harder parts properly.',
  expert: 'an expert-adjacent listener who works close to this field. Skip basics entirely; value precision, history, debates, surprising details and what is genuinely new.',
};
const LANGS = { en: 'English (British spelling)', nl: 'Dutch (Nederlands)' };

// ---------- shared style guide (same as STYLE.md in the repo) ----------
const STYLE = `VOICE
- One narrator: a warm, sharp lecturer talking to one listener on a train. "You", not "listeners". Conversational, never chummy.
- Written for the ear: short and medium sentences, varied rhythm, one idea at a time.
- Signpost: say where we are going and, now and then, where we have been. A one- or two-sentence recap at the end of each chapter.
- Concrete first: a scene, a person, a place, a date, a number, an experiment; then the idea it shows. At most one analogy per chapter, and a good one.
- Numbers for the ear: round where precision does not matter ("about forty percent"), and give a sense of scale.
- Expand abbreviations the first time. Explain jargon in passing, in plain words.
- A text-to-speech voice reads the script: write abbreviations the way they should sound. An initialism that looks like a word gets full stops or is spelled out ("the World Health Organization", or "the W.H.O."; never bare "WHO"). Write symbols as words ("percent", "degrees").
- Honest about uncertainty: separate what is established from what is contested, and say who disagrees and why.
- No markdown, headings, bullet lists, URLs, citation markers, stage directions or sound cues. No "as you can see".
- Never use: "delve", "tapestry", "buckle up", "let's dive in", "fascinating journey", "game-changer", "in today's world", "it's important to note". Do not flatter the listener.`;

// ---------- prompts ----------
function planSystem(o, today) {
  return `You are the research producer of Train of Thought, a programme of spoken masterclasses for one curious adult listening on a train. Today is ${today}.

Your job: research the listener's topic on the web, then plan ONE spoken lesson of about ${o.minutes} minutes (about ${o.minutes * 150} spoken words). A writer will script each chapter from your plan alone, without searching, so every specific thing the writer may need (numbers, dates, names, findings, short verbatim quotes) must be in your plan, tied to a numbered source.

Research
- Use web search, up to ${o.searches} searches. Start broad, then go after the specifics, the latest state of things and the main disagreements.
- Prefer primary sources (papers, official documents, the people involved), authoritative organisations and good reviews; use reputable journalism for context. Note dates: for anything that changes, find the most recent state and say "as of" in the fact.
- Keep any text between searches to one short line, or none.
- Only cite pages your searches actually returned. Never invent a source, a number or a quote.

The lesson
- Audience: ${LEVELS[o.level]}
- Language of the lesson and of every field in your plan: ${LANGS[o.language]}.
- ${o.minutes <= 20 ? '5 or 6' : '6 or 7'} chapters, with a clear arc: hook, foundations, the core ideas in a sensible order, debates or open questions, what it means, close.
- Chapter 1 needs a hook (a scene, a moment, a surprising fact) that the writer can open with.
- For each chapter: a title, its purpose in one sentence, 3–6 beats in order, 3–8 specific facts each with its source number, and one concrete example or story to tell.
- Also: 5 takeaways, 4–8 glossary terms, 3 questions to think about afterwards, 3 follow-up lessons the listener might want next, and caveats (what is uncertain, contested or unresolved, which the writer must handle honestly).

When your research is done, call the lesson_plan tool exactly once with the complete plan. Do not write the script yourself.`;
}

function planUser(o) {
  let s = `Topic: ${o.topic}`;
  if (o.notes) s += `\n\nWhat I would like the lesson to cover or answer:\n${o.notes}`;
  if (o.profile) s += `\n\nAbout me, the listener:\n${o.profile}`;
  return s;
}

const PLAN_TOOL = {
  name: 'lesson_plan',
  description: 'The complete plan for one spoken lesson, built from your web research.',
  input_schema: {
    type: 'object',
    required: ['title', 'subtitle', 'hook', 'chapters', 'takeaways', 'glossary', 'questions', 'next', 'sources'],
    properties: {
      title: { type: 'string', description: 'Short, inviting title, at most 8 words.' },
      subtitle: { type: 'string', description: 'One sentence: what the listener will understand afterwards.' },
      hook: { type: 'string', description: 'The opening scene, moment or surprising fact for chapter 1, with its source number.' },
      chapters: {
        type: 'array', minItems: 4, maxItems: 8,
        items: {
          type: 'object', required: ['title', 'purpose', 'beats', 'facts'],
          properties: {
            title: { type: 'string' },
            purpose: { type: 'string' },
            beats: { type: 'array', items: { type: 'string' } },
            facts: {
              type: 'array',
              items: { type: 'object', required: ['claim', 'source'], properties: { claim: { type: 'string' }, source: { type: 'integer' } } },
            },
            example: { type: 'string', description: 'A concrete story, case or experiment to tell in this chapter.' },
          },
        },
      },
      takeaways: { type: 'array', items: { type: 'string' } },
      glossary: { type: 'array', items: { type: 'object', required: ['term', 'def'], properties: { term: { type: 'string' }, def: { type: 'string' } } } },
      questions: { type: 'array', items: { type: 'string' } },
      next: { type: 'array', items: { type: 'object', required: ['title', 'why'], properties: { title: { type: 'string' }, why: { type: 'string' } } } },
      caveats: { type: 'string' },
      sources: {
        type: 'array',
        items: {
          type: 'object', required: ['n', 'title', 'url'],
          properties: { n: { type: 'integer' }, title: { type: 'string' }, publisher: { type: 'string' }, year: { type: 'string' }, url: { type: 'string' } },
        },
      },
    },
  },
};

function writeSystem(o) {
  return `You are the writer of Train of Thought, a programme of spoken masterclasses for one curious adult listening on a train. You turn a researched lesson plan into the spoken script, one chapter at a time. A text-to-speech voice will read exactly what you write.

${STYLE}

FACTS
- Every specific number, date, name, finding or quote must come from the plan's facts. You may add general explanatory knowledge, but no new specifics. Never invent a quote.
- Where the plan's caveats say something is uncertain or contested, say so in the script.

LANGUAGE
- Write in ${LANGS[o.language]}.
- Audience: ${LEVELS[o.level]}`;
}

function writeTask(o) {
  const ch = o.plan.chapters;
  const n = ch.length, k = o.index, c = ch[k];
  const words = Math.round((o.minutes * 150) / n / 10) * 10;
  const before = ch.slice(0, k).map((x, i) => `${i + 1}. ${x.title}`).join('\n') || '(none: this is the first chapter)';
  const after = ch.slice(k + 1).map((x, i) => `${k + i + 2}. ${x.title}`).join('\n') || '(none: this is the last chapter)';
  let role;
  if (k === 0) role = `This is the FIRST chapter. Open with the hook in your first three or four sentences. Then say, once: "${o.language === 'nl' ? 'Dit is Train of Thought.' : 'This is Train of Thought.'}" Then map the lesson in two or three sentences, and get going with this chapter's beats.`;
  else if (k === n - 1) role = `This is the LAST chapter. Open with a one-sentence bridge. Cover its beats, then weave a recap of the lesson's core ideas (not a list read aloud), ask the three questions from the plan, point to one or two of the follow-up lessons, and sign off briefly with "${o.language === 'nl' ? 'Dit was Train of Thought.' : 'This was Train of Thought.'}"`;
  else role = 'This is a MIDDLE chapter. Open with a one-sentence bridge from the previous chapter, cover its beats in order, and end with a one- or two-sentence recap that leads on.';
  let s = `Write chapter ${k + 1} of ${n}: "${c.title}".
${role}

Length: about ${words} words (stay within 10%).
Chapters already written:\n${before}
Chapters still to come (do not take their material):\n${after}`;
  if (o.prevTail) s += `\n\nThe previous chapter ended like this (continue naturally, do not repeat it):\n"""${o.prevTail}"""`;
  s += `\n\nReturn only the spoken text of this chapter: plain paragraphs separated by a blank line. No title, no notes.`;
  return s;
}

// ---------- helpers ----------
function cors(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, x-access-key',
    'Access-Control-Expose-Headers': 'request-id, x-model',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}
function json(obj, status, origin) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...cors(origin) } });
}
function sameKey(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const pick = (v, allowed, dflt) => (allowed.includes(v) ? v : dflt);

function lessonOptions(b) {
  const depth = pick(b.depth, ['standard', 'deep'], 'standard');
  return {
    topic: str(b.topic, 400),
    notes: str(b.notes, 2000),
    profile: str(b.profile, 800),
    level: pick(b.level, Object.keys(LEVELS), 'informed'),
    language: pick(b.language, Object.keys(LANGS), 'en'),
    minutes: Math.min(35, Math.max(10, Math.round(Number(b.minutes) || 25))),
    depth,
    searches: SEARCHES[depth],
  };
}

async function anthropicStream(env, body, origin) {
  const r = await fetch(ANTHROPIC, {
    method: 'POST',
    headers: {
      'x-api-key': env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const t = await r.text();
    return json({ error: `Anthropic answered ${r.status}`, detail: t.slice(0, 600) }, 502, origin);
  }
  return new Response(r.body, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'x-model': body.model, ...cors(origin) },
  });
}

function eleven(env, path, init = {}) {
  return fetch(ELEVEN + path, { ...init, headers: { 'xi-api-key': env.ELEVENLABS_API_KEY, ...(init.headers || {}) } });
}

// ---------- routes ----------
async function plan(b, env, origin) {
  const o = lessonOptions(b);
  if (!o.topic) return json({ error: 'No topic.' }, 400, origin);
  const model = o.depth === 'deep' ? (env.MODEL_DEEP || DEFAULT_MODELS.deep) : (env.MODEL_STANDARD || DEFAULT_MODELS.standard);
  const today = new Date().toISOString().slice(0, 10);
  const messages = [{ role: 'user', content: planUser(o) }];
  // Continuing a paused research turn: the page sends back the assistant content it received.
  if (Array.isArray(b.resume) && b.resume.length) {
    const raw = JSON.stringify(b.resume);
    if (raw.length > 1_500_000) return json({ error: 'Resume payload too large.' }, 413, origin);
    messages.push({ role: 'assistant', content: b.resume });
  }
  return anthropicStream(env, {
    model,
    max_tokens: 16000,
    stream: true,
    system: planSystem(o, today),
    tools: [{ type: env.SEARCH_TOOL || DEFAULT_SEARCH_TOOL, name: 'web_search', max_uses: o.searches }, PLAN_TOOL],
    tool_choice: { type: 'auto' },
    messages,
  }, origin);
}

async function write(b, env, origin) {
  const o = lessonOptions(b);
  const p = b.plan;
  if (!p || !Array.isArray(p.chapters) || !p.chapters.length) return json({ error: 'No plan.' }, 400, origin);
  const planText = JSON.stringify(p);
  if (planText.length > 80000) return json({ error: 'Plan too large.' }, 413, origin);
  const index = Math.round(Number(b.index));
  if (!(index >= 0 && index < p.chapters.length)) return json({ error: 'Bad chapter index.' }, 400, origin);
  o.plan = p; o.index = index; o.prevTail = str(b.prevTail, 1800);
  const model = o.depth === 'deep' ? (env.MODEL_DEEP || DEFAULT_MODELS.deep) : (env.MODEL_STANDARD || DEFAULT_MODELS.standard);
  return anthropicStream(env, {
    model,
    max_tokens: 4000,
    stream: true,
    system: [{ type: 'text', text: writeSystem(o) }],
    messages: [{
      role: 'user',
      content: [
        // The plan is the same for every chapter: cache it so chapters 2+ read it at a tenth of the price.
        { type: 'text', text: `THE LESSON PLAN (${o.minutes} minutes)\n${planText}`, cache_control: { type: 'ephemeral' } },
        { type: 'text', text: writeTask(o) },
      ],
    }],
  }, origin);
}

async function speak(b, env, origin) {
  const text = typeof b.text === 'string' ? b.text.trim() : '';
  if (!text) return json({ error: 'No text.' }, 400, origin);
  if (text.length > MAX_SPEAK_CHARS) return json({ error: `Text longer than ${MAX_SPEAK_CHARS} characters.` }, 413, origin);
  const voice = /^[A-Za-z0-9]{8,40}$/.test(b.voice || '') ? b.voice : 'JBFqnCBsd6RMkjVDRZzb';
  const model = /^[a-z0-9_]{3,40}$/.test(b.model || '') ? b.model : 'eleven_multilingual_v2';
  const speed = Math.min(1.2, Math.max(0.7, Number(b.speed) || 1));
  const prev = Array.isArray(b.previous_request_ids) ? b.previous_request_ids.filter(x => typeof x === 'string' && x.length < 80).slice(-3) : [];
  const call = (withPrev) => eleven(env, `/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'audio/mpeg' },
    body: JSON.stringify({
      text, model_id: model, voice_settings: { speed },
      ...(withPrev && prev.length ? { previous_request_ids: prev } : {}),
    }),
  });
  let r = await call(true);
  // Some models do not support request stitching: try once more without it.
  if (!r.ok && prev.length && r.status >= 400 && r.status < 500) r = await call(false);
  if (!r.ok) {
    const t = await r.text();
    return json({ error: `ElevenLabs answered ${r.status}`, detail: t.slice(0, 600) }, 502, origin);
  }
  return new Response(r.body, {
    status: 200,
    headers: { 'Content-Type': 'audio/mpeg', 'request-id': r.headers.get('request-id') || '', ...cors(origin) },
  });
}

async function status(env, origin) {
  const out = {
    ok: true,
    anthropic: !!env.ANTHROPIC_API_KEY,
    elevenlabs: !!env.ELEVENLABS_API_KEY,
    models: { standard: env.MODEL_STANDARD || DEFAULT_MODELS.standard, deep: env.MODEL_DEEP || DEFAULT_MODELS.deep },
    searches: SEARCHES,
  };
  if (env.ELEVENLABS_API_KEY) {
    try {
      const r = await eleven(env, '/v1/user/subscription');
      if (r.ok) {
        const s = await r.json();
        out.credits = { used: s.character_count, limit: s.character_limit, resets: s.next_character_count_reset_unix, tier: s.tier };
      } else out.creditsError = `ElevenLabs answered ${r.status}`;
    } catch (e) { out.creditsError = String(e); }
  }
  return json(out, 200, origin);
}

async function voices(env, origin) {
  const r = await eleven(env, '/v2/voices?page_size=100');
  if (!r.ok) return json({ error: `ElevenLabs answered ${r.status}` }, 502, origin);
  const j = await r.json();
  const list = (j.voices || []).map(v => ({
    id: v.voice_id, name: v.name, category: v.category,
    labels: v.labels || {}, preview: v.preview_url || '', description: (v.description || '').slice(0, 200),
  }));
  return json({ voices: list }, 200, origin);
}

async function ttsModels(env, origin) {
  const r = await eleven(env, '/v1/models');
  if (!r.ok) return json({ error: `ElevenLabs answered ${r.status}` }, 502, origin);
  const j = await r.json();
  const list = (Array.isArray(j) ? j : []).filter(m => m.can_do_text_to_speech).map(m => ({
    id: m.model_id, name: m.name, description: (m.description || '').slice(0, 240),
    maxChars: m.maximum_text_length_per_request || m.max_characters_request_subscribed_user || 5000,
    cost: (m.model_rates && m.model_rates.character_cost_multiplier) || m.token_cost_factor || 1,
    languages: (m.languages || []).length,
  }));
  return json({ models: list }, 200, origin);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const reqOrigin = req.headers.get('Origin') || '';
    const extra = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    const allowed = [...ALLOWED_ORIGINS, ...extra];
    const origin = allowed.includes(reqOrigin) ? reqOrigin : allowed[0];

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (req.method === 'GET' && url.pathname === '/') {
      return new Response('Train of Thought relay is running. Open the page: https://mvanpassel-cmyk.github.io/train-of-thought/\n', {
        headers: { 'Content-Type': 'text/plain; charset=utf-8', ...cors(origin) },
      });
    }
    if (reqOrigin && !allowed.includes(reqOrigin)) return json({ error: 'Origin not allowed.' }, 403, origin);
    if (!env.ACCESS_KEY) return json({ error: 'The relay has no ACCESS_KEY secret yet. Add one in Cloudflare (see README).' }, 503, origin);
    if (!sameKey(req.headers.get('x-access-key') || '', env.ACCESS_KEY)) return json({ error: 'Wrong or missing access key.' }, 401, origin);

    try {
      if (req.method === 'GET') {
        if (url.pathname === '/status') return status(env, origin);
        if (url.pathname === '/voices') return voices(env, origin);
        if (url.pathname === '/tts-models') return ttsModels(env, origin);
      }
      if (req.method === 'POST') {
        const raw = await req.text();
        if (raw.length > 2_000_000) return json({ error: 'Request too large.' }, 413, origin);
        let b; try { b = JSON.parse(raw); } catch { return json({ error: 'Body is not JSON.' }, 400, origin); }
        if (url.pathname === '/plan' || url.pathname === '/write') {
          if (!env.ANTHROPIC_API_KEY) return json({ error: 'The relay has no ANTHROPIC_API_KEY secret.' }, 503, origin);
          return url.pathname === '/plan' ? plan(b, env, origin) : write(b, env, origin);
        }
        if (url.pathname === '/speak') {
          if (!env.ELEVENLABS_API_KEY) return json({ error: 'The relay has no ELEVENLABS_API_KEY secret.' }, 503, origin);
          return speak(b, env, origin);
        }
      }
      return json({ error: 'Not found.' }, 404, origin);
    } catch (e) {
      return json({ error: 'Relay error', detail: String(e).slice(0, 300) }, 500, origin);
    }
  },
};
