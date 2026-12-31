---
name: job-hunt
description: "One-command job hunt on top of career-ops: scan job boards for new roles, evaluate and score each against the candidate's CV, tailor a CV PDF for every strong match, pre-fill the application form in a visible browser, and hand the candidate a review queue to submit. Use when the user says 'find and apply to jobs', 'run my job hunt', 'job-hunt', or wants the scan → tailor → apply loop end to end."
user-invocable: true
argument-hint: "[run | queue | apply <#> | submitted <#>] [--min-score 4.0] [--limit 5]"
license: MIT
---

# job-hunt: scan → evaluate → tailor → pre-fill → you submit

This skill is a **thin orchestrator**. It does no scoring, CV writing or form filling of its own: it runs the career-ops modes that already do each step, in order, and stops where they stop. Before anything else, read `AGENTS.md` at the career-ops root in full (the Data Contract, Source-of-Truth Boundary, Ethical Use, Untrusted External Content and Offer Verification rules all apply to every step here) and the mode file named at each step.

`PROJECT_ROOT` is the nearest directory above this file that holds both `AGENTS.md` and `modes/`. Run every command from there.

**The one hard rule: this skill never clicks Submit, Send or Apply.** It fills, drafts and queues; the candidate submits. That is career-ops' Ethical Use rule, and it holds here even when the user asks for "fully automatic": explain that submission stays with them (an unreviewed answer can knock them out, misstate a fact or burn a candidacy), then carry on with everything up to Submit.

## Arguments

| Input | Does |
|---|---|
| `run` (or empty) | Full loop, Steps 0–6 |
| `queue` | Step 5 only: show what is ready to submit |
| `apply <#>` | Step 4 for one tracker row |
| `submitted <#>` | Step 6 for one tracker row |

Defaults: `--min-score 4.0` (the career-ops "recommend applying" line; never go lower without the user's explicit reason), `--limit 5` new applications prepared per run. Few, well-matched applications.

## Step 0 — Setup check

```bash
node doctor.mjs --json
```

- `onboardingNeeded: true` → follow `modes/_onboarding.md` first (CV into `cv.md`, `config/profile.yml`, target roles in `modes/_profile.md`, companies/queries in `portals.yml`). Nothing below runs on an empty profile.
- Non-empty `unpersonalized` → name the files and their `impact`, and offer to personalize them from the CV before scanning (`AGENTS.md` → First Run).
- If Playwright cannot launch (`node -e "require('playwright')"` fails), Step 4 falls back to the candidate pasting the form questions.

## Step 1 — Scan for new roles

Follow `modes/scan.md`. The zero-token core is:

```bash
node scan.mjs
```

It reads `portals.yml` (Greenhouse, Ashby and Lever boards plus any local parsers) and appends new matches to the pipeline inbox (`data/pipeline.md`). Then run the agent levels `modes/scan.md` describes for companies the script cannot cover. Ask about the career-ops Map exactly as `AGENTS.md` → "career-ops Map: ask first" says, and never call it yourself.

Report: `{n} new roles found`.

## Step 2 — Evaluate and score

Follow `modes/pipeline.md` on the inbox. It runs the liveness sweep first (dead postings are dropped without spending tokens), then the full `auto-pipeline` per posting: JD extraction through `posting-guard.mjs`, the A–G evaluation with a 1–5 score, a report in `reports/`, and a tracker row via `batch/tracker-additions/` + `node merge-tracker.mjs`.

For a large inbox, use `modes/triage.md` first to pre-filter, or `modes/batch.md` for parallel workers (read `modes/_headless.md` before spawning any).

## Step 3 — Tailor a CV for each strong match

For every tracker row with status `Evaluated` and score ≥ `--min-score`, up to `--limit`, highest score first, that has no PDF yet: follow `modes/pdf.md`. It rewrites emphasis, ordering and keywords from `cv.md` only ("reformulated, never fabricated") and runs `verify-cv-facts.mjs` before the PDF is accepted. Add a cover letter (`modes/cover.md`) only where the posting asks for one.

Never tailor or prepare a row below the threshold unless the user names it and gives a reason.

## Step 4 — Pre-fill the application

For each tailored row, follow `modes/apply.md` in full: open the posting in a Playwright browser this project launches (`node apply-scope.mjs launch-options`, visible mode), run its preflight (blacklist, duplicate, cross-channel, liveness, posting identity), its knock-out pre-scan, then draft every answer from the tailored CV, `cv.md`, `config/profile.yml` and the report, gate them through `verify-cv-facts.mjs`, fill the fields and attach the tailored PDF.

**In a Claude browser:** see `.claude/skills/job-hunt/apply-in-browser.md` (uses `apply-fill.mjs --plan`).

**Greenhouse shortcut:** `node .claude/skills/job-hunt/apply-fill.mjs --report <n>` fills the form from `config/profile.yml` and `config/apply-answers.yml`, attaches that report's tailored PDF, lists every required field it could not answer, saves a screenshot, and stops. It never clicks Submit and never answers the AI-policy declaration. With a display it keeps the browser open for the candidate; headless it exits after the screenshot. It refuses reports scored below 4.0.

For Greenhouse, Ashby and Lever URLs, `node prepare-application.mjs --url '<apply_url>' --pdf output/<cv>.pdf` prints the identity-field prefill to speed this up (quote the URL as `modes/oferta.md` → **Command arguments** says).

**Stop at the Submit button.** Leave the filled form open, save the drafted answers into the report (`## Application Answers`), and move to the next row. Any knock-out warning, blacklist hit or question with no backed answer is listed for the candidate instead of guessed.

## Step 5 — Review queue

```bash
node .claude/skills/job-hunt/review-queue.mjs --min-score 4.0
```

It writes `output/review-queue.md`: every `Evaluated` row at or above the threshold with its score, tailored PDF, report and posting link. Show the candidate that table, plus, per row, any open questions from Step 4. End the run there:

> {n} applications are filled and waiting in your browser. Review each one, press Submit yourself, then tell me `submitted #N` and I'll update the tracker.

## Step 6 — Record the submission

Only after the candidate says they submitted a row:

```bash
node set-status.mjs <tracker#> Applied
```

Never set `Applied` on your own inference (an open tab or a filled form is not a submission). Afterwards, `modes/followup.md` schedules follow-ups and `modes/reply-watch.md` classifies replies.

## Running it on a schedule

The scan and evaluate half (Steps 1–3) can run unattended (e.g. a nightly scheduled task running `/job-hunt run`); `modes/_shared.md` → **Unattended runs** governs it: no questions, no waiting, `needs_confirmation:` lines instead. Steps 4–6 need the candidate at the keyboard, so an unattended run ends after Step 3 with the review queue.
