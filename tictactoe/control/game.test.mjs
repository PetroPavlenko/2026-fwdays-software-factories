// Незалежне приймання ядра (R1-R5). Кандидат: CANDIDATE=<тека з game.mjs>.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = resolve(process.env.CANDIDATE ?? 'target');
const { newGame, move } = await import(pathToFileURL(resolve(dir, 'game.mjs')).href);
const clone = value => JSON.parse(JSON.stringify(value));

function play(cells) {
  let state = newGame();
  const oks = [];
  for (const cell of cells) {
    const before = clone(state);
    const result = move(state, cell);
    assert.deepEqual(state, before, 'move не мусить мутувати вхідний стан');
    oks.push(result.ok);
    state = result.state;
  }
  return { state, oks };
}

test('R1 нова гра: порожнє поле, першим ходить X', () => {
  assert.deepEqual(newGame(), { board: Array(9).fill(null), turn: 'X', winner: null, draw: false });
});

test('R1 хід у порожню клітинку ставить X і передає хід O', () => {
  const { state, oks } = play([4]);
  assert.deepEqual(oks, [true]);
  assert.equal(state.board[4], 'X');
  assert.equal(state.turn, 'O');
});

test('R1 ходи чергуються X, O, X', () => {
  const { state } = play([0, 1, 2]);
  assert.deepEqual(state.board.slice(0, 3), ['X', 'O', 'X']);
  assert.equal(state.turn, 'O');
});

test('R2 хід у зайняту клітинку відхиляється, поле й черга без змін', () => {
  const first = play([4]).state;
  const before = clone(first);
  const result = move(first, 4);
  assert.equal(result.ok, false);
  assert.deepEqual(result.state, before);
  assert.deepEqual(first, before);
});

test('R2 зайнята клітинка не перезаписується суперником', () => {
  const { state, oks } = play([0, 0]);
  assert.deepEqual(oks, [true, false]);
  assert.equal(state.board[0], 'X');
  assert.equal(state.turn, 'O');
});

test('R2 клітинка поза полем відхиляється', () => {
  for (const cell of [-1, 9, 1.5, NaN, undefined]) {
    const start = newGame();
    const result = move(start, cell);
    assert.equal(result.ok, false, String(cell));
    assert.deepEqual(result.state, start);
  }
});

test('R4 нічия: поле заповнене без переможця', () => {
  const { state, oks } = play([0, 1, 2, 4, 3, 5, 7, 6, 8]);
  assert.ok(oks.every(Boolean));
  assert.equal(state.draw, true);
  assert.equal(state.winner, null);
});

test('R5 після перемоги ходи відхиляються', () => {
  const { state, oks } = play([0, 3, 1, 4, 2, 8]);
  assert.equal(oks.at(-1), false);
  assert.equal(state.winner, 'X');
  assert.equal(state.board[8], null);
});

test('R5 після нічиєї ходи відхиляються', () => {
  const { oks } = play([0, 1, 2, 4, 3, 5, 7, 6, 8, 0]);
  assert.equal(oks.at(-1), false);
});

// R3 і додаткові партії з прихованого файла (у git не потрапляє).
const holdoutPath = resolve(import.meta.dirname, 'holdout.json');
const holdout = existsSync(holdoutPath) ? JSON.parse(readFileSync(holdoutPath, 'utf8')) : [];
test('holdout файл присутній', () => assert.ok(holdout.length > 0, 'control/holdout.json відсутній'));
for (const item of holdout) {
  test(`${item.id} ${item.name}`, () => {
    const { state, oks } = play(item.moves);
    assert.deepEqual(oks, item.oks);
    assert.equal(state.winner, item.winner);
    assert.equal(state.draw, item.draw);
  });
}
