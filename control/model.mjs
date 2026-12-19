// Еталонна модель контракту tasks/console-01/task.md. Чиста функція: файли -> очікуване спостереження.
// Використовується ЛИШЕ для генерації й перевірки кейсів (control/build-cases.mjs) та тестів checker-а.
// Це не виконавець і не вердикт. Спостереження має ту саму форму, що повертає docker/runner/observe.mjs.
import { createHash } from 'node:crypto';

const VERDICTS = new Set(['ACCEPTED', 'REJECTED', 'NOT_EARNED']);
const STARTED = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z?$/;
const code = (a, b) => (a < b ? -1 : a > b ? 1 : 0); // порівняння за кодовими одиницями, без localeCompare
const int = value => Number.isInteger(value);

export const sha256 = text => createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');

function valid(report) {
  if (report === null || typeof report !== 'object' || Array.isArray(report)) return false;
  const { id, started, maker, sha256: sha, usd, verdict, gates } = report;
  if (typeof id !== 'string' || !id) return false;
  if (typeof started !== 'string' || !STARTED.test(started)) return false;
  if (typeof maker !== 'string') return false;
  if (typeof sha !== 'string' || !/^[0-9a-f]{64}$/.test(sha)) return false;
  if (!(usd === null || (typeof usd === 'number' && Number.isFinite(usd) && usd >= 0))) return false;
  if (!VERDICTS.has(verdict)) return false;
  if (!Array.isArray(gates)) return false;
  return gates.every(gate => gate !== null && typeof gate === 'object' && !Array.isArray(gate)
    && typeof gate.name === 'string' && int(gate.total) && gate.total >= 0
    && (gate.passed === null || (int(gate.passed) && gate.passed >= 0 && gate.passed <= gate.total))
    && typeof gate.ms === 'number' && Number.isFinite(gate.ms) && gate.ms >= 0);
}

export function observe(files) {
  const sorted = [...files].sort((a, b) => code(a.name, b.name));
  const candidates = new Map(sorted.filter(file => !file.name.endsWith('.json')).map(file => [file.name, file.text]));
  const errors = [], seen = new Set(), rows = [];
  for (const file of sorted.filter(file => file.name.endsWith('.json'))) {
    let report;
    try { report = JSON.parse(file.text); } catch { errors.push(file.name); continue; }
    if (!valid(report) || seen.has(report.id)) { errors.push(file.name); continue; }
    seen.add(report.id);
    rows.push(report);
  }
  rows.sort((a, b) => code(a.started, b.started) || code(a.id, b.id));
  const runs = rows.map(report => {
    const candidate = candidates.get(`${report.id}.mjs`);
    const sha = candidate === undefined ? 'missing' : sha256(candidate) === report.sha256 ? 'verified' : 'unverified';
    const known = report.gates.every(gate => gate.passed !== null);
    const passed = report.gates.reduce((sum, gate) => sum + (gate.passed ?? 0), 0);
    const total = report.gates.reduce((sum, gate) => sum + gate.total, 0);
    const ms = report.gates.reduce((sum, gate) => sum + gate.ms, 0);
    return {
      id: report.id, verdict: report.verdict, sha,
      cells: {
        id: report.id,
        started: `${report.started.slice(0, 19).replace('T', ' ')} UTC`,
        maker: report.maker,
        verdict: report.verdict,
        sha: report.sha256.slice(0, 12),
        usd: report.usd === null ? 'н/д' : `$${report.usd.toFixed(4)}`,
        gates: `${known ? passed : '?'}/${total}`,
        duration: `${(ms / 1000).toFixed(2)} с`
      },
      gates: report.gates.map(gate => ({ name: gate.name, text: `${gate.passed ?? '?'}/${gate.total}` })),
      _usd: report.usd, _sha256: report.sha256
    };
  });
  const count = predicate => String(runs.filter(predicate).length);
  const accepted = new Set(runs.filter(run => run.verdict === 'ACCEPTED' && run.sha === 'verified').map(run => run._sha256)).size;
  const summary = {
    runs: String(runs.length), accepted: String(accepted),
    rejected: count(run => run.verdict === 'REJECTED'), not_earned: count(run => run.verdict === 'NOT_EARNED'),
    unverified: count(run => run.sha === 'unverified'), missing: count(run => run.sha === 'missing'),
    'usd-unknown': count(run => run._usd === null),
    usd: `$${runs.reduce((sum, run) => sum + (run._usd ?? 0), 0).toFixed(4)}`
  };
  return {
    runs: runs.map(({ _usd, _sha256, ...run }) => run), summary, errors,
    tabs: { active: 'runs', hidden: ['errors', 'summary'] }
  };
}
