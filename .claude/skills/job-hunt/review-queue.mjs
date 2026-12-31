#!/usr/bin/env node
/**
 * review-queue.mjs — list tracker rows that are ready for the candidate to
 * review and submit: status Evaluated, score >= --min-score (default 4.0).
 *
 * Read-only. Writes output/review-queue.md (under the data root) and prints it.
 * It never opens a browser, fills a form or submits anything.
 *
 * Usage (from the career-ops checkout):
 *   node .claude/skills/job-hunt/review-queue.mjs [--min-score 4.0] [--limit 10] [--json]
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const { resolveColumns, parseTrackerRow, parseScore } = await import(join(ROOT, 'tracker-parse.mjs'));
const { getDataRoot, resolveTrackerPath } = await import(join(ROOT, 'path-resolver.mjs'));

const args = process.argv.slice(2);
const flag = (name, dflt) => {
  const i = args.findIndex(a => a === `--${name}` || a.startsWith(`--${name}=`));
  if (i < 0) return dflt;
  return args[i].includes('=') ? args[i].split('=')[1] : args[i + 1];
};
const minScore = Number(flag('min-score', '4.0'));
const limit = Number(flag('limit', '0'));
const asJson = args.includes('--json');
if (!Number.isFinite(minScore)) { console.error('--min-score must be a number'); process.exit(2); }

const dataRoot = getDataRoot();
const trackerPath = resolveTrackerPath(dataRoot);
if (!existsSync(trackerPath)) {
  console.error(`No tracker at ${trackerPath}. Run a scan and evaluate some roles first.`);
  process.exit(1);
}

const lines = readFileSync(trackerPath, 'utf8').split('\n');
const colmap = resolveColumns(lines);
const linkTarget = cell => (cell.match(/\]\(([^)]+)\)/) || [])[1] || (cell.trim() || '');

let rows = lines
  .map(l => parseTrackerRow(l, colmap))
  .filter(Boolean)
  .map(r => ({ ...r, scoreNum: parseScore(r.score) }))
  .filter(r => r.status.trim().toLowerCase() === 'evaluated' && Number.isFinite(r.scoreNum) && r.scoreNum >= minScore)
  .sort((a, b) => b.scoreNum - a.scoreNum);
if (limit > 0) rows = rows.slice(0, limit);

const items = rows.map(r => ({
  num: r.num, company: r.company, role: r.role, score: r.scoreNum,
  url: r.url || '', report: linkTarget(r.report), pdf: linkTarget(r.pdf),
  pdfReady: !!r.pdf && !/^(❌|no|-|)$/i.test(r.pdf.trim()),
}));

if (asJson) { console.log(JSON.stringify({ minScore, count: items.length, items }, null, 2)); process.exit(0); }

const md = [
  `# Review queue (score ≥ ${minScore})`,
  '',
  `${items.length} role(s) evaluated and waiting for you. For each one: read the report, open the tailored PDF, check the drafted answers, then submit it yourself and tell the agent "submitted #N".`,
  '',
  '| # | Score | Company | Role | Tailored CV | Report | Posting |',
  '|---|---|---|---|---|---|---|',
  ...items.map(i => `| ${i.num} | ${i.score.toFixed(1)} | ${i.company} | ${i.role} | ${i.pdfReady ? i.pdf : '— not generated'} | ${i.report || '—'} | ${i.url || '—'} |`),
  '',
].join('\n');

const outDir = join(dataRoot, 'output');
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'review-queue.md'), md);
console.log(md);
