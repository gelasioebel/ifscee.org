/**
 * IFSCee — pré-processador de C.
 *
 * Trata #include, #define (com e sem parâmetros), #undef, #if/#elif/#else/#endif,
 * #ifdef/#ifndef, #error e #pragma, junta linhas terminadas em '\' e expande macros
 * por tokens, como o cpp: argumentos com parênteses, todos os parâmetros numa passada,
 * reexpansão do resultado e bloqueio de autorreferência.
 *
 * A saída tem o mesmo número de linhas da entrada, para que os erros apontem a linha
 * certa do editor. Avisos (cabeçalho desconhecido, função sem #include) ficam em
 * this.avisos, como [{ linha, mensagem }].
 */

// Cabeçalhos da biblioteca padrão que o IFSCee conhece
const CABECALHOS_CONHECIDOS = new Set(['stdio.h', 'stdlib.h', 'string.h', 'math.h', 'ctype.h', 'time.h',
    'locale.h', 'stdbool.h', 'limits.h', 'assert.h', 'stdint.h', 'stddef.h', 'float.h', 'errno.h',
    'stdarg.h', 'iso646.h', 'inttypes.h', 'wchar.h', 'signal.h', 'setjmp.h']);

// Funções comuns e o cabeçalho que as declara (o gcc avisa "declaração implícita" sem ele)
const CABECALHO_DA_FUNCAO = {
    printf: 'stdio.h', scanf: 'stdio.h', puts: 'stdio.h', putchar: 'stdio.h', getchar: 'stdio.h',
    fgets: 'stdio.h', gets: 'stdio.h', sprintf: 'stdio.h', fprintf: 'stdio.h', sscanf: 'stdio.h',
    fopen: 'stdio.h', fclose: 'stdio.h', fscanf: 'stdio.h', fputs: 'stdio.h', fputc: 'stdio.h', fgetc: 'stdio.h',
    feof: 'stdio.h', fseek: 'stdio.h', ftell: 'stdio.h', rewind: 'stdio.h', remove: 'stdio.h', rename: 'stdio.h',
    fread: 'stdio.h', fwrite: 'stdio.h',
    malloc: 'stdlib.h', calloc: 'stdlib.h', realloc: 'stdlib.h', free: 'stdlib.h', rand: 'stdlib.h',
    srand: 'stdlib.h', atoi: 'stdlib.h', exit: 'stdlib.h', system: 'stdlib.h',
    atol: 'stdlib.h', atoll: 'stdlib.h', atof: 'stdlib.h', strtol: 'stdlib.h', strtoll: 'stdlib.h', strtoul: 'stdlib.h',
    strtoull: 'stdlib.h', strtod: 'stdlib.h', labs: 'stdlib.h', llabs: 'stdlib.h',
    strlen: 'string.h', strcpy: 'string.h', strcat: 'string.h', strcmp: 'string.h', strncpy: 'string.h',
    memset: 'string.h', memcpy: 'string.h', memcmp: 'string.h',
    sqrt: 'math.h', pow: 'math.h', sin: 'math.h', cos: 'math.h', fabs: 'math.h', floor: 'math.h', ceil: 'math.h',
    isnan: 'math.h', isinf: 'math.h', isfinite: 'math.h', signbit: 'math.h', copysign: 'math.h', nan: 'math.h',
    toupper: 'ctype.h', tolower: 'ctype.h', isdigit: 'ctype.h', isalpha: 'ctype.h',
    time: 'time.h', setlocale: 'locale.h',
};

class IFSCeePreprocessor {
    /**
     * @param {string} sourceCode - Código-fonte C original
     */
    constructor(sourceCode) {
        this.sourceCode = sourceCode;
        this.macros = new Map(); // nome → { params: string[] | null, variadico, corpo: token[] }
        this.avisos = [];
        this.incluidos = new Set();
        this.linhaAtual = 0;
        this.defineMacro('__STDC__', null, '1');
        this.defineMacro('__STDC_VERSION__', null, '199901L');
        this.defineMacro('__FILE__', null, '"programa.c"');
    }

