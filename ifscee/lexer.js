/**
 * Token types recognized by the IFSCee lexer
 */
const TokenType = {
    KEYWORD: 'KEYWORD',
    IDENTIFIER: 'IDENTIFIER',
    NUMBER: 'NUMBER',
    OPERATOR: 'OPERATOR',
    PUNCTUATION: 'PUNCT',
    STRING: 'STRING',
    CHAR: 'CHAR',
    EOF: 'EOF'
};

/**
 * As 37 palavras reservadas do C99 (ISO/IEC 9899:1999)
 */
const C_KEYWORDS = new Set([
    // Classes de armazenamento
    'auto', 'register', 'static', 'extern', 'typedef',
    // Tipos
    'void', 'char', 'short', 'int', 'long', 'float', 'double', 'signed', 'unsigned',
    '_Bool', '_Complex', '_Imaginary',
    // Qualificadores
    'const', 'restrict', 'volatile',
    // Struct/union/enum
    'struct', 'union', 'enum',
    // Controle de fluxo
    'if', 'else', 'switch', 'case', 'default',
    'while', 'do', 'for',
    'goto', 'continue', 'break', 'return',
    // Outros
    'sizeof', 'inline'
]);

// Valor exato de uma constante inteira: Number até 2^53 − 1 e BigInt acima disso
// (0xFFFFFFFFFFFFFFFF e 9223372036854775807 não cabem exatos num Number)
function inteiroExato(digitos, base) {
    const v = parseInt(digitos, base);
    if (v <= Number.MAX_SAFE_INTEGER) return v;
    const prefixo = { 2: '0b', 8: '0o', 10: '', 16: '0x' }[base];
    return BigInt(prefixo + digitos.replace(/^0+(?=\d)/, ''));
}

const codificadorDoLexico = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
const bytesUtf8 = (texto) => (codificadorDoLexico ? Array.from(codificadorDoLexico.encode(texto)) : [...texto].map((c) => c.charCodeAt(0) & 0xFF));

/**
 * IFSCee Lexer — divide o código (já pré-processado) em tokens.
 *
 * Reconhece:
 * - as 37 palavras reservadas do C99 e identificadores ASCII ([A-Za-z_][A-Za-z0-9_]*);
 * - inteiros decimais, octais (0777), hexadecimais (0xFF) e binários (0b1010, extensão do gcc),
 *   com sufixos u, l, ll; ponto flutuante decimal (3.14, 1e10, .5) e hexadecimal (0x1.8p1), com sufixos f e l;
 * - caracteres ('a', '\n', '\x41', '\101', L'a') e strings ("abc", L"abc"), com as sequências de
 *   escape da norma. Strings guardam também os bytes (UTF-8 do código-fonte, bytes crus dos escapes);
 * - operadores e pontuação do C99.
 *
 * Não reconhece nomes universais (ç) nem dígrafos (<: :>). Avisos, como escape desconhecido,
 * ficam em this.avisos: [{ linha, mensagem }].
 */
class IFSCeeLexer {
    /**
     * @param {string} sourceCode - Código C já pré-processado
     */
    constructor(sourceCode) {
        this.sourceCode = sourceCode;
        this.position = 0;
        this.currentLine = 1;
        this.currentColumn = 1;
        this.tokens = [];
        this.avisos = [];
    }

    avisa(mensagem, linha = this.currentLine) { this.avisos.push({ linha, mensagem }); }

    erro(mensagem, linha = this.currentLine, coluna = this.currentColumn) {
        return new Error(`[Linha ${linha}:${coluna}] ${mensagem}`);
    }

    avanca(n = 1) {
        for (let i = 0; i < n; i++) {
            if (this.sourceCode[this.position] === '\n') { this.currentLine++; this.currentColumn = 1; }
            else this.currentColumn++;
            this.position++;
        }
    }

