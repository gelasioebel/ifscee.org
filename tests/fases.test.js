import { describe, test, expect } from 'vitest';
import { createRequire } from 'node:module';

// Testes de cada fase isolada: pré-processador, léxico e parser (TST-04).
const require = createRequire(import.meta.url);
const { IFSCeePreprocessor } = require('../ifscee/preprocessor.js');
const { IFSCeeLexer } = require('../ifscee/lexer.js');
const { IFSCeeParser } = require('../ifscee/parser.js');

const preprocessa = (codigo) => {
    const pre = new IFSCeePreprocessor(codigo);
    return { texto: pre.process(), avisos: pre.avisos };
};
const tokens = (codigo) => new IFSCeeLexer(codigo).tokenize().filter((t) => t.type !== 'EOF');
const analisa = (codigo) => new IFSCeeParser(new IFSCeeLexer(codigo).tokenize()).parse();
const erroDe = (fn) => { try { fn(); } catch (e) { return e.message; } return null; };

describe('pré-processador', () => {
    test('mantém a contagem de linhas ao tirar comentários e juntar linhas com \\', () => {
        const { texto } = preprocessa('/* a\n b */ int x;\n#define SOMA(a, b) \\\n    ((a) + (b))\nint y = SOMA(1, 2);');
        const linhas = texto.split('\n');
        expect(linhas.length).toBe(5);
        expect(linhas[4]).toContain('((1) + (2))');
    });

    test('macros com parênteses nos argumentos, # e ##', () => {
        const { texto } = preprocessa('#define MAX(a, b) ((a) > (b) ? (a) : (b))\n#define STR(x) #x\n#define JUNTA(a, b) a##b\nMAX(f(1, 2), 3) STR(oi) JUNTA(va, lor)');
        expect(texto).toContain('((f(1, 2)) > (3) ? (f(1, 2)) : (3))');
        expect(texto).toContain('"oi"');
        expect(texto).toContain('valor');
    });

    test('macro variádica e macro que se cita não entra em laço', () => {
        const { texto } = preprocessa('#define LOG(fmt, ...) printf(fmt, __VA_ARGS__)\n#define X X + 1\nLOG("%d", 1, 2) X');
        expect(texto).toContain('printf("%d", 1, 2)');
        expect(texto).toContain('X + 1');
    });

    test('#if, #elif, #else e defined()', () => {
        const { texto } = preprocessa('#define N 2\n#if N == 1\num\n#elif defined(N) && N > 1\ndois\n#else\noutro\n#endif');
        expect(texto).toContain('dois');
        expect(texto).not.toContain('um');
        expect(texto).not.toContain('outro');
    });

    test('#if sem #endif e #endif sobrando são erro com a linha', () => {
        expect(erroDe(() => preprocessa('#if 1\nint x;'))).toMatch(/Linha 1/);
        expect(erroDe(() => preprocessa('int x;\n#endif'))).toMatch(/Linha 2/);
    });

    test('#error para e #warning avisa', () => {
        expect(erroDe(() => preprocessa('#error parou aqui'))).toContain('parou aqui');
        expect(preprocessa('#warning cuidado').avisos[0].mensagem).toContain('cuidado');
    });

    test('avisa função da biblioteca sem o #include e cabeçalho local ignorado', () => {
        const { avisos } = preprocessa('#include "meu.h"\nint main() { printf("x"); return 0; }');
        const textos = avisos.map((a) => a.mensagem).join('\n');
        expect(textos).toContain('"meu.h"');
        expect(textos).toContain('printf() é usada sem #include <stdio.h>');
    });
});

