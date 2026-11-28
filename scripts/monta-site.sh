#!/usr/bin/env bash
# Monta a pasta do site publicado só com os arquivos listados aqui (CI-01).
# Uso: bash scripts/monta-site.sh [destino]   (padrão: staging)
# Arquivo novo que deve ir para o ar precisa entrar nesta lista; o resto
# (testes, rascunhos, .md, .pptx, .docx, experimentos/) fica de fora.
set -euo pipefail

raiz="$(cd "$(dirname "$0")/.." && pwd)"
destino="${1:-staging}"
case "$destino" in
    ''|/|.|..|*'/..'*|*'../'*) echo "Destino inválido: '$destino'" >&2; exit 1 ;;
esac
cd "$raiz"
destino_absoluto="$(mkdir -p "$destino" && cd "$destino" && pwd)"
if [ "$destino_absoluto" = "$raiz" ]; then echo "O destino não pode ser a raiz do repositório" >&2; exit 1; fi
find "$destino_absoluto" -mindepth 1 -delete

copia() {
    for arquivo in "$@"; do
        [ -f "$arquivo" ] || { echo "Arquivo da lista não existe: $arquivo" >&2; exit 1; }
        mkdir -p "$destino_absoluto/$(dirname "$arquivo")"
        cp "$arquivo" "$destino_absoluto/$arquivo"
    done
}

# Página inicial
copia index.html favicon.svg
copia src/style.css src/Lexend/Lexend-VariableFont_wght.subset.woff2 src/Lexend/OFL.txt
# Interpretador e manual
copia ifscee/index.html ifscee/manual.html ifscee/style.css ifscee/favicon.svg
copia ifscee/tema.js ifscee/preprocessor.js ifscee/lexer.js ifscee/parser.js ifscee/interpreter.js
copia ifscee/ui-controller.js ifscee/storage.js ifscee/chrome.js
copia ifscee/manual-img/*.webp
# Documentação (só PDF e SVG; os originais .pptx e .docx ficam no repositório)
copia documentation/index.html documentation/*.pdf documentation/*.svg
# Endereço antigo do manual, que redireciona
copia manual/manual.html

# Versão publicada, conferida pelo teste de fumaça depois do deploy (CI-03)
versao="${GITHUB_SHA:-$(git rev-parse HEAD 2>/dev/null || echo local)}"
printf '%s\n' "$versao" > "$destino_absoluto/versao.txt"

echo "Site montado em $destino ($(find "$destino_absoluto" -type f | wc -l) arquivos):"
(cd "$destino_absoluto" && find . -type f | sort)
