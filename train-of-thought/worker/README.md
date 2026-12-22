# Train of Thought relay (Cloudflare Worker)

The page can't hold API keys (it's public), so it talks to this small Worker, which
holds your Anthropic and ElevenLabs keys and the lesson prompts. Same setup as
`hum-claude` and `stem-studio-relay`: dashboard only, nothing to install.

## 1. Create the Worker

Cloudflare dashboard → Workers & Pages → Create → Create Worker

1. Name: `train-of-thought` → Deploy
2. Edit code → replace everything with the contents of `worker.js` → Deploy

## 2. Add three secrets

Settings → Variables and Secrets → Add, each as type **Secret**:

| Name | Value |
|---|---|
| `ANTHROPIC_API_KEY` | your Anthropic API key (the same one Hum uses is fine) |
| `ELEVENLABS_API_KEY` | your ElevenLabs API key (elevenlabs.io → Developers → API keys). It needs Text to Speech, Voices (read), Models (read) and User (read) |
| `ACCESS_KEY` | a passphrase you make up, e.g. four random words |

Deploy. The relay refuses to work without `ACCESS_KEY`, because anyone who
finds the page could otherwise spend your credits.

## 3. Connect the page

Open https://mvanpassel-cmyk.github.io/train-of-thought/ → Settings (gear) →
paste the passphrase. The relay address is already filled in
(`https://train-of-thought.mvanpassel.workers.dev`). The settings screen then shows
your ElevenLabs credits, voices and voice models.

Do this once on every device and browser you use (iPhone Safari, the Home Screen
app and your Mac each keep their own settings and library).

## What a lesson costs (rough, December 2026 prices)

- **Claude, Standard** (Sonnet 5.6, up to 6 searches): about $0.30–0.80 per lesson. Most of it is the
  research step, which reads the search results several times.
- **Claude, Deep** (Opus 5.6, up to 10 searches): about $0.80–2.
- **ElevenLabs**: a 25-minute lesson is about 22,000 characters, so about 22,000 credits on a
  full-price model (half on Flash). The page shows the estimate and your balance before it
  speaks, and the real Claude cost after each lesson.
- **Cloudflare**: free plan.

Nothing runs on a schedule: you only pay for lessons you make.

## Optional variables (plain text, not secret)

- `MODEL_STANDARD` / `MODEL_DEEP`: other Claude models (defaults `claude-sonnet-5-6`, `claude-opus-5-6`)
- `SEARCH_TOOL`: web search tool version (default `web_search_20250305`)
- `ALLOWED_ORIGINS`: extra page origins, comma-separated (e.g. `http://localhost:8000` for testing)

## Endpoints

All need the header `x-access-key`.

- `GET /status` keys present, models, ElevenLabs credits
- `GET /voices` your ElevenLabs voices
- `GET /tts-models` ElevenLabs text-to-speech models with their character limits
- `POST /plan` `{topic, notes, profile, level, minutes, language, depth, resume?}` → Anthropic event stream (web search + `lesson_plan` tool)
- `POST /write` `{plan, index, prevTail, level, minutes, language, depth}` → Anthropic event stream (one chapter of script)
- `POST /speak` `{text, voice, model, speed, previous_request_ids}` → `audio/mpeg`, with the `request-id` header for stitching the next chapter
