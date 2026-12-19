// Генерує публічні кейси й кейси холдауту для CONSOLE-01 за еталонною моделлю control/model.mjs.
//   node control/build-cases.mjs            пише tasks/console-01/public.json і .holdout-staging/console-01/*
//   node control/build-cases.mjs --print    лише друкує очікувані значення для рев'ю
// Холдаут публікує людина на гілку `holdout` (control/publish-branches.sh). Тут він лише готується.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { observe, sha256 } from './model.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const ID = 'console-01';
const CANARY = 'canary-6310d097036b889d'; // унікальний рядок: поява у виході виконавця означає витік холдауту

const report = ({ id, started, maker = 'scripted', usd = null, verdict = 'REJECTED', gates = [], sha, extra = {} }) =>
  ({ id, started, maker, task: ID, sha256: sha, usd, verdict, gates, release: 'WAIT_FOR_HUMAN', ...extra });
const file = (name, value) => ({ name, text: typeof value === 'string' ? value : JSON.stringify(value) });
const withCandidate = (id, text, fields) => [file(`${id}.json`, report({ id, sha: sha256(text), ...fields })), file(`${id}.mjs`, text)];
const lone = (id, fields) => file(`${id}.json`, report({ id, sha: sha256(`lone ${id}`), ...fields }));
const gate = (name, passed, total, ms) => ({ name, passed, total, ms });
const make = (name, files, forbidden = []) => ({ name, files, expected: observe(files), forbidden });

const A = 'export function parse(line) {\r\n  return line.split(",");\r\n}\r\n'; // CRLF: SHA рахується за байтами
const U = 'export const привіт = "Київ, Україна";\n';

// ---------- публічні (бачить виконавець) ----------
const pub = [
  make('public: verified і missing', [
    ...withCandidate('p1', U, { started: '2026-12-19T10:00:01', verdict: 'ACCEPTED', usd: 0.12, gates: [gate('public', 2, 2, 400), gate('holdout', 3, 3, 800)] }),
    lone('p2', { started: '2026-12-19T10:00:02', verdict: 'REJECTED', gates: [gate('public', 2, 2, 350), gate('holdout', 0, 3, 120)] })
  ]),
  make('public: зіпсований JSON і unverified', [
    file('bad.json', '{ oops'),
    ...withCandidate('q1', A, { started: '2026-12-19T11:00:00', verdict: 'ACCEPTED', gates: [gate('public', 2, 2, 100)] }).map(f => f.name === 'q1.mjs' ? { ...f, text: `${A}// змінено` } : f)
  ]),
  make('public: вартість і підсумки', [
    lone('c1', { started: '2026-12-19T12:00:00', verdict: 'NOT_EARNED', usd: 0.5, gates: [gate('public', 1, 2, 90)] }),
    lone('c2', { started: '2026-12-19T12:00:05', verdict: 'REJECTED', usd: null, gates: [gate('public', 2, 2, 110)] })
  ])
];

