// Programas da auditoria de 28/11/2026 (commit 30dfb64), usados como testes de regressão.
//
// espera:
//   'gcc'   a saída do IFSCee deve ser igual à do gcc (-std=c99 -O0), sem erro;
//   'erro'  o IFSCee deve acusar erro: o gcc recusa o programa, o programa aborta
//           (SIGSEGV, SIGFPE, SIGABRT) ou o erro é de memória que o IFSCee deveria detectar;
//   'aviso' comportamento indefinido em C: o programa roda, mas o IFSCee precisa
//           emitir pelo menos um aviso (pré-processador, léxico ou execução).
// erroContem: trecho que a mensagem de erro deve conter.
// avisoContem: trecho que algum dos avisos deve conter.
// falhaConhecida: true enquanto o achado continuar aberto. O teste usa test.fails;
//   quando a correção entrar, ele passa a falhar de propósito: troque o campo para false.
// achado: ID no relatório da auditoria (PAR-01, INT-02...); "controle" = caso que já funcionava.
module.exports = [
    {
        id: 'S01',
        desc: 'declaração múltipla int a, b;',
        achado: 'PAR-01',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int a = 1, b = 2; printf("%d %d\\n", a, b); return 0; }`
    },
    {
        id: 'S02',
        desc: 'inicializador de array {1,2,3}',
        achado: 'PAR-02',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int v[3] = {1, 2, 3}; printf("%d\\n", v[2]); return 0; }`
    },
    {
        id: 'S03',
        desc: 'char s[] = "abc"',
        achado: 'PAR-02',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { char s[] = "abc"; printf("%s\\n", s); return 0; }`
    },
    {
        id: 'S04',
        desc: 'variável global',
        achado: 'PAR-03',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int contador = 5;
int main() { printf("%d\\n", contador); return 0; }`
    },
    {
        id: 'S05',
        desc: 'protótipo de função',
        achado: 'PAR-04',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int dobro(int x);
int main() { printf("%d\\n", dobro(4)); return 0; }
int dobro(int x) { return 2 * x; }`
    },
    {
        id: 'S06',
        desc: 'int main(void)',
        achado: 'PAR-05',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main(void) { printf("oi\\n"); return 0; }`
    },
    {
        id: 'S07',
        desc: 'operador vírgula no for',
        achado: 'PAR-07',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int i; int j; for (i = 0, j = 3; i < j; i = i + 1, j = j - 1) printf("%d%d ", i, j); printf("\\n"); return 0; }`
    },
    {
        id: 'S08',
        desc: 'comando vazio (for ...;)',
        achado: 'PAR-08',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int i; for (i = 0; i < 3; i = i + 1); printf("%d\\n", i); return 0; }`
    },
    {
        id: 'S09',
        desc: 'bloco aninhado { }',
        achado: 'PAR-08',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int x = 1; { int y = 2; x = x + y; } printf("%d\\n", x); return 0; }`
    },
    {
        id: 'S10',
        desc: 'case com chaves',
        achado: 'PAR-08',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int op = 1; switch (op) { case 1: { int r = 10; printf("%d\\n", r); break; } default: printf("d\\n"); } return 0; }`
    },
    {
        id: 'S11',
        desc: 'enum',
        achado: 'PAR-09',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
enum Cor { VERMELHO, VERDE, AZUL };
int main() { enum Cor c = VERDE; printf("%d\\n", c); return 0; }`
    },
    {
        id: 'S12',
        desc: 'typedef struct No No; (forward)',
        achado: 'PAR-10',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
typedef struct No No;
struct No { int v; };
int main() { No n; n.v = 3; printf("%d\\n", n.v); return 0; }`
    },
    {
        id: 'S13',
        desc: 'campos struct int x, y;',
        achado: 'PAR-01',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
struct P { int x, y; };
int main() { struct P p; p.x = 1; p.y = 2; printf("%d %d\\n", p.x, p.y); return 0; }`
    },
    {
        id: 'S14',
        desc: 'vírgula faltando entre argumentos (gcc rejeita)',
        achado: 'PAR-13',
        espera: 'erro',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { printf("%d %d\\n", 1 2); return 0; }`
    },
    {
        id: 'S15',
        desc: 'concatenação de literais "ab" "cd"',
        achado: 'PAR-14',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { printf("ab" "cd\\n"); return 0; }`
    },
    {
        id: 'S16',
        desc: 'const com typedef (const Ponto)',
        achado: 'PAR-11',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
typedef struct { int x; } Ponto;
int lerX(const Ponto *p) { return p->x; }
int main() { Ponto a; a.x = 7; printf("%d\\n", lerX(&a)); return 0; }`
    },
    {
        id: 'S17',
        desc: 'static local persiste entre chamadas',
        achado: 'INT-13',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int conta() { static int n = 0; n = n + 1; return n; }
int main() { conta(); conta(); printf("%d\\n", conta()); return 0; }`
    },
    {
        id: 'S18',
        desc: 'const char *s reatribuído (legal em C)',
        achado: 'INT-14',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { const char *s = "a"; s = "b"; printf("%s\\n", s); return 0; }`
    },
    {
        id: 'S19',
        desc: 'union',
        achado: 'PAR-09',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
union U { int i; char c; };
int main() { union U u; u.i = 65; printf("%d\\n", u.i); return 0; }`
    },
    {
        id: 'S20',
        desc: 'struct global inicializada + main',
        achado: 'PAR-12',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
struct P { int x; int y; } origem = {0, 0};
int main() { printf("%d\\n", origem.x); return 0; }`
    },
    {
        id: 'S21',
        desc: 'chamada com argumentos a menos (gcc rejeita)',
        achado: 'INT-15',
        espera: 'erro',
        falhaConhecida: false,
        code: `#include <stdio.h>
int soma(int a, int b) { return a + b; }
int main() { printf("%d\\n", soma(1)); return 0; }`
    },
    {
        id: 'S22',
        desc: 'register / unsigned char',
        achado: 'PAR-09',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { register int i = 3; printf("%d\\n", i); return 0; }`
    },
    {
        id: 'S23',
        desc: 'for com declaração múltipla',
        achado: 'PAR-01',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { for (int i = 0, j = 2; i < j; i = i + 1) printf("%d", i); printf("\\n"); return 0; }`
    },
    {
        id: 'S24',
        desc: 'ponteiro para ponteiro **',
        achado: 'controle',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int x = 4; int *p = &x; int **pp = &p; printf("%d\\n", **pp); return 0; }`
    },
    {
        id: 'S25',
        desc: 'array 2D com inicializador',
        achado: 'PAR-02',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int m[2][2] = {{1,2},{3,4}}; printf("%d\\n", m[1][0]); return 0; }`
    },
    {
        id: 'E01',
        desc: 'pós-incremento vs pré-incremento',
        achado: 'INT-02',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int i = 5; int a = i++; int b = ++i; printf("%d %d %d\\n", a, b, i); return 0; }`
    },
    {
        id: 'E02',
        desc: 'while (i++ < 3) conta iterações',
        achado: 'INT-02',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int i = 0; int n = 0; while (i++ < 3) n = n + 1; printf("%d\\n", n); return 0; }`
    },
    {
        id: 'E03',
        desc: 'v[i]++ (contador em array)',
        achado: 'INT-02',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int v[2]; v[0] = 0; v[0]++; printf("%d\\n", v[0]); return 0; }`
    },
    {
        id: 'E04',
        desc: '(*p)++',
        achado: 'INT-02',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int x = 1; int *p = &x; (*p)++; printf("%d\\n", x); return 0; }`
    },
    {
        id: 'E05',
        desc: 'cast (float)a / b',
        achado: 'PAR-06',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int a = 7; int b = 2; float m = (float)a / b; printf("%.2f\\n", m); return 0; }`
    },
    {
        id: 'E06',
        desc: 'float com valor inteiro dividido: x / 2',
        achado: 'INT-01',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { float x = 5.0; printf("%.2f\\n", x / 2); return 0; }`
    },
    {
        id: 'E07',
        desc: 'média soma / 2.0',
        achado: 'INT-01',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int soma = 7; float media = soma / 2.0; printf("%.2f\\n", media); return 0; }`
    },
    {
        id: 'E08',
        desc: '/= em float e em int negativo',
        achado: 'INT-07',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { float f = 7; f /= 2; int n = -7; n /= 2; printf("%.2f %d\\n", f, n); return 0; }`
    },
    {
        id: 'E09',
        desc: 'aritmética de ponteiro *(v+1) em array da stack',
        achado: 'INT-03',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int v[3]; v[0] = 10; v[1] = 20; v[2] = 30; printf("%d\\n", *(v + 1)); return 0; }`
    },
    {
        id: 'E10',
        desc: 'p++ percorrendo array',
        achado: 'INT-03',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int v[3]; v[0] = 10; v[1] = 20; v[2] = 30; int *p = v; p++; printf("%d\\n", *p); return 0; }`
    },
    {
        id: 'E11',
        desc: '&v[1]',
        achado: 'INT-05',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int v[3]; v[1] = 20; int *p = &v[1]; printf("%d\\n", *p); return 0; }`
    },
    {
        id: 'E12',
        desc: 'char de string literal comparado com char literal',
        achado: 'INT-04',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { char *s = "abc"; if (s[0] == 'a') printf("igual\\n"); else printf("diferente\\n"); return 0; }`
    },
    {
        id: 'E13',
        desc: 'char c = s[0]; printf %c %d',
        achado: 'INT-04',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { char *s = "abc"; char c = s[0]; printf("%c %d\\n", c, c); return 0; }`
    },
    {
        id: 'E14',
        desc: 'strlen manual: while (s[i] != 0)',
        achado: 'INT-04',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { char *s = "abc"; int i = 0; while (s[i] != '\\0') i = i + 1; printf("%d\\n", i); return 0; }`
    },
    {
        id: 'E15',
        desc: 'montar string char a char e imprimir com %s',
        achado: 'INT-04',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { char t[4]; t[0] = 'o'; t[1] = 'k'; t[2] = '\\0'; printf("%s\\n", t); return 0; }`
    },
    {
        id: 'E16',
        desc: 'digito: s[i] - 48',
        achado: 'INT-04',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { char *s = "7"; int d = s[0] - '0'; printf("%d\\n", d); return 0; }`
    },
    {
        id: 'E17',
        desc: 'isupper/toupper em char de string',
        achado: 'INT-04',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#include <ctype.h>
int main() { char *s = "aB"; printf("%d %c\\n", isupper(s[1]) != 0, toupper(s[0])); return 0; }`
    },
    {
        id: 'E18',
        desc: 's[0] + 1 (char + int)',
        achado: 'INT-04',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { char *s = "a"; printf("%c\\n", s[0] + 1); return 0; }`
    },
    {
        id: 'E19',
        desc: '!s[0] em string vazia',
        achado: 'INT-04, INT-09',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { char *s = ""; if (!s[0]) printf("vazia\\n"); else printf("nao vazia\\n"); return 0; }`
    },
    {
        id: 'E20',
        desc: 'overflow de int (fatorial de 13)',
        achado: 'INT-06',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int f = 1; int i; for (i = 1; i <= 13; i = i + 1) f = f * i; printf("%d\\n", f); return 0; }`
    },
    {
        id: 'E21',
        desc: 'unsigned: 0 - 1 > 0',
        achado: 'INT-06',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { unsigned int u = 0; u = u - 1; printf("%u\\n", u); if (u > 0) printf("positivo\\n"); else printf("negativo\\n"); return 0; }`
    },
    {
        id: 'E22',
        desc: 'char 127 + 1',
        achado: 'INT-06',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { char c = 127; c = c + 1; printf("%d\\n", c); return 0; }`
    },
    {
        id: 'E23',
        desc: 'switch com default antes do case',
        achado: 'INT-08',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int x = 1; switch (x) { default: printf("default\\n"); break; case 1: printf("um\\n"); break; } return 0; }`
    },
    {
        id: 'E24',
        desc: 'continue dentro de switch dentro de loop',
        achado: 'INT-08',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int i; for (i = 0; i < 3; i = i + 1) { switch (i) { case 0: continue; case 1: printf("um\\n"); break; } printf("fim %d\\n", i); } return 0; }`
    },
    {
        id: 'E25',
        desc: 'array de structs ps[0].x',
        achado: 'MEM-02',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
struct P { int x; int y; };
int main() { struct P ps[2]; ps[0].x = 1; printf("%d\\n", ps[0].x); return 0; }`
    },
    {
        id: 'E26',
        desc: 'campo char[] via ponteiro: strcpy(p->nome, ...)',
        achado: 'MEM-05',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#include <string.h>
struct A { int id; char nome[10]; };
int main() { struct A a; struct A *p = &a; strcpy(p->nome, "Ana"); printf("%s\\n", p->nome); return 0; }`
    },
    {
        id: 'E27',
        desc: 'struct aninhada a.b.x',
        achado: 'MEM-03',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
struct B { int x; int y; };
struct A { int id; struct B b; };
int main() { struct A a; a.b.y = 5; printf("%d\\n", a.b.y); return 0; }`
    },
    {
        id: 'E28',
        desc: 'retornar struct com campo char[]',
        achado: 'MEM-07',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#include <string.h>
struct A { int id; char nome[10]; };
struct A cria() { struct A a; a.id = 1; strcpy(a.nome, "Bia"); return a; }
int main() { struct A r = cria(); printf("%d %s\\n", r.id, r.nome); return 0; }`
    },
    {
        id: 'E29',
        desc: 'campo int recebe 3.7',
        achado: 'INT-10',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
struct P { int x; };
int main() { struct P p; p.x = 3.7; printf("%.1f\\n", p.x * 1.0); return 0; }`
    },
    {
        id: 'E30',
        desc: 'retorno int de função com valor 3.5',
        achado: 'INT-11',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int metade(int a) { return a / 2.0; }
int main() { float r = metade(7); printf("%.2f\\n", r); return 0; }`
    },
    {
        id: 'E31',
        desc: 'resto por zero',
        achado: 'INT-12',
        espera: 'erro',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int a = 5; int b = 0; printf("%d\\n", a % b); return 0; }`
    },
    {
        id: 'E32',
        desc: 'sizeof(s)/sizeof(s[0]) em char[]',
        achado: 'MEM-08',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { char s[10]; printf("%d\\n", (int)(sizeof(s) / sizeof(s[0]))); return 0; }`
    },
    {
        id: 'E33',
        desc: 'malloc(sizeof(*n)) para struct',
        achado: 'MEM-08',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#include <stdlib.h>
struct No { int v; struct No *prox; };
int main() { struct No *n = malloc(sizeof(*n)); n->v = 1; n->prox = NULL; printf("%d\\n", n->v); free(n); return 0; }`
    },
    {
        id: 'E34',
        desc: 'sizeof(long) e sizeof(short int)',
        achado: 'MEM-09',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { printf("%d %d\\n", (int)sizeof(long), (int)sizeof(short int)); return 0; }`
    },
    {
        id: 'E35',
        desc: 'lista encadeada com typedef',
        achado: 'controle',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#include <stdlib.h>
typedef struct No { int v; struct No *prox; } No;
int main() { No *a = malloc(sizeof(No)); No *b = malloc(sizeof(No)); a->v = 1; a->prox = b; b->v = 2; b->prox = NULL;
 No *p = a; while (p != NULL) { printf("%d ", p->v); p = p->prox; } printf("\\n"); return 0; }`
    },
    {
        id: 'E36',
        desc: 'array de ponteiros para struct v[0]->x',
        achado: 'MEM-06',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#include <stdlib.h>
struct P { int x; };
int main() { struct P *v[2]; v[0] = malloc(sizeof(struct P)); v[0]->x = 9; printf("%d\\n", v[0]->x); return 0; }`
    },
    {
        id: 'E37',
        desc: 'escrita em string literal (gcc: segfault)',
        achado: 'MEM-11',
        espera: 'erro',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { char *s = "abc"; s[0] = 'X'; printf("%s\\n", s); return 0; }`
    },
    {
        id: 'E38',
        desc: 'p->inner.x (struct dentro de struct via ponteiro)',
        achado: 'MEM-04',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
struct B { int x; int y; };
struct A { int id; struct B inner; };
int main() { struct A a; struct A *p = &a; a.id = 100; p->inner.x = 7; printf("%d %d\\n", a.id, p->inner.x); return 0; }`
    },
    {
        id: 'E39',
        desc: 'switch em char de string',
        achado: 'INT-04',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { char *s = "b"; switch (s[0]) { case 'a': printf("A\\n"); break; case 'b': printf("B\\n"); break; default: printf("?\\n"); } return 0; }`
    },
    {
        id: 'E40',
        desc: '5 / 2.0 literal',
        achado: 'INT-01',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { printf("%.2f\\n", 5 / 2.0); return 0; }`
    },
    {
        id: 'B01',
        desc: 'retorno int de função com float 3.7',
        achado: 'INT-11',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int f() { float x = 3.7; return x; }
int main() { float r = f(); printf("%.2f\\n", r); return 0; }`
    },
    {
        id: 'B02',
        desc: 'rand() % 2 em 1000 chamadas (quantos ímpares?)',
        achado: 'LIB-02',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#include <stdlib.h>
int main() { int i; int impares = 0; srand(1); for (i = 0; i < 1000; i = i + 1) { if (rand() % 2 == 1) impares = impares + 1; } printf("%d\\n", impares > 400 && impares < 600); return 0; }`
    },
    {
        id: 'B03',
        desc: 'srand(time(NULL))',
        achado: 'LIB-03',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#include <stdlib.h>
#include <time.h>
int main() { srand(time(NULL)); printf("ok\\n"); return 0; }`
    },
    {
        id: 'B04',
        desc: 'round(-2.5) e round(2.5)',
        achado: 'LIB-04',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#include <math.h>
int main() { printf("%.1f %.1f\\n", round(-2.5), round(2.5)); return 0; }`
    },
    {
        id: 'B05',
        desc: 'printf %e',
        achado: 'OUT-06',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { printf("%e\\n", 1234.5); return 0; }`
    },
    {
        id: 'B06',
        desc: 'printf %g grande',
        achado: 'OUT-06',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { printf("%g %g\\n", 1e10, 0.0001); return 0; }`
    },
    {
        id: 'B07',
        desc: 'printf arredondamento empate %.0f %.2f',
        achado: 'OUT-08',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { printf("%.0f %.2f\\n", 2.5, 0.125); return 0; }`
    },
    {
        id: 'B08',
        desc: 'valor de retorno do printf com \\n',
        achado: 'OUT-05',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int n = printf("oi\\n"); printf("%d\\n", n); return 0; }`
    },
    {
        id: 'B09',
        desc: 'strncpy sem terminador sobrescreve vizinho',
        achado: 'MEM-13',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#include <string.h>
int main() { char a[3]; char b[4]; strcpy(b, "OK"); strncpy(a, "xyz", 3); printf("%s\\n", b); return 0; }`
    },
    {
        id: 'B10',
        desc: 'colisão stack x heap (array grande)',
        achado: 'MEM-01',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#include <stdlib.h>
int main() { int *p = malloc(sizeof(int)); *p = 7; int v[1001]; v[1000] = 99; printf("%d\\n", *p); return 0; }`
    },
    {
        id: 'B11',
        desc: 'heap: índice fora do bloco não detectado',
        achado: 'MEM-10',
        espera: 'erro',
        falhaConhecida: false,
        code: `#include <stdio.h>
#include <stdlib.h>
int main() { int *a = malloc(3 * sizeof(int)); a[9] = 1; printf("sem erro\\n"); free(a); return 0; }`
    },
    {
        id: 'B12',
        desc: 'free duplo',
        achado: 'MEM-12',
        espera: 'erro',
        falhaConhecida: false,
        code: `#include <stdio.h>
#include <stdlib.h>
int main() { int *p = malloc(4); free(p); free(p); printf("fim\\n"); return 0; }`
    },
    {
        id: 'B13',
        desc: 'fprintf(stderr, ...)',
        achado: 'LIB-03',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { fprintf(stderr, "erro\\n"); printf("ok\\n"); return 0; }`
    },
    {
        id: 'B14',
        desc: 'getchar / scanf',
        achado: 'LIB-01',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int x = 0; scanf("%d", &x); printf("%d\\n", x); return 0; }`
    },
    {
        id: 'B15',
        desc: 'memset em char[] e %s',
        achado: 'INT-04',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#include <string.h>
int main() { char s[4]; memset(s, 'A', 3); s[3] = '\\0'; printf("%s\\n", s); return 0; }`
    },
    {
        id: 'B16',
        desc: 'strchr(s, 0)',
        achado: 'LIB-05',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#include <string.h>
int main() { char *s = "ab"; char *f = strchr(s, '\\0'); printf("%d\\n", f != NULL); return 0; }`
    },
    {
        id: 'P01',
        desc: '#define expandido dentro de string',
        achado: 'PRE-01',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#define N 5
int main() { printf("N = %d\\n", N); return 0; }`
    },
    {
        id: 'P02',
        desc: '#define sem valor + #ifdef',
        achado: 'PRE-02',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#define DEBUG
int main() {
#ifdef DEBUG
  printf("debug\\n");
#endif
  printf("fim\\n"); return 0; }`
    },
    {
        id: 'P03',
        desc: '#if 0 ... #endif',
        achado: 'PRE-04',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() {
#if 0
  printf("nao deveria\\n");
#endif
  printf("fim\\n"); return 0; }`
    },
    {
        id: 'P04',
        desc: '#define com comentário // no fim',
        achado: 'PRE-03',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#define TAM 3 // tamanho do vetor
int main() { int v[TAM]; v[0] = 1; printf("%d\\n", v[0]); return 0; }`
    },
    {
        id: 'P05',
        desc: 'macro com argumento contendo parênteses',
        achado: 'PRE-06',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#define QUAD(x) ((x)*(x))
int dois() { return 2; }
int main() { printf("%d\\n", QUAD(dois())); return 0; }`
    },
    {
        id: 'P06',
        desc: 'substituição de parâmetros em cadeia',
        achado: 'PRE-07',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#define SOMA(a, b) ((a) + (b))
int main() { int b = 10; printf("%d\\n", SOMA(b, 1)); return 0; }`
    },
    {
        id: 'P07',
        desc: '#undef',
        achado: 'PRE-05',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#define X 1
#undef X
#define X 2
int main() { printf("%d\\n", X); return 0; }`
    },
    {
        id: 'P08',
        desc: 'macro multilinha com \\',
        achado: 'PRE-08',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#define MAIOR(a, b) \\
  ((a) > (b) ? (a) : (b))
int main() { printf("%d\\n", MAIOR(3, 4)); return 0; }`
    },
    {
        id: 'P09',
        desc: 'macros definidas em ordem inversa',
        achado: 'PRE-09',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#define B 5
#define A B
int main() { printf("%d\\n", A); return 0; }`
    },
    {
        id: 'L01',
        desc: 'string não terminada: linha do erro',
        achado: 'LEX-01',
        espera: 'erro',
        erroContem: 'Linha 3',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() {
  printf("abc);
  int x = 1;
  printf("%d\\n", x);
  return 0;
}`
    },
    {
        id: 'L02',
        desc: 'tab em printf (8 colunas)',
        achado: 'OUT-04',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { printf("a\\tb\\n"); return 0; }`
    },
    {
        id: 'L03',
        desc: 'printf com HTML',
        achado: 'OUT-01',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { printf("<b>x</b> & <i>y</i>\\n"); return 0; }`
    },
    {
        id: 'L04',
        desc: '%s com \\n dentro do argumento',
        achado: 'OUT-03',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { printf("%s", "linha1\\nlinha2\\n"); return 0; }`
    },
    {
        id: 'L05',
        desc: 'literal largo L"x"',
        achado: 'LEX-02',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#include <wchar.h>
int main() { int n = sizeof(L"ab"); printf("%d\\n", n > 0); return 0; }`
    },
    {
        id: 'L06',
        desc: 'NaN passa por fabs, fmin e fmax como no C99',
        achado: 'LIB-07',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#include <math.h>
int main() {
    double n = sqrt(-1.0);
    printf("%f %f %f %.2f\\n", fabs(n), fmin(n, 2.0), fmax(1.0, n), fabs(n));
    printf("%f %f %f\\n", hypot(3, 4), trunc(-2.7), log2(8));
    return 0;
}`
    },
    {
        id: 'D01',
        desc: 'literal 08 (octal inválido)',
        achado: 'LEX-03',
        espera: 'erro',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int x = 08; printf("%d\\n", x); return 0; }`
    },
    {
        id: 'D02',
        desc: 'printf com argumento faltando',
        achado: 'OUT-07',
        espera: 'aviso',
        avisoContem: "o formato pede 1 valor(es), mas a chamada passa 0",
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { printf("%d\\n"); return 0; }`
    },
    {
        id: 'D03',
        desc: 'printf %d recebendo double',
        achado: 'OUT-07',
        espera: 'aviso',
        avisoContem: "%d espera um inteiro, mas o 1º valor é double",
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { double x = 3.7; printf("%d\\n", x); return 0; }`
    },
    {
        id: 'D04',
        desc: 'printf %f recebendo int',
        achado: 'OUT-07',
        espera: 'aviso',
        avisoContem: "%f espera double, mas o 1º valor é int",
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int x = 5; printf("%f\\n", x); return 0; }`
    },
    {
        id: 'D05',
        desc: 'leitura de variável não inicializada',
        achado: 'INT-17',
        espera: 'aviso',
        avisoContem: "'x' foi lida antes de receber um valor",
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int x; printf("%d\\n", x + 1); return 0; }`
    },
    {
        id: 'D06',
        desc: 'redeclaração no mesmo escopo',
        achado: 'INT-17',
        espera: 'erro',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int x = 1; int x = 2; printf("%d\\n", x); return 0; }`
    },
    {
        id: 'D07',
        desc: 'recursão profunda corrompe heap (colisão stack/heap)',
        achado: 'INT-16',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#include <stdlib.h>
int f(int n) { int a = n; int b = n; if (n == 0) return 0; return f(n - 1) + a - b; }
int main() { int *p = malloc(sizeof(int)); *p = 42; f(600); printf("%d\\n", *p); return 0; }`
    },
    {
        id: 'D08',
        desc: 'abs(-2.5)',
        achado: 'controle',
        espera: 'gcc',
        falhaConhecida: false,
        code: `#include <stdio.h>
#include <stdlib.h>
int main() { printf("%d\\n", abs(-2.5)); return 0; }`
    },
    {
        id: 'D09',
        desc: 'v[3] em int v[3] (detecção OK?)',
        achado: 'controle',
        espera: 'erro',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { int v[3]; v[3] = 1; printf("x\\n"); return 0; }`
    },
    {
        id: 'D10',
        desc: 'retorna endereço de variável local',
        achado: 'aviso de ponteiro solto',
        espera: 'erro',
        falhaConhecida: false,
        code: `#include <stdio.h>
int *f() { int x = 5; return &x; }
int main() { int *p = f(); printf("%d\\n", *p); return 0; }`
    },
    {
        id: 'D11',
        desc: 'função sem return usada como valor',
        achado: 'aviso de retorno ausente',
        espera: 'aviso',
        avisoContem: "terminou sem return",
        falhaConhecida: false,
        code: `#include <stdio.h>
int f(int x) { if (x > 0) return 1; }
int main() { printf("%d\\n", f(-1) == 0); return 0; }`
    },
    {
        id: 'D12',
        desc: 'chamada de função inexistente',
        achado: 'controle',
        espera: 'erro',
        falhaConhecida: false,
        code: `#include <stdio.h>
int main() { prinf("oi\\n"); return 0; }`
    }
];
