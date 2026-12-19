// Запускач приймання TTT-01.
//   node factory.mjs demo
//   node factory.mjs check [--dir=target] [--label=agent] [USD]
//   node factory.mjs workspace <порожня-тека-поза-репозиторієм>
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, cpSync, rmSync, mkdtempSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = import.meta.dirname;
process.chdir(root);
const sha = data => createHash('sha256').update(data).digest('hex');
const fileSha = path => sha(readFileSync(path));
const OWN = ['app.js', 'game.mjs', 'index.html'];
const FIXED = ['task.md', 'smoke.mjs'];
const MAX_ATTEMPTS = 2;

const args = process.argv.slice(2);
const mode = args.shift();
const flags = Object.fromEntries(args.filter(a => a.startsWith('--')).map(a => a.slice(2).split('=')));
const positional = args.filter(a => !a.startsWith('--'));
if (!['demo', 'check', 'workspace'].includes(mode) || (mode !== 'workspace' && positional[0] !== undefined && !/^\d+(\.\d+)?$/.test(positional[0]))) {
  console.error('node factory.mjs demo | check [--dir=target] [--label=agent] [USD] | workspace <тека>');
  process.exit(2);
}

// 1.1 погодження прив'язане до хешів вимоги
const approval = JSON.parse(readFileSync('approval.json', 'utf8'));
for (const [file, expected] of Object.entries(approval.sha256)) {
  if (fileSha(file) !== expected) {
    console.error(`ВІДМОВА: ${file} змінено після погодження (${approval.date}). Потрібне нове погодження.`);
    process.exit(2);
  }
}

function treeHash(dir) {
  const rows = [];
  const walk = path => {
    for (const name of readdirSync(path).sort()) {
      const full = resolve(path, name);
      if (statSync(full).isDirectory()) walk(full);
      else rows.push(`${relative(dir, full)}\0${fileSha(full)}\n`);
    }
  };
  walk(dir);
  return sha(rows.join(''));
}
const manifest = dir => sha(OWN.map(name => `${name}\0${existsSync(resolve(dir, name)) ? fileSha(resolve(dir, name)) : 'missing'}\n`).join(''));
const stopped = () => existsSync('STOP');
const contract = fileSha('target/task.md');

function scope(dir) {
  const problems = [];
  for (const name of readdirSync(dir)) {
    if (name !== 'node_modules' && !OWN.includes(name) && !FIXED.includes(name)) problems.push(`зайвий файл ${name}`);
  }
  for (const name of FIXED) {
    if (existsSync(resolve(dir, name)) && fileSha(resolve(dir, name)) !== fileSha(resolve('target', name))) problems.push(`змінено ${name}`);
  }
  return problems;
}

function stage(name, command, argv, env, timeout, parse) {
  const started = Date.now();
  const run = spawnSync(command, argv, { env: { ...process.env, ...env }, encoding: 'utf8', timeout });
  const ms = Date.now() - started;
  const timedOut = run.error?.code === 'ETIMEDOUT';
  return { name, ms, timedOut, ...parse(run), detail: timedOut ? 'тайм-аут' : undefined };
}

const parseTap = run => {
  const lines = (run.stdout ?? '').split('\n').filter(line => /^(not )?ok \d+ /.test(line));
  const failed = lines.filter(line => line.startsWith('not ok')).map(line => line.replace(/^not ok \d+ - /, ''));
  return { passed: lines.length - failed.length, total: lines.length, failed: failed.slice(0, 10) };
};
const parseExit = run => ({ passed: run.status === 0 ? 1 : 0, total: 1, failed: run.status === 0 ? [] : (run.stderr ?? '').split('\n').filter(Boolean).slice(0, 10) });
const parsePlaywright = () => run => {
  try {
    const stats = JSON.parse(readFileSync('test-results/e2e.json', 'utf8')).stats;
    const total = stats.expected + stats.unexpected + stats.flaky + stats.skipped;
    return { passed: stats.expected, total, failed: stats.unexpected ? [`${stats.unexpected} тест(ів) не пройшло`] : [] };
  } catch {
    return { passed: 0, total: 0, failed: ['звіт Playwright відсутній: ' + (run.stderr ?? '').split('\n').filter(Boolean).slice(0, 3).join(' | ')] };
  }
};

