// PreToolUse-хук Claude Code: Claude не виконує жодних команд git і gh (GitHub CLI).
// Усі операції з git і GitHub робить людина у власному терміналі. Хук лише відхиляє виклики в Bash.
// Це шар, а не межа безпеки: обфускована команда чи скрипт, що сам викликає git, його обійдуть.
// Механічна межа для виконавця лишається однією: контейнер coder, у якому немає репозиторію (ADR-0001).
import { readFileSync } from 'node:fs';

const input = JSON.parse(readFileSync(0, 'utf8'));
if (input.tool_name !== 'Bash') process.exit(0);

const command = String(input.tool_input?.command ?? '');
// git або gh як слово команди: на початку, після ; & | ( ) ` лапок, $(, \, =, з env-префіксом чи абсолютним шляхом
const CALL = /(^|[\s;&|()`'"{}=<>\\])(?:[^\s;&|()`'"\\]*\/)?(git|gh)(?=$|[\s;&|()`'"\\])/;
const match = command.match(CALL);
if (match) {
  console.error(`ЗАБОРОНЕНО хуком block-git: Claude не виконує команди «${match[2]}». Виконайте це самі, наприклад через «! ${match[2]} …» у сеансі.`);
  process.exit(2);
}
process.exit(0);