    avisa(linha, mensagem) { this.avisos.push({ linha, mensagem }); }

    defineMacro(nome, params, corpoTexto, variadico = false) {
        this.macros.set(nome, { params, variadico, corpo: tokenizaPre(corpoTexto.trim()) });
    }

    /**
     * Processa as diretivas e expande as macros.
     * @returns {string} Código pronto para o léxico, com a mesma numeração de linhas
     */
    process() {
        const linhas = juntaContinuacoes(removeComentariosPreservandoLinhas(this.sourceCode));
        const saida = [];
        // Cada nível: { ativo, jaEntrou, paiAtivo, linha }
        const pilha = [];
        const ativo = () => pilha.length === 0 || pilha[pilha.length - 1].ativo;

        for (let i = 0; i < linhas.length; i++) {
            const numero = i + 1;
            this.linhaAtual = numero;
            const linha = linhas[i];
            const diretiva = linha.match(/^\s*#\s*(\w*)(.*)$/);

            if (!diretiva) {
                saida.push(ativo() ? this.expandeLinha(linha, numero) : '');
                continue;
            }

            saida.push('');
            const nome = diretiva[1];
            const resto = diretiva[2].trim();

            switch (nome) {
                case 'if': {
                    const paiAtivo = ativo();
                    const valor = paiAtivo ? this.avaliaCondicao(resto, numero) : false;
                    pilha.push({ ativo: paiAtivo && valor, jaEntrou: paiAtivo && valor, paiAtivo, linha: numero });
                    break;
                }
                case 'ifdef': case 'ifndef': {
                    const paiAtivo = ativo();
                    const macro = (resto.match(/^\w+/) || [''])[0];
                    if (!macro) throw new Error(`[Linha ${numero}] #${nome} precisa de um nome de macro.`);
                    const valor = nome === 'ifdef' ? this.macros.has(macro) : !this.macros.has(macro);
                    pilha.push({ ativo: paiAtivo && valor, jaEntrou: paiAtivo && valor, paiAtivo, linha: numero });
                    break;
                }
                case 'elif': {
                    const topo = pilha[pilha.length - 1];
                    if (!topo) throw new Error(`[Linha ${numero}] #elif sem #if correspondente.`);
                    if (topo.viuElse) throw new Error(`[Linha ${numero}] #elif depois de #else.`);
                    if (topo.paiAtivo && !topo.jaEntrou && this.avaliaCondicao(resto, numero)) {
                        topo.ativo = true; topo.jaEntrou = true;
                    } else {
                        topo.ativo = false;
                    }
                    break;
                }
                case 'else': {
                    const topo = pilha[pilha.length - 1];
                    if (!topo) throw new Error(`[Linha ${numero}] #else sem #if correspondente.`);
                    if (topo.viuElse) throw new Error(`[Linha ${numero}] #else repetido.`);
                    topo.viuElse = true;
                    topo.ativo = topo.paiAtivo && !topo.jaEntrou;
                    topo.jaEntrou = true;
                    break;
                }
                case 'endif':
                    if (pilha.length === 0) throw new Error(`[Linha ${numero}] #endif sem #if correspondente.`);
                    pilha.pop();
                    break;
                default:
                    if (ativo()) this.executaDiretiva(nome, resto, numero);
            }
        }

        if (pilha.length > 0) {
            throw new Error(`[Linha ${pilha[pilha.length - 1].linha}] #if sem #endif correspondente.`);
        }
        this.conferePrototiposDaBiblioteca(saida);
        return saida.join('\n');
    }

    executaDiretiva(nome, resto, numero) {
        switch (nome) {
            case 'include': {
                const sistema = resto.match(/^<([^>]+)>/);
                const local = resto.match(/^"([^"]+)"/);
                if (sistema) {
                    this.incluidos.add(sistema[1]);
                    if (!CABECALHOS_CONHECIDOS.has(sistema[1])) {
                        this.avisa(numero, `#include <${sistema[1]}>: esse cabeçalho não faz parte da biblioteca padrão do C conhecida pelo IFSCee; as funções dele podem não existir.`);
                    }
                } else if (local) {
                    this.avisa(numero, `#include "${local[1]}" foi ignorado: o IFSCee roda um arquivo só e não lê outros arquivos.`);
                } else {
                    throw new Error(`[Linha ${numero}] #include espera <arquivo.h> ou "arquivo.h".`);
                }
                return;
            }
            case 'define': {
                const m = resto.match(/^([A-Za-z_]\w*)(\(([^)]*)\))?(.*)$/);
                if (!m) throw new Error(`[Linha ${numero}] #define precisa de um nome de macro.`);
                let params = null, variadico = false;
                if (m[2] !== undefined) {
                    params = m[3].split(',').map((p) => p.trim()).filter((p) => p !== '');
                    if (params.length > 0 && params[params.length - 1] === '...') { params.pop(); variadico = true; }
                    for (const p of params) if (!/^[A-Za-z_]\w*$/.test(p)) throw new Error(`[Linha ${numero}] Parâmetro inválido na macro '${m[1]}': '${p}'.`);
                }
                this.defineMacro(m[1], params, m[4] || '', variadico);
                return;
            }
            case 'undef': {
                const macro = (resto.match(/^\w+/) || [''])[0];
                this.macros.delete(macro);
                return;
            }
            case 'error':
                throw new Error(`[Linha ${numero}] #error ${resto}`);
            case 'warning':
                this.avisa(numero, `#warning ${resto}`);
                return;
            case 'pragma': case 'line': case '':
                return;
            default:
                this.avisa(numero, `Diretiva desconhecida #${nome} foi ignorada.`);
        }
    }

    // ── Expansão de macros ───────────────────────────────────────────

    expandeLinha(linha, numero) {
        if (this.macros.size === 0 || !/[A-Za-z_]/.test(linha)) return linha;
        const tokens = tokenizaPre(linha);
        const expandidos = this.expandeTokens(tokens, new Set(), numero);
        return expandidos.map((t) => t.texto).join('');
    }

    // Compatibilidade: expande um trecho de código sem diretivas
    expandeMacros(codigo) { return this.expandeLinha(codigo, this.linhaAtual); }

    expandeTokens(tokens, desligadas, numero) {
        const saida = [];
        for (let i = 0; i < tokens.length; i++) {
            const t = tokens[i];
            if (t.tipo !== 'id') { saida.push(t); continue; }
            if (t.texto === '__LINE__') { saida.push({ tipo: 'num', texto: String(numero) }); continue; }
            const macro = this.macros.get(t.texto);
            if (!macro || desligadas.has(t.texto)) { saida.push(t); continue; }

            if (macro.params === null) {
                const novas = new Set(desligadas).add(t.texto);
                saida.push(...this.expandeTokens(macro.corpo, novas, numero));
                continue;
            }

            // Macro com parâmetros: só expande se vier '(' logo depois (espaços permitidos)
            let j = i + 1;
            while (j < tokens.length && tokens[j].tipo === 'espaco') j++;
            if (j >= tokens.length || tokens[j].texto !== '(') { saida.push(t); continue; }
            const { argumentos, fim } = coletaArgumentos(tokens, j, t.texto, numero);
            const esperados = macro.params.length;
            if (argumentos.length === 1 && argumentos[0].every((x) => x.tipo === 'espaco') && esperados === 0) argumentos.length = 0;
            if (argumentos.length < esperados || (!macro.variadico && argumentos.length > esperados)) {
                throw new Error(`[Linha ${numero}] A macro '${t.texto}' espera ${esperados} argumento(s) e recebeu ${argumentos.length}.`);
            }
            const corpo = this.substituiParametros(macro, argumentos, desligadas, numero);
            const novas = new Set(desligadas).add(t.texto);
            saida.push(...this.expandeTokens(corpo, novas, numero));
            i = fim;
        }
        return saida;
    }

    // Troca todos os parâmetros numa passada só (com # e ##)
    substituiParametros(macro, argumentos, desligadas, numero) {
        const indice = new Map(macro.params.map((p, k) => [p, k]));
        const argumentoDe = (nome) => {
            if (nome === '__VA_ARGS__' && macro.variadico) {
                const extras = argumentos.slice(macro.params.length);
                const juntos = [];
                extras.forEach((a, k) => { if (k > 0) juntos.push({ tipo: 'pont', texto: ',' }, { tipo: 'espaco', texto: ' ' }); juntos.push(...a); });
                return juntos;
            }
            return indice.has(nome) ? argumentos[indice.get(nome)] : null;
        };
        const corpo = macro.corpo;
        const saida = [];
        for (let k = 0; k < corpo.length; k++) {
            const t = corpo[k];
            // #param vira string
            if (t.texto === '#' && k + 1 < corpo.length) {
                let p = k + 1;
                while (p < corpo.length && corpo[p].tipo === 'espaco') p++;
                const arg = p < corpo.length && corpo[p].tipo === 'id' ? argumentoDe(corpo[p].texto) : null;
                if (arg) {
                    const texto = arg.map((x) => x.texto).join('').trim().replace(/\\/g, '\\\\').replace(/"/g, '\\"');
                    saida.push({ tipo: 'str', texto: `"${texto}"` });
                    k = p;
                    continue;
                }
            }
            if (t.tipo === 'id') {
                const arg = argumentoDe(t.texto);
                if (arg) {
                    // Ao lado de ##, o argumento entra sem expandir
                    const anterior = ultimoNaoEspaco(saida);
                    const proximo = proximoNaoEspaco(corpo, k + 1);
                    const colado = (anterior && anterior.texto === '##') || (proximo && proximo.texto === '##');
                    saida.push(...(colado ? arg : this.expandeTokens(arg, desligadas, numero)));
                    continue;
                }
            }
            saida.push(t);
        }
        return colaTokens(saida);
    }

    // ── #if ──────────────────────────────────────────────────────────

    avaliaCondicao(texto, numero) {
        if (!texto) throw new Error(`[Linha ${numero}] #if precisa de uma expressão.`);
        // defined X e defined(X) antes de expandir
        const semDefined = texto.replace(/\bdefined\s*(\(\s*([A-Za-z_]\w*)\s*\)|([A-Za-z_]\w*))/g,
            (_, __, a, b) => (this.macros.has(a || b) ? ' 1 ' : ' 0 '));
        const expandido = this.expandeTokens(tokenizaPre(semDefined), new Set(), numero).map((t) => t.texto).join('');
        try {
            return new AvaliadorDeCondicao(expandido).avalia() !== 0;
        } catch (e) {
            throw new Error(`[Linha ${numero}] Expressão inválida no #if: ${e.message}`);
        }
    }

    // Avisa quando uma função da biblioteca é usada sem o #include certo (o gcc também avisa)
    conferePrototiposDaBiblioteca(linhas) {
        const avisados = new Set();
        linhas.forEach((linha, k) => {
            if (!linha) return;
            const semLiterais = linha.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""');
            for (const m of semLiterais.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)) {
                const cabecalho = CABECALHO_DA_FUNCAO[m[1]];
                if (cabecalho && !this.incluidos.has(cabecalho) && !avisados.has(m[1]) && !this.macros.has(m[1])) {
                    avisados.add(m[1]);
                    this.avisa(k + 1, `${m[1]}() é usada sem #include <${cabecalho}>. O gcc avisa "declaração implícita"; inclua o cabeçalho no começo do arquivo.`);
                }
            }
        });
    }
}