describe('léxico', () => {
    test('números: hexadecimal, octal, binário, sufixos e float hexadecimal', () => {
        const valores = tokens('0x1F 017 0b101 10UL 1.5f 0x1p3').map((t) => t.value);
        expect(valores[0]).toBe(31);
        expect(valores[1]).toBe(15);
        expect(valores[2]).toBe(5);
        expect(valores[3]).toBe(10);
        expect(valores[4]).toBeCloseTo(1.5);
        expect(valores[5]).toBe(8);
    });

    test('08 é octal inválido e 0x sem dígitos é erro', () => {
        expect(erroDe(() => tokens('int x = 08;'))).toMatch(/octal/);
        expect(erroDe(() => tokens('int x = 0x;'))).toBeTruthy();
    });

    test('string não terminada acusa a linha e a coluna', () => {
        expect(erroDe(() => tokens('int a;\nchar *s = "abc;\nint b;'))).toMatch(/^\[Linha 2:\d+\].*String não terminada/);
    });

    test('escapes viram bytes; escape desconhecido avisa', () => {
        const lexer = new IFSCeeLexer('"a\\tb\\x41\\q"');
        const [str] = lexer.tokenize();
        expect(str.bytes).toEqual([97, 9, 98, 65, 113]);
        expect(lexer.avisos.map((a) => a.mensagem).join()).toContain('\\q');
    });

    test('UTF-8 dentro de strings e caractere estranho fora delas', () => {
        const [str] = tokens('"ção"');
        expect(str.bytes).toEqual([0xC3, 0xA7, 0xC3, 0xA3, 0x6F]);
        expect(erroDe(() => tokens('int x = 1 × 2;'))).toMatch(/Linha 1:11/);
    });

    test('literais largos L"..." e L\'x\'', () => {
        const [largo, caractere] = tokens('L"oi" L\'x\'');
        expect(largo.isWide).toBe(true);
        expect(caractere.value).toBe(120);
    });

    test("constante de vários caracteres avisa e '' é erro", () => {
        const lexer = new IFSCeeLexer("'ab'");
        expect(lexer.tokenize()[0].value).toBe(0x6162);
        expect(lexer.avisos.length).toBe(1);
        expect(erroDe(() => tokens("''"))).toBeTruthy();
    });
});

describe('parser', () => {
    test('declarações múltiplas, ponteiros e arrays de várias dimensões', () => {
        const ast = analisa('int main() { int a = 1, *p = &a, m[2][3]; return 0; }');
        const corpo = ast.body[0].body;
        expect(corpo.length).toBeGreaterThanOrEqual(2);
    });

    test('ponteiro para função e array de ponteiros para função', () => {
        const ast = analisa('int soma(int a, int b) { return a + b; }\nint main() { int (*f)(int, int) = soma; int (*v[2])(int, int); return f(1, 2); }');
        const texto = JSON.stringify(ast);
        expect(texto).toContain('int (int, int) *');
    });

    test('typedef de array vira array na declaração', () => {
        const texto = JSON.stringify(analisa('typedef int Vetor[3];\nint main() { Vetor v; v[0] = 1; return 0; }'));
        expect(texto).toMatch(/ArrayDeclaration/);
    });

    test('strings adjacentes são concatenadas', () => {
        const texto = JSON.stringify(analisa('int main() { char *s = "ab" "cd"; return 0; }'));
        expect(texto).toContain('"abcd"');
    });

    test('ponto e vírgula faltando: linha, coluna e dica', () => {
        const erro = erroDe(() => analisa('int main() {\n    int x = 1\n    return 0;\n}'));
        expect(erro).toMatch(/^\[Linha 3:5\]/);
        expect(erro).toContain('Faltou ponto e vírgula');
    });

    test('goto, rótulos e va_list têm mensagem própria', () => {
        expect(erroDe(() => analisa('int main() { goto fim; return 0; }'))).toContain("'goto' não é suportado");
        expect(erroDe(() => analisa('int main() { fim: return 0; }'))).toContain("Rótulos como 'fim:'");
        expect(erroDe(() => analisa('void f(int n, ...) { va_list ap; }'))).toContain('va_list');
    });

    test('case fora de switch é erro', () => {
        expect(erroDe(() => analisa('int main() { case 1: return 0; }'))).toContain('fora de um switch');
    });
});
