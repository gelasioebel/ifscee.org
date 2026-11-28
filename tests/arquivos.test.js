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

// Binários (fwrite e fread): os bytes de cada arquivo no fim têm de ser os mesmos do gcc
CASOS.push(
    {
        nome: 'fwrite e fread de um vetor de structs, de ints, de doubles e de texto',
        codigo: `#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
struct Aluno { char nome[12]; int idade; double nota; long long matricula; };
int main(void) {
    struct Aluno turma[3] = {{"Ana", 19, 8.5, 2024000001LL}, {"Bruno", 21, 6.25, 9007199254740993LL}, {"Carla", 20, -0.0, -1}};
    FILE *f = fopen("turma.bin", "wb");
    if (f == NULL) return 1;
    size_t w = fwrite(turma, sizeof(struct Aluno), 3, f);
    int numeros[5] = {1, -1, 256, 65535, -2147483647 - 1};
    w += fwrite(numeros, sizeof(int), 5, f);
    double d[3] = {1.0 / 3, NAN, -INFINITY};
    w += fwrite(d, sizeof d[0], 3, f);
    float fl = 0.1f; short sh = -2; unsigned char uc = 200; char txt[] = "fim";
    w += fwrite(&fl, sizeof fl, 1, f) + fwrite(&sh, sizeof sh, 1, f) + fwrite(&uc, 1, 1, f) + fwrite(txt, 1, strlen(txt), f);
    printf("escritos %zu, ftell %ld\\n", w, ftell(f));
    fclose(f);

    f = fopen("turma.bin", "rb");
    struct Aluno lidos[3];
    size_t r = fread(lidos, sizeof(struct Aluno), 3, f);
    printf("lidos %zu\\n", r);
    for (int i = 0; i < 3; i++) printf("%s %d %.2f %lld\\n", lidos[i].nome, lidos[i].idade, lidos[i].nota, lidos[i].matricula);
    int *v = malloc(5 * sizeof(int));
    r = fread(v, sizeof(int), 5, f);
    printf("%zu: %d %d %d %d %d\\n", r, v[0], v[1], v[2], v[3], v[4]);
    double e[3];
    r = fread(e, sizeof(double), 3, f);
    printf("%zu: %f %f %f\\n", r, e[0], e[1], e[2]);
    float g; short s; unsigned char u; char t[10] = {0};
    r = fread(&g, sizeof g, 1, f) + fread(&s, sizeof s, 1, f) + fread(&u, 1, 1, f);
    printf("%zu: %f %d %d\\n", r, g, s, u);
    r = fread(t, 1, 9, f);
    printf("%zu [%s] feof %d\\n", r, t, feof(f) != 0);
    r = fread(t, 1, 1, f);
    printf("de novo %zu feof %d\\n", r, feof(f) != 0);
    fseek(f, sizeof(struct Aluno), SEEK_SET);
    struct Aluno b;
    fread(&b, sizeof b, 1, f);
    printf("segundo: %s %lld\\n", b.nome, b.matricula);
    fclose(f);
    free(v);
    return 0;
}`,
    },
    {
        nome: 'fwrite grava o enchimento das structs, e fread lê pedaços de qualquer tipo',
        codigo: `#include <stdio.h>
struct P { char c; int i; short s; double d; char fim; };
struct P global[2] = {{'a', 1, 2, 3.5, 'z'}, {'b', -1, -2, -3.5, 'y'}};
int main(void) {
    printf("sizeof %zu\\n", sizeof(struct P));
    FILE *f = fopen("p.bin", "w");
    fwrite(global, sizeof global, 1, f);
    unsigned long long u = 0x0102030405060708ULL;
    fwrite(&u, 8, 1, f);
    fwrite("ola", 1, 4, f);
    fclose(f);
    f = fopen("p.bin", "r");
    unsigned char b[64];
    size_t n = fread(b, 1, sizeof b, f);
    printf("%zu bytes:", n);
    for (size_t i = 0; i < n; i++) printf(" %02x", b[i]);
    printf("\\n");
    rewind(f);
    int i4; fread(&i4, 4, 1, f); printf("primeiros 4 bytes como int: %d\\n", i4);
    fseek(f, 48, SEEK_SET);
    unsigned int metade[2]; fread(metade, 4, 2, f); printf("%x %x\\n", metade[0], metade[1]);
    fclose(f);
    return 0;
}`,
    },
    {
        nome: 'arquivo binário que já existia: fread soma os ints e conta os itens incompletos',
        arquivos: { 'valores.bin': Buffer.from([10, 0, 0, 0, 0xFF, 0xFF, 0xFF, 0xFF, 0, 1, 0, 0, 7, 0]) },
        codigo: `#include <stdio.h>
int main(void) {
    FILE *f = fopen("valores.bin", "rb");
    if (f == NULL) return 1;
    int x, soma = 0, n = 0;
    while (fread(&x, sizeof x, 1, f) == 1) { soma += x; n++; }
    printf("%d ints, soma %d, feof %d, ftell %ld\\n", n, soma, feof(f) != 0, ftell(f));
    fclose(f);
    return 0;
}`,
    },
    {
        nome: 'fread do stdin, fwrite no stdout e arquivos abertos no modo errado',
        entrada: 'oi tudo bem',
        arquivos: { 'so_leitura.txt': 'ab' },
        codigo: `#include <stdio.h>
int main(void) {
    char buf[8] = {0};
    size_t n = fread(buf, 1, 5, stdin);
    printf("stdin: %zu [%s]\\n", n, buf);
    int v[2] = {0x41424344, 0x0a};
    n = fwrite(v, sizeof(int), 2, stdout);
    printf("\\nfwrite em stdout: %zu\\n", n);
    FILE *f = fopen("so_leitura.txt", "r");
    n = fwrite(v, 4, 1, f);
    printf("fwrite em \\"r\\": %zu ferror %d\\n", n, ferror(f) != 0);
    fclose(f);
    f = fopen("novo.bin", "w");
    n = fread(buf, 1, 4, f);
    printf("fread em \\"w\\": %zu\\n", n);
    fclose(f);
    f = fopen("so_leitura.txt", "r");
    int x = 0;
    n = fread(&x, sizeof x, 1, f);
    printf("item incompleto: %zu, feof %d\\n", n, feof(f) != 0);
    fclose(f);
    return 0;
}`,
    },
    {
        nome: 'memset e memcmp trabalham com os bytes de verdade',
        codigo: `#include <stdio.h>
#include <string.h>
int main(void) {
    int vetor[4] = {10, 20, 30, 40};
    memset(vetor, 0xFF, 2 * sizeof(int));
    printf("memset: %d %d %d %d\\n", vetor[0], vetor[1], vetor[2], vetor[3]);
    memset(vetor, 1, sizeof vetor);
    printf("memset 1: %d %x\\n", vetor[0], vetor[3]);
    long long grandes[2]; memset(grandes, 0x7F, sizeof grandes);
    printf("%lld %llx\\n", grandes[0], (unsigned long long)grandes[1]);
    double dd[2]; memset(dd, 0xFF, sizeof dd); printf("%f\\n", dd[0]);
    struct { char c; int n; } s; memset(&s, 0, sizeof s); printf("%d %d\\n", s.c, s.n);
    int x = 1000, y = 2; char a1[] = "abc", a2[] = "abz";
    printf("memcmp: %d %d %d\\n", memcmp(&x, &y, sizeof x), memcmp(a1, a2, 3), memcmp(a1, a1, 3));
    return 0;
}`,
    },
);

