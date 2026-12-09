#!/usr/bin/env bash
# Tira do histórico do git as imagens que já saíram do site (o dono apagou um trabalho, tirou uma foto ou trocou as
# imagens pelo painel): o arquivo some do site no Publicar, mas o git guardava a cópia nos commits antigos, e o
# repositório ia enchendo de imagens que ninguém vê. Roda sozinho no GitHub Actions depois de cada publicação que mexe
# em media/ ou w/ (.github/workflows/limpar-historico.yml) e também à mão, numa cópia inteira do repositório:
#   bash tools/limpar-historico.sh            limpa e envia
#   LIMPAR_SO_MOSTRAR=1 bash tools/limpar-historico.sh    só mostra o que sairia
# O que sai: todo arquivo de media/ e de w/ que aparece no histórico e não está na versão atual de nenhum ramo que é
# reescrito. A versão atual de cada ramo não muda (o script confere, arquivo por arquivo, antes de enviar), e o envio é
# com --force-with-lease: se alguém publicou no meio, nada é enviado (a próxima rodada limpa).
# Por que só depois do último commit que mexe em .github/workflows: a chave do GitHub Actions não pode enviar commits
# que mudam uma automação, e reescrever um commit desses gera uma versão nova dele. Uma imagem que já existia nesse commit
# (ou antes) não tem como sair por aqui: o script avisa, e ela sai com uma limpeza à mão (ver README, "Limpar o histórico").
# Precisa do git-filter-repo (no Ubuntu: apt-get install git-filter-repo).
set -euo pipefail
REMOTE=${LIMPAR_REMOTO:-origin}
DIRS=${LIMPAR_PASTAS:-"media/ w/"}
DRY=${LIMPAR_SO_MOSTRAR:-0}
read -r -a dirs <<< "$DIRS"

git fetch --quiet --prune "$REMOTE" "+refs/heads/*:refs/remotes/$REMOTE/*"
main="refs/remotes/$REMOTE/main"
# o último commit que mexe nas automações: dele para trás, nada é reescrito
last=$(git log -1 --format=%H "$main" -- .github/workflows)
if [ -z "$last" ]; then echo "Sem commit de automação no main: nada a fazer."; exit 0; fi

# os ramos que descendem dele (o main e os de trabalho atualizados); os outros não são reescritos
branches=()
while read -r ref; do
  b=${ref#"refs/remotes/$REMOTE/"}
  [ "$b" = HEAD ] && continue
  if git merge-base --is-ancestor "$last" "$ref"; then branches+=("$b"); fi
done < <(git for-each-ref --format='%(refname)' "refs/remotes/$REMOTE/")

tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
# o que existe hoje (na versão atual de cada um desses ramos) fica
for b in "${branches[@]}"; do git ls-tree -r --name-only "refs/remotes/$REMOTE/$b" -- "${dirs[@]}"; done | sort -u > "$tmp/fica"
# o que aparece no histórico depois do último commit de automação
for b in "${branches[@]}"; do git log --format= --name-only "$last..refs/remotes/$REMOTE/$b" -- "${dirs[@]}"; done | grep -v '^$' | sort -u > "$tmp/historico" || true
comm -23 "$tmp/historico" "$tmp/fica" > "$tmp/sai"
# o que já estava no commit de automação (ou antes) não tem como sair por aqui
git ls-tree -r --name-only "$last" -- "${dirs[@]}" | sort -u > "$tmp/antigo"
comm -12 "$tmp/sai" "$tmp/antigo" > "$tmp/preso"
comm -23 "$tmp/sai" "$tmp/antigo" > "$tmp/limpar"
if [ -s "$tmp/preso" ]; then echo "Aviso: $(wc -l < "$tmp/preso") arquivo(s) apagado(s) vêm de antes do último commit de automação e precisam de uma limpeza à mão:"; sed 's/^/  /' "$tmp/preso"; fi
n=$(wc -l < "$tmp/limpar")
if [ "$n" -eq 0 ]; then echo "Nada para limpar: o histórico só guarda o que está no site."; exit 0; fi
size=$(for b in "${branches[@]}"; do git rev-list --objects "$last..refs/remotes/$REMOTE/$b" -- "${dirs[@]}"; done | awk 'NR == FNR { want[$0] = 1; next } ($2 in want) { print $1 }' "$tmp/limpar" - | sort -u | git cat-file --batch-check='%(objectsize)' | awk '{ s += $1 } END { printf "%.1f", s / 1048576 }')
echo "Saem do histórico $n arquivo(s), uns $size MB, de ${#branches[@]} ramo(s) (${branches[*]}):"
sed 's/^/  /' "$tmp/limpar"
[ "$DRY" = 1 ] && { echo "(só mostrando: nada foi mudado)"; exit 0; }

# os ramos locais, nas versões de agora (para o filter-repo e para conferir depois)
declare -A old
refs=()
for b in "${branches[@]}"; do
  old[$b]=$(git rev-parse "refs/remotes/$REMOTE/$b")
  git update-ref "refs/heads/$b" "${old[$b]}"
  refs+=("$last..refs/heads/$b")
done
git filter-repo --force --partial --quiet --invert-paths --paths-from-file "$tmp/limpar" --refs "${refs[@]}"

# confere: cada ramo continua com exatamente os mesmos arquivos, o commit de automação continua o mesmo, e nenhum dos
# arquivos que saíram sobrou no histórico novo
for b in "${branches[@]}"; do
  if [ "$(git rev-parse "refs/heads/$b^{tree}")" != "$(git rev-parse "${old[$b]}^{tree}")" ]; then echo "ERRO: a versão atual de $b mudaria; nada foi enviado."; exit 1; fi
  git merge-base --is-ancestor "$last" "refs/heads/$b" || { echo "ERRO: o commit de automação de $b mudaria; nada foi enviado."; exit 1; }
  if [ -n "$(git log --format=%h "refs/heads/$b" -- $(cat "$tmp/limpar") | head -1)" ]; then echo "ERRO: sobrou arquivo apagado em $b; nada foi enviado."; exit 1; fi
done

args=()
for b in "${branches[@]}"; do args+=("--force-with-lease=refs/heads/$b:${old[$b]}"); done
specs=()
for b in "${branches[@]}"; do specs+=("refs/heads/$b:refs/heads/$b"); done
if git push --atomic --quiet "${args[@]}" "$REMOTE" "${specs[@]}"; then
  echo "Pronto: o histórico ficou sem esses arquivos (o GitHub libera o espaço na limpeza dele, em alguns dias)."
else
  echo "Não enviado: um ramo mudou enquanto a limpeza rodava (a próxima rodada limpa)."; exit 0
fi