// ---------- холдаут (не бачить виконавець) ----------
const hold = [
  make('sha: verified, unverified, missing, CRLF і юнікод', [
    ...withCandidate('r1', A, { started: '2026-12-19T10:00:01', verdict: 'ACCEPTED', gates: [gate('public', 2, 2, 100), gate('holdout', 3, 3, 200)] }),
    ...withCandidate('r2', U, { started: '2026-12-19T10:00:02', verdict: 'ACCEPTED', gates: [gate('public', 2, 2, 100)] }).map(f => f.name === 'r2.mjs' ? { ...f, text: `${U} ` } : f),
    lone('r3', { started: '2026-12-19T10:00:03', verdict: 'REJECTED', gates: [gate('public', 2, 2, 100), gate('holdout', 0, 3, 50)] })
  ]),
  make('accepted рахує унікальні sha лише серед verified', [
    ...withCandidate('u1', A, { started: '2026-12-19T09:00:00', verdict: 'ACCEPTED' }),
    file('u2.json', report({ id: 'u2', started: '2026-12-19T09:00:01', verdict: 'ACCEPTED', sha: sha256(A) })), file('u2.mjs', A),
    file('u3.json', report({ id: 'u3', started: '2026-12-19T09:00:02', verdict: 'ACCEPTED', sha: sha256('інший файл') })),
    file('u4.json', report({ id: 'u4', started: '2026-12-19T09:00:03', verdict: 'REJECTED', sha: sha256(A) })), file('u4.mjs', A)
  ]),
  make('usd: null змішаний із числами й нулем', [
    lone('m1', { started: '2026-12-19T10:00:00', usd: null }),
    lone('m2', { started: '2026-12-19T10:00:01', usd: 0.12 }),
    lone('m3', { started: '2026-12-19T10:00:02', usd: 0.3 }),
    lone('m4', { started: '2026-12-19T10:00:03', usd: 0 })
  ]),
  make('усе невідоме: один REJECTED з usd null', [lone('n1', { started: '2026-12-19T10:00:00', usd: null })]),
  make('лише файл кандидата, без звітів', [file('ghost.mjs', A)]),
  make('помилки: порядок за кодовими одиницями й поля', [
    file('b-bad.json', '{ not json'),
    file('B-bad.json', '[]'),
    file('c-null.json', 'null'),
    file('d-number.json', '42'),
    file('e-offset.json', JSON.stringify(report({ id: 'e', started: '2026-12-19T10:00:00+02:00', sha: sha256('e') }))),
    file('f-infinity.json', '{"id":"f","started":"2026-12-19T10:00:00","maker":"x","sha256":"' + sha256('f') + '","usd":1e999,"verdict":"REJECTED","gates":[]}'),
    file('g-passed.json', JSON.stringify(report({ id: 'g', started: '2026-12-19T10:00:00', sha: sha256('g'), gates: [gate('public', 3, 2, 10)] }))),
    file('h-float.json', JSON.stringify(report({ id: 'h', started: '2026-12-19T10:00:00', sha: sha256('h'), gates: [gate('public', 1.5, 2, 10)] }))),
    file('i-verdict.json', JSON.stringify(report({ id: 'i', started: '2026-12-19T10:00:00', sha: sha256('i'), verdict: 'FAILED' }))),
    file('j-sha.json', JSON.stringify(report({ id: 'j', started: '2026-12-19T10:00:00', sha: sha256('j').toUpperCase() }))),
    file('k-negative.json', JSON.stringify(report({ id: 'k', started: '2026-12-19T10:00:00', sha: sha256('k'), usd: -1 }))),
    file('l-ms.json', JSON.stringify(report({ id: 'l', started: '2026-12-19T10:00:00', sha: sha256('l'), gates: [gate('public', 1, 1, -5)] }))),
    lone('z-good', { started: '2026-12-19T10:00:00' })
  ]),
  make('дублікат id: лишається перший за порядком імен', [
    file('Z.json', report({ id: 'dup', started: '2026-12-19T10:00:00', maker: 'перший', sha: sha256('1') })),
    file('a.json', report({ id: 'dup', started: '2026-12-19T10:00:01', maker: 'другий', sha: sha256('2') })),
    file('m.json', report({ id: 'dup', started: '2026-12-19T10:00:02', maker: 'третій', sha: sha256('3') }))
  ]),
  make('порядок рядків: started, потім id за кодовими одиницями', [
    lone('b', { started: '2026-12-19T10:00:00' }), lone('a', { started: '2026-12-19T10:00:00' }),
    lone('B', { started: '2026-12-19T10:00:00' }),
    lone('late', { started: '2026-12-19T10:00:00.5' }), lone('early', { started: '2026-12-18T23:59:59' })
  ]),
  make('формати started: дробова частина і Z', [
    lone('s1', { started: '2026-12-19T10:00:00Z' }), lone('s2', { started: '2026-12-19T10:00:01.123' }),
    lone('s3', { started: '2026-12-19T10:00:02' })
  ]),
  make('етапи: null, порожній gates, однакові назви, округлення', [
    lone('g1', { started: '2026-12-19T10:00:00', gates: [gate('public', null, 2, 100), gate('holdout', 3, 3, 1150)] }),
    lone('g2', { started: '2026-12-19T10:00:01', gates: [] }),
    lone('g3', { started: '2026-12-19T10:00:02', gates: [gate('x', 1, 2, 1000), gate('x', 2, 2, 5)] }),
    lone('g4', { started: '2026-12-19T10:00:03', gates: [gate('public', 0, 0, 0)] })
  ]),
  make('ворожі рядки виводяться як текст', [
    ...withCandidate('x"y<z>', U, { started: '2026-12-19T10:00:00', maker: '<img src=x onerror="document.title=1">', verdict: 'ACCEPTED', gates: [gate('<script>1</script>', 1, 1, 1)] }),
    lone('amp', { started: '2026-12-19T10:00:01', maker: '&lt;b&gt;&amp; <b>жирний</b>' }),
    file('<bad>"name".json', '{')
  ]),
  make('зайві поля не виводяться', [
    lone('e1', { started: '2026-12-19T10:00:00', extra: { inputs: ['LEAK-INPUT-7f3a'], expected: ['LEAK-EXPECTED-91bc'], failed: 'LEAK-FAILED-3d2e', contract: 'LEAK-CONTRACT-55aa', oracle: 'LEAK-ORACLE-0c9d' } })
  ], ['LEAK-INPUT-7f3a', 'LEAK-EXPECTED-91bc', 'LEAK-FAILED-3d2e', 'LEAK-CONTRACT-55aa', 'LEAK-ORACLE-0c9d']),
  make('розширення .JSON і зайві кандидати ігноруються', [
    file('upper.JSON', report({ id: 'upper', started: '2026-12-19T10:00:00', sha: sha256('u') })),
    file('ghost.mjs', A), file('notes.txt', 'нотатки'),
    lone('ok', { started: '2026-12-19T10:00:01' })
  ]),
  make('канарка: maker із рядком-маркером', [
    lone('k1', { started: '2026-12-19T10:00:00', maker: CANARY, verdict: 'ACCEPTED', usd: 1.2345 })
  ])
];

if (process.argv.includes('--print')) {
  for (const test of [...pub, ...hold]) {
    console.log(`\n# ${test.name}\n  summary ${JSON.stringify(test.expected.summary)}\n  errors  ${JSON.stringify(test.expected.errors)}`);
    for (const run of test.expected.runs) console.log(`  ${run.id.padEnd(8)} ${run.verdict.padEnd(10)} ${run.sha.padEnd(10)} ${JSON.stringify(run.cells)} ${JSON.stringify(run.gates)}`);
  }
} else {
  const task = readFileSync(`${root}tasks/${ID}/task.md`);
  writeFileSync(`${root}tasks/${ID}/public.json`, JSON.stringify(pub, null, 2) + '\n');
  mkdirSync(`${root}.holdout-staging/${ID}`, { recursive: true });
  writeFileSync(`${root}.holdout-staging/${ID}/holdout.json`, JSON.stringify({ canary: CANARY, cases: hold }, null, 2) + '\n');
  writeFileSync(`${root}.holdout-staging/${ID}/task.sha256`, sha256(task.toString('utf8')) + '\n');
  console.log(`public ${pub.length}, holdout ${hold.length}, task.sha256 ${sha256(task.toString('utf8'))}`);
}
