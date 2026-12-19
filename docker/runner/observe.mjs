// Працює ВСЕРЕДИНІ контейнера runner. stdin: JSON { cases: [{ files: [{ name, text }] }] }.
// stdout: JSON-масив спостережень. Еталонів тут немає: порівнює хост.
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';

const PAGE = 'file:///candidate/index.html';
const { cases } = JSON.parse(readFileSync(0, 'utf8'));

const read = () => {
  const cell = (tr, name) => tr.querySelector(`[data-cell="${name}"]`)?.textContent.trim() ?? null;
  const gates = tr => [...tr.querySelectorAll('[data-gate]')].map(g => `${g.dataset.gate} ${g.textContent.trim()}`);
  return {
    summary: Object.fromEntries([...document.querySelectorAll('[data-summary]')].map(e => [e.dataset.summary, e.textContent.trim()])),
    runs: [...document.querySelectorAll('#runs tr[data-run-id]')].map(tr => ({
      id: tr.dataset.runId, verdict: tr.dataset.verdict, sha: tr.dataset.sha,
      started: cell(tr, 'started'), maker: cell(tr, 'maker'), usd: cell(tr, 'usd'), gates: gates(tr)
    })),
    errors: [...document.querySelectorAll('#errors [data-error]')].map(e => e.dataset.error),
    text: document.body.innerText
  };
};

const browser = await chromium.launch({ args: ['--no-sandbox'] }); // пісочниця тут — сам контейнер
const out = [];
for (const { files } of cases) {
  const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  const external = [];
  page.on('request', request => { if (!request.url().startsWith('file://') && !request.url().startsWith('data:')) external.push(request.url()); });
  let observation;
  try {
    await page.goto(PAGE);
    await page.setInputFiles('#files', files.map(file => ({ name: file.name, mimeType: 'application/octet-stream', buffer: Buffer.from(file.text, 'utf8') })));
    await page.waitForSelector('body[data-ready="1"]', { timeout: 5000 });
    observation = { ...await page.evaluate(read), external };
  } catch (error) {
    observation = { failure: String(error.message).split('\n')[0] };
  }
  await context.close();
  out.push(observation);
}
await browser.close();
process.stdout.write(JSON.stringify(out));
