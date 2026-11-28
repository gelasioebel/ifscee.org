/**
 * IFSCee — interpretador de C99 passo a passo.
 *
 * Tipos são textos no formato da norma: "int", "unsigned char", "const char *",
 * "struct P", "int[3]" (array), "int[2][3]", "int[3] *" (ponteiro para array).
 *
 * A memória é um Map de endereço → valor, com um valor por objeto escalar no
 * endereço em que ele começa. Cada alteração entra num diário (endereço, valor
 * antigo, valor novo), que a interface usa para voltar e avançar no histórico
 * sem copiar a memória inteira a cada passo.
 */

// ═══════════════════════════════════════════════════════════════════════
// Texto em UTF-8: strings em C são bytes
// ═══════════════════════════════════════════════════════════════════════

const codificadorUtf8 = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function codificaUtf8(texto) {
    if (codificadorUtf8) return Array.from(codificadorUtf8.encode(String(texto)));
    const bytes = [];
    for (const ch of String(texto)) bytes.push(ch.charCodeAt(0) & 0xFF);
    return bytes;
}

function decodificaUtf8(bytes) {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(Uint8Array.from(bytes));
    return String.fromCharCode(...bytes);
}

function bytesParaBinario(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i] & 0xFF);
    return s;
}

function binarioParaBytes(s) {
    const bytes = new Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i) & 0xFF;
    return bytes;
}

// Byte → char com sinal, como o char do gcc em x86
const comoChar = (b) => (b << 24) >> 24;

// ═══════════════════════════════════════════════════════════════════════
// Inteiros de 64 bits exatos
// Um inteiro é um Number enquanto cabe exato (|v| ≤ 2^53 − 1) e um BigInt só
// acima disso, o que só acontece em long e long long. O caso comum continua
// rápido e cada valor tem uma só forma, então === e os Maps seguem corretos.
// ═══════════════════════════════════════════════════════════════════════
const MAIOR_SEGURO = BigInt(Number.MAX_SAFE_INTEGER);
const LONG_MIN_GRANDE = -(2n ** 63n);
const BIT_63 = 2n ** 63n;

function normalizaInteiro(b) {
    return b >= -MAIOR_SEGURO && b <= MAIOR_SEGURO ? Number(b) : b;
}

const comoBigInt = (v) => (typeof v === 'bigint' ? v : BigInt(v));

// Índices, tamanhos e deslocamentos: só precisam de Number
const inteiroPequeno = (v) => (typeof v === 'bigint' ? Number(v) : Math.trunc(Number(v)));

// ═══════════════════════════════════════════════════════════════════════
// NaN com sinal, como no x86-64. Uma operação inválida (0.0/0.0, sqrt(-1),
// inf − inf...) dá o NaN padrão do processador, que tem o bit de sinal ligado
// e sai no printf como -nan: o NaN do JavaScript faz esse papel. O NaN
// positivo (NAN, nan(""), atof("nan"), -(0.0/0.0), fabs) é o objeto abaixo:
// nas contas ele vale NaN, e cópia, conversão float/double e propagação o mantêm.
// ═══════════════════════════════════════════════════════════════════════
const NAN_POSITIVO = Object.freeze({ nanPositivo: true, valueOf() { return NaN; }, toString() { return 'nan'; } });

const ehNaN = (v) => v === NAN_POSITIVO || (typeof v === 'number' && Number.isNaN(v));

// Troca o sinal de um real: o gcc troca só o bit de sinal, inclusive no NaN
const negaReal = (v) => (v === NAN_POSITIVO ? NaN : (Number.isNaN(v) ? NAN_POSITIVO : -v));

// Valor real de um escalar: BigInt vira o double mais próximo; o NaN positivo continua ele mesmo
const comoReal = (v) => {
    if (v === null || v === undefined) return 0;
    if (typeof v === 'number' || v === NAN_POSITIVO) return v;
    return Number(v);
};

// NaN com o sinal pedido
const nanComSinal = (negativo) => (negativo ? NaN : NAN_POSITIVO);

// Texto de um escalar como o C mostraria (nan, -nan, inf, inteiros grandes sem perda)
function textoDoEscalar(v) {
    if (ehNaN(v)) return v === NAN_POSITIVO ? 'nan' : '-nan';
    if (v === Infinity) return 'inf';
    if (v === -Infinity) return '-inf';
    return String(v);
}

// ═══════════════════════════════════════════════════════════════════════
// Bytes de um escalar, como na memória do x86-64 (little-endian).
// A memória do IFSCee guarda um valor por escalar; fread, fwrite, memset e
// memcmp calculam os bytes na hora, com estas duas funções.
// ═══════════════════════════════════════════════════════════════════════
const visaoBytes = new DataView(new ArrayBuffer(16));

function bytesDoEscalar(valor, tipo) {
    const t = TypeSystem.limpa(tipo);
    const tamanho = TypeSystem.getSize(tipo);
    if (valor === null || valor === undefined) return new Array(tamanho).fill(0); // lixo: aqui, zeros
    if (t === 'float' || t === 'double') {
        if (ehNaN(valor)) { // o NaN do IFSCee guarda o sinal à parte
            const alto = valor === NAN_POSITIVO ? 0x7F : 0xFF;
            return t === 'float' ? [0, 0, 0xC0, alto] : [0, 0, 0, 0, 0, 0, 0xF8, alto];
        }
        if (t === 'float') visaoBytes.setFloat32(0, comoReal(valor), true);
        else visaoBytes.setFloat64(0, comoReal(valor), true);
        return Array.from({ length: tamanho }, (_, k) => visaoBytes.getUint8(k));
    }
    if (t === 'long double') return bytesDoLongDouble(comoReal(valor));
    const v = TypeSystem.ehPonteiro(tipo) ? inteiroPequeno(valor) : TypeSystem.cast(valor, t);
    const bytes = new Array(tamanho);
    if (tamanho <= 4) {
        for (let k = 0; k < tamanho; k++) bytes[k] = (v >>> (8 * k)) & 0xFF; // complemento de dois
        return bytes;
    }
    let b = BigInt.asUintN(64, comoBigInt(v));
    for (let k = 0; k < tamanho; k++) { bytes[k] = Number(b & 0xFFn); b >>= 8n; }
    return bytes;
}

function escalarDosBytes(bytes, tipo) {
    const t = TypeSystem.limpa(tipo);
    const tamanho = TypeSystem.getSize(tipo);
    if (t === 'float' || t === 'double') {
        for (let k = 0; k < tamanho; k++) visaoBytes.setUint8(k, bytes[k] || 0);
        const v = t === 'float' ? visaoBytes.getFloat32(0, true) : visaoBytes.getFloat64(0, true);
        return Number.isNaN(v) ? nanComSinal(((bytes[tamanho - 1] || 0) & 0x80) !== 0) : v;
    }
    if (t === 'long double') return longDoubleDosBytes(bytes);
    if (tamanho <= 4) {
        let v = 0;
        for (let k = tamanho - 1; k >= 0; k--) v = v * 256 + (bytes[k] || 0);
        return TypeSystem.ehPonteiro(tipo) ? v : TypeSystem.cast(v, t);
    }
    let b = 0n;
    for (let k = tamanho - 1; k >= 0; k--) b = (b << 8n) | BigInt(bytes[k] || 0);
    return TypeSystem.ehPonteiro(tipo) ? Number(b) : TypeSystem.cast(b, t);
}

// long double do gcc em x86-64: 80 bits do x87 (mantissa de 64 bits com o bit
// inteiro explícito, expoente de 15 bits) e 6 bytes de enchimento
function bytesDoLongDouble(v) {
    const bytes = new Array(16).fill(0);
    let expoente = 0, mantissa = 0n;
    if (ehNaN(v)) { expoente = 0x7FFF; mantissa = 0xC000000000000000n; }
    else if (v === Infinity || v === -Infinity) { expoente = 0x7FFF; mantissa = 1n << 63n; }
    else if (v !== 0) {
        visaoBytes.setFloat64(0, Math.abs(v));
        const alto = visaoBytes.getUint32(0), baixo = visaoBytes.getUint32(4);
        const e = (alto >>> 20) & 0x7FF;
        const m = (BigInt(alto & 0xFFFFF) << 32n) | BigInt(baixo);
        if (e === 0) { // subnormal no double: normaliza
            const bits = m.toString(2).length;
            mantissa = m << BigInt(64 - bits);
            expoente = bits - 1 - 1074 + 16383;
        } else {
            mantissa = ((1n << 52n) | m) << 11n;
            expoente = e - 1023 + 16383;
        }
    }
    for (let k = 0; k < 8; k++) bytes[k] = Number((mantissa >> BigInt(8 * k)) & 0xFFn);
    const sinalExpoente = (temSinalNegativo(v) ? 0x8000 : 0) | expoente;
    bytes[8] = sinalExpoente & 0xFF;
    bytes[9] = sinalExpoente >> 8;
    return bytes;
}

function longDoubleDosBytes(bytes) {
    let mantissa = 0n;
    for (let k = 7; k >= 0; k--) mantissa = (mantissa << 8n) | BigInt(bytes[k] || 0);
    const sinalExpoente = (bytes[8] || 0) | ((bytes[9] || 0) << 8);
    const negativo = (sinalExpoente & 0x8000) !== 0;
    const expoente = sinalExpoente & 0x7FFF;
    if (expoente === 0x7FFF) {
        if ((mantissa & ((1n << 63n) - 1n)) === 0n) return negativo ? -Infinity : Infinity;
        return nanComSinal(negativo);
    }
    if (mantissa === 0n) return negativo ? -0 : 0;
    const v = Number(mantissa) * 2 ** -63 * 2 ** (expoente - 16383);
    return negativo ? -v : v;
}

// ═══════════════════════════════════════════════════════════════════════
// Texto → número, como strtol, strtoul e strtod da glibc
// ═══════════════════════════════════════════════════════════════════════
const LONG_MAX_GRANDE = BIT_63 - 1n;
const ULONG_MAX_GRANDE = 2n ** 64n - 1n;

// Valor de strtol (ou de strtoul, se semSinal) para um texto já recortado,
// como "-123" ou "0x1F": acima do limite, strtol satura e strtoul também;
// um negativo em strtoul dá a volta (strtoul("-1") é ULONG_MAX).
function converteInteiro(texto, base, semSinal) {
    let s = String(texto).trim();
    let negativo = false;
    if (s[0] === '+' || s[0] === '-') { negativo = s[0] === '-'; s = s.slice(1); }
    if (base === 16 && /^0[xX]/.test(s)) s = s.slice(2);
    const rapido = parseInt(s, base);
    if (Number.isNaN(rapido)) return { valor: 0, estouro: false };
    let magnitude;
    if (rapido <= Number.MAX_SAFE_INTEGER) {
        if (!negativo) return { valor: rapido, estouro: false };
        if (!semSinal) return { valor: rapido === 0 ? 0 : -rapido, estouro: false };
        magnitude = BigInt(rapido);
    } else {
        // Exato com BigInt, saturando logo acima de 2^64 para não crescer à toa
        magnitude = 0n;
        const b = BigInt(base);
        for (const ch of s) {
            const d = parseInt(ch, 36);
            if (Number.isNaN(d) || d >= base) break;
            magnitude = magnitude * b + BigInt(d);
            if (magnitude > ULONG_MAX_GRANDE) magnitude = ULONG_MAX_GRANDE + 1n;
        }
    }
    let valor, estouro = false;
    if (semSinal) {
        if (magnitude > ULONG_MAX_GRANDE) { valor = ULONG_MAX_GRANDE; estouro = true; }
        else valor = negativo ? BigInt.asUintN(64, -magnitude) : magnitude;
    } else if (negativo) {
        if (magnitude > BIT_63) { valor = LONG_MIN_GRANDE; estouro = true; } else valor = -magnitude;
    } else if (magnitude > LONG_MAX_GRANDE) {
        valor = LONG_MAX_GRANDE; estouro = true;
    } else valor = magnitude;
    return { valor: normalizaInteiro(valor), estouro };
}

// strtol e parentes sobre o começo de um texto: { valor, usados, estouro }.
// Base 0 descobre a base pelo prefixo (0x → 16, 0 → 8). Sem dígitos, usados é 0.
function strtolPrefixo(s, base, semSinal) {
    let k = /^\s*[+-]?/.exec(s)[0].length;
    const sinal = s.slice(0, k).trim();
    let b = base;
    if ((b === 0 || b === 16) && /^0[xX][0-9a-fA-F]/.test(s.slice(k))) { b = 16; k += 2; }
    else if (b === 0) b = s[k] === '0' ? 8 : 10;
    if (b < 2 || b > 36) return { valor: 0, usados: 0, estouro: false };
    const inicio = k;
    while (k < s.length) {
        const d = parseInt(s[k], 36);
        if (Number.isNaN(d) || d >= b) break;
        k++;
    }
    if (k === inicio) return { valor: 0, usados: 0, estouro: false };
    const { valor, estouro } = converteInteiro(sinal + s.slice(inicio, k), b, semSinal);
    return { valor, usados: k, estouro };
}

// strtod sobre o começo de um texto: decimal, inf, infinity e nan (com sinal), { valor, usados }
function strtodPrefixo(s) {
    const espacos = /^\s*/.exec(s)[0].length;
    const resto = s.slice(espacos);
    let m = /^([+-]?)(infinity|inf|nan(?:\([0-9A-Za-z_]*\))?)/i.exec(resto);
    if (m) {
        const negativo = m[1] === '-';
        const valor = /^inf/i.test(m[2]) ? (negativo ? -Infinity : Infinity) : nanComSinal(negativo);
        return { valor, usados: espacos + m[0].length };
    }
    m = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(resto);
    if (m) return { valor: parseFloat(m[0]), usados: espacos + m[0].length };
    return { valor: 0, usados: 0 };
}

// Real lido pelo scanf (o texto já tem só o que foi consumido); null se não for número
function leReal(texto) {
    if (/^[+-]?inf/i.test(texto)) return { valor: texto[0] === '-' ? -Infinity : Infinity };
    if (/^[+-]?nan$/i.test(texto)) return { valor: nanComSinal(texto[0] === '-') };
    if (!/\d/.test(texto)) return null;
    return { valor: parseFloat(texto) };
}

// ═══════════════════════════════════════════════════════════════════════
// Sistema de tipos
// ═══════════════════════════════════════════════════════════════════════

// Tamanhos do gcc em Linux x86-64
const TAMANHOS_BASE = {
    'char': 1, 'signed char': 1, 'unsigned char': 1, '_Bool': 1, 'void': 1,
    'short': 2, 'unsigned short': 2,
    'int': 4, 'unsigned int': 4,
    'long': 8, 'unsigned long': 8, 'long long': 8, 'unsigned long long': 8,
    'float': 4, 'double': 8, 'long double': 16,
};

const TIPOS_CHAR = new Set(['char', 'signed char', 'unsigned char']);

// ═══════════════════════════════════════════════════════════════════════
// Formatação exata de double, como a glibc: o valor binário é expandido em
// decimal sem perda e só um empate exato arredonda para o dígito par.
// (toFixed e toExponential arredondam empates para cima e passam a usar
// notação científica a partir de 1e21.)
// ═══════════════════════════════════════════════════════════════════════
const visaoDouble = new DataView(new ArrayBuffer(8));

// |v| = inteiro / 10^escala, exatamente (v finito)
function decimalExato(v) {
    visaoDouble.setFloat64(0, Math.abs(v));
    const alto = visaoDouble.getUint32(0), baixo = visaoDouble.getUint32(4);
    const expoenteBruto = (alto >>> 20) & 0x7FF;
    let mantissa = (BigInt(alto & 0xFFFFF) << 32n) | BigInt(baixo);
    let expoente;
    if (expoenteBruto === 0) expoente = -1074; // subnormal
    else { mantissa |= 1n << 52n; expoente = expoenteBruto - 1075; }
    if (mantissa === 0n) return { inteiro: 0n, escala: 0 };
    while (expoente < 0 && (mantissa & 1n) === 0n) { mantissa >>= 1n; expoente++; }
    if (expoente >= 0) return { inteiro: mantissa << BigInt(expoente), escala: 0 };
    return { inteiro: mantissa * 5n ** BigInt(-expoente), escala: -expoente };
}

// inteiro / 10^corte, arredondado para o par nos empates exatos
function divideArredondando(inteiro, corte) {
    if (corte <= 0) return inteiro * 10n ** BigInt(-corte);
    const divisor = 10n ** BigInt(corte);
    let n = inteiro / divisor;
    const dobro = (inteiro % divisor) * 2n;
    if (dobro > divisor || (dobro === divisor && (n & 1n) === 1n)) n += 1n;
    return n;
}

// Bit de sinal (signbit): vale também para o NaN, que é negativo quando vem do JavaScript
const temSinalNegativo = (v) => {
    if (v === NAN_POSITIVO) return false;
    if (Number.isNaN(v)) return true;
    return v < 0 || Object.is(v, -0);
};

// %f: precisao casas depois da vírgula
function formataFixo(v, precisao) {
    const { inteiro, escala } = decimalExato(v);
    let s = divideArredondando(inteiro, escala - precisao).toString();
    if (precisao > 0) {
        s = s.padStart(precisao + 1, '0');
        s = `${s.slice(0, -precisao)}.${s.slice(-precisao)}`;
    }
    return (temSinalNegativo(v) ? '-' : '') + s;
}

// Notação científica com 'significativos' dígitos: { digitos, expoente }
function cientificaExata(v, significativos) {
    const { inteiro, escala } = decimalExato(v);
    if (inteiro === 0n) return { digitos: '0'.repeat(significativos), expoente: 0 };
    const tamanho = inteiro.toString().length;
    let expoente = tamanho - escala - 1;
    let n = divideArredondando(inteiro, tamanho - significativos);
    let digitos = n.toString();
    if (digitos.length > significativos) { digitos = digitos.slice(0, significativos); expoente++; } // 9,99 → 10,0
    return { digitos, expoente };
}

class TypeSystem {
    static structDefs = new Map();

    // Remove qualificadores e espaços extras: "const unsigned  int" → "unsigned int"
    static limpa(t) {
        if (!t) return 'int';
        return String(t).replace(/\b(const|volatile|restrict|static|extern|register|auto)\b/g, ' ').replace(/\s+/g, ' ').replace(/\s*\*/g, ' *').trim();
    }

    static ehArray(t) { return !!t && /\]\s*$/.test(t); }

    static ehPonteiro(t) {
        if (!t || this.ehArray(t)) return false;
        return /\*$/.test(this.limpa(t));
    }

    // "int[2][3]" → { elem: "int", dims: [2, 3] }
    static dimsDe(t) {
        const m = this.limpa(t).match(/^(.*?)((?:\[\d+\])+)$/);
        if (!m) return null;
        return { elem: m[1].trim(), dims: [...m[2].matchAll(/\[(\d+)\]/g)].map((x) => Number(x[1])) };
    }

    // Tipo do elemento de um array: "int[2][3]" → "int[3]"
    static elementoDe(t) {
        const a = this.dimsDe(t);
        if (!a) return null;
        return a.elem + a.dims.slice(1).map((n) => `[${n}]`).join('');
    }

    // Tipo apontado por um ponteiro (ou elemento de array): "const char *" → "const char"
    static apontado(t) {
        if (!t) return null;
        if (this.ehArray(t)) return this.elementoDe(t);
        const i = t.lastIndexOf('*');
        if (i < 0) return null;
        return t.slice(0, i).trim();
    }

    // Array decai para ponteiro para o primeiro elemento; função, para ponteiro para função
    static decai(t) {
        if (this.ehFuncao(t)) return t + ' *';
        if (!this.ehArray(t)) return t;
        return this.elementoDe(t) + ' *';
    }

    // Tipo de função: "int (int, int)"
    static ehFuncao(t) {
        if (!t || this.ehArray(t)) return false;
        return /\)$/.test(this.limpa(t));
    }

    // Tipo devolvido por um tipo de função: "int * (char)" → "int *"
    static tipoRetornoDeFuncao(t) {
        const l = this.limpa(t);
        let profundidade = 0;
        for (let i = l.length - 1; i >= 0; i--) {
            if (l[i] === ')') profundidade++;
            else if (l[i] === '(') { profundidade--; if (profundidade === 0) return l.slice(0, i).trim(); }
        }
        return 'int';
    }

    static ehStruct(t) {
        if (!t || this.ehArray(t)) return false;
        const l = this.limpa(t);
        return l.startsWith('struct ') && !l.includes('*');
    }

    static isStruct(t) { return this.ehStruct(t); }
    static isStructPtr(t) { return this.ehPonteiro(t) && this.limpa(t).startsWith('struct '); }

    // Texto de um escalar para a interface: nan, -nan, inf, -inf e inteiros grandes exatos
    static textoDoValor(v) { return textoDoEscalar(v); }

    static ehFloat(t) {
        if (!t || this.ehArray(t) || this.ehPonteiro(t)) return false;
        const l = this.limpa(t);
        return l === 'float' || l === 'double' || l === 'long double';
    }
    static isFloat(t) { return this.ehFloat(t); }

    static ehInteiro(t) {
        if (!t || this.ehArray(t) || this.ehPonteiro(t)) return false;
        const l = this.limpa(t);
        return l in TAMANHOS_BASE && !this.ehFloat(l) && l !== 'void';
    }

    static ehAritmetico(t) { return this.ehInteiro(t) || this.ehFloat(t); }
    static ehUnsigned(t) { return !this.ehPonteiro(t) && this.limpa(t).startsWith('unsigned'); }
    static ehChar(t) { return !this.ehArray(t) && !this.ehPonteiro(t) && TIPOS_CHAR.has(this.limpa(t)); }
    static ehVoid(t) { return this.limpa(t) === 'void'; }

    // const no nível de cima: "const int" e "char * const" sim; "const char *" não
    static isConst(t) {
        if (!t) return false;
        if (this.ehArray(t)) return this.isConst(this.dimsDe(t).elem);
        const i = t.lastIndexOf('*');
        if (i >= 0) return /\bconst\b/.test(t.slice(i + 1));
        return /\bconst\b/.test(t);
    }

    static pegaStructName(t) {
        if (!t) return null;
        return this.limpa(t).replace(/\[\d+\]/g, '').replace('struct ', '').replace(/\s*\*/g, '').trim();
    }

    static pegaStructDef(nome) { return this.structDefs.get(nome); }

    static getSize(t) {
        if (!t) return 4;
        if (this.ehArray(t)) {
            const a = this.dimsDe(t);
            return this.getSize(a.elem) * a.dims.reduce((x, y) => x * y, 1);
        }
        if (this.ehPonteiro(t)) return 8;
        const l = this.limpa(t);
        if (l.startsWith('struct ')) {
            const def = this.structDefs.get(l.slice(7).trim());
            if (!def) throw new Error(`⚠️ STRUCT INCOMPLETA: '${l}' foi usada antes de ser definida.`);
            return def.totalSize;
        }
        return l in TAMANHOS_BASE ? TAMANHOS_BASE[l] : 4;
    }

    static alinhamentoDe(t) {
        if (this.ehArray(t)) return this.alinhamentoDe(this.dimsDe(t).elem);
        if (this.ehPonteiro(t)) return 8;
        const l = this.limpa(t);
        if (l.startsWith('struct ')) {
            const def = this.structDefs.get(l.slice(7).trim());
            return def ? def.alinhamento : 1;
        }
        return Math.min(l in TAMANHOS_BASE ? TAMANHOS_BASE[l] : 4, 16) || 1;
    }

    // Promoção inteira: char, short e _Bool viram int nas contas
    static promove(t) {
        const l = this.limpa(t);
        if (['char', 'signed char', 'unsigned char', 'short', 'unsigned short', '_Bool'].includes(l)) return 'int';
        return l;
    }

    // Conversões aritméticas usuais
    static tipoComum(a, b) {
        const la = this.limpa(a), lb = this.limpa(b);
        if (la === 'long double' || lb === 'long double') return 'long double';
        if (la === 'double' || lb === 'double') return 'double';
        if (la === 'float' || lb === 'float') return 'float';
        const pa = this.promove(la), pb = this.promove(lb);
        if (pa === pb) return pa;
        const ordem = { 'int': 1, 'unsigned int': 1, 'long': 2, 'unsigned long': 2, 'long long': 3, 'unsigned long long': 3 };
        const ra = ordem[pa] || 1, rb = ordem[pb] || 1;
        const ua = pa.startsWith('unsigned'), ub = pb.startsWith('unsigned');
        if (ua === ub) return ra >= rb ? pa : pb;
        const [semSinal, comSinal] = ua ? [pa, pb] : [pb, pa];
        return (ordem[semSinal] || 1) >= (ordem[comSinal] || 1) ? semSinal : comSinal;
    }

    // Converte um valor para o tipo, como na atribuição em C
    static cast(valor, t) {
        if (valor === null || valor === undefined) return null;
        if (!t) return valor;
        if (this.ehPonteiro(t) || this.ehArray(t)) return typeof valor === 'number' ? valor : (Number(valor) || 0);
        const l = this.limpa(t);
        if (l.startsWith('struct ')) return valor;
        switch (l) {
            case '_Bool': return ehNaN(valor) || Number(valor) !== 0 ? 1 : 0; // NaN != 0, então vale 1
            case 'float': return valor === NAN_POSITIVO ? valor : Math.fround(comoReal(valor));
            case 'double': case 'long double': return comoReal(valor);
            case 'void': return null;
        }
        if (typeof valor === 'bigint') return this.castInteiroGrande(valor, l);
        let v = typeof valor === 'number' ? valor : Number(valor);
        if (!Number.isFinite(v)) return this.inteiroIndefinido(v, l);
        v = Math.trunc(v);
        switch (l) {
            case 'char': case 'signed char': return (v << 24) >> 24;
            case 'unsigned char': return v & 0xFF;
            case 'short': return (v << 16) >> 16;
            case 'unsigned short': return v & 0xFFFF;
            case 'int': return v | 0;
            case 'unsigned int': return v >>> 0;
            case 'long': case 'long long':
                if (Number.isSafeInteger(v)) return v + 0; // + 0 tira o -0 de Math.trunc(-0.5)
                // Só um double chega aqui fora da faixa exata, e ele já é inteiro.
                // Fora dos 64 bits, o cvttsd2si do x86 dá o "inteiro indefinido" (LONG_MIN).
                if (v >= 2 ** 63 || v < -(2 ** 63)) return LONG_MIN_GRANDE;
                return BigInt(v);
            case 'unsigned long': case 'unsigned long long':
                if (v >= 0 && v <= Number.MAX_SAFE_INTEGER) return v + 0;
                // Do double, o gcc converte por partes: a partir de 2^64 dá 0; abaixo de −2^63, 2^63
                if (v >= 2 ** 64) return 0;
                if (v < -(2 ** 63)) return BIT_63;
                return normalizaInteiro(BigInt.asUintN(64, BigInt(v)));
        }
        return v;
    }

    // BigInt para um tipo inteiro: corta os bits como o C (complemento de dois)
    static castInteiroGrande(b, l) {
        switch (l) {
            case 'char': case 'signed char': return Number(BigInt.asIntN(8, b));
            case 'unsigned char': return Number(BigInt.asUintN(8, b));
            case 'short': return Number(BigInt.asIntN(16, b));
            case 'unsigned short': return Number(BigInt.asUintN(16, b));
            case 'int': return Number(BigInt.asIntN(32, b));
            case 'unsigned int': return Number(BigInt.asUintN(32, b));
            case 'long': case 'long long': return normalizaInteiro(BigInt.asIntN(64, b));
            case 'unsigned long': case 'unsigned long long': return normalizaInteiro(BigInt.asUintN(64, b));
        }
        return normalizaInteiro(b);
    }

    // NaN ou infinito para inteiro: o cvttsd2si do x86 devolve o "inteiro indefinido"
    // (só o bit de sinal ligado), e os tipos menores ficam com os bits baixos dele
    static inteiroIndefinido(v, l) {
        switch (l) {
            case 'int': return -2147483648;
            case 'long': case 'long long': return LONG_MIN_GRANDE;
            case 'unsigned long': case 'unsigned long long': return v === Infinity ? 0 : BIT_63;
        }
        return 0;
    }

    /**
     * Registra uma struct (ou union) e calcula offsets com o alinhamento do gcc.
     * Cada campo: { name, type (tipo do elemento), tipoCompleto, offset, size, ehArray, arraySizes, totalLength }
     */
    static registraStruct(name, fields, ehUnion = false) {
        let offset = 0, tamanho = 0, alinhamento = 1;
        const layoutFields = [];
        for (const field of fields) {
            const dims = field.ehArray ? field.arraySizes : [];
            const tipoCompleto = field.fieldType + dims.map((n) => `[${n}]`).join('');
            const size = this.getSize(tipoCompleto);
            const al = this.alinhamentoDe(tipoCompleto);
            alinhamento = Math.max(alinhamento, al);
            const inicio = ehUnion ? 0 : Math.ceil(offset / al) * al;
            layoutFields.push({
                name: field.name,
                type: field.fieldType,
                tipoCompleto,
                offset: inicio,
                size,
                ehArray: dims.length > 0,
                arraySizes: dims,
                totalLength: dims.reduce((x, y) => x * y, 1),
            });
            if (ehUnion) tamanho = Math.max(tamanho, size);
            else { offset = inicio + size; tamanho = offset; }
        }
        tamanho = Math.ceil(tamanho / alinhamento) * alinhamento;
        const def = { name, fields: layoutFields, totalSize: tamanho, alinhamento, ehUnion };
        this.structDefs.set(name, def);
        return def;
    }

    static pegaCampo(structName, fieldName) {
        const def = this.structDefs.get(structName);
        if (!def) throw new Error(`⚠️ STRUCT NÃO DEFINIDA: '${structName}' não foi declarada.`);
        const field = def.fields.find((f) => f.name === fieldName);
        if (!field) {
            const available = def.fields.map((f) => f.name).join(', ');
            throw new Error(`⚠️ CAMPO NÃO ENCONTRADO: '${fieldName}' não existe em 'struct ${structName}'.\n💡 Campos disponíveis: ${available}`);
        }
        return field;
    }
}