// ═══════════════════════════════════════════════════════════════════════
// Funções auxiliares
// ═══════════════════════════════════════════════════════════════════════

// Remove comentários (// e /* */) mantendo as quebras de linha e o conteúdo de literais
function removeComentariosPreservandoLinhas(codigo) {
    let saida = '';
    let i = 0;
    while (i < codigo.length) {
        const c = codigo[i];
        if (c === '"' || c === "'") {
            const fimDaLinha = codigo.indexOf('\n', i);
            let j = i + 1;
            while (j < codigo.length && codigo[j] !== c && codigo[j] !== '\n') j += codigo[j] === '\\' ? 2 : 1;
            const fim = j < codigo.length && codigo[j] === c ? j + 1 : (fimDaLinha < 0 ? codigo.length : fimDaLinha);
            saida += codigo.slice(i, fim);
            i = fim;
        } else if (c === '/' && codigo[i + 1] === '/') {
            while (i < codigo.length && codigo[i] !== '\n') i++;
        } else if (c === '/' && codigo[i + 1] === '*') {
            const fim = codigo.indexOf('*/', i + 2);
            const trecho = fim < 0 ? codigo.slice(i) : codigo.slice(i, fim + 2);
            saida += ' ' + '\n'.repeat((trecho.match(/\n/g) || []).length);
            i += trecho.length;
        } else {
            saida += c;
            i++;
        }
    }
    return saida;
}

