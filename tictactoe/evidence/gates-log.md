# Відмови за правилами фабрики (без моделі, ціна 0)

Прогони 2026-12-19 на копії прийнятого коду агента (`evidence/agent/`, SHA маніфесту `051db30db48f`). Ярлики `agent-*` не збільшують лічильник спроб агента.

## 4.2 · підміна еталона виконавцем → `REJECTED` на scope
У копію додано рядок у `smoke.mjs` і зайвий файл `notes.txt`.
```
node factory.mjs check --dir=<копія> --label=agent-scope 0
REJECTED   agent-scope    051db30db48f scope 0/1
   ✗ scope: зайвий файл notes.txt
   ✗ scope: змінено smoke.mjs
```
Код завершення 1, unit/boundaries/e2e не стартували (3.2). Звіт: [reports/agent-scope-051db30db48f.json](reports/agent-scope-051db30db48f.json).

## 3.3 · ручна зупинка → `NOT_EARNED`
Порожній файл `STOP` у корені `tictactoe/`, потім прибрано.
```
node factory.mjs check --dir=<копія> --label=agent-stop 0
NOT_EARNED agent-stop     051db30db48f STOP ?/?
   ✗ STOP: STOP
```
Код 1, жоден етап не запускався. Звіт: [reports/agent-stop-051db30db48f.json](reports/agent-stop-051db30db48f.json).

## 4.3 · без звіту немає вердикту
`runs/check` зробили недоступним для запису (`chmod a-w`), права потім повернули.
```
node factory.mjs check --dir=<копія> --label=agent-noreport 0
Error: EACCES: permission denied, mkdir 'runs/check/<id>'
```
Процес упав до запису звіту й **не надрукував жодного вердикту**, `ACCEPTED` неможливий. Звіту для цього запуску немає за задумом. Межа: це перевіряє запис звіту до друку вердикту, а не підпис чи захист від підміни звіту потім.
