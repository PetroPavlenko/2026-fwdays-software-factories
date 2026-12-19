#!/bin/sh
# Скрипт для ЛЮДИНИ: Claude git не виконує (ADR-0001, рішення 10). Запускайте з кореня репозиторію.
#   sh control/publish-branches.sh holdout <ID>   гілка `holdout`: .holdout-staging/<ID>/* -> коміт, SHA в tasks/<ID>/holdout.ref
#   sh control/publish-branches.sh coder <ID>     гілка `coder`: allowlist-файли з tasks/<ID>/ -> коміт
#   sh control/publish-branches.sh verify <ID>    перевіряє, що клон `coder` не містить об'єктів холдауту
# Гілки створюються через plumbing без checkout: робоче дерево й поточна гілка не змінюються. Це orphan-гілки.
set -eu

mode=${1:?"sh control/publish-branches.sh holdout|coder|verify <ID>"}
ID=${2:?"потрібен ID задачі, наприклад console-01"}
task="tasks/$ID"
ALLOW="task.md index.html public.json public.test.mjs observe-lib.mjs"

[ -f "$task/task.md" ] || { echo "немає $task/task.md"; exit 1; }
git rev-parse --git-dir >/dev/null

# Нове дерево гілки: існуючі записи, крім теки $1, плюс запис, що надходить зі stdin. Друкує SHA кореневого дерева.
merge_tree() {
  branch=$1; skip=$2
  { if git rev-parse -q --verify "refs/heads/$branch" >/dev/null; then
      git ls-tree "refs/heads/$branch" | grep -v "	$skip\$" || true
    fi
    cat
  } | git mktree
}

commit_on() { # $1 гілка, $2 SHA дерева, $3 повідомлення
  if git rev-parse -q --verify "refs/heads/$1" >/dev/null; then parent="-p $(git rev-parse "refs/heads/$1")"; else parent=""; fi
  # shellcheck disable=SC2086
  commit=$(git commit-tree "$2" $parent -m "$3")
  git update-ref "refs/heads/$1" "$commit"
  echo "$commit"
}

case "$mode" in
  holdout)
    stage=".holdout-staging/$ID"
    [ -f "$stage/holdout.json" ] && [ -f "$stage/task.sha256" ] || { echo "немає $stage/holdout.json або task.sha256: запустіть node control/build-cases.mjs"; exit 1; }
    want=$(shasum -a 256 "$task/task.md" | cut -d' ' -f1)
    [ "$want" = "$(tr -d '\n' < "$stage/task.sha256")" ] || { echo "task.md змінився після генерації кейсів: перегенеруйте кейси"; exit 1; }
    b1=$(git hash-object -w "$stage/holdout.json"); b2=$(git hash-object -w "$stage/task.sha256")
    sub=$(printf '100644 blob %s\tholdout.json\n100644 blob %s\ttask.sha256\n' "$b1" "$b2" | git mktree)
    root=$(printf '040000 tree %s\t%s\n' "$sub" "$ID" | merge_tree holdout "$ID")
    commit=$(commit_on holdout "$root" "holdout $ID: task.sha256 $want")
    printf '%s\n' "$commit" > "$task/holdout.ref"
    git cat-file blob "$commit:$ID/holdout.json" | cmp -s - "$stage/holdout.json" || { echo "ПОМИЛКА: вміст коміту не збігається з файлом"; exit 1; }
    echo "holdout: $commit"
    echo "записано $task/holdout.ref. Закомітьте цей файл у main ДО першого запуску агента."
    echo "Опублікуйте гілку: git push origin holdout. Посилання на коміт для PR: <url форку>/commit/$commit"
    ;;
  coder)
    missing=""
    for name in $ALLOW; do [ -f "$task/$name" ] || missing="$missing $name"; done
    [ -z "$missing" ] || { echo "у $task бракує:$missing"; exit 1; }
    root=$(for name in $ALLOW; do printf '100644 blob %s\t%s\n' "$(git hash-object -w "$task/$name")" "$name"; done | git mktree)
    commit=$(commit_on coder "$root" "coder $ID: allowlist виконавця")
    echo "coder: $commit"
    echo "Клон для виконавця: git clone --no-local --single-branch --branch coder \"\$(pwd)\" <тека>"
    ;;
  verify)
    ref="$task/holdout.ref"
    [ -f "$ref" ] || { echo "немає $ref: спершу sh control/publish-branches.sh holdout $ID"; exit 1; }
    git rev-parse -q --verify refs/heads/coder >/dev/null || { echo "немає гілки coder"; exit 1; }
    tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
    repo=$(pwd)
    objects=$(git rev-list --objects holdout | cut -d' ' -f1)
    # справжній клон без об'єктів холдауту
    git clone -q --no-local --single-branch --branch coder "$repo" "$tmp/coder"
    found=0
    for oid in $objects; do git -C "$tmp/coder" cat-file -e "$oid" 2>/dev/null && found=$((found+1)); done
    echo "об'єктів холдауту в клоні --no-local: $found (має бути 0)"
    files=$(git -C "$tmp/coder" ls-files | sort | tr '\n' ' ')
    expected=$(for n in $ALLOW; do echo "$n"; done | sort | tr '\n' ' ')
    echo "файли в клоні: $files"
    [ "$files" = "$expected" ] || { echo "ПОМИЛКА: файли клона відрізняються від allowlist ($expected)"; exit 1; }
    # контроль: без --no-local об'єкти мали б опинитися в клоні, тож перевірка здатна спрацювати
    git clone -q --local --single-branch --branch coder "$repo" "$tmp/leaky"
    leaky=0
    for oid in $objects; do git -C "$tmp/leaky" cat-file -e "$oid" 2>/dev/null && leaky=$((leaky+1)); done
    echo "контроль: у клоні --local об'єктів холдауту $leaky (очікується більше 0, інакше перевірка нічого не доводить)"
    [ "$found" -eq 0 ] || { echo "ПОМИЛКА: холдаут потрапив у клон coder"; exit 1; }
    [ "$leaky" -gt 0 ] || echo "УВАГА: контрольний клон теж не містить об'єктів, перевірка не доводить нічого"
    echo "OK"
    ;;
  *) echo "режим: holdout|coder|verify"; exit 1 ;;
esac