    /**
     * Gera a lista de tokens
     * @returns {Array<Object>} tokens com type, value, line e column
     */
    tokenize() {
        const fonte = this.sourceCode;
        while (this.position < fonte.length) {
            const char = fonte[this.position];
            const proximo = fonte[this.position + 1];

            if (char === '\n' || /\s/.test(char)) { this.avanca(); continue; }

            // Comentários (o pré-processador já tira, mas o léxico também aceita código cru)
            if (char === '/' && proximo === '/') { this.skipLineComment(); continue; }
            if (char === '/' && proximo === '*') { this.skipBlockComment(); continue; }

            if (/[0-9]/.test(char) || (char === '.' && /[0-9]/.test(proximo || ''))) {
                this.tokens.push(this.readNumber());
                continue;
            }

            // Literais largos L"..." e L'...' vêm antes dos identificadores
            if (char === 'L' && (proximo === '"' || proximo === "'")) {
                this.avanca();
                this.tokens.push(proximo === '"' ? this.readString(true) : this.readChar(true));
                continue;
            }

            if (/[a-zA-Z_]/.test(char)) { this.tokens.push(this.readIdentifierOrKeyword()); continue; }
            if (char === '"') { this.tokens.push(this.readString()); continue; }
            if (char === "'") { this.tokens.push(this.readChar()); continue; }

            if (char === '.') {
                const linha = this.currentLine, coluna = this.currentColumn;
                if (proximo === '.' && fonte[this.position + 2] === '.') {
                    this.avanca(3);
                    this.tokens.push({ type: TokenType.OPERATOR, value: '...', line: linha, column: coluna });
                } else {
                    this.avanca();
                    this.tokens.push({ type: TokenType.OPERATOR, value: '.', line: linha, column: coluna });
                }
                continue;
            }

            if (/[+\-*/%=<>!&|^~?:]/.test(char)) { this.tokens.push(this.readOperator()); continue; }

            if (/[{}()[\];,]/.test(char)) {
                this.tokens.push({ type: TokenType.PUNCTUATION, value: char, line: this.currentLine, column: this.currentColumn });
                this.avanca();
                continue;
            }

            if (char === '#') throw this.erro('Diretiva do pré-processador (#) no meio do código: ela precisa começar a linha.');
            const codigo = char.codePointAt(0);
            const dica = codigo > 127 ? ' Acentos só podem aparecer dentro de strings, caracteres e comentários.' : '';
            throw this.erro(`Caractere inesperado: '${char}' (código ${codigo}).${dica}`);
        }

        this.tokens.push({ type: TokenType.EOF, value: null, line: this.currentLine, column: this.currentColumn });
        return this.tokens;
    }

    skipLineComment() {
        while (this.position < this.sourceCode.length && this.sourceCode[this.position] !== '\n') this.avanca();
    }

    skipBlockComment() {
        const linha = this.currentLine, coluna = this.currentColumn;
        this.avanca(2);
        while (this.position < this.sourceCode.length - 1) {
            if (this.sourceCode[this.position] === '*' && this.sourceCode[this.position + 1] === '/') { this.avanca(2); return; }
            this.avanca();
        }
        throw this.erro('Comentário não fechado (/* sem */).', linha, coluna);
    }

    /**
     * Lê um número: decimal, octal, hexadecimal, binário ou ponto flutuante, com sufixos.
     * @returns {Object} token NUMBER com value, literal e suffix
     */
    readNumber() {
        const fonte = this.sourceCode;
        const linha = this.currentLine, coluna = this.currentColumn;
        const inicio = this.position;
        let valor;
        let ehFlutuante = false;

        const le = (padrao) => { while (this.position < fonte.length && padrao.test(fonte[this.position])) this.avanca(); };

        if (fonte[this.position] === '0' && /[xX]/.test(fonte[this.position + 1] || '')) {
            this.avanca(2);
            const inicioDigitos = this.position;
            le(/[0-9a-fA-F]/);
            let mantissa = fonte.slice(inicioDigitos, this.position);
            let fracao = '';
            if (fonte[this.position] === '.') { this.avanca(); const a = this.position; le(/[0-9a-fA-F]/); fracao = fonte.slice(a, this.position); ehFlutuante = true; }
            if (/[pP]/.test(fonte[this.position] || '')) {
                ehFlutuante = true;
                this.avanca();
                if (/[+-]/.test(fonte[this.position] || '')) this.avanca();
                const a = this.position;
                le(/[0-9]/);
                if (a === this.position) throw this.erro('Expoente vazio na constante hexadecimal de ponto flutuante.', linha, coluna);
            } else if (ehFlutuante) {
                throw this.erro('Constante hexadecimal de ponto flutuante precisa de expoente p (ex.: 0x1.8p1).', linha, coluna);
            }
            if (!mantissa && !fracao) throw this.erro(`Constante hexadecimal sem dígitos: '${fonte.slice(inicio, this.position)}'.`, linha, coluna);
            if (ehFlutuante) {
                const expoente = parseInt(fonte.slice(inicio, this.position).split(/[pP]/)[1], 10);
                valor = (parseInt(mantissa || '0', 16) + (fracao ? parseInt(fracao, 16) / Math.pow(16, fracao.length) : 0)) * Math.pow(2, expoente);
            } else {
                valor = inteiroExato(mantissa, 16);
            }
        } else if (fonte[this.position] === '0' && /[bB]/.test(fonte[this.position + 1] || '')) {
            this.avanca(2);
            const a = this.position;
            le(/[01]/);
            if (a === this.position) throw this.erro('Constante binária sem dígitos.', linha, coluna);
            valor = inteiroExato(fonte.slice(a, this.position), 2);
        } else {
            le(/[0-9]/);
            if (fonte[this.position] === '.') { ehFlutuante = true; this.avanca(); le(/[0-9]/); }
            if (/[eE]/.test(fonte[this.position] || '')) {
                const depois = fonte[this.position + 1] || '';
                const depois2 = fonte[this.position + 2] || '';
                if (/[0-9]/.test(depois) || (/[+-]/.test(depois) && /[0-9]/.test(depois2))) {
                    ehFlutuante = true;
                    this.avanca(/[+-]/.test(depois) ? 2 : 1);
                    le(/[0-9]/);
                }
            }
            const texto = fonte.slice(inicio, this.position);
            if (ehFlutuante) {
                valor = parseFloat(texto.startsWith('.') ? '0' + texto : texto);
            } else if (texto.length > 1 && texto[0] === '0') {
                if (/[89]/.test(texto)) throw this.erro(`Dígito inválido em constante octal: '${texto}'. Um número que começa com 0 é octal e só aceita dígitos de 0 a 7.`, linha, coluna);
                valor = inteiroExato(texto, 8);
            } else {
                valor = inteiroExato(texto, 10);
            }
        }

        const corpo = fonte.slice(inicio, this.position);
        const inicioSufixo = this.position;
        le(/[uUlLfF]/);
        const sufixo = fonte.slice(inicioSufixo, this.position);
        if (/[fF]/.test(sufixo) && !ehFlutuante && !/^0[xX]/.test(corpo)) throw this.erro(`Sufixo f em constante inteira: '${corpo}${sufixo}'. Use ${corpo}.0f.`, linha, coluna);
        if (/[a-zA-Z_0-9]/.test(fonte[this.position] || '')) {
            throw this.erro(`Constante numérica inválida: '${corpo}${sufixo}${fonte[this.position]}'.`, linha, coluna);
        }

        return { type: TokenType.NUMBER, value: valor, literal: corpo + sufixo, suffix: sufixo, line: linha, column: coluna };
    }