describe('arquivos: igual ao gcc', () => {
    for (const caso of CASOS) {
        test(caso.nome, () => {
            const ifscee = runC(caso.codigo, caso.entrada || '', { arquivos: caso.arquivos || {} });
            const gcc = rodaGccDetalhado(caso.codigo, caso.entrada || '', { arquivos: caso.arquivos || {} });
            expect(gcc.compilou, gcc.erro || '').toBe(true);
            expect(ifscee.erro).toBeNull();
            expect(ifscee.stdout).toBe(gcc.stdout);
            expect(ifscee.stderr).toBe(gcc.stderr);
            expect(ifscee.exitCode).toBe(gcc.codigoSaida);
            expect(ifscee.bytesDosArquivos).toEqual(gcc.bytesDosArquivos);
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

    test('fwrite e fread que passam do tamanho do objeto são erro com dica', () => {
        let r = runC(`#include <stdio.h>
int main(void) { int v[5] = {0}; FILE *f = fopen("a.bin", "wb"); fwrite(v, sizeof(int), 10, f); fclose(f); return 0; }`);
        expect(r.erro).toContain('ESTOURO DE MEMÓRIA: fwrite usaria 40 bytes a partir de v, mas v tem 20 bytes');
        r = runC(`#include <stdio.h>
int main(void) { char b[4]; FILE *f = fopen("a.bin", "rb"); fread(b, 2, 4, f); fclose(f); return 0; }`, '', { arquivos: { 'a.bin': 'abcdefgh' } });
        expect(r.erro).toContain('fread usaria 8 bytes a partir de b, mas b tem 4 bytes');
    });

    test('tmpfile ainda não é suportado e diz o que usar', () => {
        const r = runC(`#include <stdio.h>
int main(void) { FILE *f = tmpfile(); return 0; }`);
        expect(r.erro).toContain('tmpfile() ainda não é suportado');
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
