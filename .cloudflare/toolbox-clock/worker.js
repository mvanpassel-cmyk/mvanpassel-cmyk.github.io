// Toolbox clock — one Cloudflare Worker that starts every scheduled job on time.
//
// GitHub runs scheduled workflows "best effort": for these repos the daily jobs
// start 9–12 hours late and the Ribbon's hourly harvest fires every 6–15 hours.
// This Worker wakes up every hour at :05 UTC and starts (workflow_dispatch) the
// jobs that are due. GitHub's own cron stays in each workflow as a backup; a small
// "guard" job there steps aside when the clock already ran it.
//
// Setup: see README.md next to this file. Needs one secret: GITHUB_TOKEN.
// Opening the Worker's URL shows a status page (read-only; it never starts a job).

const LANDING = 'mvanpassel-cmyk/mvanpassel-cmyk.github.io';
const RIBBON = 'mvanpassel-cmyk/gh-ribbon';

// hour = UTC hour to start (Amsterdam is UTC+1 in winter, UTC+2 in summer).
// every: 'hour' | 'day' | 'monday'
const JOBS = [
  { repo: RIBBON,  file: 'feeds.yml',           name: 'GH Ribbon harvest',     every: 'hour' },
  { repo: LANDING, file: 'hack-ticker.yml',     name: 'Hack Ticker',           every: 'day',    hour: 1 },
  { repo: LANDING, file: 'long-view.yml',       name: 'The Long View',         every: 'day',    hour: 1 },
  { repo: LANDING, file: 'vacatures.yml',       name: 'Vacaturemonitor',       every: 'day',    hour: 3 },
  { repo: LANDING, file: 'comfort-zone.yml',    name: 'Comfort Zone',          every: 'day',    hour: 3 },
  { repo: LANDING, file: 'kamer-radar.yml',     name: 'Kamer-radar',           every: 'day',    hour: 4 },
  { repo: LANDING, file: 'tool-updates.yml',    name: 'Landing page dates',    every: 'day',    hour: 5 },
  { repo: LANDING, file: 'crowd-forecasts.yml', name: 'Wisdom of the Crows',   every: 'monday', hour: 0 },
  { repo: LANDING, file: 'risk-radar.yml',      name: 'Risk Radar',            every: 'monday', hour: 0 },
  { repo: LANDING, file: 'country-desk.yml',    name: 'Country Desk',          every: 'monday', hour: 1 },
  { repo: LANDING, file: 'portal-view.yml',     name: 'Portal View',           every: 'monday', hour: 2 },
  { repo: LANDING, file: 'they-talk.yml',       name: 'They Talk',             every: 'monday', hour: 2, inputs: { clock: '1' } },
];

function due(job, now) {
  if (job.every === 'hour') return true;
  if (now.getUTCHours() !== job.hour) return false;
  return job.every === 'day' || (job.every === 'monday' && now.getUTCDay() === 1);
}

function gh(env, path, init = {}) {
  return fetch(`https://api.github.com/${path}`, {
    ...init,
    headers: {
      'Authorization': `Bearer ${env.GITHUB_TOKEN}`,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'toolbox-clock',
      ...(init.headers || {}),
    },
  });
}

async function dispatch(env, job) {
  const body = { ref: 'main', ...(job.inputs ? { inputs: job.inputs } : {}) };
  const r = await gh(env, `repos/${job.repo}/actions/workflows/${job.file}/dispatches`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' },
  });
  // 204 = started. Anything else lands in the Worker's logs.
  if (r.status !== 204) throw new Error(`${job.name}: GitHub answered ${r.status} ${(await r.text()).slice(0, 200)}`);
  console.log(`started ${job.name}`);
}

async function tick(env, now) {
  const results = await Promise.allSettled(JOBS.filter(j => due(j, now)).map(j => dispatch(env, j)));
  const failed = results.filter(r => r.status === 'rejected');
  failed.forEach(f => console.error(String(f.reason)));
  if (failed.length) throw new Error(`${failed.length} job(s) could not be started`);
}

// ---------- status page ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ago = iso => {
  if (!iso) return '—';
  const h = (Date.now() - new Date(iso)) / 3.6e6;
  return h < 1 ? `${Math.round(h * 60)} min ago` : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} days ago`;
};
const when = j => j.every === 'hour' ? 'every hour, :05 UTC'
  : `${j.every === 'monday' ? 'Mondays' : 'daily'} ${String(j.hour).padStart(2, '0')}:05 UTC`;

async function lastRun(env, job) {
  try {
    const r = await gh(env, `repos/${job.repo}/actions/workflows/${job.file}/runs?per_page=5`);
    if (!r.ok) return { error: `GitHub ${r.status}` };
    const runs = (await r.json()).workflow_runs || [];
    const real = runs.find(x => x.conclusion !== 'skipped') || runs[0];
    const clock = runs.find(x => x.event === 'workflow_dispatch');
    return { run: real, clock };
  } catch (e) { return { error: String(e).slice(0, 80) }; }
}

async function statusPage(env) {
  const rows = await Promise.all(JOBS.map(async j => {
    const { run, clock, error } = await lastRun(env, j);
    const state = error ? `<span class="bad">${esc(error)}</span>`
      : !run ? '—'
      : run.status !== 'completed' ? `<span class="run">${esc(run.status)}</span>`
      : `<span class="${run.conclusion === 'success' ? 'ok' : 'bad'}">${esc(run.conclusion)}</span>`;
    return `<tr><td>${esc(j.name)}</td><td>${esc(when(j))}</td><td>${run ? esc(ago(run.created_at)) + ' · ' + esc(run.event) : '—'}</td><td>${state}</td><td>${clock ? esc(ago(clock.created_at)) : '<span class="bad">never</span>'}</td></tr>`;
  }));
  const tokenNote = env.GITHUB_TOKEN ? '' : '<p class="bad">No GITHUB_TOKEN secret set: the clock cannot start anything.</p>';
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Toolbox clock</title>
<style>body{font:14px/1.5 ui-monospace,Menlo,monospace;margin:24px;background:#101214;color:#e6e6e0}h1{font-size:18px;margin:0 0 4px}p{color:#9aa}
table{border-collapse:collapse;margin-top:16px;width:100%;max-width:900px}td,th{text-align:left;padding:6px 12px 6px 0;border-bottom:1px solid #2a2d31;vertical-align:top}th{color:#9aa;font-weight:400}
.ok{color:#7fd18b}.bad{color:#ff8a70}.run{color:#f4c95d}div{overflow-x:auto}</style>
<h1>Toolbox clock</h1><p>Starts the scheduled jobs on time. Checked ${esc(new Date().toISOString().slice(0, 16).replace('T', ' '))} UTC.</p>${tokenNote}
<div><table><tr><th>Job</th><th>Schedule</th><th>Last run</th><th>Result</th><th>Last started by clock</th></tr>${rows.join('')}</table></div>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(tick(env, new Date(event.scheduledTime)));
  },
  async fetch(request, env) {
    return statusPage(env);
  },
};
