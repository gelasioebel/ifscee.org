import { describe, test, expect } from 'vitest';
import { createRequire } from 'node:module';

// Inteiros de 64 bits exatos e NaN com sinal: cada programa roda no IFSCee e no gcc
// (x86-64, glibc), e a saída tem de ser idêntica, dígito por dígito.
const require = createRequire(import.meta.url);
const { runC } = require('./helpers/run-interpreter.js');
const { rodaGccDetalhado } = require('./helpers/run-gcc.js');

const CASOS = [
    {
        nome: 'fatorial até 20! e Fibonacci até F(92) sem perder dígitos',
        codigo: `#include <stdio.h>
int main(void) {
    unsigned long long fat = 1;
    for (int i = 1; i <= 20; i++) { fat *= i; printf("%2d! = %llu\\n", i, fat); }
    long long a = 0, b = 1;
    for (int i = 0; i < 92; i++) { long long t = a + b; a = b; b = t; }
    printf("F(92) = %lld\\n", a);
    unsigned long long memo[94] = {0, 1};
    for (int i = 2; i < 94; i++) memo[i] = memo[i - 1] + memo[i - 2];
    printf("F(93) = %llu\\n", memo[93]);
    return 0;
}`,
    },
    {
        nome: 'limites do limits.h, volta dos 64 bits e formatos %llx, %llo e larguras',
        codigo: `#include <stdio.h>
#include <limits.h>
#include <stdint.h>
int main(void) {
    printf("%lld %lld\\n%llu %lu %lu\\n", LLONG_MAX, LLONG_MIN, ULLONG_MAX, ULONG_MAX, (unsigned long)SIZE_MAX);
    printf("%ld %ld\\n", LONG_MAX, LONG_MIN);
    printf("%llx %llo %#llX %#llo\\n", ULLONG_MAX, ULLONG_MAX, 0xDEADBEEFCAFEBABEULL, 01777777777777777777777ULL);
    unsigned long long u = ULLONG_MAX; u++;
    long long m = LLONG_MAX; m++;
    printf("ULLONG_MAX + 1 = %llu, LLONG_MAX + 1 = %lld\\n", u, m);
    printf("[%25lld] [%-22llu] [%+lld] [%025lld] [%.22lld]\\n", LLONG_MIN, ULLONG_MAX, LLONG_MAX, LLONG_MIN, 1234567890123456789LL);
    printf("%d %d %d\\n", -1 < 0ULL, LLONG_MAX > ULLONG_MAX / 3, ULLONG_MAX == 18446744073709551615ULL);
    printf("%zu %zu %zu\\n", sizeof(9223372036854775807), sizeof(0xFFFFFFFFFFFFFFFF), sizeof(4294967295));
    return 0;
}`,
    },
    {
        nome: 'hash djb2 em unsigned long e gerador congruencial em unsigned long long',
        codigo: `#include <stdio.h>
unsigned long djb2(const char *s) {
    unsigned long hash = 5381;
    for (int i = 0; s[i] != '\\0'; i++) hash = ((hash << 5) + hash) + (unsigned char)s[i];
    return hash;
}
int main(void) {
    const char *palavras[] = {"estrutura", "de", "dados", "tabela hash com encadeamento"};
    for (int i = 0; i < 4; i++) printf("%-30s %20lu %3lu\\n", palavras[i], djb2(palavras[i]), djb2(palavras[i]) % 101);
    unsigned long long semente = 42;
    for (int i = 0; i < 4; i++) {
        semente = semente * 6364136223846793005ULL + 1442695040888963407ULL;
        printf("%llu %u\\n", semente, (unsigned)(semente >> 33));
    }
    return 0;
}`,
    },
    {
        nome: 'deslocamentos, operações bit a bit, divisão, resto e conversões',
        codigo: `#include <stdio.h>
#include <limits.h>
#include <stdlib.h>
int main(void) {
    unsigned long long x = 1ULL << 63;
    printf("%llu %llu %lld %llx\\n", x, x >> 3, (long long)x >> 3, ~x);
    long long y = 0x0123456789ABCDEFLL;
    printf("%llx %llx %llx %llx\\n", y & 0xFFFF0000FFFF0000LL, y | 0xF, y ^ -1LL, (unsigned long long)y << 4);
    long long n = LLONG_MAX; int soma = 0;
    while (n > 0) { soma += n % 10; n /= 10; }
    printf("soma dos dígitos de LLONG_MAX: %d\\n", soma);
    long long q = -9223372036854775807LL;
    printf("%lld %lld %lld %lld\\n", q / 2, q % 2, q / -10, -7LL % 3);
    printf("%.0f %f %lld %llu\\n", (double)ULLONG_MAX, (double)(LLONG_MAX - 1), (long long)1e18 + 1, (unsigned long long)-1);
    printf("%d %d %u %hd\\n", (int)LLONG_MAX, (unsigned char)ULLONG_MAX, (unsigned)0x123456789ULL, (short)0x10007LL);
    long long v[3] = {LLONG_MAX, LLONG_MIN, 1};
    long long *p = v;
    printf("%lld %lld %lld\\n", *(p + 1), p[0] - p[2], llabs(LLONG_MIN + 1));
    long long c = 1; c <<= 62; c += c - 1; printf("%lld\\n", c);
    switch (ULLONG_MAX) { case -1: printf("case -1 casa com ULLONG_MAX\\n"); break; default: printf("default\\n"); }
    return 0;
}`,
    },
    {
        nome: 'scanf, strtol, strtoull e atoll com números grandes',
        entrada: '9223372036854775807 18446744073709551615 -9223372036854775808 18446744073709551615 4294967297 -1 70000\n99999999999999999999 99999999999999999999 ffffffffffffffff 0x7fffffffffffffff\n',
        codigo: `#include <stdio.h>
#include <stdlib.h>
int main(void) {
    long long a; unsigned long long b; long c; unsigned long d; int e; unsigned int f; short g;
    int r = scanf("%lld %llu %ld %lu %d %u %hd", &a, &b, &c, &d, &e, &f, &g);
    printf("%d: %lld %llu %ld %lu %d %u %hd\\n", r, a, b, c, d, e, f, g);
    r = scanf("%lld %llu %lx %lli", &a, &b, &d, &c);
    printf("%d: %lld %llu %lx %ld\\n", r, a, b, d, c);
    char *fim;
    long l = strtol("  -0x1fz", &fim, 0); printf("%ld [%s]\\n", l, fim);
    l = strtol("0777", &fim, 0); printf("%ld [%s]\\n", l, fim);
    l = strtol("zz", &fim, 36); printf("%ld [%s]\\n", l, fim);
    l = strtol("0xg", &fim, 16); printf("%ld [%s]\\n", l, fim);
    printf("%lu %llu\\n", strtoul("-1", NULL, 10), strtoull("18446744073709551615", NULL, 10));
    printf("%lld %lld %ld\\n", atoll("9223372036854775807"), strtoll("-9223372036854775809", NULL, 10), strtol("0x7fffffffffffffff", NULL, 0));
    printf("%d %d %ld\\n", atoi("99999999999"), atoi("  -12abc"), atol("99999999999999999999"));
    return 0;
}`,
    },
    {
        nome: 'NaN de operações inválidas sai como -nan; NAN, fabs e -(0.0/0.0) saem como nan',
        codigo: `#include <stdio.h>
#include <math.h>
#include <stdlib.h>
int main(void) {
    double z = 0.0, um = 1.0, inf = INFINITY;
    printf("0.0/0.0: %f  z/z: %f  -(z/z): %f\\n", 0.0 / 0.0, z / z, -(z / z));
    int n = 0; double soma = 0;
    printf("média de nada: %f\\n", soma / n);
    printf("sqrt(-1): %f  log(-1): %f  acos(2): %f  asin(2): %f  log10(-1): %f\\n", sqrt(-um), log(-um), acos(2 * um), asin(2 * um), log10(-um));
    printf("pow(-8, 1/3.): %f  fmod(1, 0): %f  sin(inf): %f\\n", pow(-8 * um, 1.0 / 3), fmod(um, z), sin(inf));
    printf("inf-inf: %f  0*inf: %f  inf/inf: %f\\n", inf - inf, z * inf, inf / inf);
    printf("NAN: %f  -NAN: %f  fabs(z/z): %f  copysign(NAN, -1): %f  nan(\\"\\"): %f\\n", NAN, -NAN, fabs(z / z), copysign(NAN, -1.0), nan(""));
    printf("atof: %f %f  strtod: %f\\n", atof("nan"), atof("-nan"), strtod("NaN", NULL));
    printf("%e %g %E %G %F %a %A\\n", z / z, z / z, z / z, z / z, z / z, z / z, NAN);
    printf("[%8f] [%-8f] [%+f] [% f] [%08f] [%+f] [%5.1f] [%+g]\\n", z / z, z / z, NAN, NAN, NAN, z / z, inf, inf);
    return 0;
}`,
    },
    {
        nome: 'NaN se propaga com o sinal do primeiro operando, como no x86',
        codigo: `#include <stdio.h>
#include <math.h>
int main(void) {
    double z = 0.0, a = -1, n1 = z / z, n2 = NAN;
    printf("%f %f %f %f\\n", n1 + 1, n2 + 1, n2 * 2, 1 - n2);
    printf("%f %f %f %f\\n", n1 + n2, n2 + n1, n2 - n1, n1 - n2);
    printf("%f %f %f %f %f\\n", n1 * -1, -1 * n1, n1 / -1, n1 * a, 0 - n1);
    printf("%f %f %f %f\\n", sqrt(n2), sqrt(n1), floor(n1), ceil(n2));
    printf("%f %f %f %f\\n", pow(n2, 0), pow(1, n2), pow(n1, n2), pow(n2, n1));
    printf("%f %f %f %f\\n", atan2(n1, n2), atan2(n2, n1), fmod(n1, n2), hypot(-INFINITY, n2));
    printf("%f %f %f\\n", fmin(n2, n1), fmax(n1, n2), fmax(1, n2));
    float f = n1, g = NAN;
    printf("float: %f %f %f %f %f\\n", f, g, f + 1, -f, sqrtf(g));
    n1++; n2--;
    printf("%f %f\\n", n1, n2);
    return 0;
}`,
    },
    {
        nome: 'comparações, verdade, classificação e conversões de NaN e infinito',
        codigo: `#include <stdio.h>
#include <math.h>
int main(void) {
    double z = 0.0, inf = INFINITY, n1 = z / z;
    float fm = -2.0f;
    printf("%d %d %d %d %d\\n", n1 == n1, n1 != n1, n1 < 1, n1 > 1, n1 >= n1);
    if (n1) printf("NaN é verdadeiro\\n");
    printf("!NaN = %d, (_Bool)NaN = %d\\n", !n1, (_Bool)n1);
    printf("%d %d %d %d\\n", isnan(n1), isnan(NAN), isnan(inf), isinf(-inf));
    printf("%d %d %d %d %d\\n", isfinite(1.5), isfinite(n1), signbit(n1), signbit(NAN), signbit(fm));
    printf("%d %ld %u %lu %d\\n", (int)n1, (long)n1, (unsigned)n1, (unsigned long)n1, (char)n1);
    printf("%d %d %ld %lu %lu\\n", (int)inf, (int)-inf, (long)inf, (unsigned long)inf, (unsigned long)-inf);
    printf("%f %f %f\\n", INFINITY, -INFINITY, HUGE_VAL);
    return 0;
}`,
    },
    {
        nome: 'scanf e strtod leem nan, -nan, inf e infinity',
        entrada: 'nan -nan INF -Infinity 1e40\n',
        codigo: `#include <stdio.h>
#include <stdlib.h>
int main(void) {
    double x, y, z, t; float w;
    int r = scanf("%lf %lf %lf %lf %f", &x, &y, &z, &t, &w);
    printf("%d: %f %f %f %f %f\\n", r, x, y, z, t, w);
    char *fim;
    double v = strtod("  -inf e mais", &fim); printf("%f [%s]\\n", v, fim);
    v = strtod("nan(123)x", &fim); printf("%f [%s]\\n", v, fim);
    v = strtod("INFINITYx", &fim); printf("%f [%s]\\n", v, fim);
    return 0;
}`,
    },
    {
        nome: '%a mostra a mantissa em hexadecimal, como a glibc',
        codigo: `#include <stdio.h>
int main(void) {
    double v[] = {3.0, 1.0, 0.1, -2.5, 0.0, -0.0, 1.9, 4.9e-324, 2.2250738585072014e-308, 1e308, 1.0 / 3};
    for (int i = 0; i < 11; i++) printf("%a|%A|%.0a|%.1a|%.3a|%.15a|%#.0a|%+a|%20a|%-15.2a|\\n", v[i], v[i], v[i], v[i], v[i], v[i], v[i], v[i], v[i], v[i]);
    float f = 0.1f;
    printf("%a\\n", f);
    return 0;
}`,
    },
];

describe('números: igual ao gcc', () => {
    for (const caso of CASOS) {
        test(caso.nome, () => {
            const ifscee = runC(caso.codigo, caso.entrada || '');
            const gcc = rodaGccDetalhado(caso.codigo, caso.entrada || '');
            expect(gcc.compilou, gcc.erro || '').toBe(true);
            expect(ifscee.erro).toBeNull();
            expect(ifscee.stdout).toBe(gcc.stdout);
            expect(ifscee.exitCode).toBe(gcc.codigoSaida);
        });
    }
});

describe('números: representação', () => {
    test('inteiros além de 2^53 viram BigInt só quando precisam', () => {
        const r = runC(`#include <stdio.h>
int main(void) { long long x = 9007199254740993LL; long long y = x - 9007199254740000LL; printf("%lld %lld\\n", x, y); return 0; }`);
        expect(r.stdout).toBe('9007199254740993 993\n');
    });

    test('divisão por zero em long long continua sendo erro', () => {
        const r = runC(`#include <stdio.h>
int main(void) { long long a = 9223372036854775807LL, b = 0; printf("%lld\\n", a / b); return 0; }`);
        expect(r.erro).toContain('DIVISÃO POR ZERO');
    });
});