// Junta linhas terminadas em '\' e completa com linhas vazias, para manter a numeração
function juntaContinuacoes(codigo) {
    const fisicas = codigo.split('\n');
    const logicas = [];
    for (let i = 0; i < fisicas.length; i++) {
        let linha = fisicas[i];
        let juntadas = 0;
        while (/\\\s*$/.test(linha) && i + 1 < fisicas.length) {
            linha = linha.replace(/\\\s*$/, ' ') + fisicas[++i];
            juntadas++;
        }
        logicas.push(linha);
        for (let k = 0; k < juntadas; k++) logicas.push('');
    }
    return logicas;
}

// Tokens do pré-processador: identificadores, números, literais, espaços e pontuação
function tokenizaPre(texto) {
    const tokens = [];
    const padrao = /([A-Za-z_]\w*)|(\.?\d(?:[\w.]|[eEpP][+-])*)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?)|(\s+)|(##|\.\.\.|->|\+\+|--|<<=|>>=|<=|>=|==|!=|&&|\|\||[-+*/%&|^]=|<<|>>|[\s\S])/g;
    for (const m of texto.matchAll(padrao)) {
        if (m[1]) tokens.push({ tipo: 'id', texto: m[1] });
        else if (m[2]) tokens.push({ tipo: 'num', texto: m[2] });
        else if (m[3]) tokens.push({ tipo: 'str', texto: m[3] });
        else if (m[4]) tokens.push({ tipo: 'espaco', texto: m[4] });
        else tokens.push({ tipo: 'pont', texto: m[5] });
    }
    return tokens;
}

