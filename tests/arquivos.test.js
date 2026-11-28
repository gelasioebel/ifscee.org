import { describe, test, expect } from 'vitest';
import { createRequire } from 'node:module';

// Arquivos (fopen, fprintf, fscanf...): cada programa roda no IFSCee e no gcc, numa pasta
// com os mesmos arquivos de entrada; a saída, a saída de erro e os arquivos que ficam
// no fim têm de ser iguais.
const require = createRequire(import.meta.url);
const { runC } = require('./helpers/run-interpreter.js');
const { rodaGccDetalhado } = require('./helpers/run-gcc.js');
const { IFSCeePreprocessor } = require('../ifscee/preprocessor.js');
const { IFSCeeLexer } = require('../ifscee/lexer.js');
const { IFSCeeParser } = require('../ifscee/parser.js');
const { IFSCeeInterpreter, VisaoMemoria } = require('../ifscee/interpreter.js');

const CASOS = [
    {
        nome: 'grava com fprintf e lê com fscanf',
        codigo: `#include <stdio.h>
int main(void) {
    FILE *f = fopen("notas.txt", "w");
    if (f == NULL) return 1;
    int n = fprintf(f, "Ana %.1f\\nBruno %.2f\\nCarla %d\\n", 8.5, 7.25, 9);
    fclose(f);
    printf("fprintf devolveu %d\\n", n);
    f = fopen("notas.txt", "r");
    char nome[20];
    float nota;
    while (fscanf(f, "%19s %f", nome, &nota) == 2) printf("[%s] %.2f\\n", nome, nota);
    fclose(f);
    return 0;
}`,
    },
    {
        nome: 'lê um arquivo que já existia (do painel) até o EOF',
        arquivos: { 'numeros.txt': '3 4\n5\n  10\n' },
        codigo: `#include <stdio.h>
int main(void) {
    FILE *f = fopen("numeros.txt", "r");
    if (f == NULL) { printf("sem arquivo\\n"); return 1; }
    int x, soma = 0, lidos = 0, r;
    while ((r = fscanf(f, "%d", &x)) == 1) { soma += x; lidos++; }
    printf("%d números, soma %d, último fscanf %d, feof %d\\n", lidos, soma, r, feof(f) != 0);
    fclose(f);
    return 0;
}`,
    },
    {
        nome: 'modo "a" acrescenta no fim',
        arquivos: { 'log.txt': 'linha 1\n' },
        codigo: `#include <stdio.h>
int main(void) {
    FILE *f = fopen("log.txt", "a");
    printf("ftell no começo: %ld\\n", ftell(f));
    fputs("linha 2\\n", f);
    fprintf(f, "linha %d\\n", 3);
    printf("ftell no fim: %ld\\n", ftell(f));
    fclose(f);
    return 0;
}`,
    },
    {
        nome: 'fgets linha a linha, inclusive a última sem \\n',
        arquivos: { 'texto.txt': 'primeira linha\nsegunda\n\nquarta sem fim' },
        codigo: `#include <stdio.h>
#include <string.h>
int main(void) {
    FILE *f = fopen("texto.txt", "r");
    char linha[8];
    int n = 0;
    while (fgets(linha, sizeof linha, f) != NULL) {
        n++;
        printf("%d (%zu): [%s]\\n", n, strlen(linha), linha);
    }
    fclose(f);
    return 0;
}`,
    },
    {
        nome: 'fgetc conta caracteres e linhas',
        arquivos: { 'poema.txt': 'Batatinha quando nasce\nespalha rama pelo chão\n' },
        codigo: `#include <stdio.h>
int main(void) {
    FILE *f = fopen("poema.txt", "r");
    int c, caracteres = 0, linhas = 0, vogais = 0;
    while ((c = fgetc(f)) != EOF) {
        caracteres++;
        if (c == '\\n') linhas++;
        if (c == 'a' || c == 'e' || c == 'i' || c == 'o' || c == 'u') vogais++;
    }
    printf("%d bytes, %d linhas, %d vogais, feof=%d\\n", caracteres, linhas, vogais, feof(f) != 0);
    fclose(f);
    return 0;
}`,
    },
    {
        nome: 'while (!feof(f)) repete o último valor, como no C',
        arquivos: { 'valores.txt': '1\n2\n3\n' },
        codigo: `#include <stdio.h>
int main(void) {
    FILE *f = fopen("valores.txt", "r");
    int x = 0;
    while (!feof(f)) {
        fscanf(f, "%d", &x);
        printf("leu %d\\n", x);
    }
    fclose(f);
    return 0;
}`,
    },
    {
        nome: 'fseek, ftell e rewind',
        arquivos: { 'abc.txt': 'abcdefghij' },
        codigo: `#include <stdio.h>
int main(void) {
    FILE *f = fopen("abc.txt", "r");
    fseek(f, 0, SEEK_END);
    long tamanho = ftell(f);
    fseek(f, -3, SEEK_CUR);
    int c = fgetc(f);
    rewind(f);
    int primeiro = fgetc(f);
    fseek(f, 4, SEEK_SET);
    printf("%ld %c %c %c %d\\n", tamanho, c, primeiro, fgetc(f), fseek(f, -100, SEEK_SET));
    fclose(f);
    return 0;
}`,
    },
    {
        nome: '"r+" sobrescreve no meio e "w+" lê o que gravou',
        arquivos: { 'palavra.txt': 'gato\n' },
        codigo: `#include <stdio.h>
int main(void) {
    FILE *f = fopen("palavra.txt", "r+");
    fseek(f, 1, SEEK_SET);
    fputc('i', f);
    fclose(f);
    FILE *g = fopen("novo.txt", "w+");
    fprintf(g, "%d %d\\n", 40, 2);
    rewind(g);
    int a, b;
    fscanf(g, "%d %d", &a, &b);
    printf("%d\\n", a + b);
    fclose(g);
    return 0;
}`,
    },
    {
        nome: '"a+" lê do começo e grava no fim',
        arquivos: { 'lista.txt': 'um\n' },
        codigo: `#include <stdio.h>
int main(void) {
    FILE *f = fopen("lista.txt", "a+");
    char s[10];
    fscanf(f, "%9s", s);
    fputs("dois\\n", f);
    printf("leu %s\\n", s);
    fclose(f);
    return 0;
}`,
    },
    {
        nome: 'fopen de arquivo inexistente devolve NULL e perror explica',
        codigo: `#include <stdio.h>
int main(void) {
    FILE *f = fopen("nao-existe.txt", "r");
    if (f == NULL) {
        perror("fopen");
        printf("não abriu\\n");
        return 1;
    }
    return 0;
}`,
    },
    {
        nome: 'rename e remove',
        arquivos: { 'velho.txt': 'conteúdo\n', 'lixo.txt': 'apagar\n' },
        codigo: `#include <stdio.h>
int main(void) {
    printf("%d ", rename("velho.txt", "novo.txt"));
    printf("%d ", remove("lixo.txt"));
    printf("%d ", remove("lixo.txt"));
    printf("%d\\n", fopen("velho.txt", "r") == NULL);
    return 0;
}`,
    },
    {
        nome: 'ungetc devolve o caractere para o fscanf',
        arquivos: { 'n.txt': '42 abc' },
        codigo: `#include <stdio.h>
#include <ctype.h>
int main(void) {
    FILE *f = fopen("n.txt", "r");
    int c = fgetc(f);
    if (isdigit(c)) ungetc(c, f);
    int n;
    char s[5];
    fscanf(f, "%d %4s", &n, s);
    printf("%d %s\\n", n * 2, s);
    fclose(f);
    return 0;
}`,
    },
    {
        nome: 'gravar num arquivo aberto com "r" devolve EOF e liga ferror',
        arquivos: { 'so-leitura.txt': 'abc' },
        codigo: `#include <stdio.h>
int main(void) {
    FILE *f = fopen("so-leitura.txt", "r");
    int r = fputc('x', f);
    printf("%d %d\\n", r, ferror(f) != 0);
    clearerr(f);
    printf("%d\\n", ferror(f) != 0);
    fclose(f);
    return 0;
}`,
    },
    {
        nome: 'texto com acentos em UTF-8',
        codigo: `#include <stdio.h>
#include <string.h>
int main(void) {
    FILE *f = fopen("acentos.txt", "w");
    fprintf(f, "ação e coração\\n");
    fclose(f);
    f = fopen("acentos.txt", "r");
    char linha[40];
    fgets(linha, sizeof linha, f);
    fclose(f);
    printf("%zu %s", strlen(linha), linha);
    return 0;
}`,
    },
    {
        nome: 'fprintf em stdout e stderr junto com arquivo',
        codigo: `#include <stdio.h>
int main(void) {
    FILE *f = fopen("saida.txt", "w");
    fprintf(stdout, "na tela\\n");
    fprintf(stderr, "no erro\\n");
    fputs("no arquivo\\n", f);
    fputc('!', f);
    fclose(f);
    return 0;
}`,
    },
];