// ═══════════════════════════════════════════════════════════════════════
// Memória: segmentos, alocações e diário de alterações
// ═══════════════════════════════════════════════════════════════════════

// Endereços de cada segmento: [início, fim)
const SEGMENTOS = {
    TEXTO: [100, 1000],      // endereços das funções, para ponteiros para função
    STACK: [1000, 1000000],
    HEAP: [1000000, 9000000],
    GLOBAL: [9000000, 10000000],
    RODATA: [10000000, Number.MAX_SAFE_INTEGER],
};
const PONTEIRO_DO_SEGMENTO = { STACK: 'stackPointer', HEAP: 'heapPointer', GLOBAL: 'globalPointer', RODATA: 'rodataPointer' };

class MemoryManager {
    constructor() {
        this.ram = new Map();
        this.allocations = new Map();
        this.stackPointer = SEGMENTOS.STACK[0];
        this.heapPointer = SEGMENTOS.HEAP[0];
        this.globalPointer = SEGMENTOS.GLOBAL[0];
        this.rodataPointer = SEGMENTOS.RODATA[0];
        this.pilhaDeAlocacoes = []; // endereços na stack, na ordem de alocação
        this.blocosHeap = [];       // { inicio, fim, ativo, zerado, escritos }, em ordem de endereço
        // Diário: {e, a, d} para a RAM; {m, a, d} para metadados; {f, ...} para arquivos
        this.diario = [];
        // Sistema de arquivos simulado: nome → bytes. Começa com os arquivos do painel Arquivos.
        this.arquivos = new Map();
        this.arquivosIniciais = new Map();
    }

    // ── Arquivos ─────────────────────────────────────────────────────

    carregaArquivos(mapa) {
        for (const [nome, bytes] of mapa) {
            this.arquivos.set(nome, bytes.slice());
            this.arquivosIniciais.set(nome, bytes.slice());
        }
    }

    // Troca o conteúdo inteiro (criar, truncar, apagar com undefined); guarda cópias
    trocaArquivo(nome, bytes) {
        const antes = this.arquivos.has(nome) ? this.arquivos.get(nome).slice() : undefined;
        if (bytes === undefined) this.arquivos.delete(nome);
        else this.arquivos.set(nome, bytes.slice());
        this.diario.push({ f: nome, a: antes, d: bytes === undefined ? undefined : bytes.slice() });
    }

    // Um byte na posição: sobrescreve, ou acrescenta no fim (a: undefined)
    escreveByteNoArquivo(nome, indice, byte) {
        if (!this.arquivos.has(nome)) this.trocaArquivo(nome, []);
        const dados = this.arquivos.get(nome);
        while (dados.length < indice) { // fseek além do fim: o buraco vira zeros
            dados.push(0);
            this.diario.push({ f: nome, i: dados.length - 1, a: undefined, d: 0 });
        }
        const antes = indice < dados.length ? dados[indice] : undefined;
        dados[indice] = byte;
        this.diario.push({ f: nome, i: indice, a: antes, d: byte });
    }

    // Marca que o programa usou o arquivo (o painel mostra só os usados)
    tocaArquivo(nome) { this.diario.push({ f: nome, t: 1 }); }

    // ── Alterações registradas no diário ─────────────────────────────

    poe(endereco, valor) {
        if (valor === undefined) valor = null;
        if (endereco >= SEGMENTOS.HEAP[0] && endereco < SEGMENTOS.HEAP[1]) {
            const bloco = this.blocoHeapEm(endereco);
            if (bloco) bloco.escritos.add(endereco);
        }
        const antes = this.ram.get(endereco);
        this.ram.set(endereco, valor);
        this.diario.push({ e: endereco, a: antes, d: valor });
    }

    tira(endereco) {
        if (!this.ram.has(endereco)) return;
        const antes = this.ram.get(endereco);
        this.ram.delete(endereco);
        this.diario.push({ e: endereco, a: antes, d: undefined });
    }

    poeMeta(endereco, meta) {
        const antes = this.allocations.get(endereco);
        const novo = meta ? Object.freeze({ ...meta }) : undefined;
        if (novo) this.allocations.set(endereco, novo);
        else this.allocations.delete(endereco);
        this.diario.push({ m: endereco, a: antes, d: novo });
        return novo;
    }

    // ── Reserva de espaço ────────────────────────────────────────────

    reserva(regiao, tamanho, alinhamento = 1) {
        const ponteiro = PONTEIRO_DO_SEGMENTO[regiao];
        let inicio = this[ponteiro];
        if (alinhamento > 1) inicio = Math.ceil(inicio / alinhamento) * alinhamento;
        const fim = inicio + Math.max(tamanho, 1);
        if (fim > SEGMENTOS[regiao][1]) {
            if (regiao === 'HEAP') return null;
            if (regiao === 'STACK') {
                throw new Error(`⚠️ ESTOURO DE PILHA (stack overflow): faltou espaço na stack para ${tamanho} bytes.\n💡 A stack do IFSCee tem cerca de 1 MB. Use malloc() para arrays muito grandes ou reveja a recursão.`);
            }
            throw new Error(`⚠️ MEMÓRIA ESGOTADA no segmento ${regiao} (${tamanho} bytes).`);
        }
        this[ponteiro] = fim;
        return inicio;
    }

    // Cria os espaços de cada escalar de um objeto (recursivo em arrays e structs)
    criaSlots(endereco, tipo) {
        if (TypeSystem.ehArray(tipo)) {
            const elem = TypeSystem.elementoDe(tipo);
            const tamanho = TypeSystem.getSize(elem);
            const n = TypeSystem.dimsDe(tipo).dims[0];
            if (!TypeSystem.ehArray(elem) && !TypeSystem.ehStruct(elem)) {
                for (let i = 0; i < n; i++) this.poe(endereco + i * tamanho, null);
            } else {
                for (let i = 0; i < n; i++) this.criaSlots(endereco + i * tamanho, elem);
            }
            return;
        }
        if (TypeSystem.ehStruct(tipo)) {
            const def = TypeSystem.pegaStructDef(TypeSystem.pegaStructName(tipo));
            if (!def) throw new Error(`⚠️ STRUCT NÃO DEFINIDA: '${TypeSystem.limpa(tipo)}'.`);
            for (const campo of def.fields) this.criaSlots(endereco + campo.offset, campo.tipoCompleto);
            return;
        }
        this.poe(endereco, null);
    }

    // Visita cada escalar de um objeto: fn(endereco, tipoEscalar)
    percorreEscalares(endereco, tipo, fn) {
        if (TypeSystem.ehArray(tipo)) {
            const elem = TypeSystem.elementoDe(tipo);
            const tamanho = TypeSystem.getSize(elem);
            const n = TypeSystem.dimsDe(tipo).dims[0];
            for (let i = 0; i < n; i++) this.percorreEscalares(endereco + i * tamanho, elem, fn);
            return;
        }
        if (TypeSystem.ehStruct(tipo)) {
            const def = TypeSystem.pegaStructDef(TypeSystem.pegaStructName(tipo));
            for (const campo of def.fields) this.percorreEscalares(endereco + campo.offset, campo.tipoCompleto, fn);
            return;
        }
        fn(endereco, tipo);
    }

    // Como percorreEscalares, mas só os escalares que tocam [de, ate): pula direto
    // para os elementos certos de um array grande
    percorreEscalaresEntre(endereco, tipo, de, ate, fn) {
        if (endereco >= ate || endereco + TypeSystem.getSize(tipo) <= de) return;
        if (TypeSystem.ehArray(tipo)) {
            const elem = TypeSystem.elementoDe(tipo);
            const tamanho = TypeSystem.getSize(elem);
            const n = TypeSystem.dimsDe(tipo).dims[0];
            const primeiro = Math.max(0, Math.floor((de - endereco) / tamanho));
            const ultimo = Math.min(n - 1, Math.floor((ate - 1 - endereco) / tamanho));
            for (let i = primeiro; i <= ultimo; i++) this.percorreEscalaresEntre(endereco + i * tamanho, elem, de, ate, fn);
            return;
        }
        if (TypeSystem.ehStruct(tipo)) {
            const def = TypeSystem.pegaStructDef(TypeSystem.pegaStructName(tipo));
            for (const campo of def.fields) this.percorreEscalaresEntre(endereco + campo.offset, campo.tipoCompleto, de, ate, fn);
            return;
        }
        fn(endereco, tipo);
    }

    metaDe(nome, tipo, regiao) {
        const meta = {
            region: regiao, name: nome, type: tipo, tipoCompleto: tipo,
            byteSize: TypeSystem.getSize(tipo), tamanhoTotal: TypeSystem.getSize(tipo),
            active: true, isConst: TypeSystem.isConst(tipo),
        };
        if (TypeSystem.ehArray(tipo)) {
            const a = TypeSystem.dimsDe(tipo);
            meta.isArray = true;
            meta.dimensions = a.dims;
            meta.totalLength = a.dims.reduce((x, y) => x * y, 1);
            meta.type = a.elem;                       // a interface mostra o tipo do elemento
            meta.byteSize = TypeSystem.getSize(a.elem);
            meta.isConst = TypeSystem.isConst(a.elem);
        } else if (TypeSystem.ehStruct(tipo)) {
            const def = TypeSystem.pegaStructDef(TypeSystem.pegaStructName(tipo));
            meta.isStruct = true;
            meta.structName = def.name;
            meta.fields = def.fields;
            meta.totalSize = def.totalSize;
            meta.ehUnion = def.ehUnion;
        }
        return meta;
    }

    // Aloca uma variável de qualquer tipo (escalar, ponteiro, array, struct)
    alocaVariavel(nome, tipo, regiao = 'STACK') {
        const tamanho = TypeSystem.getSize(tipo);
        const endereco = this.reserva(regiao, tamanho, TypeSystem.alinhamentoDe(tipo));
        this.criaSlots(endereco, tipo);
        this.poeMeta(endereco, this.metaDe(nome, tipo, regiao));
        if (regiao === 'STACK') this.pilhaDeAlocacoes.push(endereco);
        return endereco;
    }

    // Libera a stack de 'inicio' em diante (fim de escopo)
    liberaPilha(inicio) {
        while (this.pilhaDeAlocacoes.length > 0) {
            const endereco = this.pilhaDeAlocacoes[this.pilhaDeAlocacoes.length - 1];
            if (endereco < inicio) break;
            this.pilhaDeAlocacoes.pop();
            const meta = this.allocations.get(endereco);
            const tamanho = meta ? meta.tamanhoTotal : 0;
            for (let k = 0; k < tamanho; k++) this.tira(endereco + k);
            this.poeMeta(endereco, undefined);
        }
        this.stackPointer = Math.max(inicio, SEGMENTOS.STACK[0]);
    }

    // Compatibilidade com o código antigo
    freeStackRange(start) { this.liberaPilha(start); }

    // Bloco do heap: os bytes só entram no Map quando são escritos, então malloc grande não trava
    allocateHeap(tamanho, zerado = false, nome = null) {
        if (!(tamanho > 0)) return 0;
        tamanho = Math.trunc(tamanho);
        const endereco = this.reserva('HEAP', tamanho, 16);
        if (endereco === null) return 0; // heap esgotado: malloc devolve NULL
        this.blocosHeap.push({ inicio: endereco, fim: endereco + tamanho, ativo: true, zerado, escritos: new Set() });
        this.poeMeta(endereco, {
            region: 'HEAP', name: nome || `${zerado ? 'calloc' : 'malloc'}(${tamanho})`, type: 'void', tipoCompleto: `char[${tamanho}]`,
            isArray: true, dimensions: [tamanho], totalLength: tamanho, byteSize: 1,
            tamanhoBloco: tamanho, tamanhoTotal: tamanho, active: true, zerado, interno: !!nome,
        });
        return endereco;
    }

    // Bloco do heap que contém o endereço (busca binária: os blocos vêm em ordem)
    blocoHeapEm(endereco) {
        const blocos = this.blocosHeap;
        let a = 0, b = blocos.length - 1;
        while (a <= b) {
            const m = (a + b) >> 1;
            if (endereco < blocos[m].inicio) b = m - 1;
            else if (endereco >= blocos[m].fim) a = m + 1;
            else return blocos[m];
        }
        return null;
    }

    blocoHeapAtivoEm(endereco) {
        if (endereco < SEGMENTOS.HEAP[0] || endereco >= SEGMENTOS.HEAP[1]) return null;
        const bloco = this.blocoHeapEm(endereco);
        return bloco && bloco.ativo ? bloco : null;
    }

    // O endereço pertence a alguma variável ou bloco vivo?
    existe(endereco) {
        return this.ram.has(endereco) || !!this.blocoHeapAtivoEm(endereco);
    }

    freeHeapRange(endereco) {
        const meta = this.allocations.get(endereco);
        if (!meta || meta.region !== 'HEAP') return false;
        const bloco = this.blocoHeapEm(endereco);
        if (bloco) {
            for (const e of bloco.escritos) this.tira(e);
            bloco.escritos.clear();
            bloco.ativo = false;
        }
        this.poeMeta(endereco, { ...meta, active: false, liberado: true });
        return true;
    }

    allocateStringLiteral(texto, bytesProntos = null) {
        const bytes = bytesProntos || codificaUtf8(texto);
        const endereco = this.reserva('RODATA', bytes.length + 1);
        for (let k = 0; k < bytes.length; k++) this.poe(endereco + k, comoChar(bytes[k]));
        this.poe(endereco + bytes.length, 0);
        const escapado = texto.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\t/g, '\\t').replace(/"/g, '\\"');
        const resumo = escapado.length > 20 ? escapado.substring(0, 20) + '...' : escapado;
        this.poeMeta(endereco, {
            region: 'RODATA', name: `"${resumo}"`, type: 'char', tipoCompleto: `char[${bytes.length + 1}]`,
            isArray: true, dimensions: [bytes.length + 1], totalLength: bytes.length + 1,
            byteSize: 1, tamanhoTotal: bytes.length + 1, active: true, isConst: true,
        });
        return endereco;
    }

    // Literal largo L"...": um int por caractere
    allocateWideLiteral(texto, codigos) {
        const endereco = this.reserva('RODATA', (codigos.length + 1) * 4, 4);
        for (let k = 0; k < codigos.length; k++) this.poe(endereco + k * 4, codigos[k]);
        this.poe(endereco + codigos.length * 4, 0);
        this.poeMeta(endereco, {
            region: 'RODATA', name: `L"${texto.length > 20 ? texto.substring(0, 20) + '...' : texto}"`, type: 'int',
            tipoCompleto: `int[${codigos.length + 1}]`, isArray: true, dimensions: [codigos.length + 1],
            totalLength: codigos.length + 1, byteSize: 4, tamanhoTotal: (codigos.length + 1) * 4, active: true, isConst: true,
        });
        return endereco;
    }

    // ── Leitura e escrita ────────────────────────────────────────────

    read(endereco) {
        if (!this.ram.has(endereco)) {
            const bloco = this.blocoHeapAtivoEm(endereco);
            if (bloco) return bloco.zerado ? 0 : null;
            throw new Error(`⚠️ SEGMENTATION FAULT: leitura no endereço ${endereco} (0x${Number(endereco).toString(16).toUpperCase()}).\n${this.getAllocationInfo(endereco)}`);
        }
        return this.ram.get(endereco);
    }

    write(endereco, valor) {
        if (!this.ram.has(endereco) && !this.blocoHeapAtivoEm(endereco)) {
            throw new Error(`⚠️ SEGMENTATION FAULT: escrita no endereço ${endereco} (0x${Number(endereco).toString(16).toUpperCase()}).\n${this.getAllocationInfo(endereco)}`);
        }
        if (endereco >= SEGMENTOS.RODATA[0]) {
            throw new Error(`⚠️ ESCRITA EM LITERAL DE STRING: o endereço ${endereco} fica na área somente leitura.\n💡 Para alterar o texto, copie para um array: char s[] = "abc";`);
        }
        this.poe(endereco, valor);
    }

    // Bytes de uma string C até o terminador
    leBytes(endereco, limite = 1 << 20) {
        if (endereco === 0 || endereco === null) throw new Error('⚠️ NULL POINTER DEREFERENCE: string em ponteiro nulo.');
        if (!this.existe(endereco)) {
            throw new Error(`⚠️ SEGMENTATION FAULT: string no endereço ${endereco}, que não pertence a nenhuma variável.\n${this.getAllocationInfo(endereco)}`);
        }
        const bytes = [];
        let e = endereco;
        while (bytes.length < limite && this.existe(e)) {
            const v = this.read(e++);
            if (v === null) break;
            const b = typeof v === 'string' ? v.charCodeAt(0) : Number(v);
            if (b === 0) break;
            bytes.push(b & 0xFF);
        }
        return bytes;
    }

    readString(endereco) { return decodificaUtf8(this.leBytes(endereco)); }
    leStringBinaria(endereco) { return bytesParaBinario(this.leBytes(endereco)); }

    escreveBytes(endereco, bytes, comTerminador = true) {
        for (let k = 0; k < bytes.length; k++) this.write(endereco + k, comoChar(bytes[k]));
        if (comTerminador) this.write(endereco + bytes.length, 0);
    }

    writeString(endereco, texto) { this.escreveBytes(endereco, codificaUtf8(texto), true); }

    // Copia os escalares de um objeto para outro do mesmo tipo
    copiaBytes(destino, origem, tamanho) {
        const blocoOrigem = this.blocoHeapAtivoEm(origem);
        for (let k = 0; k < tamanho; k++) {
            if (!this.existe(destino + k)) continue;
            if (this.ram.has(origem + k)) this.write(destino + k, this.ram.get(origem + k));
            else if (blocoOrigem && blocoOrigem.zerado && origem + k < blocoOrigem.fim) this.write(destino + k, 0);
        }
    }

    // Alocação que contém o endereço (ou a mais próxima), para mensagens de erro
    alocacaoQueContem(endereco) {
        for (const [inicio, meta] of this.allocations) {
            const tamanho = meta.tamanhoTotal || meta.byteSize || 1;
            if (endereco >= inicio && endereco < inicio + tamanho) return { inicio, meta };
        }
        return null;
    }