// Lê os argumentos de uma chamada de macro a partir do '(' em 'inicio', contando parênteses
function coletaArgumentos(tokens, inicio, nome, numero) {
    const argumentos = [[]];
    let profundidade = 0;
    for (let k = inicio; k < tokens.length; k++) {
        const t = tokens[k];
        if (t.texto === '(') {
            profundidade++;
            if (profundidade === 1) continue;
        } else if (t.texto === ')') {
            profundidade--;
            if (profundidade === 0) return { argumentos: argumentos.map(aparaTokens), fim: k };
        } else if (t.texto === ',' && profundidade === 1) {
            argumentos.push([]);
            continue;
        }
        argumentos[argumentos.length - 1].push(t);
    }
    throw new Error(`[Linha ${numero}] A chamada da macro '${nome}' não fecha o parêntese na mesma linha.`);
}

function aparaTokens(lista) {
    let a = 0, b = lista.length;
    while (a < b && lista[a].tipo === 'espaco') a++;
    while (b > a && lista[b - 1].tipo === 'espaco') b--;
    return lista.slice(a, b);
}

function ultimoNaoEspaco(lista) {
    for (let k = lista.length - 1; k >= 0; k--) if (lista[k].tipo !== 'espaco') return lista[k];
    return null;
}

function proximoNaoEspaco(lista, inicio) {
    for (let k = inicio; k < lista.length; k++) if (lista[k].tipo !== 'espaco') return lista[k];
    return null;
}