describe('arquivos: igual ao gcc', () => {
    for (const caso of CASOS) {
        test(caso.nome, () => {
            const ifscee = runC(caso.codigo, '', { arquivos: caso.arquivos || {} });
            const gcc = rodaGccDetalhado(caso.codigo, '', { arquivos: caso.arquivos || {} });
            expect(gcc.compilou, gcc.erro || '').toBe(true);
            expect(ifscee.erro).toBeNull();
            expect(ifscee.stdout).toBe(gcc.stdout);
            expect(ifscee.stderr).toBe(gcc.stderr);
            expect(ifscee.exitCode).toBe(gcc.codigoSaida);
            expect(ifscee.arquivos).toEqual(gcc.arquivos);
        });
    }
});

describe('arquivos: erros e avisos para o aluno', () => {
    test('usar o FILE * nulo de um fopen que falhou é erro com dica', () => {
        const r = runC(`#include <stdio.h>
int main(void) { FILE *f = fopen("x.txt", "r"); fprintf(f, "oi"); return 0; }`);
        expect(r.erro).toContain('FILE * nulo');
        expect(r.avisos.join('\n')).toContain('não existe um arquivo "x.txt" no painel Arquivos');
    });

    test('usar o arquivo depois do fclose é erro', () => {
        const r = runC(`#include <stdio.h>
int main(void) { FILE *f = fopen("a.txt", "w"); fclose(f); fputs("x", f); return 0; }`);
        expect(r.erro).toContain('já foi fechado com fclose');
    });

    test('free num FILE * aponta para o fclose', () => {
        const r = runC(`#include <stdio.h>
#include <stdlib.h>
int main(void) { FILE *f = fopen("a.txt", "w"); free(f); return 0; }`);
        expect(r.erro).toContain('fechados com fclose');
    });

    test('arquivo que fica aberto no fim gera aviso', () => {
        const r = runC(`#include <stdio.h>
int main(void) { FILE *f = fopen("a.txt", "w"); fputs("x", f); return 0; }`);
        expect(r.erro).toBeNull();
        expect(r.avisos.join('\n')).toContain('"a.txt" ficou aberto');
        expect(r.arquivos['a.txt']).toBe('x');
    });

    test('pastas no nome devolvem NULL com explicação', () => {
        const r = runC(`#include <stdio.h>
int main(void) { printf("%d\\n", fopen("pasta/x.txt", "w") == NULL); return 0; }`);
        expect(r.stdout).toBe('1\n');
        expect(r.avisos.join('\n')).toContain('não tem pastas');
    });

    test('fread ainda não é suportado e diz o que usar', () => {
        const r = runC(`#include <stdio.h>
int main(void) { char b[4]; FILE *f = fopen("a.txt", "w"); fread(b, 1, 4, f); return 0; }`);
        expect(r.erro).toContain('fread() ainda não é suportado');
    });

    test('ler um arquivo aberto só para escrita avisa e devolve EOF', () => {
        const r = runC(`#include <stdio.h>
int main(void) { FILE *f = fopen("a.txt", "w"); printf("%d\\n", fgetc(f)); fclose(f); return 0; }`);
        expect(r.stdout).toBe('-1\n');
        expect(r.avisos.join('\n')).toContain('só escrita');
    });
});

