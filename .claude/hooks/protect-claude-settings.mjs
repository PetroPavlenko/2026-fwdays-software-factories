// PreToolUse-хук Claude Code для Edit, Write, MultiEdit, NotebookEdit:
// Claude не змінює налаштування Claude Code і скрипти хуків. Відмова негайна, без запитів.
// Налаштування змінює лише людина. Хук не перевіряє Bash: команди git і gh забороняє окремий хук block-git.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const input = JSON.parse(readFileSync(0, 'utf8'));
if (!['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(input.tool_name)) process.exit(0);

const raw = String(input.tool_input?.file_path ?? input.tool_input?.notebook_path ?? '');
if (!raw) process.exit(0);
const path = resolve(input.cwd ?? process.cwd(), raw);
// .claude/settings.json, settings.local.json, будь-який settings*.json і всі файли в .claude/hooks/ (проєктні й користувацькі)
if (/(^|\/)\.claude\/(settings[^/]*|hooks(\/.*)?)$/.test(path)) {
  console.error(`ЗАБОРОНЕНО хуком protect-claude-settings: Claude не змінює налаштування й хуки (${path}). Зробіть це самі.`);
  process.exit(2);
}
process.exit(0);