    readIdentifierOrKeyword() {
        const linha = this.currentLine, coluna = this.currentColumn;
        const inicio = this.position;
        while (this.position < this.sourceCode.length && /[a-zA-Z0-9_]/.test(this.sourceCode[this.position])) this.avanca();
        const str = this.sourceCode.slice(inicio, this.position);
        return { type: C_KEYWORDS.has(str) ? TokenType.KEYWORD : TokenType.IDENTIFIER, value: str, line: linha, column: coluna };
    }

    /**
     * Lê uma sequência de escape depois da barra. Devolve { valor, texto }:
     * valor é o número do byte (ou do código, em literais largos), texto é como aparece no código.
     */
    leEscape(largo) {
        const fonte = this.sourceCode;
        const linha = this.currentLine;
        const c = fonte[this.position];
        const simples = { n: 10, t: 9, r: 13, '\\': 92, "'": 39, '"': 34, '?': 63, a: 7, b: 8, f: 12, v: 11 };
        if (c in simples) { this.avanca(); return { valor: simples[c], texto: '\\' + c }; }
        if (/[0-7]/.test(c)) {
            let digitos = '';
            while (digitos.length < 3 && /[0-7]/.test(fonte[this.position] || '')) { digitos += fonte[this.position]; this.avanca(); }
            let valor = parseInt(digitos, 8);
            if (!largo && valor > 0xFF) {
                this.avisa(`Escape octal \\${digitos} passa de 255 e não cabe num char: fica ${valor & 0xFF}.`, linha);
                valor &= 0xFF;
            }
            return { valor, texto: '\\' + digitos };
        }
        if (c === 'x') {
            this.avanca();
            let digitos = '';
            while (/[0-9a-fA-F]/.test(fonte[this.position] || '')) { digitos += fonte[this.position]; this.avanca(); }
            if (!digitos) throw this.erro('Sequência de escape \\x sem dígitos hexadecimais.');
            let valor = parseInt(digitos, 16);
            if (!largo && valor > 0xFF) {
                this.avisa(`Escape hexadecimal \\x${digitos} passa de 255 e não cabe num char: fica ${valor & 0xFF}.`, linha);
                valor &= 0xFF;
            }
            return { valor, texto: '\\x' + digitos };
        }
        if (c === undefined || c === '\n') throw this.erro('Barra invertida no fim da linha dentro de um literal.');
        // Escape desconhecido: o gcc avisa e usa o próprio caractere
        const ponto = fonte.codePointAt(this.position);
        const caractere = String.fromCodePoint(ponto);
        this.avisa(`Sequência de escape desconhecida '\\${caractere}': vale o próprio caractere '${caractere}'.${caractere === '%' ? ' Para imprimir %, use %% no printf.' : ''}`, linha);
        this.avanca(caractere.length);
        return { valor: largo ? ponto : null, texto: caractere };
    }