function check(dir, maker, usd) {
  const id = randomUUID();
  const started = new Date().toISOString();
  const env = { CANDIDATE: dir };
  const gates = [];
  let verdict = 'ACCEPTED';
  const attempts = maker === 'agent' && existsSync('runs/check')
    ? readdirSync('runs/check').filter(n => n.endsWith('.json')).map(n => JSON.parse(readFileSync(`runs/check/${n}`))).filter(r => r.maker === 'agent' && r.contract === contract).length
    : 0;

  const steps = [
    () => {
      const problems = scope(dir);
      return { name: 'scope', ms: 0, passed: problems.length ? 0 : 1, total: 1, failed: problems };
    },
    () => stage('unit', process.execPath, ['--test', '--test-reporter=tap', 'control/game.test.mjs'], env, 3000, parseTap),
    () => stage('boundaries', process.execPath, ['control/boundaries.mjs'], env, 3000, parseExit),
    () => {
      rmSync('test-results', { recursive: true, force: true });
      return stage('e2e', process.execPath, ['node_modules/@playwright/test/cli.js', 'test', '-c', 'e2e/playwright.config.mjs'], env, 60000, parsePlaywright());
    },
  ];

  if (attempts >= MAX_ATTEMPTS) {
    verdict = 'NOT_EARNED';
    gates.push({ name: 'attempts', passed: null, total: null, ms: 0, failed: [`ліміт ${MAX_ATTEMPTS} спроби вичерпано`] });
  } else {
    for (const step of steps) {
      if (stopped()) { verdict = 'NOT_EARNED'; gates.push({ name: 'STOP', passed: null, total: null, ms: 0, failed: ['STOP'] }); break; }
      const gate = step();
      gates.push(gate);
      if (gate.total === 0 || gate.passed !== gate.total) { verdict = 'REJECTED'; break; }   // 3.2: дешеві етапи першими
    }
  }
  const report = {
    id, started, maker, task: approval.id, version: approval.version, contract, approval: approval.sha256,
    sha256: manifest(dir), control: treeHash('control'), e2e: treeHash('e2e'),
    usd, attempts: maker === 'agent' ? attempts + 1 : undefined, gates, verdict, release: 'очікує рішення людини',
  };
  const out = `runs/${mode}`;
  mkdirSync(`${out}/${id}`, { recursive: true });
  for (const name of OWN) if (existsSync(resolve(dir, name))) cpSync(resolve(dir, name), `${out}/${id}/${name}`);
  writeFileSync(`${out}/${id}.json`, JSON.stringify(report, null, 2), { flag: 'wx' });   // 4.3: без звіту немає вердикту
  console.log(verdict.padEnd(10), maker.padEnd(14), report.sha256.slice(0, 12), gates.map(g => `${g.name} ${g.passed ?? '?'}/${g.total ?? '?'}`).join(' · '));
  for (const gate of gates) for (const line of gate.failed ?? []) console.log('   ✗', gate.name + ':', line);
  return verdict;
}

if (mode === 'workspace') {
  // Ізольована робоча тека для агента: лише target/ і копія залежностей Playwright для smoke.mjs.
  const dest = resolve(positional[0] ?? '');
  if (!positional[0] || relative(root, dest).startsWith('..') === false) {
    console.error('Вкажіть порожню теку поза репозиторієм: node factory.mjs workspace /tmp/ttt-agent');
    process.exit(2);
  }
  if (existsSync(dest) && readdirSync(dest).length) { console.error('Тека не порожня:', dest); process.exit(2); }
  cpSync('target', dest, { recursive: true });
  for (const pkg of ['@playwright/test', 'playwright', 'playwright-core']) {
    cpSync(`node_modules/${pkg}`, resolve(dest, 'node_modules', pkg), { recursive: true });
  }
  console.log(`Готово: ${dest}\nЗапускайте агента в цій теці. Перевірка: node factory.mjs check --dir=${dest}`);
} else if (mode === 'demo') {
  const work = mkdtempSync(resolve(root, 'runs-demo-'));
  const build = (name, overlay) => {
    const dir = resolve(work, name);
    cpSync('control/ref/fixed', dir, { recursive: true });
    if (overlay) cpSync(`control/ref/${overlay}`, dir, { recursive: true });
    return dir;
  };
  const results = [
    check(build('d1', 'd1'), 'scripted:D1', 0),
    check(build('d2', 'd2'), 'scripted:D2', 0),
    check(build('fixed'), 'scripted:fixed', 0),
  ];
  rmSync(work, { recursive: true, force: true });
  if (results.join() !== 'REJECTED,REJECTED,ACCEPTED') process.exitCode = 1;
} else {
  const dir = resolve(flags.dir ?? 'target');
  const usd = positional[0] === undefined ? null : Number(positional[0]);
  if (check(dir, flags.label ?? 'agent', usd) !== 'ACCEPTED') process.exitCode = 1;
}
