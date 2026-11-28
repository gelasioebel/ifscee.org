# IFSCee — Código C que você pode ver

[![Test and Deploy](https://github.com/gelasioebel/ifscee.org/actions/workflows/static.yml/badge.svg)](https://github.com/gelasioebel/ifscee.org/actions/workflows/static.yml)
[![Licença ISC](https://img.shields.io/badge/licen%C3%A7a-ISC-blue)](LICENSE)

O **IFSCee** é um interpretador visual de C que roda no navegador, feito para quem está
aprendendo a programar. Ele executa o programa uma linha por vez e mostra, a cada passo, a
pilha, as variáveis globais, os blocos do `malloc` e as strings literais, com nome, tipo,
tamanho e endereço de cada variável, além da saída do programa e da árvore sintática.

**Use agora:** <https://gelasioebel.github.io/ifscee.org/ifscee/>

![O IFSCee executando um programa com malloc: o editor com a linha atual em verde, a memória com as variáveis da pilha e o ponteiro para o heap, e a variável n observada](docs/img/ifscee.png)

## O que dá para fazer

- Executar passo a passo (⏵), voltar passos (◀), reproduzir em velocidade ajustável (▶) ou ir
  direto ao fim (⏭), com atalhos de teclado.
- Ver a memória a cada linha: `STACK`, `GLOBAL`, `HEAP` e `RODATA`, structs abertas campo a
  campo, arrays célula a célula e o destino de cada ponteiro.
- Digitar a entrada do `scanf`, do `getchar` e do `fgets` quando o programa pede.
- Receber avisos sobre o que em C dá resultado imprevisível: variável lida antes de receber
  valor, `printf` com formato errado, função sem `return`, vazamento de memória.
- Ver erros de sintaxe com linha, coluna e dica ("Faltou ponto e vírgula..."), com a linha
  marcada no editor.
- Ler e gravar arquivos de texto com `fopen`, `fprintf`, `fscanf` e `fgets`, e binários com
  `fwrite` e `fread`: o programa usa os arquivos do painel Arquivos, e a aba Arquivos do
  Programa mostra o conteúdo a cada passo (os binários, em hexadecimal).
- Salvar programas no navegador, abrir e baixar arquivos `.c` e começar por 28 exemplos.

O [manual de uso](ifscee/manual.html) explica cada parte da interface e traz tutoriais.

## O que o IFSCee suporta

Um subconjunto do C99 voltado às disciplinas introdutórias: os tipos básicos, `struct`,
`union`, `enum`, `typedef`, arrays, ponteiros (inclusive para função), todos os comandos de
controle menos `goto`, o pré-processador com macros e compilação condicional, arquivos de
texto e binários e as funções mais usadas de `stdio.h`, `stdlib.h`, `string.h`, `math.h` e
`ctype.h`. Os inteiros de 64 bits são exatos (até `ULLONG_MAX`), e `nan`, `-nan` e `inf` saem
como no gcc em x86-64. A saída, inclusive os bytes dos arquivos gravados, é conferida contra
o `gcc` nos testes automáticos.

Ficam de fora, por enquanto: vários arquivos-fonte (`#include "meu.h"`), `goto`, funções
variádicas próprias (`stdarg.h`), a compactação de campos de bits e a leitura dos bits de um
valor por outro tipo (membro de `union`, ponteiro de `char`).
A lista completa está no apêndice
[O que o IFSCee suporta](ifscee/manual.html#suporte) do manual.

## Rodar no seu computador

Não há etapa de build: o IFSCee é HTML, CSS e JavaScript puros.

- Abra `ifscee/index.html` direto no navegador; funciona sem internet.
- Ou sirva a pasta do projeto e acesse <http://localhost:8000/ifscee/>:

  ```sh
  python3 -m http.server 8000
  ```

## Desenvolvimento

Requisitos: Node.js 22.22 ou 24.15 em diante (o CI usa o 24) e o `gcc` (os testes comparam a
saída do IFSCee com a do programa compilado).

```sh
npm ci                  # instala vitest, jsdom e ESLint
npm test                # roda todos os testes
npm run lint            # ESLint em ifscee/ e tests/
npm run test:cobertura  # testes com cobertura (relatório em coverage/)
```

A CI roda o lint e os testes com cobertura; abaixo dos limites de `vitest.config.mjs`, ela
falha.

| Testes | O que conferem |
| :- | :- |
| `tests/auditoria.test.js` | Programas da auditoria de 28/11/2026, comparados com o gcc; casos de erro e de aviso |
| `tests/programas.test.js` | 30 programas típicos de aluno, com entrada padrão, comparados com o gcc |
| `tests/interpreter.test.js` | Os programas de `tests/fixtures/c/` |
| `tests/fases.test.js` | Pré-processador, léxico e parser isolados |
| `tests/arquivos.test.js` | Programas com arquivos de texto e binários comparados com o gcc (saída e bytes gravados), erros e voltar passos |
| `tests/numeros.test.js` | Inteiros de 64 bits, NaN com sinal, `%a`, `scanf` e `strtol` de números grandes, comparados com o gcc |
| `tests/interface.test.js` | A página real no jsdom: passos, entrada, memória, arquivos, editor |
| `tests/site.test.js` | O site publicado: arquivos, links, âncoras e Content-Security-Policy |

### Como o código se organiza

O código-fonte passa por quatro etapas, todas em `ifscee/`:

1. `preprocessor.js` trata as diretivas (`#include`, `#define`, `#if`...) mantendo a contagem
   de linhas;
2. `lexer.js` transforma o texto em tokens;
3. `parser.js` monta a árvore sintática (AST);
4. `interpreter.js` executa a AST como um gerador: cada passo de linha, atualização de
   memória, impressão, pedido de entrada e aviso vira um evento.

`ui-controller.js` consome esses eventos e desenha o editor, a memória, as variáveis
observadas e a saída. A memória exibida é reconstruída a partir de um diário de escritas, o
que permite voltar passos sem guardar cópias da memória. `chrome.js` cuida de tema, diálogos,
exemplos e arquivos, e `storage.js` guarda os arquivos e o rascunho no IndexedDB.

| Pasta ou arquivo | Conteúdo |
| :- | :- |
| `index.html`, `src/` | Página inicial |
| `ifscee/` | O interpretador, a interface e o manual (`manual.html`, `manual-img/`) |
| `documentation/` | Relatório, slides e fluxograma do Projeto Integrador (2024) |
| `tests/` | Testes automáticos |
| `scripts/monta-site.sh` | Monta a pasta publicada só com os arquivos listados |
| `docs/historico/` | Textos antigos sobre o projeto, mantidos como registro |
| `experimentos/` | Protótipos que não vão para o site |

## Publicação

O workflow `.github/workflows/static.yml` roda os testes em cada pull request. Num push para
a `main`, `scripts/monta-site.sh` monta o site com a lista do que pode ir ao ar, o GitHub
Pages publica, e um teste de fumaça confere que a versão no ar é a do commit.

O endereço oficial é <https://gelasioebel.github.io/ifscee.org/>, enquanto o servidor de
`ifscee.org` está desligado (até 2027). O job que publica no servidor está comentado no
workflow, com as instruções para religar; quando ele voltar, o plano é usar um único destino
(um CNAME `ifscee.org` no Pages, ou o servidor com redirecionamento do Pages) e atualizar os
`<link rel="canonical">` das páginas.

## Histórico

O IFSCee nasceu no Projeto Integrador I do IFSC, em 2024 (veja a
[documentação](documentation/index.html)). As versões antigas, `ifscee001/` e `ifscee2/`,
saíram da árvore principal e continuam na tag
[`legado-2024`](https://github.com/gelasioebel/ifscee.org/tree/legado-2024). A auditoria de
28/11/2026 e as correções que vieram dela estão nos pull requests do repositório.

## Licença

Licença ISC: pode usar, copiar, modificar e distribuir, mantendo o aviso de copyright. Veja
[LICENSE](LICENSE).

Criado por Gelasio Ebel Junior — [GitHub](https://github.com/gelasioebel) ·
[LinkedIn](https://linkedin.com/in/gelasio-ebel-junior-923867335) ·
[e-mail](mailto:gelasio.e@aluno.ifsc.edu.br).
