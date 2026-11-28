// Programas típicos de disciplina introdutória, comparados com o gcc.
// Cobrem as correções de 28/11/2026: declarações, inicializadores, tipos,
// char numérico, ponteiros, structs compostas e entrada pelo teclado.
// 'entrada' é o que o programa recebe na entrada padrão.
module.exports = [
    {
        id: 'media-com-scanf',
        entrada: '7 8.5\n',
        code: `#include <stdio.h>
int main(void) {
    int nota1; float nota2;
    printf("Digite as notas: ");
    scanf("%d %f", &nota1, &nota2);
    float media = (nota1 + nota2) / 2;
    printf("Media: %.2f\\n", media);
    if (media >= 7.0) printf("Aprovado\\n"); else printf("Reprovado\\n");
    return 0;
}`
    },
    {
        id: 'soma-ate-eof',
        entrada: '1 2 3\n4 5\n',
        code: `#include <stdio.h>
int main() {
    int x, soma = 0, n = 0;
    while (scanf("%d", &x) == 1) { soma += x; n++; }
    printf("%d numeros, soma %d\\n", n, soma);
    return 0;
}`
    },
    {
        id: 'getchar-conta-vogais',
        entrada: 'Programacao em C\n',
        code: `#include <stdio.h>
#include <ctype.h>
int main() {
    int c, vogais = 0, letras = 0;
    while ((c = getchar()) != EOF && c != '\\n') {
        if (isalpha(c)) letras++;
        switch (tolower(c)) { case 'a': case 'e': case 'i': case 'o': case 'u': vogais++; }
    }
    printf("%d letras, %d vogais\\n", letras, vogais);
    return 0;
}`
    },
    {
        id: 'fgets-e-strlen',
        entrada: 'Maria Silva\n30\n',
        code: `#include <stdio.h>
#include <string.h>
int main() {
    char nome[50]; int idade;
    fgets(nome, sizeof(nome), stdin);
    nome[strlen(nome) - 1] = '\\0';
    scanf("%d", &idade);
    printf("[%s] tem %d anos e %d letras\\n", nome, idade, (int)strlen(nome));
    return 0;
}`
    },
    {
        id: 'scanf-char-e-string',
        entrada: 'S Joao 1.75\n',
        code: `#include <stdio.h>
int main() {
    char opcao; char nome[20]; double altura;
    int lidos = scanf(" %c %19s %lf", &opcao, nome, &altura);
    printf("%d itens: %c, %s, %.2f\\n", lidos, opcao, nome, altura);
    return 0;
}`
    },
    {
        id: 'vetor-maior-menor',
        code: `#include <stdio.h>
#define N 6
int main() {
    int v[N] = {7, -3, 12, 0, 12, 5};
    int maior = v[0], menor = v[0], i;
    for (i = 1; i < N; i++) {
        if (v[i] > maior) maior = v[i];
        if (v[i] < menor) menor = v[i];
    }
    printf("maior=%d menor=%d\\n", maior, menor);
    return 0;
}`
    },
    {
        id: 'bubble-sort-com-funcao',
        code: `#include <stdio.h>
void troca(int *a, int *b) { int t = *a; *a = *b; *b = t; }
void ordena(int v[], int n) {
    for (int i = 0; i < n - 1; i++)
        for (int j = 0; j < n - 1 - i; j++)
            if (v[j] > v[j + 1]) troca(&v[j], &v[j + 1]);
}
int main() {
    int v[] = {5, 1, 4, 2, 8, 0};
    int n = sizeof(v) / sizeof(v[0]);
    ordena(v, n);
    for (int i = 0; i < n; i++) printf("%d ", v[i]);
    printf("\\n");
    return 0;
}`
    },
    {
        id: 'matriz-soma-diagonal',
        code: `#include <stdio.h>
int somaDiagonal(int m[][3], int n) {
    int s = 0;
    for (int i = 0; i < n; i++) s += m[i][i];
    return s;
}
int main() {
    int m[3][3] = {{1, 2, 3}, {4, 5, 6}, {7, 8, 9}};
    int t[2][3] = {1, 2, 3, 4, 5, 6};
    printf("%d %d %d\\n", somaDiagonal(m, 3), t[1][0], m[2][1]);
    return 0;
}`
    },
    {
        id: 'string-invertida-e-palindromo',
        code: `#include <stdio.h>
#include <string.h>
int ehPalindromo(const char *s) {
    int i = 0, j = strlen(s) - 1;
    while (i < j) { if (s[i] != s[j]) return 0; i++; j--; }
    return 1;
}
int main() {
    char palavra[] = "radar";
    char copia[20];
    int n = strlen(palavra);
    for (int i = 0; i < n; i++) copia[i] = palavra[n - 1 - i];
    copia[n] = '\\0';
    printf("%s -> %s (%d)\\n", palavra, copia, ehPalindromo(palavra));
    printf("%d\\n", ehPalindromo("ifsc"));
    return 0;
}`
    },
    {
        id: 'maiusculas-com-ponteiro',
        code: `#include <stdio.h>
#include <ctype.h>
int main() {
    char frase[] = "ola, mundo!";
    for (char *p = frase; *p != '\\0'; p++) *p = toupper(*p);
    printf("%s\\n", frase);
    return 0;
}`
    },
    {
        id: 'contagem-de-caracteres',
        code: `#include <stdio.h>
int main() {
    char s[] = "banana";
    int contagem[26] = {0};
    for (int i = 0; s[i]; i++) contagem[s[i] - 'a']++;
    for (int i = 0; i < 26; i++) if (contagem[i]) printf("%c=%d ", 'a' + i, contagem[i]);
    printf("\\n");
    return 0;
}`
    },
    {
        id: 'struct-aluno-com-vetor',
        code: `#include <stdio.h>
#include <string.h>
typedef struct {
    char nome[20];
    float notas[3];
} Aluno;
float media(Aluno a) { return (a.notas[0] + a.notas[1] + a.notas[2]) / 3; }
int main() {
    Aluno turma[2] = {{"Ana", {8, 9, 10}}, {"Bruno", {5, 6.5, 7}}};
    strcpy(turma[1].nome, "Beto");
    for (int i = 0; i < 2; i++) printf("%s: %.2f\\n", turma[i].nome, media(turma[i]));
    printf("%d\\n", (int)sizeof(Aluno));
    return 0;
}`
    },
    {
        id: 'struct-aninhada-e-ponteiro',
        code: `#include <stdio.h>
struct Data { int dia, mes, ano; };
struct Pessoa { char nome[16]; struct Data nascimento; };
void aniversario(struct Pessoa *p) { p->nascimento.ano++; }
int main() {
    struct Pessoa p = {"Lia", {15, 3, 2000}};
    aniversario(&p);
    struct Data *d = &p.nascimento;
    printf("%s %02d/%02d/%d\\n", p.nome, d->dia, d->mes, d->ano);
    return 0;
}`
    },
    {
        id: 'lista-encadeada',
        code: `#include <stdio.h>
#include <stdlib.h>
typedef struct No { int valor; struct No *prox; } No;
No *insere(No *inicio, int v) {
    No *novo = (No *) malloc(sizeof(No));
    novo->valor = v; novo->prox = inicio;
    return novo;
}
int main() {
    No *lista = NULL;
    for (int i = 1; i <= 4; i++) lista = insere(lista, i * 10);
    int soma = 0;
    for (No *p = lista; p != NULL; p = p->prox) { printf("%d ", p->valor); soma += p->valor; }
    printf("| soma %d\\n", soma);
    while (lista) { No *t = lista; lista = lista->prox; free(t); }
    return 0;
}`
    },
    {
        id: 'vetor-dinamico',
        code: `#include <stdio.h>
#include <stdlib.h>
int main() {
    int n = 5;
    int *v = malloc(n * sizeof(int));
    for (int i = 0; i < n; i++) v[i] = i * i;
    v = realloc(v, 2 * n * sizeof(int));
    for (int i = n; i < 2 * n; i++) *(v + i) = -i;
    int *fim = v + 2 * n;
    for (int *p = v; p < fim; p++) printf("%d ", *p);
    printf("| %ld\\n", (long)(fim - v));
    free(v);
    return 0;
}`
    },
    {
        id: 'recursao-fatorial-fibonacci',
        code: `#include <stdio.h>
long fatorial(int n) { return n <= 1 ? 1 : n * fatorial(n - 1); }
int fib(int n) { if (n < 2) return n; return fib(n - 1) + fib(n - 2); }
int main() {
    printf("%ld %d\\n", fatorial(15), fib(15));
    return 0;
}`
    },
    {
        id: 'divisao-inteira-e-real',
        code: `#include <stdio.h>
int main() {
    int a = 7, b = 2;
    double r1 = a / b, r2 = (double)a / b, r3 = a / 2.0;
    float f = 1.0f / 3;
    printf("%.2f %.2f %.2f %d %d\\n", r1, r2, r3, a % b, -a / b);
    printf("%.10f %.3e %g\\n", f, 12345.678, 0.5);
    a /= 2; b *= 3.7;
    printf("%d %d\\n", a, b);
    return 0;
}`
    },
    {
        id: 'unsigned-e-overflow',
        code: `#include <stdio.h>
int main() {
    unsigned char c = 250;
    c += 10;
    short s = 32767; s++;
    unsigned int u = 3;
    int negativo = -1;
    printf("%d %d %u\\n", c, s, u - 5);
    if (negativo < u) printf("menor\\n"); else printf("maior (conversao para unsigned)\\n");
    printf("%d %x %o\\n", 1 << 10, 255, 8);
    return 0;
}`
    },
    {
        id: 'char-aritmetica-cifra',
        code: `#include <stdio.h>
int main() {
    char msg[] = "abcxyz";
    for (int i = 0; msg[i] != '\\0'; i++) msg[i] = 'a' + (msg[i] - 'a' + 3) % 26;
    printf("%s %d %c\\n", msg, 'A' + 1, 66);
    return 0;
}`
    },
    {
        id: 'static-global-e-enum',
        code: `#include <stdio.h>
enum Estado { PARADO, ANDANDO = 5, CORRENDO };
int chamadas = 0;
int proximoId(void) { static int id = 100; chamadas++; return id++; }
int main() {
    enum Estado e = CORRENDO;
    proximoId(); proximoId();
    int id = proximoId();
    printf("%d %d %d %d\\n", e, id, chamadas, PARADO);
    return 0;
}`
    },
    {
        id: 'switch-com-fallthrough-e-default',
        code: `#include <stdio.h>
int main() {
    for (int i = 0; i < 4; i++) {
        switch (i) {
            case 0: printf("zero ");
            case 1: printf("um "); break;
            default: printf("outro ");
        }
    }
    printf("\\n");
    return 0;
}`
    },
    {
        id: 'do-while-e-continue',
        code: `#include <stdio.h>
int main() {
    int i = 0, somaImpares = 0;
    do {
        i++;
        if (i % 2 == 0) continue;
        somaImpares += i;
    } while (i < 9);
    printf("%d\\n", somaImpares);
    return 0;
}`
    },
    {
        id: 'ponteiro-para-ponteiro',
        code: `#include <stdio.h>
void zera(int **pp) { **pp = 0; *pp = NULL; }
int main() {
    int x = 42; int *p = &x; int **pp = &p;
    printf("%d %d\\n", *p, **pp);
    zera(pp);
    printf("%d %d\\n", x, p == NULL);
    return 0;
}`
    },
    {
        id: 'vetor-de-strings',
        code: `#include <stdio.h>
#include <string.h>
int main() {
    char nomes[3][10] = {"Ana", "Bia", "Caio"};
    const char *dias[] = {"seg", "ter", "qua"};
    strcat(nomes[0], "lu");
    for (int i = 0; i < 3; i++) printf("%s/%s ", nomes[i], dias[i]);
    printf("%d\\n", strcmp(nomes[1], "Bia") == 0);
    return 0;
}`
    },
    {
        id: 'sprintf-e-atoi',
        code: `#include <stdio.h>
#include <stdlib.h>
int main() {
    char buf[32];
    sprintf(buf, "%d-%05.1f-%s", 42, 3.14159, "ok");
    printf("[%s] %d %d\\n", buf, atoi("123abc"), atoi(buf));
    return 0;
}`
    },
    {
        id: 'operadores-bit-a-bit',
        code: `#include <stdio.h>
int main() {
    unsigned int flags = 0;
    flags |= 1 << 3;
    flags |= 1 << 0;
    flags &= ~(1u << 0);
    printf("%u %d %d\\n", flags, (flags >> 3) & 1, ~5);
    return 0;
}`
    },
    {
        id: 'comma-e-ternario',
        code: `#include <stdio.h>
int main() {
    int i, j, maiores = 0;
    for (i = 0, j = 10; i < j; i++, j--) maiores += (i * j > 20) ? 1 : 0;
    double x = i > 4 ? 1 : 2.5;
    printf("%d %d %d %.1f\\n", i, j, maiores, x);
    return 0;
}`
    },
    {
        id: 'rand-com-semente',
        code: `#include <stdio.h>
#include <stdlib.h>
int main() {
    srand(2024);
    for (int i = 0; i < 5; i++) printf("%d ", rand() % 100);
    printf("\\n");
    return 0;
}`
    },
    {
        id: 'acentos-em-utf8',
        code: `#include <stdio.h>
#include <string.h>
int main() {
    char s[] = "ação";
    printf("%s tem %d bytes\\n", s, (int)strlen(s));
    printf("Média: %.1f\\n", 9.5);
    return 0;
}`
    },
    {
        id: 'sem-entrada-scanf-devolve-eof',
        code: `#include <stdio.h>
int main() {
    int x = -7;
    int r = scanf("%d", &x);
    printf("%d %d %d\\n", r, x, r == EOF);
    return 0;
}`
    },
];
