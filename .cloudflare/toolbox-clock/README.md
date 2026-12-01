# Toolbox clock (Cloudflare Worker)

GitHub starts scheduled workflows "best effort". In practice, for these repos:

- the daily jobs (Kamer-radar, Vacaturemonitor, Comfort Zone…) start **9–12 hours late**;
- the GH Ribbon "hourly" harvest fires **every 6–15 hours**.

This one Worker replaces the old `gh-ribbon-harvest` Worker (which was never
deployed). Every hour at :05 UTC it starts the jobs that are due, for both repos.
GitHub's own schedules stay in place as a backup: each workflow now has a small
`guard` job that skips the backup run when the clock already ran the job.

The schedule is the `JOBS` list at the top of `worker.js`.

## 1. GitHub token (fine-grained, two repos only)

GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token

- Token name: `toolbox clock`
- Expiration: 1 year (the clock's status page will show red when it expires)
- Repository access: **Only select repositories** → `mvanpassel-cmyk/mvanpassel-cmyk.github.io` and `mvanpassel-cmyk/gh-ribbon`
- Repository permissions: **Actions: Read and write**. Nothing else (Metadata: Read-only is added automatically).

Copy the token (starts with `github_pat_`).

## 2. Worker (Cloudflare dashboard, nothing to install)

Cloudflare dashboard → Workers & Pages → Create → Create Worker

1. Name: `toolbox-clock` → Deploy
2. Edit code → replace everything with the contents of `worker.js` → Deploy
3. Settings → Variables and Secrets → Add → type **Secret**, name `GITHUB_TOKEN`, value = the token → Deploy
4. Settings → Trigger events → Add → **Cron Triggers** → `5 * * * *` → Add

## 3. Check

Open https://toolbox-clock.mvanpassel.workers.dev — a table of every job, when it
last ran and whether the clock started it. After the next :05, "GH Ribbon harvest"
shows *Last started by clock: a few min ago*.

Cost: Cloudflare free plan (24 wake-ups a day out of 100,000 allowed). GitHub
Actions minutes are free for public repos. The paid AI steps do not run more often:
the guard skips GitHub's backup run, and the AI editors keep their own monthly limits.