    getAllocationInfo(endereco) {
        if (endereco === 0) return '💡 O ponteiro vale NULL (0).';
        const dono = this.alocacaoQueContem(endereco);
        if (dono) {
            if (dono.meta.liberado) return `💡 Esse endereço pertencia a ${dono.meta.name}, que já foi liberado com free().`;
            return `Dentro de ${dono.meta.name} (início em ${dono.inicio}, offset +${endereco - dono.inicio}).`;
        }
        let maisPerto = null, menor = Infinity;
        for (const [inicio, meta] of this.allocations) {
            if (!meta.active) continue;
            const d = Math.abs(endereco - inicio);
            if (d < menor) { menor = d; maisPerto = { inicio, meta }; }
        }
        if (maisPerto) {
            const offset = endereco - maisPerto.inicio;
            return `Endereço mais próximo: ${maisPerto.meta.name} em ${maisPerto.inicio} (offset: ${offset >= 0 ? '+' : ''}${offset} bytes)`;
        }
        return 'Nenhuma alocação próxima encontrada.';
    }
}

/**
 * Memória vista pela interface: reconstrói o estado de qualquer passo
 * aplicando ou desfazendo o diário, sem tocar na memória do interpretador.
 */
class VisaoMemoria {
    constructor(diario, arquivosIniciais = new Map()) {
        this.diario = diario;
        this.posicao = 0;
        this.ram = new Map();
        this.allocations = new Map();
        this.arquivos = new Map();
        for (const [nome, bytes] of arquivosIniciais) this.arquivos.set(nome, bytes.slice());
        this.toques = new Map(); // nome → quantas vezes o programa usou o arquivo até aqui
    }

    irPara(alvo) {
        const d = this.diario;
        if (alvo > d.length) alvo = d.length;
        while (this.posicao < alvo) this.aplica(d[this.posicao++], 'd');
        while (this.posicao > alvo) this.aplica(d[--this.posicao], 'a');
    }

    aplica(registro, lado) {
        if (registro.f !== undefined) { this.aplicaArquivo(registro, lado); return; }
        const valor = registro[lado];
        if (registro.m !== undefined) {
            if (valor === undefined) this.allocations.delete(registro.m);
            else this.allocations.set(registro.m, valor);
        } else if (valor === undefined) {
            this.ram.delete(registro.e);
        } else {
            this.ram.set(registro.e, valor);
        }
    }

    aplicaArquivo(registro, lado) {
        const nome = registro.f;
        if (registro.t) {
            const n = (this.toques.get(nome) || 0) + (lado === 'd' ? 1 : -1);
            if (n > 0) this.toques.set(nome, n); else this.toques.delete(nome);
            return;
        }
        if (registro.i !== undefined) {
            const dados = this.arquivos.get(nome);
            if (!dados) return;
            if (lado === 'd') dados[registro.i] = registro.d;
            else if (registro.a === undefined) dados.length = registro.i;
            else dados[registro.i] = registro.a;
            return;
        }
        const valor = registro[lado];
        if (valor === undefined) this.arquivos.delete(nome);
        else this.arquivos.set(nome, valor.slice());
    }

    read(endereco) { return this.ram.has(endereco) ? this.ram.get(endereco) : null; }
}

// ═══════════════════════════════════════════════════════════════════════
// Ambiente (tabela de símbolos de um escopo)
// ═══════════════════════════════════════════════════════════════════════

class Environment {
    constructor(memory, parent = null) {
        this.memory = memory;
        this.symbols = new Map();
        this.parent = parent;
        this.basePointer = memory.stackPointer;
    }

    declara(nome, tipo, regiao = 'STACK', linha = null) {
        if (this.symbols.has(nome) && typeof this.symbols.get(nome) === 'number') {
            throw new Error(`${linha ? `[Linha ${linha}] ` : ''}⚠️ REDECLARAÇÃO: '${nome}' já foi declarada neste escopo.`);
        }
        const endereco = this.memory.alocaVariavel(nome, tipo, regiao);
        this.symbols.set(nome, endereco);
        return endereco;
    }

    resolveAddress(name) {
        let escopo = this;
        while (escopo) {
            if (escopo.symbols.has(name)) return escopo.symbols.get(name);
            escopo = escopo.parent;
        }
        // Sugere primeiro nomes do programa; nomes da biblioteca só se nenhum do programa servir
        const perto = (nomes) => nomes.filter((v) => !v.startsWith('(') && this.levenshtein(v, name) <= 2);
        let similares = perto(this.getAllVariableNames(false));
        if (similares.length === 0) similares = perto(this.getAllVariableNames(true));
        similares = similares.slice(0, 3);
        const sugestao = similares.length > 0 ? `\n💡 Você quis dizer: ${similares.join(', ')}?` : '';
        throw new Error(`⚠️ VARIÁVEL NÃO DECLARADA: '${name}' não foi declarada neste escopo.${sugestao}`);
    }

    getAllVariableNames(incluiNativos = true) {
        if (this.parent === null && !incluiNativos) return [];
        const nomes = Array.from(this.symbols.keys());
        if (this.parent !== null) nomes.push(...this.parent.getAllVariableNames(incluiNativos));
        return nomes;
    }

    levenshtein(a, b) {
        const matrix = [];
        for (let i = 0; i <= b.length; i++) matrix[i] = [i];
        for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
        for (let i = 1; i <= b.length; i++) {
            for (let j = 1; j <= a.length; j++) {
                if (b.charAt(i - 1) === a.charAt(j - 1)) matrix[i][j] = matrix[i - 1][j - 1];
                else matrix[i][j] = Math.min(matrix[i - 1][j - 1] + 1, matrix[i][j - 1] + 1, matrix[i - 1][j] + 1);
            }
        }
        return matrix[b.length][a.length];
    }

    destroy() { this.memory.liberaPilha(this.basePointer); }
}

// ═══════════════════════════════════════════════════════════════════════
// Interpretador
// ═══════════════════════════════════════════════════════════════════════

// Fluxos padrão: valores de FILE * diferentes de NULL e fora da memória do programa
const FLUXOS = { stdin: 0xF1, stdout: 0xF2, stderr: 0xF3 };

// Funções do math.h que também têm versão float (sqrtf, fabsf, powf...)
const VERSOES_FLOAT = ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'exp', 'log', 'log10', 'log2', 'sqrt', 'cbrt',
    'ceil', 'floor', 'fabs', 'round', 'trunc', 'pow', 'fmod', 'hypot', 'fmin', 'fmax', 'copysign', 'nan'];

// Funções da biblioteca que recebem inteiros de 64 bits exatos (BigInt); as outras recebem Number
const NATIVAS_COM_64_BITS = new Set(['printf', 'fprintf', 'sprintf', 'snprintf', 'abs', 'labs', 'llabs']);

// Tipo de retorno das funções da biblioteca, para as contas com tipo
const RETORNOS_NATIVOS = {
    'void *': ['malloc', 'calloc', 'realloc', 'fopen', 'bsearch'],
    'char *': ['strcpy', 'strncpy', 'strcat', 'strncat', 'strchr', 'strrchr', 'strstr', 'gets', 'fgets', 'strdup', 'setlocale', 'strtok'],
    'unsigned long': ['strlen', 'strtoul', 'fread', 'fwrite'],
    'unsigned long long': ['strtoull'],
    'long': ['atol', 'strtol', 'labs', 'time', 'clock', 'ftell'],
    'long long': ['atoll', 'strtoll', 'llabs'],
    'double': ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'exp', 'log', 'log10', 'log2', 'sqrt', 'cbrt',
        'ceil', 'floor', 'fabs', 'round', 'trunc', 'pow', 'fmod', 'hypot', 'fmin', 'fmax', 'atof', 'strtod', 'difftime',
        'copysign', 'nan'],
    'void': ['free', 'srand', 'exit', 'abort', 'assert', 'perror', 'qsort', 'rewind', 'clearerr'],
};

class IFSCeeInterpreter {
    constructor(ast, opcoes = {}) {
        this.ast = ast;
        // Cada execução tem as próprias structs; interpret() as instala no
        // TypeSystem antes de cada passo, então duas execuções não se misturam
        this.structDefs = new Map();
        TypeSystem.structDefs = this.structDefs;
        this.memory = new MemoryManager();
        this.escopoNativo = new Environment(this.memory);
        this.globalScope = new Environment(this.memory, this.escopoNativo);
        this.lastLine = null;
        this.callStack = [];
        this.maxCallStackDepth = 1000;
        this.literaisInternados = new WeakMap(); // nó da AST → endereço no RODATA
        this.tiposCache = new WeakMap();         // nó da AST → tipo
        this.estaticos = new WeakMap();          // declaração static → endereço
        this.avisosDados = new Set();
        this.enderecosDeFuncao = new Map();      // função → endereço
        this.funcoesPorEndereco = new Map();     // endereço → função
        this.estadoStrtok = 0;

        // Entrada padrão (bytes) e saída em UTF-8
        this.entrada = codificaUtf8(opcoes.entrada || '');
        this.posEntrada = 0;
        this.interativo = !!opcoes.interativo;
        this.fimDaEntrada = false;
        this.decodificadores = typeof TextDecoder !== 'undefined'
            ? { stdout: new TextDecoder(), stderr: new TextDecoder() } : null;

        // Arquivos que o programa pode abrir com fopen (os do painel Arquivos): nome → texto
        // (ou bytes, num Uint8Array ou array, para um arquivo binário)
        if (opcoes.arquivos) {
            const lista = opcoes.arquivos instanceof Map ? [...opcoes.arquivos] : Object.entries(opcoes.arquivos);
            const bytesDe = (conteudo) => (conteudo instanceof Uint8Array || Array.isArray(conteudo)
                ? Array.from(conteudo, (b) => b & 0xFF) : codificaUtf8(String(conteudo)));
            this.memory.carregaArquivos(lista.map(([nome, conteudo]) => [nome, bytesDe(conteudo)]));
        }
        this.errno = 0;

        this.semeiaRand(1);
        this.registerBuiltIns();
    }

    // ═══════════════════════════════════════════════════════════════════
    // Eventos
    // ═══════════════════════════════════════════════════════════════════

    get posicaoMemoria() { return this.memory.diario.length; }

    *passo(no) {
        yield { type: 'STEP', nextLine: no.line, previousLine: this.lastLine, memory: this.memory, pos: this.posicaoMemoria };
        this.lastLine = no.line;
    }

    eventoMemoria() {
        return { type: 'MEM_UPDATE', memory: this.memory, pos: this.posicaoMemoria };
    }

    // Saída: recebe bytes num texto binário e devolve texto em UTF-8
    *imprime(binario, fluxo = 'stdout') {
        if (!binario) return;
        let texto;
        if (this.decodificadores) texto = this.decodificadores[fluxo].decode(Uint8Array.from(binarioParaBytes(binario)), { stream: true });
        else texto = binario;
        if (texto) yield { type: 'TERMINAL_PRINT', output: texto, fluxo };
    }

    *esvaziaSaida() {
        if (!this.decodificadores) return;
        for (const fluxo of ['stdout', 'stderr']) {
            const resto = this.decodificadores[fluxo].decode();
            if (resto) yield { type: 'TERMINAL_PRINT', output: resto, fluxo };
        }
    }

    *avisa(chave, mensagem) {
        if (this.avisosDados.has(chave)) return;
        this.avisosDados.add(chave);
        yield { type: 'AVISO', mensagem };
    }

    // Blocos do heap que o programa não liberou
    *relataVazamentos() {
        const blocos = [...this.memory.allocations.entries()].filter(([, m]) => m.region === 'HEAP' && m.active && !m.interno);
        if (blocos.length === 0) return;
        const total = blocos.reduce((soma, [, m]) => soma + m.tamanhoBloco, 0);
        const lista = blocos.slice(0, 4).map(([e, m]) => `${m.name} em ${e}`).join(', ');
        yield* this.avisa('vazamento', `Vazamento de memória: ${blocos.length} bloco(s), ${total} bytes no total, continuam alocados no fim do programa (${lista}${blocos.length > 4 ? ', ...' : ''}). Cada malloc, calloc ou realloc precisa de um free().`);
    }

    // Arquivos que continuam abertos no fim do programa
    *relataArquivosAbertos() {
        const abertos = [...this.memory.allocations.values()].filter((m) => m.isFile && m.active);
        if (abertos.length === 0) return;
        const nomes = abertos.slice(0, 4).map((m) => `"${m.arquivo.nome}"`).join(', ');
        yield* this.avisa('arquivos-abertos', `${abertos.length === 1 ? 'O arquivo' : 'Os arquivos'} ${nomes}${abertos.length > 4 ? ', ...' : ''} ${abertos.length === 1 ? 'ficou aberto' : 'ficaram abertos'} no fim do programa. Feche cada arquivo com fclose(f): no C de verdade, o que ainda está no buffer pode não chegar ao disco se o programa terminar de outro jeito.`);
    }

    // ═══════════════════════════════════════════════════════════════════
    // Arquivos: cada FILE é um bloco do heap (como na glibc); a posição e os
    // indicadores de fim e de erro moram nele, então voltar passos funciona
    // ═══════════════════════════════════════════════════════════════════

    // Confere o FILE * recebido por uma função e devolve os metadados do arquivo
    arquivoDe(h, funcao, no) {
        const linha = no ? no.line : this.lastLine;
        if (!h) throw new Error(`[Linha ${linha}] ⚠️ ${funcao} recebeu um FILE * nulo (NULL).\n💡 O fopen falhou (o arquivo não existe?) e o programa não testou. Depois do fopen, faça: if (f == NULL) { ... }`);
        const meta = this.memory.allocations.get(h);
        if (!meta || !meta.isFile) throw new Error(`[Linha ${linha}] ⚠️ ${funcao} recebeu um ponteiro que não é um FILE * aberto por fopen.`);
        if (!meta.active) throw new Error(`[Linha ${linha}] ⚠️ ${funcao} usou um arquivo que já foi fechado com fclose.\n💡 Depois de fclose(f), não use mais f.`);
        return meta;
    }

    posicaoDoArquivo(h) { return Number(this.memory.read(h)) || 0; }

    // Escreve bytes no arquivo, na posição atual ou no fim (modo "a"); false se não pode escrever
    *escreveNoArquivo(h, bytes, funcao, no) {
        const meta = this.arquivoDe(h, funcao, no);
        const { nome, modo, escrever, anexar } = meta.arquivo;
        if (!escrever) {
            this.memory.poe(h + 12, 1); // indicador de erro
            yield* this.avisa(`so-leitura:${nome}`, `[Linha ${no ? no.line : this.lastLine}] ${funcao} tentou escrever em "${nome}", aberto com "${modo}" (só leitura): nada foi gravado e a função devolveu ${funcao === 'fwrite' ? '0' : 'EOF'}. Para gravar, abra com "w", "a" ou "r+".`);
            return false;
        }
        let pos = anexar ? (this.memory.arquivos.get(nome) || []).length : this.posicaoDoArquivo(h);
        for (const b of bytes) this.memory.escreveByteNoArquivo(nome, pos++, b & 0xFF);
        this.memory.poe(h, pos);
        yield this.eventoMemoria();
        return true;
    }

    // Saída para stdout, stderr ou um arquivo; false se não deu para escrever
    *escreveEm(destino, binario, funcao, no) {
        if (destino === FLUXOS.stdout || destino === FLUXOS.stderr) {
            yield* this.imprime(binario, destino === FLUXOS.stderr ? 'stderr' : 'stdout');
            return true;
        }
        if (destino === FLUXOS.stdin) {
            yield* this.avisa('escreve-stdin', `[Linha ${no ? no.line : this.lastLine}] ${funcao} tentou escrever em stdin, que só serve para leitura.`);
            return false;
        }
        return yield* this.escreveNoArquivo(destino, binarioParaBytes(binario), funcao, no);
    }

    // Fonte de bytes de um arquivo, no mesmo formato da entrada padrão (usada por fscanf, fgets, fgetc)
    fonteArquivo(h, funcao, no) {
        const meta = this.arquivoDe(h, funcao, no);
        const self = this;
        const { nome, ler, modo } = meta.arquivo;
        const dados = () => self.memory.arquivos.get(nome) || [];
        const chegouAoFim = () => { if (Number(self.memory.read(h + 8)) !== 1) self.memory.poe(h + 8, 1); return -1; };
        let avisou = false;
        const podeLer = function* () {
            if (ler) return true;
            self.memory.poe(h + 12, 1);
            if (!avisou) { avisou = true; yield* self.avisa(`so-escrita:${nome}`, `[Linha ${no ? no.line : self.lastLine}] ${funcao} tentou ler "${nome}", aberto com "${modo}" (só escrita). Para ler e gravar no mesmo arquivo, abra com "r+", "w+" ou "a+".`); }
            return false;
        };
        return {
            *espia() {
                if (!(yield* podeLer())) return -1;
                const p = self.posicaoDoArquivo(h);
                return p < dados().length ? dados()[p] : chegouAoFim();
            },
            *le() {
                if (!(yield* podeLer())) return -1;
                const p = self.posicaoDoArquivo(h);
                if (p >= dados().length) return chegouAoFim();
                self.memory.poe(h, p + 1);
                return dados()[p];
            },
            // Vários bytes de uma vez (fread): a posição anda uma vez só
            *leVarios(n) {
                if (!(yield* podeLer())) return [];
                const p = self.posicaoDoArquivo(h);
                const lidos = dados().slice(p, p + n);
                if (lidos.length > 0) self.memory.poe(h, p + lidos.length);
                if (lidos.length < n) chegouAoFim();
                return lidos;
            },
            consumidos() { return self.posicaoDoArquivo(h); },
        };
    }

    // ═══════════════════════════════════════════════════════════════════
    // Entrada padrão
    // ═══════════════════════════════════════════════════════════════════

    // Garante um byte disponível; no modo interativo pede uma linha à interface
    *garanteEntrada() {
        while (this.posEntrada >= this.entrada.length) {
            if (this.fimDaEntrada || !this.interativo) { this.fimDaEntrada = true; return false; }
            const texto = yield { type: 'INPUT_REQUEST', previousLine: this.lastLine, pos: this.posicaoMemoria };
            if (texto === null || texto === undefined) { this.fimDaEntrada = true; return false; }
            const bytes = codificaUtf8(String(texto));
            for (const b of bytes) this.entrada.push(b);
            yield { type: 'INPUT_ECHO', texto: String(texto) };
        }
        return true;
    }

    fonteStdin() {
        const self = this;
        return {
            *espia() { return (yield* self.garanteEntrada()) ? self.entrada[self.posEntrada] : -1; },
            *le() { return (yield* self.garanteEntrada()) ? self.entrada[self.posEntrada++] : -1; },
            *leVarios(n) {
                const lidos = [];
                while (lidos.length < n && (yield* self.garanteEntrada())) lidos.push(self.entrada[self.posEntrada++]);
                return lidos;
            },
            consumidos() { return self.posEntrada; },
        };
    }

    fonteTexto(bytes) {
        let i = 0;
        return {
            *espia() { return i < bytes.length ? bytes[i] : -1; },
            *le() { return i < bytes.length ? bytes[i++] : -1; },
            consumidos() { return i; },
        };
    }

    // ═══════════════════════════════════════════════════════════════════
    // rand() igual ao da glibc (TYPE_3), para bater com o gcc
    // ═══════════════════════════════════════════════════════════════════

    semeiaRand(semente) {
        semente = semente >>> 0;
        if (semente === 0) semente = 1;
        const r = new Int32Array(34);
        r[0] = semente | 0;
        for (let i = 1; i < 31; i++) {
            // r[i] = (16807 * r[i-1]) % 2147483647, sem estourar
            const hi = Math.trunc(r[i - 1] / 127773);
            const lo = r[i - 1] % 127773;
            let palavra = 16807 * lo - 2836 * hi;
            if (palavra < 0) palavra += 2147483647;
            r[i] = palavra;
        }
        for (let i = 31; i < 34; i++) r[i] = r[i - 31];
        this.estadoRand = Array.from(r);
        for (let i = 34; i < 344; i++) this.proximoRand();
    }

    proximoRand() {
        const r = this.estadoRand;
        const n = r.length;
        const valor = (r[n - 31] + r[n - 3]) | 0;
        r.push(valor);
        if (r.length > 64) r.splice(0, r.length - 34);
        return valor >>> 1;
    }

    // ═══════════════════════════════════════════════════════════════════
    // Biblioteca padrão
    // ═══════════════════════════════════════════════════════════════════

    registraNativa(nome, execute, tipoRetorno) {
        this.escopoNativo.symbols.set(nome, { type: 'BuiltIn', name: nome, execute, tipoRetorno });
    }

    registraConstante(nome, valor, tipo = 'int') {
        this.escopoNativo.symbols.set(nome, { type: 'Constante', name: nome, valor, tipo });
    }