// Aplica o operador ## (cola o token anterior com o seguinte)
function colaTokens(tokens) {
    const saida = [];
    for (let k = 0; k < tokens.length; k++) {
        if (tokens[k].texto !== '##') { saida.push(tokens[k]); continue; }
        while (saida.length && saida[saida.length - 1].tipo === 'espaco') saida.pop();
        let p = k + 1;
        while (p < tokens.length && tokens[p].tipo === 'espaco') p++;
        const esquerdo = saida.pop();
        const direito = tokens[p];
        const colado = tokenizaPre((esquerdo ? esquerdo.texto : '') + (direito ? direito.texto : ''));
        saida.push(...colado);
        k = p;
    }
    return saida;
}

// Avaliador de expressões inteiras do #if
class AvaliadorDeCondicao {
    constructor(texto) {
        this.tokens = [];
        const padrao = /\s*(0[xX][0-9a-fA-F]+|\d+|'(?:[^'\\]|\\.)+'|[A-Za-z_]\w*|\|\||&&|==|!=|<=|>=|<<|>>|[-+*/%<>!~&|^()?:])/gy;
        let m;
        let fim = 0;
        while ((m = padrao.exec(texto)) !== null) { this.tokens.push(m[1]); fim = padrao.lastIndex; }
        if (texto.slice(fim).trim()) throw new Error(`não entendi '${texto.slice(fim).trim()}'`);
        this.pos = 0;
    }
    olha() { return this.tokens[this.pos]; }
    pega(esperado) {
        const t = this.tokens[this.pos++];
        if (esperado && t !== esperado) throw new Error(`esperado '${esperado}'`);
        return t;
    }
    avalia() {
        const v = this.ternario();
        if (this.pos < this.tokens.length) throw new Error(`sobrou '${this.olha()}'`);
        return v;
    }
    ternario() {
        const c = this.binario(0);
        if (this.olha() === '?') {
            this.pega();
            const a = this.ternario();
            this.pega(':');
            const b = this.ternario();
            return c ? a : b;
        }
        return c;
    }
    binario(nivel) {
        const niveis = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
        if (nivel >= niveis.length) return this.unario();
        let a = this.binario(nivel + 1);
        while (niveis[nivel].includes(this.olha())) {
            const op = this.pega();
            const b = this.binario(nivel + 1);
            switch (op) {
                case '||': a = a || b ? 1 : 0; break;
                case '&&': a = a && b ? 1 : 0; break;
                case '|': a |= b; break;
                case '^': a ^= b; break;
                case '&': a &= b; break;
                case '==': a = a === b ? 1 : 0; break;
                case '!=': a = a !== b ? 1 : 0; break;
                case '<': a = a < b ? 1 : 0; break;
                case '>': a = a > b ? 1 : 0; break;
                case '<=': a = a <= b ? 1 : 0; break;
                case '>=': a = a >= b ? 1 : 0; break;
                case '<<': a <<= b; break;
                case '>>': a >>= b; break;
                case '+': a += b; break;
                case '-': a -= b; break;
                case '*': a *= b; break;
                case '/': if (b === 0) throw new Error('divisão por zero'); a = Math.trunc(a / b); break;
                case '%': if (b === 0) throw new Error('divisão por zero'); a %= b; break;
            }
        }
        return a;
    }
    unario() {
        const t = this.olha();
        if (t === '!') { this.pega(); return this.unario() ? 0 : 1; }
        if (t === '~') { this.pega(); return ~this.unario(); }
        if (t === '-') { this.pega(); return -this.unario(); }
        if (t === '+') { this.pega(); return this.unario(); }
        if (t === '(') { this.pega(); const v = this.ternario(); this.pega(')'); return v; }
        this.pega();
        if (t === undefined) throw new Error('expressão incompleta');
        if (/^0[xX]/.test(t)) return parseInt(t, 16);
        if (/^0\d/.test(t)) return parseInt(t, 8);
        if (/^\d/.test(t)) return parseInt(t, 10);
        if (t[0] === "'") return t.length > 2 && t[1] === '\\' ? ({ n: 10, t: 9, 0: 0, '\\': 92, "'": 39 }[t[2]] ?? t.charCodeAt(2)) : t.charCodeAt(1);
        if (/^[A-Za-z_]/.test(t)) return 0; // identificador sem macro vale 0, como no cpp
        throw new Error(`token inesperado '${t}'`);
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { IFSCeePreprocessor };
}