describe('arquivos: voltar passos', () => {
    test('a visão da memória refaz e desfaz as gravações, a posição e o fechamento', () => {
        const codigo = `#include <stdio.h>
int main(void) {
    FILE *f = fopen("a.txt", "w");
    fputs("ab", f);
    fputc('c', f);
    fclose(f);
    remove("velho.txt");
    return 0;
}`;
        const ast = new IFSCeeParser(new IFSCeeLexer(new IFSCeePreprocessor(codigo).process()).tokenize()).parse();
        const interpretador = new IFSCeeInterpreter(ast, { arquivos: { 'velho.txt': 'x' } });
        // Posição do diário antes de cada linha: 3 fopen, 4 fputs, 5 fputc, 6 fclose, 7 remove, 8 return
        const antesDaLinha = new Map();
        for (const evento of interpretador.interpret()) {
            if (evento.type === 'STEP' && !antesDaLinha.has(evento.nextLine)) antesDaLinha.set(evento.nextLine, evento.pos);
        }
        const visao = new VisaoMemoria(interpretador.memory.diario, interpretador.memory.arquivosIniciais);
        const texto = () => (visao.arquivos.has('a.txt') ? String.fromCharCode(...visao.arquivos.get('a.txt')) : null);
        const fileAberto = () => [...visao.allocations.values()].find((m) => m.isFile && m.active);

        visao.irPara(antesDaLinha.get(3));
        expect(texto()).toBeNull();
        expect(visao.toques.has('a.txt')).toBe(false);
        visao.irPara(antesDaLinha.get(5));
        expect(texto()).toBe('ab');
        expect(fileAberto().arquivo.modo).toBe('w');
        visao.irPara(antesDaLinha.get(7));
        expect(texto()).toBe('abc');
        expect(fileAberto()).toBeUndefined();
        expect(visao.arquivos.has('velho.txt')).toBe(true);
        visao.irPara(antesDaLinha.get(8));
        expect(visao.arquivos.has('velho.txt')).toBe(false);
        visao.irPara(antesDaLinha.get(4));
        expect(texto()).toBe('');
        expect(visao.toques.has('a.txt')).toBe(true);
        visao.irPara(0);
        expect(texto()).toBeNull();
        expect(visao.arquivos.get('velho.txt')).toEqual([120]);
    });
});