    registerBuiltIns() {
        const self = this;
        const retornos = new Map();
        for (const [tipo, nomes] of Object.entries(RETORNOS_NATIVOS)) for (const n of nomes) retornos.set(n, tipo);
        const nativa = (nome, fn) => this.registraNativa(nome, fn, retornos.get(nome) || 'int');
        const texto = (endereco) => self.memory.leStringBinaria(endereco);

        // ─── Constantes das bibliotecas ───────────────────────────────
        const constantes = {
            EOF: -1, EXIT_SUCCESS: 0, EXIT_FAILURE: 1, RAND_MAX: 2147483647,
            INT_MAX: 2147483647, INT_MIN: -2147483648, UINT_MAX: 4294967295,
            CHAR_MAX: 127, CHAR_MIN: -128, UCHAR_MAX: 255, SCHAR_MAX: 127, SCHAR_MIN: -128, CHAR_BIT: 8,
            SHRT_MAX: 32767, SHRT_MIN: -32768, USHRT_MAX: 65535,
            LC_CTYPE: 0, LC_NUMERIC: 1, LC_TIME: 2, LC_COLLATE: 3, LC_MONETARY: 4, LC_MESSAGES: 5, LC_ALL: 6,
            BUFSIZ: 8192,
            SEEK_SET: 0, SEEK_CUR: 1, SEEK_END: 2, FOPEN_MAX: 16, FILENAME_MAX: 4096,
        };
        for (const [nome, valor] of Object.entries(constantes)) this.registraConstante(nome, valor, nome === 'UINT_MAX' ? 'unsigned int' : 'int');
        // Limites de 64 bits: exatos, com BigInt
        this.registraConstante('CLOCKS_PER_SEC', 1000000, 'long');
        this.registraConstante('LONG_MAX', LONG_MAX_GRANDE, 'long');
        this.registraConstante('LONG_MIN', LONG_MIN_GRANDE, 'long');
        this.registraConstante('ULONG_MAX', ULONG_MAX_GRANDE, 'unsigned long');
        this.registraConstante('LLONG_MAX', LONG_MAX_GRANDE, 'long long');
        this.registraConstante('LLONG_MIN', LONG_MIN_GRANDE, 'long long');
        this.registraConstante('ULLONG_MAX', ULONG_MAX_GRANDE, 'unsigned long long');
        this.registraConstante('SIZE_MAX', ULONG_MAX_GRANDE, 'unsigned long');
        this.registraConstante('M_PI', Math.PI, 'double');
        this.registraConstante('M_E', Math.E, 'double');
        // NAN e INFINITY são float no math.h; HUGE_VAL é double
        this.registraConstante('NAN', NAN_POSITIVO, 'float');
        this.registraConstante('INFINITY', Infinity, 'float');
        this.registraConstante('HUGE_VAL', Infinity, 'double');
        this.registraConstante('stdin', FLUXOS.stdin, 'void *');
        this.registraConstante('stdout', FLUXOS.stdout, 'void *');
        this.registraConstante('stderr', FLUXOS.stderr, 'void *');

        // ─── stdlib.h ─────────────────────────────────────────────────
        const avisaHeapCheio = function* (i, tamanho) {
            yield* i.avisa('heap-cheio', `Um pedido de ${tamanho} bytes ao heap devolveu NULL: o heap do IFSCee tem 8 MB. Confira o tamanho pedido e sempre teste se o ponteiro é NULL.`);
        };
        nativa('malloc', function* (args, i) {
            const endereco = i.memory.allocateHeap(args[0]);
            if (!endereco && args[0] > 0) yield* avisaHeapCheio(i, args[0]);
            return endereco;
        });

        nativa('calloc', function* (args, i) {
            const total = (args[0] || 0) * (args[1] || 0);
            const endereco = i.memory.allocateHeap(total, true);
            if (!endereco && total > 0) yield* avisaHeapCheio(i, total);
            return endereco;
        });

        nativa('realloc', function* (args, i) {
            const antigo = args[0] || 0;
            const tamanho = args[1] || 0;
            if (antigo === 0) return i.memory.allocateHeap(tamanho);
            if (tamanho === 0) { i.memory.freeHeapRange(antigo); return 0; }
            const meta = i.memory.allocations.get(antigo);
            if (!meta || meta.region !== 'HEAP' || !meta.active) {
                throw new Error('⚠️ realloc() recebeu um ponteiro que não veio de malloc/calloc/realloc ou já foi liberado.');
            }
            const novo = i.memory.allocateHeap(tamanho);
            if (!novo) { yield* avisaHeapCheio(i, tamanho); return 0; }
            i.memory.copiaBytes(novo, antigo, Math.min(meta.tamanhoBloco, tamanho));
            i.memory.freeHeapRange(antigo);
            return novo;
        });

        nativa('free', function* (args, i, no) {
            const endereco = args[0];
            if (!endereco) return null; // free(NULL) não faz nada
            const meta = i.memory.allocations.get(endereco);
            if (meta && meta.liberado) {
                throw new Error(`[Linha ${no.line}] ⚠️ FREE DUPLO: o bloco em ${endereco} já tinha sido liberado.\n💡 Depois de free(p), faça p = NULL;`);
            }
            if (!meta || meta.region !== 'HEAP') {
                throw new Error(`[Linha ${no.line}] ⚠️ FREE INVÁLIDO: o endereço ${endereco} não é o início de um bloco de malloc.\n💡 free() só aceita o ponteiro devolvido por malloc/calloc/realloc.`);
            }
            if (meta.isFile) {
                throw new Error(`[Linha ${no.line}] ⚠️ free() recebeu um FILE * (arquivo "${meta.arquivo.nome}").\n💡 Arquivos abertos com fopen são fechados com fclose(f), não com free.`);
            }
            i.memory.freeHeapRange(endereco);
            yield i.eventoMemoria();
            return null;
        });

        // atoi e atol são strtol(s, NULL, 10); atoi corta o resultado para int
        nativa('atoi', function* (args) { return TypeSystem.cast(strtolPrefixo(texto(args[0]), 10, false).valor, 'int'); });
        nativa('atol', function* (args) { return strtolPrefixo(texto(args[0]), 10, false).valor; });
        nativa('atoll', function* (args) { return strtolPrefixo(texto(args[0]), 10, false).valor; });
        nativa('atof', function* (args) { return strtodPrefixo(texto(args[0])).valor; });

        const strtol = (semSinal, tipo) => function* (args, i) {
            const s = texto(args[0]);
            const { valor, usados, estouro } = strtolPrefixo(s, inteiroPequeno(args[2] || 0), semSinal);
            if (estouro) i.errno = 34; // ERANGE
            // endptr aponta para o primeiro caractere não usado (em bytes do texto)
            if (args[1]) i.memory.write(args[1], args[0] + usados);
            return TypeSystem.cast(valor, tipo);
        };
        nativa('strtol', strtol(false, 'long'));
        nativa('strtoll', strtol(false, 'long long'));
        nativa('strtoul', strtol(true, 'unsigned long'));
        nativa('strtoull', strtol(true, 'unsigned long long'));

        nativa('strtod', function* (args, i) {
            const { valor, usados } = strtodPrefixo(texto(args[0]));
            if (args[1]) i.memory.write(args[1], args[0] + usados);
            return valor;
        });

        // abs(INT_MIN) e labs(LONG_MIN) dão o próprio mínimo, como no x86
        const absoluto = (tipo) => function* (args) {
            const v = TypeSystem.cast(args[0] || 0, tipo);
            return TypeSystem.cast(v < 0 ? -v : v, tipo);
        };
        nativa('abs', absoluto('int'));
        nativa('labs', absoluto('long'));
        nativa('llabs', absoluto('long long'));

        nativa('rand', function* () { return self.proximoRand(); });
        nativa('srand', function* (args) { self.semeiaRand(args[0] || 0); return null; });

        nativa('exit', function* (args, i) {
            const codigo = TypeSystem.cast(args[0] || 0, 'int');
            yield* i.esvaziaSaida();
            yield* i.relataVazamentos();
            yield* i.relataArquivosAbertos();
            yield { type: 'PROGRAM_END', exitCode: codigo, previousLine: i.lastLine, memory: i.memory, pos: i.posicaoMemoria };
            throw new Error(`__EXIT_${codigo}__`);
        });

        nativa('abort', function* () { throw new Error('⚠️ abort() chamado: o programa foi interrompido.'); });

        nativa('system', function* (args, i) {
            const comando = args[0] ? texto(args[0]) : '';
            yield* i.avisa('system', `system("${comando}") não tem efeito no IFSCee: o programa roda no navegador, sem terminal do sistema.`);
            return 0;
        });

        // ─── stdio.h: saída ───────────────────────────────────────────
        nativa('printf', function* (args, i, no, env) {
            if (args.length === 0) return 0;
            yield* i.verificaFormato(no, env, 0, 'printf');
            const saida = i.formatPrintf(args, i);
            yield* i.imprime(saida);
            return saida.length;
        });

        nativa('fprintf', function* (args, i, no, env) {
            if (args.length < 2) return 0;
            yield* i.verificaFormato(no, env, 1, 'fprintf');
            const saida = i.formatPrintf(args.slice(1), i);
            return (yield* i.escreveEm(args[0], saida, 'fprintf', no)) ? saida.length : -1;
        });

        nativa('sprintf', function* (args, i, no, env) {
            if (args.length < 2) return 0;
            yield* i.verificaFormato(no, env, 1, 'sprintf');
            const saida = i.formatPrintf(args.slice(1), i);
            i.memory.escreveBytes(args[0], binarioParaBytes(saida), true);
            return saida.length;
        });

        nativa('snprintf', function* (args, i, no, env) {
            if (args.length < 3) return 0;
            yield* i.verificaFormato(no, env, 2, 'snprintf');
            const saida = i.formatPrintf(args.slice(2), i);
            const limite = args[1] || 0;
            if (limite > 0) i.memory.escreveBytes(args[0], binarioParaBytes(saida.substring(0, limite - 1)), true);
            return saida.length;
        });

        nativa('puts', function* (args, i) {
            const s = texto(args[0]);
            yield* i.imprime(s + '\n');
            return s.length + 1;
        });

        nativa('fputs', function* (args, i, no) {
            return (yield* i.escreveEm(args[1], texto(args[0]), 'fputs', no)) ? 1 : -1;
        });

        const poeCaractere = function* (args, i, destino, funcao, no) {
            const c = Math.trunc(args[0]) & 0xFF;
            return (yield* i.escreveEm(destino, String.fromCharCode(c), funcao, no)) ? c : -1;
        };
        nativa('putchar', function* (args, i, no) { return yield* poeCaractere(args, i, FLUXOS.stdout, 'putchar', no); });
        nativa('fputc', function* (args, i, no) { return yield* poeCaractere(args, i, args[1], 'fputc', no); });
        nativa('putc', function* (args, i, no) { return yield* poeCaractere(args, i, args[1], 'putc', no); });

        // Mensagens da glibc para os errno que o IFSCee produz
        const MENSAGENS_ERRNO = { 0: 'Success', 2: 'No such file or directory', 13: 'Permission denied', 21: 'Is a directory', 22: 'Invalid argument', 24: 'Too many open files' };
        nativa('perror', function* (args, i) {
            const s = args[0] ? texto(args[0]) : '';
            const mensagem = MENSAGENS_ERRNO[i.errno] || `Unknown error ${i.errno}`;
            yield* i.imprime((s ? s + ': ' : '') + mensagem + '\n', 'stderr');
            return null;
        });

        nativa('fflush', function* (args, i, no) {
            if (args[0] === FLUXOS.stdin) {
                yield* i.avisa('fflush', 'fflush(stdin) não é definido pela norma do C: funciona em alguns compiladores do Windows, mas não no gcc. Para descartar o resto da linha, use: while (getchar() != \'\\n\');');
                return 0;
            }
            if (args[0] && args[0] !== FLUXOS.stdout && args[0] !== FLUXOS.stderr) i.arquivoDe(args[0], 'fflush', no);
            return 0; // o IFSCee grava na hora, sem buffer
        });

        // ─── stdio.h: arquivos ────────────────────────────────────────
        // O sistema de arquivos tem só nomes, sem pastas: "./x.txt" vira "x.txt"
        const nomeDeArquivo = (bruto) => String(bruto).replace(/^(\.\/)+/, '');
        const LIMITE_ARQUIVOS_ABERTOS = 64;

        nativa('fopen', function* (args, i, no) {
            const linha = no ? no.line : i.lastLine;
            if (!args[0] || !args[1]) throw new Error(`[Linha ${linha}] ⚠️ fopen recebeu NULL no nome ou no modo.`);
            const nome = nomeDeArquivo(texto(args[0]));
            const modo = texto(args[1]);
            const partes = /^([rwa])(b?)(\+?)(b?)$/.exec(modo);
            const falha = function* (errno, chave, mensagem) {
                i.errno = errno;
                yield* i.avisa(chave, `[Linha ${linha}] fopen("${nome}", "${modo}") devolveu NULL: ${mensagem}`);
                return 0;
            };
            if (!partes || (partes[2] && partes[4])) return yield* falha(22, `fopen-modo:${modo}`, 'o modo precisa ser "r", "w" ou "a", com "+" e "b" opcionais (por exemplo, "r+" ou "wb").');
            if (nome === '') return yield* falha(2, 'fopen-vazio', 'o nome do arquivo está vazio.');
            if (/[/\\]/.test(nome)) return yield* falha(2, `fopen-pasta:${nome}`, 'o IFSCee não tem pastas; use só o nome do arquivo, como "dados.txt", e salve-o no painel Arquivos.');
            const base = partes[1];
            const mais = partes[3] === '+';
            const existe = i.memory.arquivos.has(nome);
            if (base === 'r' && !existe) {
                return yield* falha(2, `fopen-inexistente:${nome}`, `não existe um arquivo "${nome}" no painel Arquivos. Salve um arquivo com esse nome antes de executar. E sempre teste o resultado: if (f == NULL) { ... }`);
            }
            const abertos = [...i.memory.allocations.values()].filter((m) => m.isFile && m.active).length;
            if (abertos >= LIMITE_ARQUIVOS_ABERTOS) return yield* falha(24, 'fopen-muitos', `já há ${abertos} arquivos abertos. Feche os que não usa mais com fclose.`);

            if (base === 'w' || (base === 'a' && !existe)) i.memory.trocaArquivo(nome, []);
            i.memory.tocaArquivo(nome);
            // FILE no heap, como a glibc faz: 216 bytes, o sizeof(FILE) no Linux de 64 bits
            const h = i.memory.allocateHeap(216, true, `FILE (${nome})`);
            if (!h) return yield* falha(24, 'fopen-heap', 'não há memória no heap para o FILE.');
            const meta = i.memory.allocations.get(h);
            i.memory.poeMeta(h, {
                ...meta, type: 'FILE', tipoCompleto: 'FILE', isArray: false, isFile: true,
                arquivo: Object.freeze({ nome, modo, ler: base === 'r' || mais, escrever: base !== 'r' || mais, anexar: base === 'a' }),
            });
            // "a" começa no fim do arquivo; "a+" lê do começo, mas grava sempre no fim
            if (base === 'a' && !mais) i.memory.poe(h, (i.memory.arquivos.get(nome) || []).length);
            yield i.eventoMemoria();
            return h;
        });

        nativa('fclose', function* (args, i, no) {
            if (args[0] === FLUXOS.stdin || args[0] === FLUXOS.stdout || args[0] === FLUXOS.stderr) return 0;
            i.arquivoDe(args[0], 'fclose', no);
            i.memory.freeHeapRange(args[0]);
            yield i.eventoMemoria();
            return 0;
        });

        nativa('feof', function* (args, i, no) {
            if (args[0] === FLUXOS.stdin) return i.fimDaEntrada && i.posEntrada >= i.entrada.length ? 1 : 0;
            i.arquivoDe(args[0], 'feof', no);
            return Number(i.memory.read(args[0] + 8)) ? 1 : 0;
        });

        nativa('ferror', function* (args, i, no) {
            if (args[0] === FLUXOS.stdin || args[0] === FLUXOS.stdout || args[0] === FLUXOS.stderr) return 0;
            i.arquivoDe(args[0], 'ferror', no);
            return Number(i.memory.read(args[0] + 12)) ? 1 : 0;
        });

        const limpaIndicadores = (i, h) => {
            if (Number(i.memory.read(h + 8))) i.memory.poe(h + 8, 0);
            if (Number(i.memory.read(h + 12))) i.memory.poe(h + 12, 0);
        };

        nativa('clearerr', function* (args, i, no) {
            if (args[0] === FLUXOS.stdin) { i.fimDaEntrada = false; return null; }
            i.arquivoDe(args[0], 'clearerr', no);
            limpaIndicadores(i, args[0]);
            yield i.eventoMemoria();
            return null;
        });

        nativa('rewind', function* (args, i, no) {
            i.arquivoDe(args[0], 'rewind', no);
            i.memory.poe(args[0], 0);
            limpaIndicadores(i, args[0]);
            yield i.eventoMemoria();
            return null;
        });

        nativa('fseek', function* (args, i, no) {
            const meta = i.arquivoDe(args[0], 'fseek', no);
            const deslocamento = Math.trunc(Number(args[1]) || 0);
            const origem = Math.trunc(Number(args[2]) || 0);
            const tamanho = (i.memory.arquivos.get(meta.arquivo.nome) || []).length;
            const base = origem === 0 ? 0 : origem === 1 ? i.posicaoDoArquivo(args[0]) : origem === 2 ? tamanho : NaN;
            const destino = base + deslocamento;
            if (!Number.isFinite(destino) || destino < 0) { i.errno = 22; return -1; }
            i.memory.poe(args[0], destino);
            if (Number(i.memory.read(args[0] + 8))) i.memory.poe(args[0] + 8, 0);
            yield i.eventoMemoria();
            return 0;
        });

        nativa('ftell', function* (args, i, no) {
            i.arquivoDe(args[0], 'ftell', no);
            return i.posicaoDoArquivo(args[0]);
        });

        nativa('ungetc', function* (args, i, no) {
            const c = Math.trunc(args[0]);
            if (c === -1) return -1;
            if (args[1] === FLUXOS.stdin) {
                if (i.posEntrada > 0) i.posEntrada--; else i.entrada.unshift(c & 0xFF);
                return c & 0xFF;
            }
            i.arquivoDe(args[1], 'ungetc', no);
            const p = i.posicaoDoArquivo(args[1]);
            if (p === 0) return -1;
            i.memory.poe(args[1], p - 1);
            if (Number(i.memory.read(args[1] + 8))) i.memory.poe(args[1] + 8, 0);
            return c & 0xFF;
        });

        nativa('remove', function* (args, i) {
            const nome = nomeDeArquivo(texto(args[0]));
            if (!i.memory.arquivos.has(nome)) { i.errno = 2; return -1; }
            i.memory.tocaArquivo(nome);
            i.memory.trocaArquivo(nome, undefined);
            yield i.eventoMemoria();
            return 0;
        });

        nativa('rename', function* (args, i) {
            const velho = nomeDeArquivo(texto(args[0]));
            const novo = nomeDeArquivo(texto(args[1]));
            if (!i.memory.arquivos.has(velho)) { i.errno = 2; return -1; }
            if (/[/\\]/.test(novo) || novo === '') { i.errno = 2; return -1; }
            if (velho === novo) return 0;
            const conteudo = i.memory.arquivos.get(velho).slice();
            i.memory.tocaArquivo(velho);
            i.memory.tocaArquivo(novo);
            i.memory.trocaArquivo(novo, conteudo);
            i.memory.trocaArquivo(velho, undefined);
            yield i.eventoMemoria();
            return 0;
        });

        // fwrite e fread: os bytes do objeto na memória, como o gcc os guarda (little-endian)
        nativa('fwrite', function* (args, i, no) {
            const tamanho = inteiroPequeno(args[1] || 0), quantos = inteiroPequeno(args[2] || 0);
            const h = args[3];
            if (!(tamanho > 0 && quantos > 0)) return 0;
            if (h !== FLUXOS.stdout && h !== FLUXOS.stderr && h !== FLUXOS.stdin) i.arquivoDe(h, 'fwrite', no);
            const bytes = i.bytesDaMemoria(args[0], tamanho * quantos, 'fwrite', no);
            return (yield* i.escreveEm(h, bytesParaBinario(bytes), 'fwrite', no)) ? quantos : 0;
        });

        nativa('fread', function* (args, i, no) {
            const tamanho = inteiroPequeno(args[1] || 0), quantos = inteiroPequeno(args[2] || 0);
            if (!(tamanho > 0 && quantos > 0)) return 0;
            const fonte = fonteDe(i, args[3], 'fread', no);
            i.objetoDoIntervalo(args[0], tamanho * quantos, 'fread', no); // o destino cabe?
            const bytes = yield* fonte.leVarios(tamanho * quantos);
            i.gravaBytesNaMemoria(args[0], bytes, 'fread', no);
            yield i.eventoMemoria();
            return Math.floor(bytes.length / tamanho); // só os itens completos contam
        });

        for (const nome of ['tmpfile', 'freopen', 'setvbuf']) {
            nativa(nome, function* (args, i, no) {
                throw new Error(`[Linha ${no ? no.line : i.lastLine}] ${nome}() ainda não é suportado pelo IFSCee. Abra os arquivos com fopen e feche com fclose.`);
            });
        }

        // ─── stdio.h: entrada ─────────────────────────────────────────
        nativa('scanf', function* (args, i) {
            return yield* i.executaScanf(texto(args[0]), args.slice(1), i.fonteStdin());
        });

        nativa('sscanf', function* (args, i) {
            return yield* i.executaScanf(texto(args[1]), args.slice(2), i.fonteTexto(i.memory.leBytes(args[0])));
        });

        // Fonte de leitura: a entrada padrão ou um arquivo aberto
        const fonteDe = (i, h, funcao, no) => (h === FLUXOS.stdin ? i.fonteStdin() : i.fonteArquivo(h, funcao, no));

        nativa('fscanf', function* (args, i, no) {
            const fonte = fonteDe(i, args[0], 'fscanf', no);
            const r = yield* i.executaScanf(texto(args[1]), args.slice(2), fonte);
            if (args[0] !== FLUXOS.stdin) yield i.eventoMemoria();
            return r;
        });

        const leCaractere = function* (i, h, funcao, no) {
            const c = yield* fonteDe(i, h, funcao, no).le();
            if (h !== FLUXOS.stdin) yield i.eventoMemoria();
            return c;
        };
        nativa('getchar', function* (args, i, no) { return yield* leCaractere(i, FLUXOS.stdin, 'getchar', no); });
        nativa('getc', function* (args, i, no) { return yield* leCaractere(i, args[0], 'getc', no); });
        nativa('fgetc', function* (args, i, no) { return yield* leCaractere(i, args[0], 'fgetc', no); });

        nativa('gets', function* (args, i) {
            const fonte = i.fonteStdin();
            const bytes = [];
            let b = yield* fonte.le();
            if (b === -1) return 0;
            while (b !== -1 && b !== 10) { bytes.push(b); b = yield* fonte.le(); }
            i.memory.escreveBytes(args[0], bytes, true);
            return args[0];
        });

        nativa('fgets', function* (args, i, no) {
            const limite = (args[1] || 0) - 1;
            const fonte = fonteDe(i, args[2], 'fgets', no);
            const bytes = [];
            while (bytes.length < limite) {
                const b = yield* fonte.le();
                if (b === -1) break;
                bytes.push(b);
                if (b === 10) break;
            }
            if (bytes.length === 0 && limite > 0) return 0;
            i.memory.escreveBytes(args[0], bytes, true);
            return args[0];
        });

        // ─── string.h ─────────────────────────────────────────────────
        const bytesDe = (endereco) => self.memory.leBytes(endereco);

        nativa('strlen', function* (args) { return bytesDe(args[0]).length; });

        nativa('strcpy', function* (args, i) {
            i.memory.escreveBytes(args[0], bytesDe(args[1]), true);
            return args[0];
        });

        nativa('strncpy', function* (args, i) {
            const n = args[2] || 0;
            const origem = bytesDe(args[1]).slice(0, n);
            for (let k = 0; k < n; k++) i.memory.write(args[0] + k, k < origem.length ? comoChar(origem[k]) : 0);
            return args[0];
        });

        nativa('strcat', function* (args, i) {
            const tamanho = bytesDe(args[0]).length;
            i.memory.escreveBytes(args[0] + tamanho, bytesDe(args[1]), true);
            return args[0];
        });

        nativa('strncat', function* (args, i) {
            const tamanho = bytesDe(args[0]).length;
            i.memory.escreveBytes(args[0] + tamanho, bytesDe(args[1]).slice(0, args[2] || 0), true);
            return args[0];
        });

        const comparaBytes = (a, b, n = Infinity) => {
            for (let k = 0; k < n; k++) {
                const x = k < a.length ? a[k] : 0, y = k < b.length ? b[k] : 0;
                if (x !== y) return x < y ? -1 : 1;
                if (x === 0) return 0;
            }
            return 0;
        };
        nativa('strcmp', function* (args) { return comparaBytes(bytesDe(args[0]), bytesDe(args[1])); });
        nativa('strncmp', function* (args) { return comparaBytes(bytesDe(args[0]), bytesDe(args[1]), args[2] || 0); });

        nativa('strchr', function* (args) {
            const bytes = bytesDe(args[0]);
            const c = Math.trunc(args[1]) & 0xFF;
            if (c === 0) return args[0] + bytes.length;
            const k = bytes.indexOf(c);
            return k >= 0 ? args[0] + k : 0;
        });

        nativa('strrchr', function* (args) {
            const bytes = bytesDe(args[0]);
            const c = Math.trunc(args[1]) & 0xFF;
            if (c === 0) return args[0] + bytes.length;
            const k = bytes.lastIndexOf(c);
            return k >= 0 ? args[0] + k : 0;
        });

        nativa('strstr', function* (args) {
            const k = bytesParaBinario(bytesDe(args[0])).indexOf(bytesParaBinario(bytesDe(args[1])));
            return k >= 0 ? args[0] + k : 0;
        });

        nativa('strdup', function* (args, i) {
            const bytes = bytesDe(args[0]);
            const novo = i.memory.allocateHeap(bytes.length + 1);
            if (novo) { i.memory.escreveBytes(novo, bytes, true); i.tipaBlocoHeap(novo, 'char *'); }
            return novo;
        });

        nativa('memcpy', function* (args, i) { i.memory.copiaBytes(args[0], args[1], args[2] || 0); return args[0]; });

        nativa('memmove', function* (args, i) {
            const n = args[2] || 0;
            const copia = [];
            for (let k = 0; k < n; k++) copia.push(i.memory.existe(args[1] + k) ? i.memory.read(args[1] + k) : undefined);
            for (let k = 0; k < n; k++) if (copia[k] !== undefined && i.memory.existe(args[0] + k)) i.memory.write(args[0] + k, copia[k]);
            return args[0];
        });

        // memset e memcmp trabalham com os bytes de verdade: memset(v, -1, ...) num int dá -1,
        // e num double dá NaN, como no gcc
        nativa('memset', function* (args, i, no) {
            const n = inteiroPequeno(args[2] || 0);
            if (n > 0) i.gravaBytesNaMemoria(args[0], new Array(n).fill(TypeSystem.cast(args[1] || 0, 'unsigned char')), 'memset', no);
            return args[0];
        });

        // Devolve a diferença entre os primeiros bytes diferentes, como a glibc
        nativa('memcmp', function* (args, i, no) {
            const n = inteiroPequeno(args[2] || 0);
            if (n <= 0) return 0;
            const a = i.bytesDaMemoria(args[0], n, 'memcmp', no), b = i.bytesDaMemoria(args[1], n, 'memcmp', no);
            for (let k = 0; k < n; k++) if (a[k] !== b[k]) return a[k] - b[k];
            return 0;
        });

        // Chama a função de comparação recebida por ponteiro (qsort, bsearch)
        const comparadorDe = (i, endereco, no, nome) => {
            const funcao = i.funcoesPorEndereco.get(endereco);
            if (!funcao) throw new Error(`[Linha ${no.line}] ⚠️ ${nome}: o último argumento precisa ser uma função de comparação, como int compara(const void *a, const void *b).`);
            return function* (a, b) {
                const r = funcao.type === 'BuiltIn' ? yield* funcao.execute([a, b], i, no, null) : yield* i.chamaFuncao(funcao, [a, b], no);
                return TypeSystem.cast(r, 'int');
            };
        };

        // qsort por intercalação (estável): n log n chamadas da comparação
        nativa('qsort', function* (args, i, no) {
            const [base, n, tamanho] = args;
            const compara = comparadorDe(i, args[3], no, 'qsort');
            if (!(n > 1) || !(tamanho > 0)) return null;
            const auxiliar = i.memory.allocateHeap(n * tamanho, false, '(área de trabalho do qsort)');
            if (!auxiliar) throw new Error(`[Linha ${no.line}] ⚠️ qsort: não há memória para ordenar ${n} elementos.`);
            const copia = (destino, origem) => i.memory.copiaBytes(destino, origem, tamanho);
            let origem = base, destino = auxiliar;
            for (let largura = 1; largura < n; largura *= 2) {
                for (let inicio = 0; inicio < n; inicio += 2 * largura) {
                    const meio = Math.min(inicio + largura, n), fim = Math.min(inicio + 2 * largura, n);
                    let a = inicio, b = meio, k = inicio;
                    while (a < meio && b < fim) {
                        const r = yield* compara(origem + a * tamanho, origem + b * tamanho);
                        if (r <= 0) copia(destino + (k++) * tamanho, origem + (a++) * tamanho);
                        else copia(destino + (k++) * tamanho, origem + (b++) * tamanho);
                    }
                    while (a < meio) copia(destino + (k++) * tamanho, origem + (a++) * tamanho);
                    while (b < fim) copia(destino + (k++) * tamanho, origem + (b++) * tamanho);
                }
                [origem, destino] = [destino, origem];
            }
            if (origem !== base) for (let k = 0; k < n; k++) copia(base + k * tamanho, origem + k * tamanho);
            i.memory.freeHeapRange(auxiliar);
            yield i.eventoMemoria();
            return null;
        });

        nativa('bsearch', function* (args, i, no) {
            const [chave, base, n, tamanho] = args;
            const compara = comparadorDe(i, args[4], no, 'bsearch');
            let a = 0, b = n - 1;
            while (a <= b) {
                const m = (a + b) >> 1;
                const r = yield* compara(chave, base + m * tamanho);
                if (r === 0) return base + m * tamanho;
                if (r < 0) b = m - 1; else a = m + 1;
            }
            return 0;
        });

        nativa('strtok', function* (args, i) {
            let p = args[0] || i.estadoStrtok;
            if (!p) return 0;
            const separadores = new Set(bytesDe(args[1]));
            const byteEm = (e) => (Number(i.memory.read(e)) || 0) & 0xFF;
            while (byteEm(p) !== 0 && separadores.has(byteEm(p))) p++;
            if (byteEm(p) === 0) { i.estadoStrtok = 0; return 0; }
            const inicio = p;
            while (byteEm(p) !== 0 && !separadores.has(byteEm(p))) p++;
            if (byteEm(p) === 0) i.estadoStrtok = 0;
            else { i.memory.write(p, 0); i.estadoStrtok = p + 1; }
            return inicio;
        });

        // ─── math.h ───────────────────────────────────────────────────
        const arredonda = (x) => (x < 0 ? -Math.round(-x) : Math.round(x)); // metade para longe do zero
        const umArgumento = {
            sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
            exp: Math.exp, log: Math.log, log10: Math.log10, log2: Math.log2, sqrt: Math.sqrt, cbrt: Math.cbrt,
            ceil: Math.ceil, floor: Math.floor, fabs: Math.abs, round: arredonda, trunc: Math.trunc,
        };
        // NaN, como na glibc em x86-64: a função devolve o NaN que recebeu, com o sinal dele;
        // uma entrada inválida (sqrt(-1), log(-1), sin(inf)...) dá o NaN padrão, negativo,
        // menos em asin, acos e log10, que devolvem o NaN positivo.
        const NAN_POSITIVO_NA_ENTRADA_INVALIDA = new Set(['asin', 'acos', 'log10']);
        for (const [nome, fn] of Object.entries(umArgumento)) {
            nativa(nome, function* (args) {
                const x = comoReal(args[0]);
                if (nome === 'fabs') return ehNaN(x) ? NAN_POSITIVO : Math.abs(x); // fabs só apaga o bit de sinal
                if (ehNaN(x)) return x;
                const v = fn(x);
                return Number.isNaN(v) && NAN_POSITIVO_NA_ENTRADA_INVALIDA.has(nome) ? NAN_POSITIVO : v;
            });
        }
        // Com dois argumentos, fica o primeiro NaN (atan2 da glibc soma x + y, então olha x antes)
        const primeiroNaN = (...valores) => valores.find(ehNaN);
        const doisReais = (fn, ordem = (x, y) => [x, y]) => function* (args) {
            const x = comoReal(args[0]), y = comoReal(args[1]);
            const nan = primeiroNaN(...ordem(x, y));
            return nan !== undefined ? nan : fn(x, y);
        };
        nativa('pow', function* (args) {
            const x = comoReal(args[0]), y = comoReal(args[1]);
            // pow(x, ±0) e pow(1, y) valem 1 até com NaN; pow(-1, ±inf) também (o JavaScript dá NaN)
            if (y === 0 || x === 1 || (x === -1 && Math.abs(y) === Infinity)) return 1;
            const nan = primeiroNaN(x, y);
            return nan !== undefined ? nan : Math.pow(x, y);
        });
        nativa('atan2', doisReais((y, x) => Math.atan2(y, x), (y, x) => [x, y]));
        nativa('fmod', doisReais((x, y) => x % y));
        nativa('hypot', function* (args) {
            const x = comoReal(args[0]), y = comoReal(args[1]);
            if (Math.abs(x) === Infinity || Math.abs(y) === Infinity) return Infinity; // até com NaN
            const nan = primeiroNaN(x, y);
            return nan !== undefined ? nan : Math.hypot(x, y);
        });
        // fmin e fmax ignoram um NaN e devolvem o outro valor, como no C99; com dois NaN, o primeiro
        const semNaN = (fn) => function* (args) {
            const a = comoReal(args[0]), b = comoReal(args[1]);
            if (ehNaN(a)) return ehNaN(b) ? a : b;
            if (ehNaN(b)) return a;
            return fn(a, b);
        };
        nativa('fmin', semNaN(Math.min));
        nativa('fmax', semNaN(Math.max));

        // Classificação (macros do math.h): os valores são os que o gcc devolve
        nativa('isnan', function* (args) { return ehNaN(comoReal(args[0])) ? 1 : 0; });
        nativa('isinf', function* (args) {
            const x = comoReal(args[0]);
            return x === Infinity ? 1 : (x === -Infinity ? -1 : 0);
        });
        nativa('isfinite', function* (args) { return Number.isFinite(comoReal(args[0])) ? 1 : 0; });
        // signbit de um float devolve o bit no lugar dele (INT_MIN); de um double, 1
        nativa('signbit', function* (args, i, no, env) {
            if (!temSinalNegativo(comoReal(args[0]))) return 0;
            let tipo = 'double';
            try { if (no && env && no.arguments[0]) tipo = TypeSystem.limpa(i.tipoDe(no.arguments[0], env)); } catch (e) { /* tipo desconhecido: double */ }
            return tipo === 'float' ? -2147483648 : 1;
        });
        nativa('copysign', function* (args) {
            const x = comoReal(args[0]);
            const negativo = temSinalNegativo(comoReal(args[1]));
            if (ehNaN(x)) return nanComSinal(negativo);
            return negativo ? -Math.abs(x) : Math.abs(x);
        });
        nativa('nan', function* () { return NAN_POSITIVO; });

        // Versões float (sqrtf, powf...): a conta em double arredondada para float
        for (const nome of VERSOES_FLOAT) {
            const dupla = this.escopoNativo.symbols.get(nome).execute;
            this.registraNativa(`${nome}f`, function* (args, i, no, env) {
                return TypeSystem.cast(yield* dupla(args, i, no, env), 'float');
            }, 'float');
        }

        // ─── ctype.h ──────────────────────────────────────────────────
        const classe = (fn) => function* (args) { return fn(Math.trunc(args[0] || 0)) ? 1 : 0; };
        nativa('isalpha', classe((c) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122)));
        nativa('isdigit', classe((c) => c >= 48 && c <= 57));
        nativa('isspace', classe((c) => c === 32 || (c >= 9 && c <= 13)));
        nativa('isalnum', classe((c) => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122)));
        nativa('isupper', classe((c) => c >= 65 && c <= 90));
        nativa('islower', classe((c) => c >= 97 && c <= 122));
        nativa('isxdigit', classe((c) => (c >= 48 && c <= 57) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102)));
        nativa('ispunct', classe((c) => c > 32 && c < 127 && !((c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122))));
        nativa('isprint', classe((c) => c >= 32 && c < 127));
        nativa('toupper', function* (args) { const c = Math.trunc(args[0] || 0); return (c >= 97 && c <= 122) ? c - 32 : c; });
        nativa('tolower', function* (args) { const c = Math.trunc(args[0] || 0); return (c >= 65 && c <= 90) ? c + 32 : c; });

        // ─── time.h e locale.h ────────────────────────────────────────
        const inicio = Date.now();
        nativa('time', function* (args, i) {
            const agora = Math.floor(Date.now() / 1000);
            if (args[0]) i.memory.write(args[0], agora);
            return agora;
        });
        nativa('clock', function* () { return (Date.now() - inicio) * 1000; });
        nativa('difftime', function* (args) { return (args[0] || 0) - (args[1] || 0); });

        nativa('setlocale', function* (args, i) {
            yield* i.avisa('setlocale', 'setlocale() não muda nada no IFSCee: a saída já usa UTF-8, então acentos aparecem normalmente.');
            return 0;
        });

        // ─── assert.h ─────────────────────────────────────────────────
        nativa('assert', function* (args, i, no) {
            if (!i.ehVerdadeiro(args[0])) throw new Error(`[Linha ${no.line}] ⚠️ ASSERTION FAILED: a condição do assert() é falsa.`);
            return null;
        });
    }

    // Tipo do escalar guardado num endereço (pelo metadado da alocação)
    tipoDoEscalarEm(endereco) {
        const dono = this.memory.alocacaoQueContem(endereco);
        if (!dono) return null;
        const tipoObjeto = dono.meta.tipoCompleto || dono.meta.type;
        let achado = null;
        try {
            this.memory.percorreEscalares(dono.inicio, tipoObjeto, (e, t) => { if (e === endereco) achado = t; });
        } catch (e) { return null; }
        return achado;
    }

    // ═══════════════════════════════════════════════════════════════════
    // Bytes da memória (fread, fwrite, memset, memcmp)
    // ═══════════════════════════════════════════════════════════════════

    // Objeto vivo que contém [endereco, endereco + n), ou o erro que o aluno precisa ver
    objetoDoIntervalo(endereco, n, funcao, no) {
        const linha = no ? no.line : this.lastLine;
        if (!endereco) throw new Error(`[Linha ${linha}] ⚠️ NULL POINTER DEREFERENCE: ${funcao} recebeu um ponteiro nulo.`);
        const dono = this.memory.alocacaoQueContem(endereco);
        if (!dono || dono.meta.active === false) {
            throw new Error(`[Linha ${linha}] ⚠️ SEGMENTATION FAULT: ${funcao} usou o endereço ${endereco}, que não pertence a nenhuma variável viva.\n${this.memory.getAllocationInfo(endereco)}`);
        }
        const tamanho = dono.meta.tamanhoTotal || dono.meta.byteSize || 1;
        if (endereco + n > dono.inicio + tamanho) {
            const onde = endereco > dono.inicio ? `${dono.meta.name} + ${endereco - dono.inicio}` : dono.meta.name;
            throw new Error(`[Linha ${linha}] ⚠️ ESTOURO DE MEMÓRIA: ${funcao} usaria ${n} bytes a partir de ${onde}, mas ${dono.meta.name} tem ${tamanho} bytes.\n💡 Confira o tamanho de cada item (sizeof) e a quantidade de itens.`);
        }
        return { inicio: dono.inicio, meta: dono.meta, tipo: dono.meta.tipoCompleto || dono.meta.type };
    }

    // Valor guardado num escalar; o que nunca foi escrito num bloco do calloc vale 0
    valorBruto(endereco, meta) {
        if (this.memory.ram.has(endereco)) return this.memory.ram.get(endereco);
        return meta.region === 'HEAP' && meta.zerado ? 0 : null;
    }

    // Bytes de [endereco, endereco + n), escalar por escalar (little-endian).
    // O enchimento das structs e o que nunca recebeu valor saem como 0.
    bytesDaMemoria(endereco, n, funcao, no) {
        const bytes = new Array(Math.max(n, 0)).fill(0);
        if (n <= 0) return bytes;
        const { inicio, meta, tipo } = this.objetoDoIntervalo(endereco, n, funcao, no);
        this.memory.percorreEscalaresEntre(inicio, tipo, endereco, endereco + n, (e, t) => {
            const b = bytesDoEscalar(this.valorBruto(e, meta), t);
            for (let k = 0; k < b.length; k++) {
                const i = e + k - endereco;
                if (i >= 0 && i < n) bytes[i] = b[k];
            }
        });
        return bytes;
    }

    // Grava bytes a partir de endereco: cada escalar tocado é refeito a partir dos seus bytes
    gravaBytesNaMemoria(endereco, bytes, funcao, no) {
        const n = bytes.length;
        if (n === 0) return;
        const { inicio, meta, tipo } = this.objetoDoIntervalo(endereco, n, funcao, no);
        this.memory.percorreEscalaresEntre(inicio, tipo, endereco, endereco + n, (e, t) => {
            const tamanho = TypeSystem.getSize(t);
            let doEscalar;
            if (e >= endereco && e + tamanho <= endereco + n) {
                doEscalar = bytes.slice(e - endereco, e - endereco + tamanho);
            } else { // só uma parte do escalar muda
                doEscalar = bytesDoEscalar(this.valorBruto(e, meta), t);
                for (let k = 0; k < tamanho; k++) {
                    const i = e + k - endereco;
                    if (i >= 0 && i < n) doEscalar[k] = bytes[i];
                }
            }
            this.memory.write(e, escalarDosBytes(doEscalar, t));
        });
    }

    // ═══════════════════════════════════════════════════════════════════
    // printf: devolve os bytes como texto binário
    // ═══════════════════════════════════════════════════════════════════

    formatPrintf(args, interp = this) {
        if (args.length === 0) return '';
        const formato = typeof args[0] === 'number' ? interp.memory.leStringBinaria(args[0]) : String(args[0]);
        let saida = '';
        let argIndex = 1;

        for (let j = 0; j < formato.length; j++) {
            const ch = formato[j];
            if (ch !== '%' || j + 1 >= formato.length) { saida += ch; continue; }
            j++;

            let flags = '';
            while ('-+0 #'.includes(formato[j]) && j < formato.length) flags += formato[j++];

            let largura = 0;
            if (formato[j] === '*') {
                largura = TypeSystem.cast(args[argIndex++] || 0, 'int'); j++;
                if (largura < 0) { flags += '-'; largura = -largura; }
            } else {
                while (formato[j] >= '0' && formato[j] <= '9') largura = largura * 10 + (formato.charCodeAt(j++) - 48);
            }

            let precisao = -1;
            if (formato[j] === '.') {
                j++;
                if (formato[j] === '*') { precisao = TypeSystem.cast(args[argIndex++] || 0, 'int'); j++; }
                else {
                    precisao = 0;
                    while (formato[j] >= '0' && formato[j] <= '9') precisao = precisao * 10 + (formato.charCodeAt(j++) - 48);
                }
            }

            let comprimento = '';
            while (j < formato.length && 'hlLqjzt'.includes(formato[j])) comprimento += formato[j++];

            const especificador = formato[j];
            const valor = args[argIndex] !== undefined && args[argIndex] !== null ? args[argIndex] : 0;
            let texto = '';
            let ehNumero = false;

            switch (especificador) {
                case 'd': case 'i': {
                    let tipo = 'int';
                    if (comprimento === 'hh') tipo = 'signed char';
                    else if (comprimento === 'h') tipo = 'short';
                    else if (/[ljzqt]/.test(comprimento)) tipo = 'long';
                    // Um double aqui é erro de formato; o IFSCee usa a parte inteira (o gcc imprime lixo)
                    const v = TypeSystem.cast(ehNaN(valor) ? 0 : valor, tipo);
                    texto = this.formataInteiro((v < 0 ? -v : v).toString(), precisao);
                    if (v < 0) texto = '-' + texto;
                    else if (flags.includes('+')) texto = '+' + texto;
                    else if (flags.includes(' ')) texto = ' ' + texto;
                    ehNumero = true; argIndex++; break;
                }
                case 'u': case 'o': case 'x': case 'X': {
                    let tipo = 'unsigned int';
                    if (comprimento === 'hh') tipo = 'unsigned char';
                    else if (comprimento === 'h') tipo = 'unsigned short';
                    else if (comprimento) tipo = 'unsigned long';
                    const big = BigInt(TypeSystem.cast(ehNaN(valor) ? 0 : valor, tipo));
                    const base = especificador === 'u' ? 10 : (especificador === 'o' ? 8 : 16);
                    let digitos = big.toString(base);
                    if (especificador === 'X') digitos = digitos.toUpperCase();
                    texto = this.formataInteiro(digitos, precisao);
                    if (flags.includes('#') && big !== 0n) {
                        if (especificador === 'o' && texto[0] !== '0') texto = '0' + texto;
                        if (especificador === 'x') texto = '0x' + texto;
                        if (especificador === 'X') texto = '0X' + texto;
                    }
                    ehNumero = true; argIndex++; break;
                }
                case 'f': case 'F': {
                    const v = comoReal(valor);
                    texto = Number.isFinite(v) ? formataFixo(v, precisao >= 0 ? precisao : 6) : this.naoFinito(v, especificador === 'F');
                    if (flags.includes('#') && precisao === 0 && Number.isFinite(v)) texto += '.';
                    texto = this.sinalDeFlutuante(texto, flags);
                    ehNumero = Number.isFinite(v); argIndex++; break;
                }
                case 'e': case 'E': {
                    const v = comoReal(valor);
                    texto = this.formataExpoente(v, precisao >= 0 ? precisao : 6, especificador === 'E', flags.includes('#'));
                    texto = this.sinalDeFlutuante(texto, flags);
                    ehNumero = Number.isFinite(v); argIndex++; break;
                }
                case 'g': case 'G': {
                    const v = comoReal(valor);
                    texto = this.formataG(v, precisao, especificador === 'G', flags.includes('#'));
                    texto = this.sinalDeFlutuante(texto, flags);
                    ehNumero = Number.isFinite(v); argIndex++; break;
                }
                case 'a': case 'A': {
                    const v = comoReal(valor);
                    texto = this.formataHexadecimal(v, precisao, especificador === 'A', flags.includes('#'));
                    texto = this.sinalDeFlutuante(texto, flags);
                    ehNumero = Number.isFinite(v); argIndex++; break;
                }
                case 'c': {
                    texto = String.fromCharCode(TypeSystem.cast(ehNaN(valor) ? 0 : valor, 'unsigned char'));
                    argIndex++; break;
                }
                case 's': {
                    texto = valor === 0 ? '(null)' : (typeof valor === 'number' ? interp.memory.leStringBinaria(valor) : String(valor));
                    if (precisao >= 0 && texto.length > precisao) texto = texto.substring(0, precisao);
                    argIndex++; break;
                }
                case 'p': {
                    texto = valor === 0 ? '(nil)' : '0x' + Number(valor).toString(16);
                    argIndex++; break;
                }
                case 'n': {
                    if (typeof valor === 'number' && valor > 0) interp.memory.write(valor, saida.length);
                    argIndex++; continue;
                }
                case '%': texto = '%'; break;
                default: texto = '%' + (especificador || '');
            }

            if (largura > 0 && texto.length < largura) {
                if (flags.includes('-')) texto = texto.padEnd(largura, ' ');
                else if (flags.includes('0') && ehNumero && !(precisao >= 0 && 'diouxX'.includes(especificador))) {
                    const prefixo = (texto.match(/^([+\- ]|0[xX])/) || [''])[0];
                    texto = prefixo + texto.substring(prefixo.length).padStart(largura - prefixo.length, '0');
                } else texto = texto.padStart(largura, ' ');
            }
            saida += texto;
        }
        return saida;
    }

    // Confere o formato do printf com os tipos dos argumentos, como o gcc -Wall
    *verificaFormato(no, env, indiceFormato, funcao) {
        if (!no || !env || !no.arguments) return;
        const formatoNo = no.arguments[indiceFormato];
        if (!formatoNo || formatoNo.type !== 'Literal' || formatoNo.rawType !== 'STRING') return;
        const fmt = formatoNo.value;
        const conversoes = [];
        for (let j = 0; j < fmt.length; j++) {
            if (fmt[j] !== '%') continue;
            j++;
            while (j < fmt.length && '-+0 #'.includes(fmt[j])) j++;
            if (fmt[j] === '*') { conversoes.push({ esp: '*' }); j++; } else while (fmt[j] >= '0' && fmt[j] <= '9') j++;
            if (fmt[j] === '.') { j++; if (fmt[j] === '*') { conversoes.push({ esp: '*' }); j++; } else while (fmt[j] >= '0' && fmt[j] <= '9') j++; }
            let comprimento = '';
            while (j < fmt.length && 'hlLqjzt'.includes(fmt[j])) comprimento += fmt[j++];
            if (fmt[j] === '%' || fmt[j] === undefined) continue;
            conversoes.push({ esp: fmt[j], comprimento });
        }
        const argumentos = no.arguments.slice(indiceFormato + 1);
        const problemas = [];
        if (conversoes.length > argumentos.length) {
            problemas.push(`o formato pede ${conversoes.length} valor(es), mas a chamada passa ${argumentos.length}; o que falta sai como lixo no gcc (aqui, 0)`);
        } else if (conversoes.length < argumentos.length) {
            problemas.push(`a chamada passa ${argumentos.length} valor(es), mas o formato usa só ${conversoes.length}; os extras são ignorados`);
        }
        conversoes.forEach((c, k) => {
            const arg = argumentos[k];
            if (!arg) return;
            let tipo;
            try { tipo = TypeSystem.decai(this.tipoDe(arg, env)); } catch (e) { return; }
            const nomeDoTipo = TypeSystem.limpa(tipo);
            const qual = `o ${k + 1}º valor`;
            if ('diouxXc*'.includes(c.esp)) {
                if (TypeSystem.ehFloat(tipo)) problemas.push(`%${c.comprimento || ''}${c.esp} espera um inteiro, mas ${qual} é ${nomeDoTipo}; o gcc imprime lixo (aqui, a parte inteira). Use %f para float e double`);
                else if (TypeSystem.ehPonteiro(tipo)) problemas.push(`%${c.esp} espera um inteiro, mas ${qual} é um ponteiro (${nomeDoTipo})${TypeSystem.ehChar(TypeSystem.apontado(tipo)) ? '; para strings, use %s' : '; para endereços, use %p'}`);
                else if (c.esp !== 'c' && c.esp !== '*' && TypeSystem.ehInteiro(tipo)) {
                    // Tamanho: %d e %u leem 4 bytes; %ld, %lld, %zu leem 8 (char e short viram int)
                    const esperado = /^(l|ll|q|j|z|t)$/.test(c.comprimento || '') ? 8 : 4;
                    const real = Math.max(4, TypeSystem.getSize(tipo));
                    if (esperado !== real) {
                        const semSinal = nomeDoTipo.startsWith('unsigned');
                        let sugestao = semSinal ? '%u' : '%d';
                        if (real === 8 && nomeDoTipo.includes('long long')) sugestao = semSinal ? '%llu' : '%lld';
                        else if (real === 8) sugestao = semSinal ? '%zu (ou %lu)' : '%ld';
                        problemas.push(`%${c.comprimento || ''}${c.esp} espera ${esperado === 8 ? 'um inteiro de 8 bytes' : 'int'}, mas ${qual} é ${nomeDoTipo}; use ${sugestao}`);
                    }
                }
            } else if ('fFeEgGaA'.includes(c.esp)) {
                if (TypeSystem.ehInteiro(tipo)) problemas.push(`%${c.esp} espera double, mas ${qual} é ${nomeDoTipo}; o gcc imprime lixo (aqui, o valor convertido). Use %d para inteiros ou converta com (double)`);
                else if (TypeSystem.ehPonteiro(tipo)) problemas.push(`%${c.esp} espera double, mas ${qual} é um ponteiro (${nomeDoTipo})`);
            } else if (c.esp === 's') {
                if (!TypeSystem.ehPonteiro(tipo)) problemas.push(`%s espera uma string (char *), mas ${qual} é ${nomeDoTipo}${TypeSystem.ehInteiro(tipo) ? '; para um caractere, use %c' : ''}`);
            } else if (c.esp === 'p') {
                if (!TypeSystem.ehPonteiro(tipo)) problemas.push(`%p espera um ponteiro, mas ${qual} é ${nomeDoTipo}`);
            }
        });
        for (const problema of problemas) yield* this.avisa(`formato:${no.line}:${problema}`, `[Linha ${no.line}] ${funcao}: ${problema}.`);
    }

    formataInteiro(digitos, precisao) {
        if (precisao === 0 && digitos === '0') return '';
        return precisao > digitos.length ? digitos.padStart(precisao, '0') : digitos;
    }

    // nan, -nan, inf e -inf, como a glibc (o NaN padrão do x86 tem o bit de sinal ligado)
    naoFinito(v, maiusculo) {
        const t = textoDoEscalar(v);
        return maiusculo ? t.toUpperCase() : t;
    }

    // Flags + e espaço: valem também para nan e inf ("+nan", " inf")
    sinalDeFlutuante(texto, flags) {
        if (texto[0] === '-') return texto;
        if (flags.includes('+')) return '+' + texto;
        if (flags.includes(' ')) return ' ' + texto;
        return texto;
    }

    // %e com pelo menos dois dígitos no expoente, como no C: 1.234500e+03
    formataExpoente(v, precisao, maiusculo, alternativo = false) {
        if (!Number.isFinite(v)) return this.naoFinito(v, maiusculo);
        const { digitos, expoente } = cientificaExata(v, precisao + 1);
        const mantissa = digitos[0] + (precisao > 0 || alternativo ? '.' : '') + digitos.slice(1);
        const t = `${temSinalNegativo(v) ? '-' : ''}${mantissa}e${expoente < 0 ? '-' : '+'}${String(Math.abs(expoente)).padStart(2, '0')}`;
        return maiusculo ? t.toUpperCase() : t;
    }

    // %a: mantissa em hexadecimal e expoente de 2, como a glibc (3.0 → 0x1.8p+1)
    formataHexadecimal(v, precisao, maiusculo, alternativo) {
        if (!Number.isFinite(v)) return this.naoFinito(v, maiusculo);
        visaoDouble.setFloat64(0, v);
        const alto = visaoDouble.getUint32(0), baixo = visaoDouble.getUint32(4);
        const expoenteBruto = (alto >>> 20) & 0x7FF;
        let mantissa = (BigInt(alto & 0xFFFFF) << 32n) | BigInt(baixo); // 52 bits = 13 dígitos
        let inteiro = expoenteBruto === 0 ? 0n : 1n;                     // subnormal: 0x0.xxx
        const expoente = expoenteBruto === 0 ? (mantissa === 0n ? 0 : -1022) : expoenteBruto - 1023;
        let digitos = 13;
        if (precisao >= 0 && precisao < 13) {
            // Arredonda para 'precisao' dígitos, empate para o par; 0x1.f → 0x2 não renormaliza
            const corte = BigInt((13 - precisao) * 4);
            let q = ((inteiro << 52n) | mantissa) >> corte;
            const resto = ((inteiro << 52n) | mantissa) & ((1n << corte) - 1n);
            const meio = 1n << (corte - 1n);
            if (resto > meio || (resto === meio && (q & 1n) === 1n)) q += 1n;
            const bits = BigInt(precisao * 4);
            inteiro = q >> bits;
            mantissa = q & ((1n << bits) - 1n);
            digitos = precisao;
        }
        let hex = digitos > 0 ? mantissa.toString(16).padStart(digitos, '0') : '';
        if (precisao < 0) hex = hex.replace(/0+$/, '');
        else if (precisao > 13) hex = hex.padEnd(precisao, '0');
        const ponto = hex || alternativo ? '.' : '';
        const t = `${temSinalNegativo(v) ? '-' : ''}0x${inteiro.toString(16)}${ponto}${hex}p${expoente < 0 ? '-' : '+'}${Math.abs(expoente)}`;
        return maiusculo ? t.toUpperCase() : t;
    }

    formataG(v, precisao, maiusculo, alternativo) {
        if (!Number.isFinite(v)) return this.naoFinito(v, maiusculo);
        const p = precisao < 0 ? 6 : (precisao === 0 ? 1 : precisao);
        const { expoente } = cientificaExata(v, p);
        let t = (p > expoente && expoente >= -4) ? formataFixo(v, p - 1 - expoente) : this.formataExpoente(v, p - 1, false, alternativo);
        if (alternativo && !t.includes('.') && !t.includes('e')) t += '.';
        if (!alternativo) {
            if (t.includes('e')) t = t.replace(/\.?0+e/, 'e');
            else if (t.includes('.')) t = t.replace(/\.?0+$/, '');
        }
        return maiusculo ? t.toUpperCase() : t;
    }

    // ═══════════════════════════════════════════════════════════════════
    // scanf
    // ═══════════════════════════════════════════════════════════════════

    *executaScanf(formato, ponteiros, fonte) {
        const ehEspaco = (b) => b === 32 || (b >= 9 && b <= 13);
        let atribuidos = 0, argi = 0;
        const inicio = fonte.consumidos();
        const self = this;
        const falha = (b) => (b === -1 && atribuidos === 0 ? -1 : atribuidos);
        const destino = (tipo) => {
            const p = ponteiros[argi++];
            if (typeof p !== 'number' || !self.memory.ram.has(p)) {
                throw new Error(`⚠️ scanf recebeu ${p === undefined ? 'argumentos de menos' : `o valor ${p}, que não é endereço de variável`}.\n💡 Você esqueceu o & antes da variável? Ex.: scanf("%d", &x);`);
            }
            return p;
        };
        const pulaEspacos = function* () { while (ehEspaco(yield* fonte.espia())) yield* fonte.le(); };

        for (let j = 0; j < formato.length; j++) {
            const c = formato.charCodeAt(j);
            if (ehEspaco(c)) { yield* pulaEspacos(); continue; }
            if (c !== 37) {
                const b = yield* fonte.espia();
                if (b !== c) return falha(b);
                yield* fonte.le();
                continue;
            }
            j++;
            let suprime = false;
            if (formato[j] === '*') { suprime = true; j++; }
            let largura = 0;
            while (formato[j] >= '0' && formato[j] <= '9') largura = largura * 10 + (formato.charCodeAt(j++) - 48);
            let comprimento = '';
            while (j < formato.length && 'hlLqjzt'.includes(formato[j])) comprimento += formato[j++];
            const conv = formato[j];
            const limite = largura > 0 ? largura : Infinity;

            if (conv === '%') {
                yield* pulaEspacos();
                const b = yield* fonte.espia();
                if (b !== 37) return falha(b);
                yield* fonte.le();
                continue;
            }
            if (conv === 'n') {
                if (!suprime) this.memory.write(destino(), fonte.consumidos() - inicio);
                continue;
            }
            if (conv !== 'c' && conv !== '[') yield* pulaEspacos();
            let b = yield* fonte.espia();
            if (b === -1) return falha(b);

            if ('diouxX'.includes(conv)) {
                let texto = '';
                const pega = function* () { texto += String.fromCharCode(yield* fonte.le()); b = yield* fonte.espia(); };
                if ((b === 43 || b === 45) && texto.length < limite) yield* pega();
                let base = conv === 'o' ? 8 : ((conv === 'x' || conv === 'X') ? 16 : (conv === 'i' ? 0 : 10));
                if ((base === 16 || base === 0) && b === 48 && texto.length < limite) {
                    yield* pega();
                    if ((b === 120 || b === 88) && texto.length < limite) { yield* pega(); base = 16; }
                    else if (base === 0) base = 8;
                }
                if (base === 0) base = 10;
                const ehDigito = (x) => {
                    if (x >= 48 && x <= 57) return x - 48 < base;
                    if (base === 16) return (x >= 65 && x <= 70) || (x >= 97 && x <= 102);
                    return false;
                };
                const antes = texto.length;
                while (texto.length < limite && ehDigito(b)) yield* pega();
                if (texto.length === antes && !/0$/.test(texto)) return atribuidos;
                if (!suprime) {
                    const comSinal = conv === 'd' || conv === 'i';
                    let tipo = comSinal ? 'int' : 'unsigned int';
                    if (comprimento === 'hh') tipo = comSinal ? 'signed char' : 'unsigned char';
                    else if (comprimento === 'h') tipo = comSinal ? 'short' : 'unsigned short';
                    else if (comprimento) tipo = comSinal ? 'long' : 'unsigned long';
                    // A glibc converte com strtol (ou strtoul) e depois corta para o tipo do destino
                    const v = converteInteiro(texto, base, !comSinal).valor;
                    this.memory.write(destino(), TypeSystem.cast(v, tipo));
                    atribuidos++;
                }
                continue;
            }

            if ('fFeEgGaA'.includes(conv)) {
                let texto = '';
                // Número decimal, ou nan / inf / infinity em qualquer caixa, como no strtod
                const prefixoValido = (s) => /^[+-]?\.?$/.test(s) || /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d*)?$/.test(s)
                    || /^[+-]?(n|na|nan|i|in|inf|infi|infin|infini|infinit|infinity)$/i.test(s);
                while (b !== -1 && texto.length < limite && prefixoValido(texto + String.fromCharCode(b))) {
                    texto += String.fromCharCode(yield* fonte.le());
                    b = yield* fonte.espia();
                }
                const lido = leReal(texto);
                if (lido === null) return atribuidos;
                if (!suprime) {
                    const tipo = comprimento === 'l' ? 'double' : (comprimento === 'L' ? 'long double' : 'float');
                    this.memory.write(destino(), TypeSystem.cast(lido.valor, tipo));
                    atribuidos++;
                }
                continue;
            }

            if (conv === 's') {
                const bytes = [];
                while (b !== -1 && !ehEspaco(b) && bytes.length < limite) { bytes.push(yield* fonte.le()); b = yield* fonte.espia(); }
                if (!suprime) { this.memory.escreveBytes(destino(), bytes, true); atribuidos++; }
                continue;
            }

            if (conv === 'c') {
                const n = largura > 0 ? largura : 1;
                const bytes = [];
                while (bytes.length < n) { const x = yield* fonte.le(); if (x === -1) break; bytes.push(x); }
                if (bytes.length === 0) return falha(-1);
                if (!suprime) { this.memory.escreveBytes(destino(), bytes, false); atribuidos++; }
                continue;
            }

            if (conv === '[') {
                j++;
                let nega = false;
                if (formato[j] === '^') { nega = true; j++; }
                let conjunto = '';
                if (formato[j] === ']') { conjunto += ']'; j++; }
                while (j < formato.length && formato[j] !== ']') conjunto += formato[j++];
                const pertence = (x) => {
                    const ch = String.fromCharCode(x);
                    let dentro = false;
                    for (let k = 0; k < conjunto.length; k++) {
                        if (conjunto[k + 1] === '-' && k + 2 < conjunto.length) {
                            if (ch >= conjunto[k] && ch <= conjunto[k + 2]) dentro = true;
                            k += 2;
                        } else if (conjunto[k] === ch) dentro = true;
                    }
                    return nega ? !dentro : dentro;
                };
                const bytes = [];
                while (b !== -1 && bytes.length < limite && pertence(b)) { bytes.push(yield* fonte.le()); b = yield* fonte.espia(); }
                if (bytes.length === 0) return falha(b);
                if (!suprime) { this.memory.escreveBytes(destino(), bytes, true); atribuidos++; }
                continue;
            }

            throw new Error(`⚠️ scanf: a conversão '%${conv || ''}' não é suportada pelo IFSCee.`);
        }
        return atribuidos;
    }

    // Regra única de verdade, como em C: zero e nulo são falsos. NaN é verdadeiro (NaN != 0).
    ehVerdadeiro(valor) {
        if (typeof valor === 'string') return valor !== '' && valor !== '\0';
        return valor !== 0 && valor !== null && valor !== undefined && valor !== false;
    }

    // ═══════════════════════════════════════════════════════════════════
    // Execução
    // ═══════════════════════════════════════════════════════════════════

    interpret() {
        const interno = this.executa();
        const self = this;
        return (function* () {
            let resposta;
            for (;;) {
                TypeSystem.structDefs = self.structDefs;
                const r = resposta === undefined ? interno.next() : interno.next(resposta);
                if (r.done) return r.value;
                resposta = yield r.value;
            }
        })();
    }

    *executa() {
        try {
            yield* this.visitProgram(this.ast, this.globalScope);
        } catch (e) {
            if (e && e.message && e.message.startsWith('__EXIT_')) return;
            let mensagem;
            if (e instanceof RangeError) {
                mensagem = `⚠️ STACK OVERFLOW: a recursão ficou funda demais para o navegador (${this.callStack.length} chamadas ativas).\n💡 Confira o caso base da função recursiva.`;
            } else {
                mensagem = (e && e.message) || String(e);
            }
            if (!/^\[Linha \d+/.test(mensagem) && this.lastLine) mensagem = `[Linha ${this.lastLine}] ${mensagem}`;
            yield* this.esvaziaSaida();
            yield { type: 'ERROR', message: mensagem, previousLine: this.lastLine };
        }
    }

    // Despacha para o visitante do nó. Devolve o gerador do visitante sem
    // envolvê-lo em outro gerador, para gastar menos pilha na recursão.
    visit(no, env) {
        if (!no) return this.nada();
        const visitante = this.visitantes[no.type];
        if (!visitante) throw new Error(`Nó AST não implementado: ${no.type}`);
        return visitante.call(this, no, env);
    }

    *nada() { return null; }

    get visitantes() {
        if (!IFSCeeInterpreter._visitantes) {
            const p = IFSCeeInterpreter.prototype;
            IFSCeeInterpreter._visitantes = {
                Program: p.visitProgram,
                FunctionDeclaration: p.visitFunctionDeclaration,
                VariableDeclaration: p.visitVariableDeclaration,
                ArrayDeclaration: p.visitArrayDeclaration,
                StructDefinition: p.visitStructDefinition,
                StructDeclaration: p.visitStructDeclaration,
                TypedefDeclaration: p.visitTypedef,
                EnumDefinition: p.nada,
                DeclarationList: p.visitDeclarationList,
                BlockStatement: p.visitBlockStatement,
                EmptyStatement: p.nada,
                ExpressionStatement: p.visitExpressionStatement,
                AssignmentExpression: p.visitAssignment,
                UnaryExpression: p.visitUnary,
                IndexExpression: p.visitIndex,
                MemberExpression: p.visitMemberExpression,
                CallExpression: p.visitCall,
                BinaryExpression: p.visitBinary,
                TernaryExpression: p.visitTernary,
                CommaExpression: p.visitComma,
                CastExpression: p.visitCast,
                ReturnStatement: p.visitReturn,
                IfStatement: p.visitIf,
                WhileStatement: p.visitWhile,
                DoWhileStatement: p.visitDoWhile,
                ForStatement: p.visitFor,
                SwitchStatement: p.visitSwitch,
                BreakStatement: p.visitBreak,
                ContinueStatement: p.visitContinue,
                Literal: p.visitLiteralGerador,
                Identifier: p.visitIdentifier,
                CompoundLiteral: p.visitCompoundLiteral,
                StructInitializer: p.visitInicializadorSolto,
            };
        }
        return IFSCeeInterpreter._visitantes;
    }

    // ── Programa ─────────────────────────────────────────────────────

    *visitProgram(no, env) {
        for (const item of no.body) yield* this.declaraNoTopo(item, env);

        const main = env.symbols.get('main');
        if (!main || main.type !== 'FunctionDeclaration' || !main.body) {
            throw new Error("⚠️ ERRO FATAL: Função 'main' não encontrada.\n💡 Todo programa C precisa de: int main() { ... }");
        }

        const escopoMain = new Environment(this.memory, env);
        if (main.params.length >= 1 && main.params[0].name) {
            const argc = escopoMain.declara(main.params[0].name, main.params[0].type);
            this.memory.write(argc, 1);
        }
        if (main.params.length >= 2 && main.params[1].name) {
            const vetor = this.memory.alocaVariavel('(argv)', 'char *[2]', 'GLOBAL');
            this.memory.write(vetor, this.memory.allocateStringLiteral('./programa'));
            this.memory.write(vetor + 8, 0);
            const argv = escopoMain.declara(main.params[1].name, main.params[1].type);
            this.memory.write(argv, vetor);
        }

        this.callStack.push({ name: 'main', line: main.line, funcao: main });
        const r = yield* this.visitBlock(main.body, escopoMain);
        const exitCode = (r && r.type === 'RETURN' && r.value !== null && r.value !== undefined) ? TypeSystem.cast(r.value, 'int') : 0;
        yield* this.esvaziaSaida();
        yield* this.relataVazamentos();
        yield* this.relataArquivosAbertos();
        yield { type: 'PROGRAM_END', exitCode, previousLine: this.lastLine, memory: this.memory, pos: this.posicaoMemoria };
        return exitCode;
    }

    // Declarações de nível superior, na ordem do código
    *declaraNoTopo(item, env) {
        switch (item.type) {
            case 'DeclarationList':
                for (const d of item.declarations) yield* this.declaraNoTopo(d, env);
                return;
            case 'FunctionDeclaration': {
                const atual = env.symbols.get(item.name);
                if (item.body || !atual || atual.type !== 'FunctionDeclaration') env.symbols.set(item.name, item);
                return;
            }
            case 'StructDefinition': yield* this.visitStructDefinition(item, env); return;
            case 'TypedefDeclaration': yield* this.visitTypedef(item, env); return;
            case 'EnumDefinition': case 'EmptyStatement': return;
            default: yield* this.visit(item, env);
        }
    }

    *visitFunctionDeclaration(no, env) {
        // Protótipo dentro de função: só informa, não muda nada
        if (no.body) env.symbols.set(no.name, no);
        return null;
    }

    *visitBlock(statements, env) {
        for (const s of statements) {
            const r = yield* this.visit(s, env);
            if (r && (r.type === 'RETURN' || r.type === 'BREAK' || r.type === 'CONTINUE')) return r;
        }
        return null;
    }

    *visitBlockStatement(no, env) {
        const escopo = new Environment(this.memory, env);
        const r = yield* this.visitBlock(no.body, escopo);
        escopo.destroy();
        return r;
    }

    *visitDeclarationList(no, env) {
        for (const d of no.declarations) yield* this.visit(d, env);
        return null;
    }

    *visitExpressionStatement(no, env) {
        const tipo = no.expression.type;
        if (tipo !== 'AssignmentExpression' && tipo !== 'CallExpression') yield* this.passo(no);
        yield* this.visit(no.expression, env);
        return null;
    }

    // ── Structs e typedefs ───────────────────────────────────────────

    *visitStructDefinition(no, env) {
        const campos = [];
        for (const f of no.fields) {
            const arraySizes = [];
            if (f.ehArray && f.arraySizes) {
                for (const expr of f.arraySizes) {
                    if (expr === null) throw new Error(`[Linha ${no.line}] O campo '${f.name}' precisa de tamanho.`);
                    const n = typeof expr === 'number' ? expr : yield* this.visit(expr, env);
                    if (!(n > 0)) throw new Error(`[Linha ${no.line}] ⚠️ TAMANHO DE ARRAY INVÁLIDO no campo '${f.name}': ${n}`);
                    arraySizes.push(Math.trunc(n));
                }
            }
            campos.push({ name: f.name, fieldType: f.fieldType, ehArray: arraySizes.length > 0, arraySizes });
        }
        TypeSystem.registraStruct(no.structName, campos, !!no.ehUnion);
        return null;
    }

    *visitTypedef(no, env) {
        if (no.ehStruct && no.structDef) yield* this.visitStructDefinition(no.structDef, env);
        return null;
    }

    // ── Declarações de variáveis ─────────────────────────────────────

    // Região da variável: GLOBAL para globais e static, STACK para locais
    regiaoDe(no, env) {
        return env === this.globalScope || no.ehStatic ? 'GLOBAL' : 'STACK';
    }

    // Declara (ou reaproveita, se for static) e devolve { endereco, novo }
    declaraVariavel(no, nome, tipo, env) {
        if (no.ehStatic && env !== this.globalScope) {
            let endereco = this.estaticos.get(no);
            const novo = endereco === undefined;
            if (novo) {
                endereco = this.memory.alocaVariavel(nome, tipo, 'GLOBAL');
                this.estaticos.set(no, endereco);
            }
            env.symbols.set(nome, endereco);
            return { endereco, novo };
        }
        return { endereco: env.declara(nome, tipo, this.regiaoDe(no, env), no.line), novo: true };
    }

    *visitVariableDeclaration(no, env) {
        yield* this.passo(no);
        if (no.ehExtern) return null;
        const tipo = no.varType;
        const { endereco, novo } = this.declaraVariavel(no, no.name, tipo, env);
        if (novo) {
            if (no.initExpression) yield* this.inicializa(endereco, tipo, no.initExpression, env);
            else if (this.regiaoDe(no, env) === 'GLOBAL') this.zera(endereco, tipo);
        }
        yield this.eventoMemoria();
        return null;
    }

    *visitArrayDeclaration(no, env) {
        yield* this.passo(no);
        if (no.ehExtern) return null;
        const dims = [];
        for (let k = 0; k < no.sizeExpressions.length; k++) {
            const expr = no.sizeExpressions[k];
            if (expr === null) {
                if (k !== 0 || !no.initExpression) {
                    throw new Error(`[Linha ${no.line}] ⚠️ TAMANHO DE ARRAY AUSENTE: '${no.name}' precisa de tamanho${k === 0 ? ' ou de inicializador' : ' em todas as dimensões, menos a primeira'}.`);
                }
                dims.push(null);
                continue;
            }
            const n = yield* this.visit(expr, env);
            if (!Number.isFinite(n) || Math.trunc(n) <= 0) throw new Error(`[Linha ${no.line}] ⚠️ TAMANHO DE ARRAY INVÁLIDO: ${n}`);
            dims.push(Math.trunc(n));
        }
        if (dims[0] === null) dims[0] = this.inferePrimeiraDimensao(no.initExpression, no.varType, dims, env);
        const tipo = no.varType + dims.map((n) => `[${n}]`).join('');
        const { endereco, novo } = this.declaraVariavel(no, no.name, tipo, env);
        if (novo) {
            if (no.initExpression) yield* this.inicializa(endereco, tipo, no.initExpression, env);
            else if (this.regiaoDe(no, env) === 'GLOBAL') this.zera(endereco, tipo);
        }
        yield this.eventoMemoria();
        return null;
    }

    // int v[] = {1, 2, 3} → 3;  char s[] = "abc" → 4
    inferePrimeiraDimensao(init, tipoElemento, dims, env) {
        if (init.type === 'Literal' && init.rawType === 'STRING') return this.unidadesDoLiteral(init).length + 1;
        if (init.type !== 'StructInitializer') throw new Error(`[Linha ${init.line}] ⚠️ Inicializador inválido para array: use { ... }.`);
        const valores = init.values;
        if (valores.length === 1 && valores[0].value.type === 'Literal' && valores[0].value.rawType === 'STRING' && TypeSystem.ehChar(tipoElemento) && dims.length === 1) {
            return this.unidadesDoLiteral(valores[0].value).length + 1;
        }
        const porElemento = dims.slice(1).reduce((x, y) => x * y, 1);
        const temChaves = valores.some((v) => v.value.type === 'StructInitializer' || (v.value.type === 'Literal' && v.value.rawType === 'STRING' && dims.length > 1));
        let maior = 0, k = 0;
        for (const item of valores) {
            if (item.designator && typeof item.designator === 'object') k = this.avaliaConstanteDeInicializador(item.designator.indice, env);
            k++;
            maior = Math.max(maior, k);
        }
        if (dims.length > 1 && !temChaves && !TypeSystem.ehStruct(tipoElemento)) return Math.max(1, Math.ceil(maior / porElemento));
        return Math.max(1, maior);
    }

    avaliaConstanteDeInicializador(no) {
        if (no.type === 'Literal') return no.value;
        if (no.type === 'UnaryExpression' && no.operator === '-' && no.argument.type === 'Literal') return -no.argument.value;
        throw new Error(`[Linha ${no.line}] O índice de um inicializador precisa ser constante.`);
    }

    *visitStructDeclaration(no, env) {
        yield* this.passo(no);
        if (no.ehExtern) return null;
        const tipo = no.varType;
        const { endereco, novo } = this.declaraVariavel(no, no.varName, tipo, env);
        if (novo) {
            if (no.initExpression) yield* this.inicializa(endereco, tipo, no.initExpression, env);
            else if (this.regiaoDe(no, env) === 'GLOBAL') this.zera(endereco, tipo);
        }
        yield this.eventoMemoria();
        return null;
    }

    // Zera todos os escalares do objeto (globais e static começam zerados)
    zera(endereco, tipo) {
        this.memory.percorreEscalares(endereco, tipo, (e) => this.memory.poe(e, 0));
    }

    // ── Inicializadores ──────────────────────────────────────────────

    *inicializa(endereco, tipo, init, env) {
        if (TypeSystem.ehArray(tipo)) {
            const elem = TypeSystem.elementoDe(tipo);
            if (init.type === 'Literal' && init.rawType === 'STRING' && (TypeSystem.ehChar(elem) || (init.ehLargo && TypeSystem.ehInteiro(elem)))) {
                this.escreveStringEmArray(endereco, tipo, init);
                return;
            }
            if (init.type !== 'StructInitializer') throw new Error(`[Linha ${init.line}] ⚠️ INICIALIZADOR INVÁLIDO: um array se inicializa com { ... }${TypeSystem.ehChar(elem) ? ' ou com uma string' : ''}.`);
            this.zera(endereco, tipo);
            yield* this.inicializaAgregado(endereco, tipo, { itens: init.values, i: 0 }, env);
            return;
        }
        if (TypeSystem.ehStruct(tipo)) {
            this.zera(endereco, tipo);
            if (init.type === 'StructInitializer') {
                yield* this.inicializaAgregado(endereco, tipo, { itens: init.values, i: 0 }, env);
            } else {
                const origem = yield* this.visit(init, env);
                this.memory.copiaBytes(endereco, origem, TypeSystem.getSize(tipo));
            }
            return;
        }
        let expr = init;
        if (init.type === 'StructInitializer') expr = init.values.length > 0 ? init.values[0].value : null;
        const valor = expr ? yield* this.visit(expr, env) : 0;
        this.guardaEscalar(endereco, tipo, valor);
    }

    // Grava um escalar já convertido para o tipo
    guardaEscalar(endereco, tipo, valor) {
        const convertido = TypeSystem.cast(valor, tipo);
        this.memory.write(endereco, convertido);
        if (TypeSystem.ehPonteiro(tipo)) this.tipaBlocoHeap(convertido, tipo);
        return convertido;
    }

    // Bytes (ou códigos, se for literal largo) de um literal de string
    unidadesDoLiteral(no) {
        if (no.ehLargo) return no.codigos || [...no.value].map((c) => c.codePointAt(0));
        return no.bytes || codificaUtf8(no.value);
    }

    escreveStringEmArray(endereco, tipo, literal) {
        const n = TypeSystem.dimsDe(tipo).dims[0];
        const elemento = TypeSystem.elementoDe(tipo);
        const tamanho = TypeSystem.getSize(elemento);
        const unidades = typeof literal === 'string' ? codificaUtf8(literal) : this.unidadesDoLiteral(literal);
        for (let k = 0; k < n; k++) {
            const v = k < unidades.length ? unidades[k] : 0;
            this.memory.write(endereco + k * tamanho, TypeSystem.ehChar(elemento) ? comoChar(v) : TypeSystem.cast(v, elemento));
        }
    }

    // Preenche um array ou struct consumindo itens da fila (com chaves opcionais, como em C)
    *inicializaAgregado(endereco, tipo, fila, env) {
        if (TypeSystem.ehArray(tipo)) {
            const elem = TypeSystem.elementoDe(tipo);
            const n = TypeSystem.dimsDe(tipo).dims[0];
            const tamanho = TypeSystem.getSize(elem);
            let k = 0;
            while (fila.i < fila.itens.length) {
                const item = fila.itens[fila.i];
                if (item.designator && typeof item.designator === 'object') {
                    if (fila.subordinada && k > 0) break;
                    k = this.avaliaConstanteDeInicializador(item.designator.indice, env);
                } else if (item.designator) break;
                if (k >= n) break; // elementos a mais: o gcc só avisa e ignora
                yield* this.inicializaElemento(endereco + k * tamanho, elem, fila, env);
                k++;
            }
            return;
        }
        if (TypeSystem.ehStruct(tipo)) {
            const def = TypeSystem.pegaStructDef(TypeSystem.pegaStructName(tipo));
            let f = 0;
            while (fila.i < fila.itens.length) {
                const item = fila.itens[fila.i];
                if (item.designator && typeof item.designator === 'string') {
                    f = def.fields.findIndex((c) => c.name === item.designator);
                    if (f < 0) throw new Error(`⚠️ CAMPO NÃO ENCONTRADO: '${item.designator}' não existe em 'struct ${def.name}'.`);
                } else if (item.designator) break;
                if (f >= def.fields.length) break;
                const campo = def.fields[f];
                yield* this.inicializaElemento(endereco + campo.offset, campo.tipoCompleto, fila, env);
                f++;
                if (def.ehUnion) break;
            }
        }
    }

    *inicializaElemento(endereco, tipo, fila, env) {
        const item = fila.itens[fila.i];
        const valorNo = item.value;
        if (valorNo.type === 'StructInitializer') {
            fila.i++;
            if (TypeSystem.ehArray(tipo) || TypeSystem.ehStruct(tipo)) {
                yield* this.inicializaAgregado(endereco, tipo, { itens: valorNo.values, i: 0 }, env);
            } else if (valorNo.values.length > 0) {
                this.guardaEscalar(endereco, tipo, yield* this.visit(valorNo.values[0].value, env));
            }
            return;
        }
        if (TypeSystem.ehArray(tipo)) {
            if (valorNo.type === 'Literal' && valorNo.rawType === 'STRING' && TypeSystem.ehChar(TypeSystem.elementoDe(tipo))) {
                fila.i++;
                this.escreveStringEmArray(endereco, tipo, valorNo);
                return;
            }
            // Sem chaves: o subarray consome os próximos itens
            const subFila = { itens: fila.itens, i: fila.i, subordinada: true };
            yield* this.inicializaAgregado(endereco, tipo, subFila, env);
            fila.i = subFila.i;
            return;
        }
        if (TypeSystem.ehStruct(tipo)) {
            const tipoValor = this.tipoDe(valorNo, env);
            if (TypeSystem.ehStruct(tipoValor)) {
                fila.i++;
                const origem = yield* this.visit(valorNo, env);
                this.memory.copiaBytes(endereco, origem, TypeSystem.getSize(tipo));
                return;
            }
            const subFila = { itens: fila.itens, i: fila.i, subordinada: true };
            yield* this.inicializaAgregado(endereco, tipo, subFila, env);
            fila.i = subFila.i;
            return;
        }
        fila.i++;
        this.guardaEscalar(endereco, tipo, yield* this.visit(valorNo, env));
    }

    *visitInicializadorSolto(no) {
        throw new Error(`[Linha ${no.line}] ⚠️ Lista entre chaves { ... } só pode aparecer na declaração de uma variável.`);
    }

    // Quando um bloco do malloc vai para um ponteiro com tipo, a interface passa a mostrá-lo com esse tipo
    tipaBlocoHeap(endereco, tipoPonteiro) {
        if (typeof endereco !== 'number' || endereco < SEGMENTOS.HEAP[0] || endereco >= SEGMENTOS.HEAP[1]) return;
        const meta = this.memory.allocations.get(endereco);
        if (!meta || meta.region !== 'HEAP' || !meta.active || meta.tipado) return;
        const elem = TypeSystem.apontado(tipoPonteiro);
        if (!elem || TypeSystem.ehVoid(elem)) return;
        let tamanho;
        try { tamanho = TypeSystem.getSize(elem); } catch (e) { return; }
        const n = Math.floor(meta.tamanhoBloco / tamanho);
        if (!(n >= 1)) return;
        const limpo = TypeSystem.limpa(elem);
        const novo = { ...meta, tipado: true, type: limpo, byteSize: tamanho };
        if (TypeSystem.ehStruct(limpo) && n === 1) {
            const def = TypeSystem.pegaStructDef(TypeSystem.pegaStructName(limpo));
            Object.assign(novo, { isArray: false, isStruct: true, structName: def.name, fields: def.fields, totalSize: def.totalSize, tipoCompleto: limpo, dimensions: undefined, totalLength: undefined });
        } else {
            Object.assign(novo, { isArray: true, isStruct: false, dimensions: [n], totalLength: n, tipoCompleto: `${limpo}[${n}]` });
        }
        this.memory.poeMeta(endereco, novo);
    }

    // ═══════════════════════════════════════════════════════════════════
    // Tipos das expressões
    // ═══════════════════════════════════════════════════════════════════

    tipoDe(no, env) {
        let t = this.tiposCache.get(no);
        if (t === undefined) {
            t = this.calculaTipo(no, env);
            this.tiposCache.set(no, t);
        }
        return t;
    }

    calculaTipo(no, env) {
        switch (no.type) {
            case 'Literal':
                if (no.rawType === 'STRING') return no.ehLargo ? `int[${this.unidadesDoLiteral(no).length + 1}]` : `char[${this.unidadesDoLiteral(no).length + 1}]`;
                return no.tipo || (Number.isInteger(no.value) ? 'int' : 'double');
            case 'Identifier': {
                const s = env.resolveAddress(no.name);
                if (s && typeof s === 'object') {
                    if (s.type === 'FunctionDeclaration') return `${s.returnType} (${s.params.map((p) => p.type).join(', ')})`;
                    if (s.type === 'BuiltIn') return `${s.tipoRetorno || 'int'} (...)`;
                    return s.tipo || 'int';
                }
                const meta = this.memory.allocations.get(s);
                return meta ? (meta.tipoCompleto || meta.type) : 'int';
            }
            case 'CastExpression': return no.targetType;
            case 'CompoundLiteral': return no.castType;
            case 'AssignmentExpression': return this.tipoDe(no.left, env);
            case 'CommaExpression': return this.tipoDe(no.expressions[no.expressions.length - 1], env);
            case 'TernaryExpression': {
                const a = TypeSystem.decai(this.tipoDe(no.consequent, env));
                const b = TypeSystem.decai(this.tipoDe(no.alternate, env));
                if (TypeSystem.ehAritmetico(a) && TypeSystem.ehAritmetico(b)) return TypeSystem.tipoComum(a, b);
                return TypeSystem.ehPonteiro(a) ? a : b;
            }
            case 'IndexExpression': {
                let base = TypeSystem.decai(this.tipoDe(no.arrayObject, env));
                if (!TypeSystem.ehPonteiro(base)) base = TypeSystem.decai(this.tipoDe(no.indexExpressions[0], env));
                return TypeSystem.apontado(base) || 'int';
            }
            case 'MemberExpression': {
                let tObjeto = this.tipoDe(no.object, env);
                if (no.ehSeta) tObjeto = TypeSystem.apontado(TypeSystem.decai(tObjeto)) || tObjeto;
                const campo = TypeSystem.pegaCampo(TypeSystem.pegaStructName(tObjeto), no.field);
                return campo.tipoCompleto;
            }
            case 'CallExpression': {
                if (no.callee.type === 'Identifier') {
                    let f;
                    try { f = env.resolveAddress(no.callee.name); } catch (e) { return 'int'; }
                    if (f && f.type === 'FunctionDeclaration') return f.returnType;
                    if (f && f.type === 'BuiltIn') return f.tipoRetorno || 'int';
                }
                const tipoChamado = TypeSystem.decai(this.tipoDe(no.callee, env));
                const funcao = TypeSystem.ehPonteiro(tipoChamado) ? TypeSystem.apontado(tipoChamado) : null;
                return funcao && TypeSystem.ehFuncao(funcao) ? TypeSystem.tipoRetornoDeFuncao(funcao) : 'int';
            }
            case 'UnaryExpression':
                switch (no.operator) {
                    case '&': return this.tipoDe(no.argument, env) + ' *';
                    case '*': return TypeSystem.apontado(TypeSystem.decai(this.tipoDe(no.argument, env))) || 'int';
                    case 'sizeof': return 'unsigned long';
                    case '!': return 'int';
                    case '-': case '+': case '~': {
                        const t = this.tipoDe(no.argument, env);
                        return TypeSystem.ehAritmetico(t) ? TypeSystem.promove(t) : t;
                    }
                    default: return this.tipoDe(no.argument, env); // ++ e --
                }
            case 'BinaryExpression': {
                const op = no.operator;
                if (['==', '!=', '<', '>', '<=', '>=', '&&', '||'].includes(op)) return 'int';
                const a = TypeSystem.decai(this.tipoDe(no.left, env));
                const b = TypeSystem.decai(this.tipoDe(no.right, env));
                if (op === '+' || op === '-') {
                    const pa = TypeSystem.ehPonteiro(a), pb = TypeSystem.ehPonteiro(b);
                    if (pa && pb) return 'long';
                    if (pa) return a;
                    if (pb) return b;
                }
                if (op === '<<' || op === '>>') return TypeSystem.promove(a);
                if (!TypeSystem.ehAritmetico(a) || !TypeSystem.ehAritmetico(b)) return 'int';
                return TypeSystem.tipoComum(a, b);
            }
        }
        return 'int';
    }

    // Tamanho do tipo apontado (para aritmética de ponteiros)
    tamanhoApontado(tipo) {
        const alvo = TypeSystem.apontado(TypeSystem.decai(tipo));
        if (!alvo || TypeSystem.ehVoid(alvo)) return 1;
        return TypeSystem.getSize(alvo);
    }

    // Valor de um objeto: arrays e structs valem o próprio endereço
    leValor(endereco, tipo) {
        if (TypeSystem.ehArray(tipo) || TypeSystem.ehStruct(tipo)) return endereco;
        return this.memory.read(endereco);
    }

    // Igual a leValor, mas avisa quando a posição nunca recebeu valor
    *leValorAvisando(endereco, tipo, no, uso = 'lida') {
        if (TypeSystem.ehArray(tipo) || TypeSystem.ehStruct(tipo)) return endereco;
        return yield* this.leEscalar(endereco, no, uso);
    }

    // Lê um escalar. Se a posição nunca recebeu valor, em C ela teria lixo:
    // avisa uma vez por linha e devolve 0, para o lixo não se espalhar.
    *leEscalar(endereco, no, uso = 'lida') {
        const valor = this.memory.read(endereco);
        if (valor !== null && valor !== undefined) return valor;
        let nome = this.nomeDe(no);
        if (!nome && no && no.type === 'UnaryExpression' && no.operator === '*') nome = `*${this.nomeDe(no.argument) || 'ponteiro'}`;
        const quem = nome ? `'${nome}'` : 'Uma posição de memória';
        const linha = no ? no.line : this.lastLine;
        const genero = no && no.type === 'Identifier' ? 'a' : 'o';
        const acao = { lida: `foi lid${genero}`, incrementada: `foi alterad${genero} com ++ ou --`, composta: `foi usad${genero} em uma atribuição composta (como +=)` }[uso];
        let dica;
        if (this.memory.blocoHeapAtivoEm(endereco)) {
            dica = 'malloc não zera a memória, então em C o conteúdo é lixo (aqui vale 0). Use calloc ou preencha o bloco antes de ler.';
        } else if (no && no.type === 'Identifier') {
            const meta = this.memory.allocations.get(endereco);
            dica = `Em C o conteúdo é lixo (aqui vale 0); inicialize na declaração, por exemplo: ${TypeSystem.limpa(meta ? meta.type : 'int')} ${no.name} = 0;`;
        } else {
            dica = 'Em C o conteúdo é lixo (aqui vale 0); inicialize antes de usar. Para zerar um array inteiro na declaração, use = {0}.';
        }
        const chave = no && no.type === 'Identifier' ? `nao-inicializada:${no.name}:${endereco}` : `nao-inicializada:${linha}:${nome}`;
        yield* this.avisa(chave, `[Linha ${linha}] ${quem} ${acao} antes de receber um valor. ${dica}`);
        return 0;
    }

    // ═══════════════════════════════════════════════════════════════════
    // L-values (endereços)
    // ═══════════════════════════════════════════════════════════════════

    *endereco(no, env, permiteUmAlemDoFim = false) {
        switch (no.type) {
            case 'Identifier': {
                const s = env.resolveAddress(no.name);
                if (typeof s !== 'number') throw new Error(`[Linha ${no.line}] ⚠️ '${no.name}' não é uma variável.`);
                return s;
            }
            case 'IndexExpression': return yield* this.enderecoIndice(no, env, permiteUmAlemDoFim);
            case 'MemberExpression': return yield* this.enderecoMembro(no, env);
            case 'UnaryExpression':
                if (no.operator === '*') {
                    const p = yield* this.visit(no.argument, env);
                    if (!p) throw new Error(`[Linha ${no.line}] ⚠️ NULL POINTER DEREFERENCE: o ponteiro vale NULL.\n💡 Faça o ponteiro apontar para uma variável ou para um bloco do malloc antes de usar *.`);
                    return p;
                }
                break;
            case 'Literal':
                if (no.rawType === 'STRING') return this.visitLiteral(no);
                break;
            case 'CompoundLiteral': return yield* this.visitCompoundLiteral(no, env);
        }
        throw new Error(`[Linha ${no.line}] ⚠️ L-VALUE INVÁLIDO: essa expressão não é uma posição de memória (variável, elemento de array, campo ou *ponteiro).`);
    }

    nomeDe(no) {
        if (!no) return '';
        if (no.type === 'Identifier') return no.name;
        if (no.type === 'MemberExpression') return `${this.nomeDe(no.object)}${no.ehSeta ? '->' : '.'}${no.field}`;
        if (no.type === 'IndexExpression') return `${this.nomeDe(no.arrayObject)}[...]`;
        return '';
    }

    *enderecoIndice(no, env, permiteUmAlemDoFim = false) {
        let baseNo = no.arrayObject;
        let indiceNo = no.indexExpressions[0];
        let tipoBase = this.tipoDe(baseNo, env);
        if (!TypeSystem.ehArray(tipoBase) && !TypeSystem.ehPonteiro(tipoBase)) {
            const tipoIndice = this.tipoDe(indiceNo, env);
            if (TypeSystem.ehArray(tipoIndice) || TypeSystem.ehPonteiro(tipoIndice)) {
                [baseNo, indiceNo] = [indiceNo, baseNo];
                tipoBase = tipoIndice;
            } else {
                throw new Error(`[Linha ${no.line}] ⚠️ INDEXAÇÃO INVÁLIDA: '${this.nomeDe(no.arrayObject) || 'a expressão'}' não é array nem ponteiro.`);
            }
        }
        const base = yield* this.visit(baseNo, env);
        const indice = inteiroPequeno(yield* this.visit(indiceNo, env));
        const elemento = TypeSystem.apontado(TypeSystem.decai(tipoBase));
        if (TypeSystem.ehArray(tipoBase)) {
            const n = TypeSystem.dimsDe(tipoBase).dims[0];
            if (indice < 0 || indice > n || (indice === n && !permiteUmAlemDoFim)) {
                const nome = this.nomeDe(baseNo);
                throw new Error(`[Linha ${no.line}] ⚠️ ARRAY OUT OF BOUNDS: índice [${indice}]${nome ? ` em '${nome}'` : ''}.\nLimites: 0 a ${n - 1}`);
            }
        } else if (!base) {
            throw new Error(`[Linha ${no.line}] ⚠️ NULL POINTER DEREFERENCE: indexação de um ponteiro que vale NULL.`);
        }
        if (TypeSystem.ehVoid(elemento)) throw new Error(`[Linha ${no.line}] ⚠️ Não dá para indexar um ponteiro void *: converta para o tipo certo antes.`);
        return base + indice * TypeSystem.getSize(elemento);
    }

    *enderecoMembro(no, env) {
        const tipoObjeto = this.tipoDe(no.object, env);
        let base, tipoStruct;
        if (no.ehSeta) {
            const tipoPonteiro = TypeSystem.decai(tipoObjeto);
            if (!TypeSystem.ehPonteiro(tipoPonteiro)) {
                throw new Error(`[Linha ${no.line}] ⚠️ '${this.nomeDe(no.object)}' não é ponteiro: use '.' em vez de '->'.`);
            }
            tipoStruct = TypeSystem.apontado(tipoPonteiro);
            base = yield* this.visit(no.object, env);
            if (!base) {
                throw new Error(`[Linha ${no.line}] ⚠️ NULL POINTER DEREFERENCE: Tentativa de acessar campo '${no.field}' via ponteiro nulo.\n💡 Inicialize o ponteiro com malloc() antes de usar ->.`);
            }
        } else {
            if (TypeSystem.ehPonteiro(tipoObjeto)) {
                throw new Error(`[Linha ${no.line}] ⚠️ '${this.nomeDe(no.object)}' é ponteiro: use '->' em vez de '.'.`);
            }
            tipoStruct = tipoObjeto;
            base = yield* this.visit(no.object, env);
        }
        if (!TypeSystem.ehStruct(tipoStruct)) {
            throw new Error(`[Linha ${no.line}] ⚠️ '${this.nomeDe(no.object) || 'a expressão'}' não é struct, então não tem o campo '${no.field}'.`);
        }
        const campo = TypeSystem.pegaCampo(TypeSystem.pegaStructName(tipoStruct), no.field);
        return base + campo.offset;
    }

    // Compatibilidade com o nome antigo
    *pegaEnderecoLvalue(no, env) { return yield* this.endereco(no, env); }
    *resolveMemberAddress(no, env) { return yield* this.enderecoMembro(no, env); }

    verificaConst(no, tipo) {
        if (TypeSystem.isConst(tipo)) {
            const nome = this.nomeDe(no);
            throw new Error(`[Linha ${no.line}] ⚠️ ERRO DE CONSTANTE: ${nome ? `'${nome}'` : 'o destino'} é const e não pode ser alterado.`);
        }
    }

    // ═══════════════════════════════════════════════════════════════════
    // Expressões
    // ═══════════════════════════════════════════════════════════════════

    visitLiteral(no) {
        if (no.rawType !== 'STRING') {
            if (no.tipo && TypeSystem.ehUnsigned(no.tipo)) return TypeSystem.cast(no.value, no.tipo);
            return no.value;
        }
        let endereco = this.literaisInternados.get(no);
        if (endereco === undefined || !this.memory.ram.has(endereco)) {
            endereco = no.ehLargo ? this.memory.allocateWideLiteral(no.value, this.unidadesDoLiteral(no)) : this.memory.allocateStringLiteral(no.value, no.bytes);
            this.literaisInternados.set(no, endereco);
        }
        return endereco;
    }

    *visitLiteralGerador(no) { return this.visitLiteral(no); }

    *visitIdentifier(no, env) {
        const s = env.resolveAddress(no.name);
        if (typeof s === 'object') {
            if (s.type === 'Constante') return s.valor;
            return this.enderecoDeFuncao(s); // nome de função vira ponteiro para ela
        }
        const tipo = this.tipoDe(no, env);
        if (TypeSystem.ehArray(tipo) || TypeSystem.ehStruct(tipo)) return s;
        return yield* this.leEscalar(s, no);
    }

    *visitIndex(no, env) {
        const endereco = yield* this.enderecoIndice(no, env);
        return yield* this.leValorAvisando(endereco, this.tipoDe(no, env), no);
    }

    *visitMemberExpression(no, env) {
        const endereco = yield* this.enderecoMembro(no, env);
        return yield* this.leValorAvisando(endereco, this.tipoDe(no, env), no);
    }

    *visitCompoundLiteral(no, env) {
        const endereco = this.memory.alocaVariavel('(literal composto)', no.castType, 'STACK');
        yield* this.inicializa(endereco, no.castType, no.initializer, env);
        return this.leValor(endereco, no.castType);
    }

    *visitCast(no, env) {
        const valor = yield* this.visit(no.argument, env);
        const tipo = no.targetType;
        if (TypeSystem.ehVoid(tipo)) return null;
        if (TypeSystem.ehStruct(tipo)) return valor;
        return TypeSystem.cast(valor, tipo);
    }

    *visitComma(no, env) {
        let valor = null;
        for (const e of no.expressions) valor = yield* this.visit(e, env);
        return valor;
    }

    *visitTernary(no, env) {
        const cond = yield* this.visit(no.condition, env);
        const escolhido = this.ehVerdadeiro(cond) ? no.consequent : no.alternate;
        const valor = yield* this.visit(escolhido, env);
        const tipo = this.tipoDe(no, env);
        return TypeSystem.ehAritmetico(tipo) ? TypeSystem.cast(valor, tipo) : valor;
    }

    *visitBinary(no, env) {
        const op = no.operator;
        if (op === '&&') {
            if (!this.ehVerdadeiro(yield* this.visit(no.left, env))) return 0;
            return this.ehVerdadeiro(yield* this.visit(no.right, env)) ? 1 : 0;
        }
        if (op === '||') {
            if (this.ehVerdadeiro(yield* this.visit(no.left, env))) return 1;
            return this.ehVerdadeiro(yield* this.visit(no.right, env)) ? 1 : 0;
        }
        const l = yield* this.visit(no.left, env);
        const r = yield* this.visit(no.right, env);
        const tipoEsquerda = this.tipoDe(no.left, env), tipoDireita = this.tipoDe(no.right, env);
        // O gcc troca x * -1 e x / -1 por -x quando um lado é a constante -1 e a conta é real:
        // só o bit de sinal muda, inclusive o do NaN (o resultado difere só nesse caso)
        if (op === '*' || op === '/') {
            const menosUm = (n) => n.type === 'Literal' && n.rawType === 'NUMBER' && Number(n.value) === -1;
            const outro = menosUm(no.right) ? l : (op === '*' && menosUm(no.left) ? r : undefined);
            if (outro !== undefined) {
                const tipo = TypeSystem.tipoComum(TypeSystem.decai(tipoEsquerda), TypeSystem.decai(tipoDireita));
                if (TypeSystem.ehFloat(tipo)) return negaReal(TypeSystem.cast(outro, tipo));
            }
        }
        return this.aplicaOperador(op, l, r, tipoEsquerda, tipoDireita, no.line);
    }

    // Operação binária com as regras de tipo do C
    aplicaOperador(op, l, r, tipoEsquerda, tipoDireita, linha) {
        const ta = TypeSystem.decai(tipoEsquerda), tb = TypeSystem.decai(tipoDireita);
        const pa = TypeSystem.ehPonteiro(ta), pb = TypeSystem.ehPonteiro(tb);
        if (l === null || l === undefined) l = 0;
        if (r === null || r === undefined) r = 0;

        // Aritmética de ponteiros: p + n anda n elementos
        if ((op === '+' || op === '-') && (pa || pb)) {
            if (pa && pb) {
                if (op === '+') throw new Error(`[Linha ${linha}] ⚠️ Não dá para somar dois ponteiros.`);
                return Math.trunc((l - r) / this.tamanhoApontado(ta));
            }
            if (pa) {
                const deslocamento = inteiroPequeno(r) * this.tamanhoApontado(ta);
                return op === '+' ? l + deslocamento : l - deslocamento;
            }
            if (op === '-') throw new Error(`[Linha ${linha}] ⚠️ Não dá para subtrair um ponteiro de um número.`);
            return r + inteiroPequeno(l) * this.tamanhoApontado(tb);
        }

        const comparacao = ['==', '!=', '<', '>', '<=', '>='].includes(op);
        let tipo = (pa || pb) ? 'unsigned long' : TypeSystem.tipoComum(ta, tb);
        if (!pa && !pb && (!TypeSystem.ehAritmetico(ta) || !TypeSystem.ehAritmetico(tb))) tipo = 'int';
        if (comparacao) {
            let x = l, y = r;
            // Os dois lados vão para o tipo comum: sem sinal dá a volta (-1 < 0u é falso)
            // e, em float ou double, um inteiro grande vira o real mais próximo
            if (!pa && !pb && (TypeSystem.ehUnsigned(tipo) || TypeSystem.ehFloat(tipo))) { x = TypeSystem.cast(l, tipo); y = TypeSystem.cast(r, tipo); }
            if (ehNaN(x) || ehNaN(y)) return op === '!=' ? 1 : 0; // NaN não é igual nem menor que nada
            // == e < comparam Number com BigInt pelo valor (=== diria que 5 e 5n são diferentes)
            switch (op) {
                case '==': return x == y ? 1 : 0;
                case '!=': return x != y ? 1 : 0;
                case '<': return x < y ? 1 : 0;
                case '>': return x > y ? 1 : 0;
                case '<=': return x <= y ? 1 : 0;
                case '>=': return x >= y ? 1 : 0;
            }
        }

        if (TypeSystem.ehFloat(tipo)) {
            if (!['+', '-', '*', '/'].includes(op)) {
                throw new Error(`[Linha ${linha}] ⚠️ O operador '${op}' só aceita inteiros, e aqui há um float/double.${op === '%' ? '\n💡 Para resto com números reais, use fmod() de <math.h>.' : ''}`);
            }
            const x = TypeSystem.cast(l, tipo), y = TypeSystem.cast(r, tipo);
            // NaN: o x86 devolve o primeiro operando que for NaN, com o sinal dele
            if (ehNaN(x)) return x;
            if (ehNaN(y)) return y;
            let v;
            switch (op) {
                case '+': v = x + y; break;
                case '-': v = x - y; break;
                case '*': v = x * y; break;
                case '/': v = x / y; break;
            }
            return tipo === 'float' ? Math.fround(v) : v;
        }

        // Inteiros, com a largura do tipo
        if (op === '<<' || op === '>>') {
            const tl = TypeSystem.promove(ta);
            const x = TypeSystem.cast(l, tl);
            const s = typeof r === 'bigint' ? Number(BigInt.asUintN(8, r)) : Math.trunc(r);
            if (TypeSystem.getSize(tl) === 8) {
                const b = comoBigInt(x), n = BigInt(s & 63);
                return TypeSystem.cast(op === '<<' ? b << n : b >> n, tl);
            }
            if (op === '<<') return TypeSystem.cast(x << (s & 31), tl);
            return TypeSystem.ehUnsigned(tl) ? (x >>> (s & 31)) : (x >> (s & 31));
        }

        const x = TypeSystem.cast(l, tipo), y = TypeSystem.cast(r, tipo);
        if (TypeSystem.getSize(tipo) === 8) return this.operaInteiroLargo(op, x, y, tipo, linha);
        switch (op) {
            case '+': return TypeSystem.cast(x + y, tipo);
            case '-': return TypeSystem.cast(x - y, tipo);
            case '*': return TypeSystem.cast(Math.imul(x, y), tipo);
            case '/':
                if (y === 0) throw new Error(`[Linha ${linha}] ⚠️ DIVISÃO POR ZERO.`);
                return TypeSystem.cast(Math.trunc(x / y), tipo);
            case '%':
                if (y === 0) throw new Error(`[Linha ${linha}] ⚠️ DIVISÃO POR ZERO: resto (%) por zero.`);
                return TypeSystem.cast(x % y, tipo);
            case '&': return TypeSystem.cast(x & y, tipo);
            case '|': return TypeSystem.cast(x | y, tipo);
            case '^': return TypeSystem.cast(x ^ y, tipo);
        }
        throw new Error(`[Linha ${linha}] Operador '${op}' não suportado.`);
    }

    // Contas em long e long long (8 bytes): exatas, com a volta de 64 bits do x86.
    // Com Number enquanto o resultado cabe exato; senão, com BigInt.
    operaInteiroLargo(op, x, y, tipo, linha) {
        if ((op === '/' || op === '%') && y === 0) {
            throw new Error(op === '/' ? `[Linha ${linha}] ⚠️ DIVISÃO POR ZERO.` : `[Linha ${linha}] ⚠️ DIVISÃO POR ZERO: resto (%) por zero.`);
        }
        if (typeof x === 'number' && typeof y === 'number') {
            let v;
            switch (op) {
                case '+': v = x + y; break;
                case '-': v = x - y; break;
                case '*': v = x * y; break; // se o produto passar de 2^53, o arredondado também passa
                case '/': v = Math.trunc(x / y) + 0; break;
                case '%': v = (x % y) + 0; break;
                case '&': case '|': case '^':
                    if (x >= -0x80000000 && x <= 0x7FFFFFFF && y >= -0x80000000 && y <= 0x7FFFFFFF) {
                        v = op === '&' ? x & y : (op === '|' ? x | y : x ^ y);
                    }
                    break;
            }
            if (v !== undefined && Number.isSafeInteger(v)) return TypeSystem.cast(v, tipo);
        }
        const a = comoBigInt(x), b = comoBigInt(y);
        let v;
        switch (op) {
            case '+': v = a + b; break;
            case '-': v = a - b; break;
            case '*': v = a * b; break;
            case '/': v = a / b; break; // BigInt trunca para zero, como o C
            case '%': v = a % b; break; // o resto tem o sinal do dividendo, como no C
            case '&': v = a & b; break;
            case '|': v = a | b; break;
            case '^': v = a ^ b; break;
            default: throw new Error(`[Linha ${linha}] Operador '${op}' não suportado.`);
        }
        return TypeSystem.cast(v, tipo);
    }

    *visitUnary(no, env) {
        const op = no.operator;
        if (op === 'sizeof') {
            if (no.argument.type === 'TypeName') return TypeSystem.getSize(no.argument.value);
            return TypeSystem.getSize(this.tipoDe(no.argument, env));
        }
        if (op === '&') {
            if (no.argument.type === 'Identifier') {
                const s = env.resolveAddress(no.argument.name);
                if (s && typeof s === 'object' && (s.type === 'FunctionDeclaration' || s.type === 'BuiltIn')) return this.enderecoDeFuncao(s);
            }
            const permite = no.argument.type === 'IndexExpression';
            return yield* this.endereco(no.argument, env, permite);
        }
        if (op === '*') {
            const tipoPonteiro = TypeSystem.decai(this.tipoDe(no.argument, env));
            if (!TypeSystem.ehPonteiro(tipoPonteiro)) {
                throw new Error(`[Linha ${no.line}] ⚠️ O operador * precisa de um ponteiro, e '${this.nomeDe(no.argument) || 'a expressão'}' é ${TypeSystem.limpa(tipoPonteiro)}.`);
            }
            const endereco = yield* this.visit(no.argument, env);
            if (!endereco) throw new Error(`[Linha ${no.line}] ⚠️ NULL POINTER DEREFERENCE: o ponteiro vale NULL.\n💡 Faça o ponteiro apontar para uma variável ou para um bloco do malloc antes de usar *.`);
            const alvo = TypeSystem.apontado(tipoPonteiro);
            if (TypeSystem.ehFuncao(alvo)) return endereco; // *ponteiroParaFuncao ainda é a função
            if (TypeSystem.ehVoid(alvo)) throw new Error(`[Linha ${no.line}] ⚠️ Não dá para usar * num void *: converta para o tipo certo antes.`);
            return yield* this.leValorAvisando(endereco, alvo, no);
        }
        if (op === '!') return this.ehVerdadeiro(yield* this.visit(no.argument, env)) ? 0 : 1;
        if (op === '-' || op === '+' || op === '~') {
            const v = yield* this.visit(no.argument, env);
            const tipo = TypeSystem.promove(this.tipoDe(no.argument, env));
            if (TypeSystem.ehFloat(tipo)) {
                if (op === '~') throw new Error(`[Linha ${no.line}] ⚠️ O operador ~ só aceita inteiros.`);
                const x = TypeSystem.cast(v, tipo);
                return op === '-' ? negaReal(x) : x;
            }
            if (!TypeSystem.ehAritmetico(tipo)) return op === '+' ? v : TypeSystem.cast(op === '-' ? -(v || 0) : ~(v || 0), 'int');
            const x = TypeSystem.cast(v || 0, tipo);
            if (op === '+') return x;
            if (op === '-') return TypeSystem.cast(-x, tipo); // -x funciona em Number e em BigInt
            if (TypeSystem.getSize(tipo) === 8) return TypeSystem.cast(~comoBigInt(x), tipo);
            return TypeSystem.cast(~x, tipo);
        }
        if (op === '++' || op === '--') {
            const tipo = this.tipoDe(no.argument, env);
            const endereco = yield* this.endereco(no.argument, env);
            this.verificaConst(no.argument, tipo);
            const antigo = yield* this.leEscalar(endereco, no.argument, 'incrementada');
            const passo = op === '++' ? 1 : -1;
            let novo;
            if (TypeSystem.ehPonteiro(tipo)) novo = antigo + passo * this.tamanhoApontado(tipo);
            else if (TypeSystem.ehFloat(tipo)) novo = ehNaN(antigo) ? antigo : TypeSystem.cast(antigo + passo, tipo);
            else if (typeof antigo === 'number' && Number.isSafeInteger(antigo + passo)) novo = TypeSystem.cast(antigo + passo, tipo);
            else novo = TypeSystem.cast(comoBigInt(antigo) + BigInt(passo), tipo);
            this.memory.write(endereco, novo);
            yield this.eventoMemoria();
            return no.ehPrefixo ? novo : antigo;
        }
        throw new Error(`[Linha ${no.line}] Operador unário '${op}' não suportado.`);
    }

    *visitAssignment(no, env) {
        yield* this.passo(no);
        const tipo = this.tipoDe(no.left, env);

        if (TypeSystem.ehArray(tipo)) {
            throw new Error(`[Linha ${no.line}] ⚠️ ATRIBUIÇÃO A ARRAY: não dá para atribuir um array inteiro com '='.\n💡 Para strings use strcpy(); para outros arrays, copie elemento a elemento.`);
        }

        // Struct: copia todos os bytes
        if (TypeSystem.ehStruct(tipo)) {
            if (no.operator !== '=') throw new Error(`[Linha ${no.line}] ⚠️ O operador '${no.operator}' não vale para structs.`);
            const origem = yield* this.visit(no.right, env);
            const destino = yield* this.endereco(no.left, env);
            this.verificaConst(no.left, tipo);
            this.memory.copiaBytes(destino, origem, TypeSystem.getSize(tipo));
            yield this.eventoMemoria();
            return destino;
        }

        const direito = yield* this.visit(no.right, env);
        const endereco = yield* this.endereco(no.left, env);
        this.verificaConst(no.left, tipo);

        let valor = direito;
        if (no.operator !== '=') {
            const atual = yield* this.leEscalar(endereco, no.left, 'composta');
            valor = this.aplicaOperador(no.operator.slice(0, -1), atual, direito, tipo, this.tipoDe(no.right, env), no.line);
        }
        const convertido = this.guardaEscalar(endereco, tipo, valor);
        yield this.eventoMemoria();
        return convertido;
    }

    // Endereço de uma função (ponteiros para função valem esse número)
    enderecoDeFuncao(funcao) {
        let endereco = this.enderecosDeFuncao.get(funcao);
        if (endereco === undefined) {
            endereco = SEGMENTOS.TEXTO[0] + this.enderecosDeFuncao.size * 16;
            this.enderecosDeFuncao.set(funcao, endereco);
            this.funcoesPorEndereco.set(endereco, funcao);
        }
        return endereco;
    }

    // Descobre a função chamada: pelo nome ou pelo valor de um ponteiro para função
    *resolveChamada(no, env) {
        if (no.callee.type === 'Identifier') {
            const nome = no.callee.name;
            let simbolo;
            try { simbolo = env.resolveAddress(nome); } catch (e) {
                const sugestao = (e.message.match(/💡.*$/s) || [''])[0];
                throw new Error(`[Linha ${no.line}] ⚠️ FUNÇÃO NÃO DECLARADA: '${nome}'.${sugestao ? '\n' + sugestao : ''}`);
            }
            if (simbolo && typeof simbolo === 'object' && (simbolo.type === 'BuiltIn' || simbolo.type === 'FunctionDeclaration')) return simbolo;
            if (typeof simbolo !== 'number') throw new Error(`[Linha ${no.line}] ⚠️ '${nome}' não é função.`);
        }
        const tipo = TypeSystem.decai(this.tipoDe(no.callee, env));
        if (!TypeSystem.ehPonteiro(tipo) || !TypeSystem.ehFuncao(TypeSystem.apontado(tipo))) {
            throw new Error(`[Linha ${no.line}] ⚠️ '${this.nomeDe(no.callee) || 'a expressão'}' não é função nem ponteiro para função.`);
        }
        const endereco = yield* this.visit(no.callee, env);
        const funcao = this.funcoesPorEndereco.get(endereco);
        if (!funcao) {
            throw new Error(`[Linha ${no.line}] ⚠️ CHAMADA POR PONTEIRO INVÁLIDO: o ponteiro para função vale ${endereco === 0 ? 'NULL' : endereco}.\n💡 Faça o ponteiro receber o nome de uma função antes de chamá-lo.`);
        }
        return funcao;
    }

    *visitCall(no, env) {
        yield* this.passo(no);
        const func = yield* this.resolveChamada(no, env);
        const args = [];
        for (const a of no.arguments) args.push(yield* this.visit(a, env));
        if (func.type === 'BuiltIn') {
            // Só printf e abs recebem inteiros de 64 bits exatos; as outras funções querem Number
            if (!NATIVAS_COM_64_BITS.has(func.name)) for (let k = 0; k < args.length; k++) if (typeof args[k] === 'bigint') args[k] = Number(args[k]);
            return yield* func.execute(args, this, no, env);
        }
        return yield* this.chamaFuncao(func, args, no);
    }

    // Executa uma função do programa com os argumentos já avaliados
    *chamaFuncao(func, args, no) {
        const nome = func.name;
        if (!func.body) throw new Error(`[Linha ${no.line}] ⚠️ FUNÇÃO SEM CORPO: '${nome}' foi declarada (protótipo), mas não foi definida.`);
        const params = func.params;
        if (!params.semPrototipo && !params.variadico && args.length !== params.length) {
            throw new Error(`[Linha ${no.line}] ⚠️ NÚMERO DE ARGUMENTOS: '${nome}' espera ${params.length} e recebeu ${args.length}.`);
        }
        if (this.callStack.length >= this.maxCallStackDepth) {
            const trace = this.callStack.slice(-5).map((f) => `  → ${f.name}()`).join('\n');
            throw new Error(`[Linha ${no.line}] ⚠️ STACK OVERFLOW (${this.callStack.length} chamadas).\n${trace}`);
        }

        this.callStack.push({ name: nome, line: no.line, funcao: func });
        const escopo = new Environment(this.memory, this.globalScope);
        for (let k = 0; k < params.length; k++) {
            const p = params[k];
            if (!p.name) continue;
            const endereco = escopo.declara(p.name, p.type, 'STACK', no.line);
            const valor = args[k] !== undefined ? args[k] : null;
            if (TypeSystem.ehStruct(p.type)) { if (typeof valor === 'number') this.memory.copiaBytes(endereco, valor, TypeSystem.getSize(p.type)); }
            else this.guardaEscalar(endereco, p.type, valor);
        }

        const r = yield* this.visitBlock(func.body, escopo);
        const tipoRetorno = func.returnType;
        const valor = (r && r.type === 'RETURN') ? r.value : undefined;

        if (valor === undefined && !TypeSystem.ehVoid(tipoRetorno)) {
            yield* this.avisa(`sem-return:${nome}`, `A função '${nome}' terminou sem return, mas devolve ${TypeSystem.limpa(tipoRetorno)}: em C o valor usado por quem chamou é lixo (aqui vale 0).`);
        }

        // Struct devolvida por valor: copia para o escopo de quem chamou antes de destruir o frame
        if (TypeSystem.ehStruct(tipoRetorno) && typeof valor === 'number') {
            const tamanho = TypeSystem.getSize(tipoRetorno);
            const copia = [];
            for (let k = 0; k < tamanho; k++) if (this.memory.ram.has(valor + k)) copia.push([k, this.memory.ram.get(valor + k)]);
            escopo.destroy();
            this.callStack.pop();
            const temporario = this.memory.alocaVariavel(`(retorno de ${nome})`, tipoRetorno, 'STACK');
            for (const [k, v] of copia) if (this.memory.ram.has(temporario + k)) this.memory.poe(temporario + k, v);
            return temporario;
        }

        escopo.destroy();
        this.callStack.pop();
        if (TypeSystem.ehVoid(tipoRetorno)) return null;
        if (valor === undefined) return 0;
        return TypeSystem.cast(valor, tipoRetorno);
    }

    // ── Comandos ─────────────────────────────────────────────────────

    *visitReturn(no, env) {
        yield* this.passo(no);
        const valor = no.argument ? yield* this.visit(no.argument, env) : undefined;
        return { type: 'RETURN', value: valor };
    }

    *visitBreak(no) { yield* this.passo(no); return { type: 'BREAK' }; }
    *visitContinue(no) { yield* this.passo(no); return { type: 'CONTINUE' }; }

    *visitIf(no, env) {
        yield* this.passo(no);
        const cond = yield* this.visit(no.condition, env);
        const ramo = this.ehVerdadeiro(cond) ? no.consequent : no.alternate;
        if (!ramo) return null;
        const escopo = new Environment(this.memory, env);
        const r = yield* this.visitBlock(ramo, escopo);
        escopo.destroy();
        return r || null;
    }

    *visitWhile(no, env) {
        while (true) {
            yield* this.passo(no);
            if (!this.ehVerdadeiro(yield* this.visit(no.condition, env))) break;
            const escopo = new Environment(this.memory, env);
            const r = yield* this.visitBlock(no.body, escopo);
            escopo.destroy();
            if (r && r.type === 'RETURN') return r;
            if (r && r.type === 'BREAK') break;
        }
        return null;
    }

    *visitDoWhile(no, env) {
        while (true) {
            const escopo = new Environment(this.memory, env);
            const r = yield* this.visitBlock(no.body, escopo);
            escopo.destroy();
            if (r && r.type === 'RETURN') return r;
            if (r && r.type === 'BREAK') break;
            yield* this.passo(no);
            if (!this.ehVerdadeiro(yield* this.visit(no.condition, env))) break;
        }
        return null;
    }

    *visitFor(no, env) {
        const escopoFor = new Environment(this.memory, env);
        if (no.init) yield* this.visit(no.init, escopoFor);
        while (true) {
            yield* this.passo(no);
            if (no.condition && !this.ehVerdadeiro(yield* this.visit(no.condition, escopoFor))) break;
            const escopo = new Environment(this.memory, escopoFor);
            const r = yield* this.visitBlock(no.body, escopo);
            escopo.destroy();
            if (r && r.type === 'RETURN') { escopoFor.destroy(); return r; }
            if (r && r.type === 'BREAK') break;
            if (no.increment) yield* this.visit(no.increment, escopoFor);
        }
        escopoFor.destroy();
        return null;
    }

    *visitSwitch(no, env) {
        yield* this.passo(no);
        const tipoDoSwitch = TypeSystem.promove(this.tipoDe(no.discriminant, env));
        const valor = TypeSystem.cast(yield* this.visit(no.discriminant, env), tipoDoSwitch);
        let inicio = -1;
        for (let k = 0; k < no.cases.length && inicio < 0; k++) {
            const caso = no.cases[k];
            // O rótulo vai para o tipo da expressão do switch (case -1 casa com ULONG_MAX num unsigned long)
            if (caso.test !== null && TypeSystem.cast(yield* this.visit(caso.test, env), tipoDoSwitch) === valor) inicio = k;
        }
        if (inicio < 0) inicio = no.cases.findIndex((caso) => caso.test === null);
        if (inicio < 0) return null;
        const escopo = new Environment(this.memory, env);
        for (let k = inicio; k < no.cases.length; k++) {
            const r = yield* this.visitBlock(no.cases[k].consequent, escopo);
            if (r && r.type === 'BREAK') break;
            if (r && (r.type === 'RETURN' || r.type === 'CONTINUE')) { escopo.destroy(); return r; }
        }
        escopo.destroy();
        return null;
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { IFSCeeInterpreter, TypeSystem, MemoryManager, VisaoMemoria, codificaUtf8, decodificaUtf8 };
}