    /**
     * Lê uma string "..." ou L"...". O valor é o texto; bytes traz o que vai para a memória.
     */
    readString(isWide = false) {
        const fonte = this.sourceCode;
        const linha = this.currentLine, coluna = this.currentColumn - (isWide ? 1 : 0);
        this.avanca(); // abre aspas
        let texto = '';
        const bytes = [];
        const codigos = []; // para literais largos

        while (this.position < fonte.length && fonte[this.position] !== '"') {
            const c = fonte[this.position];
            if (c === '\n') throw this.erro('String não terminada: falta " antes do fim da linha.', linha, coluna);
            if (c === '\\') {
                this.avanca();
                const escape = this.leEscape(isWide);
                if (escape.valor === null) {
                    const b = bytesUtf8(escape.texto);
                    bytes.push(...b);
                    codigos.push(escape.texto.codePointAt(0));
                    texto += escape.texto;
                } else {
                    bytes.push(escape.valor & 0xFF);
                    codigos.push(escape.valor);
                    texto += String.fromCharCode(escape.valor & (isWide ? 0xFFFF : 0xFF));
                }
                continue;
            }
            const ponto = fonte.codePointAt(this.position);
            const caractere = String.fromCodePoint(ponto);
            texto += caractere;
            bytes.push(...bytesUtf8(caractere));
            codigos.push(ponto);
            this.avanca(caractere.length);
        }

        if (this.position >= fonte.length) throw this.erro('String não terminada: falta ".', linha, coluna);
        this.avanca(); // fecha aspas

        const token = { type: TokenType.STRING, value: texto, bytes, isWide, line: linha, column: coluna };
        if (isWide) token.codigos = codigos;
        return token;
    }

    /**
     * Lê um caractere 'a', '\n', L'a'. Em C o valor é um int.
     */
    readChar(isWide = false) {
        const fonte = this.sourceCode;
        const linha = this.currentLine, coluna = this.currentColumn - (isWide ? 1 : 0);
        this.avanca(); // abre apóstrofo
        const valores = [];
        let texto = '';

        while (this.position < fonte.length && fonte[this.position] !== "'") {
            const c = fonte[this.position];
            if (c === '\n') throw this.erro("Literal de caractere não terminado: falta ' antes do fim da linha.", linha, coluna);
            if (c === '\\') {
                this.avanca();
                const escape = this.leEscape(isWide);
                if (escape.valor === null) valores.push(...(isWide ? [escape.texto.codePointAt(0)] : bytesUtf8(escape.texto)));
                else valores.push(escape.valor);
                texto += escape.texto;
                continue;
            }
            const ponto = fonte.codePointAt(this.position);
            const caractere = String.fromCodePoint(ponto);
            if (isWide) valores.push(ponto);
            else valores.push(...bytesUtf8(caractere));
            texto += caractere;
            this.avanca(caractere.length);
        }

        if (this.position >= fonte.length) throw this.erro("Literal de caractere não terminado: falta '.", linha, coluna);
        this.avanca(); // fecha apóstrofo
        if (valores.length === 0) throw this.erro("Literal de caractere vazio: ''. Para o caractere nulo, use '\\0'.", linha, coluna);

        let valor;
        if (isWide || valores.length === 1) {
            valor = valores[0];
        } else {
            // Constante multicaractere, como no gcc: bytes juntos em big-endian
            valor = valores.reduce((acc, b) => ((acc << 8) | (b & 0xFF)) | 0, 0);
            // eslint-disable-next-line no-control-regex -- procura de propósito o byte nulo
            const motivo = /[^\x00-\x7F]/.test(texto) ? `'${texto}' tem acento e ocupa ${valores.length} bytes em UTF-8` : `'${texto}' tem mais de um caractere`;
            this.avisa(`Constante multicaractere: ${motivo}, então vale ${valor}. Para texto, use string entre aspas duplas.`, linha);
        }
        return { type: TokenType.NUMBER, value: valor, isChar: true, isWide, line: linha, column: coluna };
    }

    /**
     * Operadores do C99 (até três caracteres)
     */
    readOperator() {
        const fonte = this.sourceCode;
        const linha = this.currentLine, coluna = this.currentColumn;
        const tres = fonte.substr(this.position, 3);
        const dois = fonte.substr(this.position, 2);
        let valor;
        if (tres === '<<=' || tres === '>>=') valor = tres;
        else if (['==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<', '>>', '->'].includes(dois)) valor = dois;
        else valor = fonte[this.position];
        this.avanca(valor.length);
        return { type: TokenType.OPERATOR, value: valor, line: linha, column: coluna };
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { IFSCeeLexer, TokenType };
}
