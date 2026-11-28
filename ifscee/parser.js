// ═══════════════════════════════════════════════════════════════════════
// AST Node Definitions
// ═══════════════════════════════════════════════════════════════════════

class ProgramNode { constructor() { this.type = 'Program'; this.body = []; this.line = 1; } }
class FunctionDeclarationNode { constructor(rt, n, p, b, l) { this.type = 'FunctionDeclaration'; this.returnType = rt; this.name = n; this.params = p; this.body = b; this.line = l; } }
class VariableDeclarationNode { constructor(vt, n, ie, l) { this.type = 'VariableDeclaration'; this.varType = vt; this.name = n; this.initExpression = ie; this.line = l; } }
class ArrayDeclarationNode { constructor(vt, n, sizeExprs, l, ie = null) { this.type = 'ArrayDeclaration'; this.varType = vt; this.name = n; this.sizeExpressions = sizeExprs; this.initExpression = ie; this.line = l; } }
class ReturnStatementNode { constructor(a, l) { this.type = 'ReturnStatement'; this.argument = a; this.line = l; } }
class BinaryExpressionNode { constructor(l, o, r, line) { this.type = 'BinaryExpression'; this.left = l; this.operator = o; this.right = r; this.line = line; } }
class UnaryExpressionNode { constructor(o, a, l) { this.type = 'UnaryExpression'; this.operator = o; this.argument = a; this.line = l; } }
class AssignmentExpressionNode { constructor(l, o, r, line) { this.type = 'AssignmentExpression'; this.left = l; this.operator = o; this.right = r; this.line = line; } }
class IndexExpressionNode { constructor(ao, indexExprs, l) { this.type = 'IndexExpression'; this.arrayObject = ao; this.indexExpressions = indexExprs; this.line = l; } }
// Maior valor de cada tipo inteiro (gcc em x86-64), para tipar as constantes
const LIMITE_DO_TIPO = {
    'int': 2147483647, 'unsigned int': 4294967295,
    'long': 2n ** 63n - 1n, 'unsigned long': 2n ** 64n - 1n,
    'long long': 2n ** 63n - 1n, 'unsigned long long': 2n ** 64n - 1n,
};

class LiteralNode { constructor(v, rt, l, tipo) { this.type = 'Literal'; this.value = v; this.rawType = rt; this.line = l; if (tipo) this.tipo = tipo; } }
class IdentifierNode { constructor(n, l) { this.type = 'Identifier'; this.name = n; this.line = l; } }
class CallExpressionNode { constructor(c, a, l) { this.type = 'CallExpression'; this.callee = c; this.arguments = a; this.line = l; } }
class IfStatementNode { constructor(cond, cons, alt, l) { this.type = 'IfStatement'; this.condition = cond; this.consequent = cons; this.alternate = alt; this.line = l; } }
class WhileStatementNode { constructor(cond, body, l) { this.type = 'WhileStatement'; this.condition = cond; this.body = body; this.line = l; } }
class DoWhileStatementNode { constructor(body, cond, l) { this.type = 'DoWhileStatement'; this.body = body; this.condition = cond; this.line = l; } }
class ForStatementNode { constructor(init, cond, inc, body, l) { this.type = 'ForStatement'; this.init = init; this.condition = cond; this.increment = inc; this.body = body; this.line = l; } }
class BreakStatementNode { constructor(l) { this.type = 'BreakStatement'; this.line = l; } }
class ContinueStatementNode { constructor(l) { this.type = 'ContinueStatement'; this.line = l; } }
class TypeNameNode { constructor(n) { this.type = 'TypeName'; this.value = n; } }

// ─── Declarações, blocos e expressões novas ─────────────────────────
// Várias declarações numa linha só: int a = 1, b = 2;
class DeclarationListNode { constructor(decls, l) { this.type = 'DeclarationList'; this.declarations = decls; this.line = l; } }
// Bloco solto { ... }, com escopo próprio
class BlockStatementNode { constructor(body, l) { this.type = 'BlockStatement'; this.body = body; this.line = l; } }
// Comando vazio ;
class EmptyStatementNode { constructor(l) { this.type = 'EmptyStatement'; this.line = l; } }
// Expressão usada como comando: i++;
class ExpressionStatementNode { constructor(e, l) { this.type = 'ExpressionStatement'; this.expression = e; this.line = l; } }
// Operador vírgula: i = 0, j = 3
class CommaExpressionNode { constructor(exprs, l) { this.type = 'CommaExpression'; this.expressions = exprs; this.line = l; } }
// Conversão explícita: (float)a
class CastExpressionNode { constructor(t, a, l) { this.type = 'CastExpression'; this.targetType = t; this.argument = a; this.line = l; } }

// ─── Structs ─────────────────────────────────────────────────────────
class StructDefinitionNode {
    constructor(name, fields, line) {
        this.type = 'StructDefinition';
        this.structName = name;       // Nome da struct
        this.fields = fields;         // [{name, fieldType, ehArray, arraySizes}]
        this.line = line;
    }
}

class StructDeclarationNode {
    constructor(structName, varName, initExpr, typeStr, line) {
        this.type = 'StructDeclaration';
        this.structName = structName;  // Nome do tipo struct
        this.varName = varName;        // Nome da variável
        this.initExpression = initExpr; // Inicializador (StructInitializer ou expressão)
        this.varType = typeStr;        // Tipo completo (ex: "struct Point")
        this.line = line;
    }
}

class MemberExpressionNode {
    constructor(object, field, ehSeta, line) {
        this.type = 'MemberExpression';
        this.object = object;          // Expressão do objeto
        this.field = field;            // Nome do campo
        this.ehSeta = ehSeta;          // true se '->', false se '.'
        this.line = line;
    }
}

// Lista entre chaves: { 1, 2 }, { .x = 1 }, { [2] = 5 }, { {1, 2}, {3, 4} }
class StructInitializerNode {
    constructor(values, line) {
        this.type = 'StructInitializer';
        this.values = values;          // [{designator: string | {indice: Expr} | null, value: Expr}]
        this.line = line;
    }
}

class TypedefNode {
    constructor(originalType, newName, ehStruct, structDef, line) {
        this.type = 'TypedefDeclaration';
        this.originalType = originalType;
        this.newName = newName;
        this.ehStruct = ehStruct;
        this.structDef = structDef;
        this.line = line;
    }
}

class EnumDefinitionNode {
    constructor(name, items, line) {
        this.type = 'EnumDefinition';
        this.enumName = name;
        this.items = items;            // [{name, value}]
        this.line = line;
    }
}

// ─── Switch/Case ─────────────────────────────────────────────────────
class SwitchStatementNode {
    constructor(discriminant, cases, line) {
        this.type = 'SwitchStatement';
        this.discriminant = discriminant;
        this.cases = cases;            // [{test: Expr|null (null=default), consequent: Stmt[]}]
        this.line = line;
    }
}

class TernaryExpressionNode {
    constructor(condition, consequent, alternate, line) {
        this.type = 'TernaryExpression';
        this.condition = condition;
        this.consequent = consequent;
        this.alternate = alternate;
        this.line = line;
    }
}

// ═══════════════════════════════════════════════════════════════════════
// Parser
// ═══════════════════════════════════════════════════════════════════════

const PALAVRAS_DE_TIPO = new Set(['void', 'char', 'short', 'int', 'long', 'float', 'double', 'signed', 'unsigned', '_Bool']);
const QUALIFICADORES = new Set(['const', 'volatile', 'restrict', 'inline']);
const CLASSES_DE_ARMAZENAMENTO = new Set(['static', 'extern', 'register', 'auto', 'typedef']);
const OPERADORES_DE_ATRIBUICAO = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']);

// Nomes de tipo das bibliotecas padrão que o pré-processador não define
const TYPEDEFS_PADRAO = [
    ['bool', '_Bool'], ['size_t', 'unsigned long'], ['ssize_t', 'long'], ['ptrdiff_t', 'long'],
    ['time_t', 'long'], ['clock_t', 'long'], ['FILE', 'void'], ['wchar_t', 'int'],
    ['int8_t', 'signed char'], ['uint8_t', 'unsigned char'], ['int16_t', 'short'], ['uint16_t', 'unsigned short'],
    ['int32_t', 'int'], ['uint32_t', 'unsigned int'], ['int64_t', 'long'], ['uint64_t', 'unsigned long'],
];

class IFSCeeParser {
    constructor(tokens) {
        this.tokens = tokens;
        this.position = 0;
        this.typedefs = new Map(TYPEDEFS_PADRAO); // nome -> tipo
        this.constantesEnum = new Map();          // VERDE -> 1
        this.contadorAnonimas = 0;
    }

    peek() { return this.tokens[this.position]; }
    peekAhead(n) { return this.tokens[this.position + n] || { type: 'EOF', value: null }; }

    consume(expectedType, expectedValue = null) {
        const token = this.tokens[this.position];
        if (token.type === 'EOF') throw new Error(`[Linha ${token.line}:${token.column}] Fim de arquivo inesperado: falta ${expectedValue ? `'${expectedValue}'` : expectedType}.`);
        if (token.type !== expectedType || (expectedValue !== null && token.value !== expectedValue)) {
            const esperado = expectedValue ? `'${expectedValue}'` : ({ IDENTIFIER: 'um nome', NUMBER: 'um número', STRING: 'uma string' }[expectedType] || expectedType);
            const dica = expectedValue === ';' ? ' Faltou ponto e vírgula no fim do comando anterior?' : '';
            throw new Error(`[Linha ${token.line}:${token.column}] Esperado ${esperado}, encontrado '${token.value}'.${dica}`);
        }
        this.position++; return token;
    }

    // Verdadeiro se o próximo token é o símbolo (pontuação ou operador) pedido
    ehSimbolo(valor, token = this.peek()) {
        return !!token && (token.type === 'PUNCT' || token.type === 'OPERATOR') && token.value === valor;
    }

    // Começo de um tipo: palavra de tipo, qualificador, struct/union/enum ou nome de typedef
    ehInicioDeTipo(token, aceitaArmazenamento = true) {
        if (!token) return false;
        if (token.type === 'KEYWORD') {
            if (PALAVRAS_DE_TIPO.has(token.value) || QUALIFICADORES.has(token.value)) return true;
            if (token.value === 'struct' || token.value === 'union' || token.value === 'enum') return true;
            return aceitaArmazenamento && CLASSES_DE_ARMAZENAMENTO.has(token.value);
        }
        return token.type === 'IDENTIFIER' && this.typedefs.has(token.value);
    }

    // Compatibilidade com código antigo
    isTypeKeyword(token) { return this.ehInicioDeTipo(token); }

    // ═══════════════════════════════════════════════════════════════════
    // Tipos
    // ═══════════════════════════════════════════════════════════════════

    // Lê especificadores em qualquer ordem: const unsigned long int, static struct P, const Ponto...
    parseEspecificadores(definicoes = []) {
        const linha = this.peek().line;
        const esp = { base: null, ehConst: false, ehStatic: false, ehExtern: false, ehTypedef: false, structAnonima: null };
        const conta = { void: 0, char: 0, short: 0, int: 0, long: 0, float: 0, double: 0, signed: 0, unsigned: 0, _Bool: 0 };
        let viuPalavra = false;

        while (true) {
            const t = this.peek();
            if (t.type === 'KEYWORD') {
                if (QUALIFICADORES.has(t.value)) { this.position++; if (t.value === 'const') esp.ehConst = true; continue; }
                if (CLASSES_DE_ARMAZENAMENTO.has(t.value)) {
                    this.position++;
                    if (t.value === 'static') esp.ehStatic = true;
                    else if (t.value === 'extern') esp.ehExtern = true;
                    else if (t.value === 'typedef') esp.ehTypedef = true;
                    continue;
                }
                if (PALAVRAS_DE_TIPO.has(t.value)) {
                    if (esp.base) throw new Error(`[Linha ${t.line}] '${t.value}' não pode ser combinado com '${esp.base}'.`);
                    this.position++; conta[t.value]++; viuPalavra = true; continue;
                }
                if (t.value === 'struct' || t.value === 'union') {
                    if (esp.base || viuPalavra) throw new Error(`[Linha ${t.line}] Tipo duplicado antes de '${t.value}'.`);
                    const { tipo, anonima } = this.parseStructOuUnion(definicoes);
                    esp.base = tipo; esp.structAnonima = anonima;
                    continue;
                }
                if (t.value === 'enum') {
                    if (esp.base || viuPalavra) throw new Error(`[Linha ${t.line}] Tipo duplicado antes de 'enum'.`);
                    esp.base = this.parseEnum(definicoes);
                    continue;
                }
                break;
            }
            // Nome de typedef só conta como tipo se ainda não houver tipo
            if (t.type === 'IDENTIFIER' && !esp.base && !viuPalavra && this.typedefs.has(t.value)) {
                this.position++; esp.base = this.typedefs.get(t.value); continue;
            }
            break;
        }

        if (!esp.base) {
            if (!viuPalavra) {
                const t = this.peek();
                throw new Error(`[Linha ${t.line || linha}] Esperado um tipo, encontrado '${t.value}'.`);
            }
            esp.base = this.canonizaTipo(conta, linha);
        }
        return esp;
    }

    canonizaTipo(c, linha) {
        const sinal = c.unsigned ? 'unsigned ' : '';
        if (c.signed && c.unsigned) throw new Error(`[Linha ${linha}] 'signed' e 'unsigned' juntos.`);
        if (c.void) return 'void';
        if (c._Bool) return '_Bool';
        if (c.char) return c.unsigned ? 'unsigned char' : (c.signed ? 'signed char' : 'char');
        if (c.float) return 'float';
        if (c.double) return c.long ? 'long double' : 'double';
        if (c.short) return sinal + 'short';
        if (c.long >= 2) return sinal + 'long long';
        if (c.long === 1) return sinal + 'long';
        return sinal + 'int';
    }

    parseStructOuUnion(definicoes) {
        const tok = this.consume('KEYWORD');
        const ehUnion = tok.value === 'union';
        let nome = null;
        if (this.peek().type === 'IDENTIFIER') nome = this.consume('IDENTIFIER').value;
        let anonima = null;
        if (this.ehSimbolo('{')) {
            if (!nome) { nome = `__anonima${++this.contadorAnonimas}`; }
            const def = this.parseCorpoStruct(nome, tok.line, ehUnion, definicoes);
            definicoes.push(def);
            if (nome.startsWith('__anonima')) anonima = def;
        } else if (!nome) {
            throw new Error(`[Linha ${tok.line}] Esperado nome ou '{' depois de '${tok.value}'.`);
        }
        return { tipo: 'struct ' + nome, anonima };
    }

    parseCorpoStruct(nome, linha, ehUnion, definicoes) {
        this.consume('PUNCT', '{');
        const campos = [];
        while (!this.ehSimbolo('}')) {
            if (this.peek().type === 'EOF') throw new Error(`[Linha ${linha}] Struct '${nome}' sem '}'.`);
            const esp = this.parseEspecificadores(definicoes);
            while (true) {
                const d = this.parseDeclarador(false);
                if (d.params) throw new Error(`[Linha ${d.linha}] Funções não podem ser campos de struct.`);
                if (this.ehSimbolo(':')) { this.position++; this.parseTernario(); } // campo de bits: largura ignorada
                campos.push({
                    name: d.nome,
                    fieldType: this.tipoDoDeclarador(esp, d),
                    ehArray: d.dims.length > 0,
                    arraySizes: d.dims,
                });
                if (this.ehSimbolo(',')) { this.position++; continue; }
                break;
            }
            this.consume('PUNCT', ';');
        }
        this.consume('PUNCT', '}');
        const def = new StructDefinitionNode(nome, campos, linha);
        if (ehUnion) def.ehUnion = true;
        return def;
    }

    // enum Cor { VERMELHO, VERDE = 5, AZUL } → constantes inteiras
    parseEnum(definicoes) {
        const tok = this.consume('KEYWORD', 'enum');
        let nome = null;
        if (this.peek().type === 'IDENTIFIER') nome = this.consume('IDENTIFIER').value;
        if (this.ehSimbolo('{')) {
            this.position++;
            const itens = [];
            let valor = 0;
            while (!this.ehSimbolo('}')) {
                const n = this.consume('IDENTIFIER');
                if (this.ehSimbolo('=')) {
                    this.position++;
                    const v = this.avaliaConstante(this.parseTernario());
                    if (v === null) throw new Error(`[Linha ${n.line}] O valor de '${n.value}' precisa ser uma constante inteira.`);
                    valor = v;
                }
                this.constantesEnum.set(n.value, valor);
                itens.push({ name: n.value, value: valor });
                valor++;
                if (this.ehSimbolo(',')) { this.position++; continue; }
                break;
            }
            this.consume('PUNCT', '}');
            definicoes.push(new EnumDefinitionNode(nome, itens, tok.line));
        } else if (!nome) {
            throw new Error(`[Linha ${tok.line}] Esperado nome ou '{' depois de 'enum'.`);
        }
        return 'int';
    }

    // Declarador: ponteiros, nome, colchetes e parâmetros. Ex.: *const p, v[10], m[2][3], f(int x)
    parseDeclarador(permiteAbstrato = false) {
        const ponteiros = [];
        while (this.ehSimbolo('*')) {
            this.position++;
            const p = { ehConst: false };
            while (this.peek().type === 'KEYWORD' && QUALIFICADORES.has(this.peek().value)) {
                if (this.peek().value === 'const') p.ehConst = true;
                this.position++;
            }
            ponteiros.push(p);
        }

        let nome = null;
        let linha = this.peek().line;
        let funcao = null; // ponteiro para função: (*nome)(parâmetros)
        const dims = [];
        if (this.peek().type === 'IDENTIFIER') {
            const t = this.consume('IDENTIFIER');
            nome = t.value; linha = t.line;
        } else if (this.ehSimbolo('(') && this.ehSimbolo('*', this.peekAhead(1))) {
            this.position++;
            let ponteirosInternos = 0;
            while (this.ehSimbolo('*')) { this.position++; ponteirosInternos++; }
            if (this.peek().type === 'IDENTIFIER') { const t = this.consume('IDENTIFIER'); nome = t.value; linha = t.line; }
            else if (!permiteAbstrato) throw new Error(`[Linha ${linha}] Esperado o nome do ponteiro para função depois de '(*'.`);
            while (this.ehSimbolo('[')) {
                this.position++;
                dims.push(this.ehSimbolo(']') ? null : this.parseAtribuicao());
                this.consume('PUNCT', ']');
            }
            this.consume('PUNCT', ')');
            if (!this.ehSimbolo('(')) throw new Error(`[Linha ${linha}] Declarador entre parênteses só é suportado para ponteiro para função: (*nome)(parâmetros).`);
            funcao = { params: this.parseParametros(), ponteiros: ponteirosInternos };
        } else if (this.ehSimbolo('(') && !permiteAbstrato) {
            throw new Error(`[Linha ${linha}] Declarador entre parênteses só é suportado para ponteiro para função: (*nome)(parâmetros).`);
        } else if (!permiteAbstrato) {
            const t = this.peek();
            const dica = t.type === 'KEYWORD' ? ` '${t.value}' é palavra reservada e não pode ser nome de variável.` : '';
            throw new Error(`[Linha ${t.line}:${t.column}] Esperado o nome da variável, encontrado '${t.value}'.${dica}`);
        }

        let params = null;
        if (nome !== null && !funcao && this.ehSimbolo('(')) params = this.parseParametros();

        while (this.ehSimbolo('[')) {
            this.position++;
            if (this.ehSimbolo(']')) dims.push(null);
            else dims.push(this.parseAtribuicao());
            this.consume('PUNCT', ']');
        }
        return { nome, linha, ponteiros, dims, params, funcao };
    }

    // Tipo completo de um declarador, sem os colchetes: inclui ponteiro para função
    tipoDoDeclarador(esp, d) {
        const base = this.montaTipo(esp, d.ponteiros);
        if (!d.funcao) return base;
        const params = d.funcao.params.map((p) => p.type);
        if (d.funcao.params.variadico) params.push('...');
        return `${base} (${params.join(', ')})` + ' *'.repeat(d.funcao.ponteiros);
    }

    parseParametros() {
        this.consume('PUNCT', '(');
        const params = [];
        if (this.ehSimbolo(')')) { this.position++; params.semPrototipo = true; return params; }
        // f(void): sem parâmetros
        if (this.peek().type === 'KEYWORD' && this.peek().value === 'void' && this.ehSimbolo(')', this.peekAhead(1))) {
            this.position += 2;
            return params;
        }
        while (true) {
            if (this.ehSimbolo('...')) { this.position++; params.variadico = true; break; }
            const esp = this.parseEspecificadores();
            const d = this.parseDeclarador(true);
            let tipo = this.tipoDoDeclarador(esp, d);
            // Parâmetro com tipo de array vindo de typedef decai para ponteiro
            const doTypedef = tipo.match(/^(.*?)\[(\d+)\]((?:\[\d+\])*)$/);
            if (doTypedef && d.dims.length === 0) tipo = doTypedef[1].trim() + doTypedef[3] + ' *';
            if (d.dims.length > 0) {
                // int v[] → int *;  int m[][3] → int[3] *
                const resto = d.dims.slice(1).map((e) => {
                    const n = e === null ? null : this.avaliaConstante(e);
                    if (n === null) throw new Error(`[Linha ${d.linha}] Só a primeira dimensão de um parâmetro array pode ficar vazia.`);
                    return `[${n}]`;
                });
                tipo = tipo + resto.join('') + ' *';
            }
            params.push({ type: tipo, name: d.nome });
            if (this.ehSimbolo(',')) { this.position++; continue; }
            break;
        }
        this.consume('PUNCT', ')');
        return params;
    }

    // Monta o tipo como texto: "const char *", "int * const", "struct P *"
    montaTipo(esp, ponteiros) {
        let tipo = esp.base;
        if (esp.ehConst) tipo = /\*\s*$/.test(tipo) ? tipo + ' const' : 'const ' + tipo;
        for (const p of ponteiros) {
            tipo += ' *';
            if (p.ehConst) tipo += ' const';
        }
        return tipo;
    }

    // Nome de tipo em cast e sizeof: (int *), (struct P), sizeof(char[10])
    parseNomeDeTipo() {
        const esp = this.parseEspecificadores([]);
        const d = this.parseDeclarador(true);
        let tipo = this.tipoDoDeclarador(esp, d);
        for (const e of d.dims) {
            const n = e === null ? null : this.avaliaConstante(e);
            if (n === null) throw new Error(`[Linha ${d.linha}] Tamanho de array em nome de tipo precisa ser constante.`);
            tipo += `[${n}]`;
        }
        return tipo;
    }

    // Avalia expressões constantes inteiras durante a análise (enum, dimensões)
    avaliaConstante(no) {
        if (!no) return null;
        switch (no.type) {
            // Constantes enormes (BigInt) não servem para enum nem tamanho de array: vira Number
            case 'Literal': return no.rawType === 'NUMBER' ? Number(no.value) : null;
            case 'CastExpression': return this.avaliaConstante(no.argument);
            case 'UnaryExpression': {
                const v = this.avaliaConstante(no.argument);
                if (v === null) return null;
                switch (no.operator) {
                    case '-': return -v;
                    case '+': return v;
                    case '~': return ~v;
                    case '!': return v ? 0 : 1;
                }
                return null;
            }
            case 'BinaryExpression': {
                const a = this.avaliaConstante(no.left), b = this.avaliaConstante(no.right);
                if (a === null || b === null) return null;
                switch (no.operator) {
                    case '+': return a + b; case '-': return a - b; case '*': return a * b;
                    case '/': return b === 0 ? null : Math.trunc(a / b);
                    case '%': return b === 0 ? null : a % b;
                    case '<<': return a << b; case '>>': return a >> b;
                    case '&': return a & b; case '|': return a | b; case '^': return a ^ b;
                    case '==': return a === b ? 1 : 0; case '!=': return a !== b ? 1 : 0;
                    case '<': return a < b ? 1 : 0; case '>': return a > b ? 1 : 0;
                    case '<=': return a <= b ? 1 : 0; case '>=': return a >= b ? 1 : 0;
                    case '&&': return a && b ? 1 : 0; case '||': return a || b ? 1 : 0;
                }
                return null;
            }
            case 'TernaryExpression': {
                const c = this.avaliaConstante(no.condition);
                if (c === null) return null;
                return this.avaliaConstante(c ? no.consequent : no.alternate);
            }
        }
        return null;
    }

    // ═══════════════════════════════════════════════════════════════════
    // Declarações
    // ═══════════════════════════════════════════════════════════════════

    parse() {
        const program = new ProgramNode();
        while (this.peek().type !== 'EOF') {
            const decl = this.parseTopLevel();
            if (decl && decl.type !== 'EmptyStatement') program.body.push(decl);
        }
        return program;
    }

    parseTopLevel() {
        const t = this.peek();
        if (this.ehSimbolo(';')) { this.position++; return null; }
        if (this.ehInicioDeTipo(t)) return this.parseDeclaracao('topo');
        // main() sem tipo de retorno (int implícito, comum em material antigo)
        if (t.type === 'IDENTIFIER' && this.ehSimbolo('(', this.peekAhead(1))) {
            const d = this.parseDeclarador(false);
            const corpo = this.parseBlockStatement();
            return new FunctionDeclarationNode('int', d.nome, d.params, corpo, d.linha);
        }
        throw new Error(`[Linha ${t.line}] Esperado uma declaração ou função, encontrado '${t.value}'.`);
    }

    // Declaração completa: especificadores + lista de declaradores, ou definição de função
    parseDeclaracao(contexto) {
        const linha = this.peek().line;
        const definicoes = [];
        const esp = this.parseEspecificadores(definicoes);
        const nos = [...definicoes];

        // Só a definição: struct P { ... };  enum E { ... };
        if (this.ehSimbolo(';')) {
            this.position++;
            return this.agrupa(nos, linha);
        }

        const declaracoes = [];
        let primeiro = true;
        while (true) {
            const d = this.parseDeclarador(false);

            if (d.params !== null) {
                const tipoRetorno = this.montaTipo(esp, d.ponteiros);
                if (primeiro && this.ehSimbolo('{')) {
                    if (contexto !== 'topo') throw new Error(`[Linha ${d.linha}] A função '${d.nome}' não pode ser definida dentro de outra função.`);
                    const corpo = this.parseBlockStatement();
                    nos.push(new FunctionDeclarationNode(tipoRetorno, d.nome, d.params, corpo, d.linha));
                    return this.agrupa(nos, linha);
                }
                const prototipo = new FunctionDeclarationNode(tipoRetorno, d.nome, d.params, null, d.linha);
                prototipo.ehPrototipo = true;
                declaracoes.push(prototipo);
            } else if (esp.ehTypedef) {
                // typedef struct { ... } Ponto;  → a struct anônima ganha o nome do typedef
                if (esp.structAnonima && d.ponteiros.length === 0 && primeiro) {
                    const antigo = esp.base;
                    esp.structAnonima.structName = d.nome;
                    esp.base = 'struct ' + d.nome;
                    esp.structAnonima = null;
                    for (const [k, v] of this.typedefs) if (v === antigo) this.typedefs.set(k, esp.base);
                }
                let tipo = this.tipoDoDeclarador(esp, d);
                for (const e of d.dims) {
                    const n = e === null ? null : this.avaliaConstante(e);
                    if (n === null) throw new Error(`[Linha ${d.linha}] O tamanho do array no typedef '${d.nome}' precisa ser constante.`);
                    tipo += `[${n}]`;
                }
                this.typedefs.set(d.nome, tipo);
                declaracoes.push(new TypedefNode(tipo, d.nome, tipo.startsWith('struct '), null, d.linha));
            } else {
                declaracoes.push(this.criaDeclaracaoDeVariavel(esp, d));
            }

            primeiro = false;
            if (this.ehSimbolo(',')) { this.position++; continue; }
            break;
        }
        this.consume('PUNCT', ';');
        nos.push(...declaracoes);
        return this.agrupa(nos, linha);
    }

    agrupa(nos, linha) {
        if (nos.length === 0) return new EmptyStatementNode(linha);
        if (nos.length === 1) return nos[0];
        return new DeclarationListNode(nos, linha);
    }

    criaDeclaracaoDeVariavel(esp, d) {
        let tipo = this.tipoDoDeclarador(esp, d);
        if (tipo === 'void' || tipo === 'const void') throw new Error(`[Linha ${d.linha}] A variável '${d.nome}' não pode ser do tipo void.`);
        let init = null;
        if (this.ehSimbolo('=')) { this.position++; init = this.parseInicializador(); }

        // typedef int Vetor[10]; Vetor v;  →  int v[10]
        let dims = d.dims;
        const doTypedef = tipo.match(/^(.*?)((?:\[\d+\])+)$/);
        if (doTypedef) {
            tipo = doTypedef[1].trim();
            const extras = [...doTypedef[2].matchAll(/\[(\d+)\]/g)].map((m) => new LiteralNode(Number(m[1]), 'NUMBER', d.linha, 'int'));
            dims = [...d.dims, ...extras];
        }

        let no;
        if (dims.length > 0) {
            no = new ArrayDeclarationNode(tipo, d.nome, dims, d.linha, init);
        } else if (/^(const )?struct /.test(tipo) && !tipo.includes('*')) {
            const nomeStruct = tipo.replace(/^const /, '').replace('struct ', '').trim();
            no = new StructDeclarationNode(nomeStruct, d.nome, init, tipo, d.linha);
        } else {
            no = new VariableDeclarationNode(tipo, d.nome, init, d.linha);
        }
        if (esp.ehStatic) no.ehStatic = true;
        if (esp.ehExtern) no.ehExtern = true;
        return no;
    }

    parseInicializador() {
        if (this.ehSimbolo('{')) return this.parseListaInicializadora();
        return this.parseAtribuicao();
    }

    parseListaInicializadora() {
        const linha = this.peek().line;
        this.consume('PUNCT', '{');
        const values = [];
        while (!this.ehSimbolo('}')) {
            let designator = null;
            if (this.ehSimbolo('.')) {
                this.position++;
                designator = this.consume('IDENTIFIER').value;
                this.consume('OPERATOR', '=');
            } else if (this.ehSimbolo('[')) {
                this.position++;
                const indice = this.parseTernario();
                this.consume('PUNCT', ']');
                this.consume('OPERATOR', '=');
                designator = { indice };
            }
            values.push({ designator, value: this.parseInicializador() });
            if (this.ehSimbolo(',')) { this.position++; continue; }
            break;
        }
        this.consume('PUNCT', '}');
        return new StructInitializerNode(values, linha);
    }

    // Compatibilidade: chamadas antigas
    parseStructInitializer() { return this.parseListaInicializadora(); }
    parseStructInitializerOrExpr() { return this.parseInicializador(); }

    // ═══════════════════════════════════════════════════════════════════
    // Comandos
    // ═══════════════════════════════════════════════════════════════════

    parseBlockStatement() {
        this.consume('PUNCT', '{');
        const statements = [];
        while (!this.ehSimbolo('}')) {
            if (this.peek().type === 'EOF') throw new Error(`[Linha ${this.peek().line}] Fim de arquivo inesperado: falta '}'.`);
            const s = this.parseStatement();
            if (s) statements.push(s);
        }
        this.consume('PUNCT', '}');
        return statements;
    }

    // Corpo de if/while/for: bloco ou um comando só
    parseCorpo() {
        return this.ehSimbolo('{') ? this.parseBlockStatement() : [this.parseStatement()];
    }

    parseStatement() {
        const token = this.peek();

        if (this.ehSimbolo(';')) { this.position++; return new EmptyStatementNode(token.line); }
        if (this.ehSimbolo('{')) return new BlockStatementNode(this.parseBlockStatement(), token.line);
        if (this.ehInicioDeTipo(token)) return this.parseDeclaracao('bloco');

        if (token.type === 'KEYWORD') {
            switch (token.value) {
                case 'if': return this.parseIfStatement();
                case 'while': return this.parseWhileStatement();
                case 'for': return this.parseForStatement();
                case 'do': return this.parseDoWhileStatement();
                case 'switch': return this.parseSwitchStatement();
                case 'break': this.position++; this.consume('PUNCT', ';'); return new BreakStatementNode(token.line);
                case 'continue': this.position++; this.consume('PUNCT', ';'); return new ContinueStatementNode(token.line);
                case 'return': return this.parseReturnStatement();
                case 'case': case 'default':
                    throw new Error(`[Linha ${token.line}] '${token.value}' fora de um switch.`);
                case 'goto':
                    throw new Error(`[Linha ${token.line}] 'goto' não é suportado pelo IFSCee. Use um laço (while, for) ou break.`);
            }
        }
        if (token.type === 'IDENTIFIER') {
            const seguinte = this.tokens[this.position + 1];
            // 'nome:' no começo de um comando é um rótulo de goto
            if (this.ehSimbolo(':', seguinte)) {
                throw new Error(`[Linha ${token.line}] Rótulos como '${token.value}:' (usados com goto) não são suportados pelo IFSCee. Use um laço (while, for) ou break.`);
            }
            if (token.value === 'va_list') {
                throw new Error(`[Linha ${token.line}] Funções com número variável de argumentos (va_list, va_start, va_arg, de <stdarg.h>) não são suportadas pelo IFSCee.`);
            }
        }
        const expr = this.parseExpression();
        this.consume('PUNCT', ';');
        return new ExpressionStatementNode(expr, expr.line || token.line);
    }

    parseSwitchStatement() {
        const line = this.peek().line;
        this.consume('KEYWORD', 'switch');
        this.consume('PUNCT', '(');
        const discriminant = this.parseExpression();
        this.consume('PUNCT', ')');
        this.consume('PUNCT', '{');

        const cases = [];
        const fimDoCaso = () => {
            const t = this.peek();
            return t.type === 'EOF' || this.ehSimbolo('}') || (t.type === 'KEYWORD' && (t.value === 'case' || t.value === 'default'));
        };

        while (!this.ehSimbolo('}') && this.peek().type !== 'EOF') {
            const t = this.peek();
            if (t.type === 'KEYWORD' && t.value === 'case') {
                this.position++;
                const test = this.parseTernario();
                this.consume('OPERATOR', ':');
                const consequent = [];
                while (!fimDoCaso()) consequent.push(this.parseStatement());
                cases.push({ test, consequent });
            } else if (t.type === 'KEYWORD' && t.value === 'default') {
                this.position++;
                this.consume('OPERATOR', ':');
                const consequent = [];
                while (!fimDoCaso()) consequent.push(this.parseStatement());
                cases.push({ test: null, consequent });
            } else {
                throw new Error(`[Linha ${t.line}] Esperado 'case' ou 'default' dentro do switch.`);
            }
        }

        this.consume('PUNCT', '}');
        return new SwitchStatementNode(discriminant, cases, line);
    }

    parseIfStatement() {
        const ifToken = this.consume('KEYWORD', 'if');
        this.consume('PUNCT', '('); const cond = this.parseExpression(); this.consume('PUNCT', ')');
        const cons = this.parseCorpo();
        let alt = null;
        if (this.peek().type === 'KEYWORD' && this.peek().value === 'else') {
            this.position++;
            alt = this.parseCorpo();
        }
        return new IfStatementNode(cond, cons, alt, ifToken.line);
    }

    parseWhileStatement() {
        const wToken = this.consume('KEYWORD', 'while');
        this.consume('PUNCT', '('); const cond = this.parseExpression(); this.consume('PUNCT', ')');
        return new WhileStatementNode(cond, this.parseCorpo(), wToken.line);
    }

    parseDoWhileStatement() {
        const doToken = this.consume('KEYWORD', 'do');
        const body = this.parseCorpo();
        this.consume('KEYWORD', 'while'); this.consume('PUNCT', '(');
        const cond = this.parseExpression();
        this.consume('PUNCT', ')'); this.consume('PUNCT', ';');
        return new DoWhileStatementNode(body, cond, doToken.line);
    }

    parseForStatement() {
        const forToken = this.consume('KEYWORD', 'for');
        this.consume('PUNCT', '(');
        let init = null;
        if (this.ehSimbolo(';')) this.position++;
        else if (this.ehInicioDeTipo(this.peek())) init = this.parseDeclaracao('for');
        else { init = this.parseExpression(); this.consume('PUNCT', ';'); }
        let cond = null; if (!this.ehSimbolo(';')) cond = this.parseExpression(); this.consume('PUNCT', ';');
        let inc = null; if (!this.ehSimbolo(')')) inc = this.parseExpression(); this.consume('PUNCT', ')');
        const body = this.parseCorpo();
        return new ForStatementNode(init, cond, inc, body, forToken.line);
    }

    parseReturnStatement() {
        const rToken = this.consume('KEYWORD', 'return');
        if (this.ehSimbolo(';')) {
            this.position++;
            return new ReturnStatementNode(null, rToken.line);
        }
        const expr = this.parseExpression(); this.consume('PUNCT', ';');
        return new ReturnStatementNode(expr, rToken.line);
    }

    // ═══════════════════════════════════════════════════════════════════
    // Expressões (com precedência)
    // ═══════════════════════════════════════════════════════════════════

    // Nível mais baixo: operador vírgula
    parseExpression() {
        const primeira = this.parseAtribuicao();
        if (!this.ehSimbolo(',')) return primeira;
        const expressoes = [primeira];
        while (this.ehSimbolo(',')) { this.position++; expressoes.push(this.parseAtribuicao()); }
        return new CommaExpressionNode(expressoes, primeira.line);
    }

    parseAtribuicao() {
        const esquerda = this.parseTernario();
        const t = this.peek();
        if (t.type === 'OPERATOR' && OPERADORES_DE_ATRIBUICAO.has(t.value)) {
            this.position++;
            return new AssignmentExpressionNode(esquerda, t.value, this.parseAtribuicao(), esquerda.line || t.line);
        }
        return esquerda;
    }

    parseTernario() {
        const cond = this.parseLogicalOr();
        if (this.ehSimbolo('?')) {
            this.position++;
            const consequente = this.parseExpression();
            this.consume('OPERATOR', ':');
            const alternativa = this.parseTernario();
            return new TernaryExpressionNode(cond, consequente, alternativa, cond.line);
        }
        return cond;
    }
    parseTernary() { return this.parseTernario(); }

    // Níveis binários, do menos para o mais prioritário
    parseNivelBinario(operadores, proximo) {
        let left = proximo();
        while (this.peek().type === 'OPERATOR' && operadores.includes(this.peek().value)) {
            const op = this.consume('OPERATOR');
            left = new BinaryExpressionNode(left, op.value, proximo(), op.line);
        }
        return left;
    }

    parseLogicalOr() { return this.parseNivelBinario(['||'], () => this.parseLogicalAnd()); }
    parseLogicalAnd() { return this.parseNivelBinario(['&&'], () => this.parseBitwiseOr()); }
    parseBitwiseOr() { return this.parseNivelBinario(['|'], () => this.parseBitwiseXor()); }
    parseBitwiseXor() { return this.parseNivelBinario(['^'], () => this.parseBitwiseAnd()); }
    parseBitwiseAnd() { return this.parseNivelBinario(['&'], () => this.parseEquality()); }
    parseEquality() { return this.parseNivelBinario(['==', '!='], () => this.parseRelational()); }
    parseRelational() { return this.parseNivelBinario(['<', '>', '<=', '>='], () => this.parseShift()); }
    parseShift() { return this.parseNivelBinario(['<<', '>>'], () => this.parseAdditive()); }
    parseAdditive() { return this.parseNivelBinario(['+', '-'], () => this.parseMultiplicative()); }
    parseMultiplicative() { return this.parseNivelBinario(['*', '/', '%'], () => this.parseUnary()); }

    parseUnary() {
        const token = this.peek();

        if (token.type === 'KEYWORD' && token.value === 'sizeof') {
            this.position++;
            if (this.ehSimbolo('(') && this.ehInicioDeTipo(this.peekAhead(1), false)) {
                this.position++;
                const tipo = this.parseNomeDeTipo();
                this.consume('PUNCT', ')');
                return new UnaryExpressionNode('sizeof', new TypeNameNode(tipo), token.line);
            }
            return new UnaryExpressionNode('sizeof', this.parseUnary(), token.line);
        }

        // Cast (tipo)expr ou literal composto (tipo){...}
        if (this.ehSimbolo('(') && this.ehInicioDeTipo(this.peekAhead(1), false)) {
            this.position++;
            const tipo = this.parseNomeDeTipo();
            this.consume('PUNCT', ')');
            if (this.ehSimbolo('{')) {
                const initializer = this.parseListaInicializadora();
                return this.parsePosfixoDe({ type: 'CompoundLiteral', castType: tipo, initializer, line: token.line });
            }
            return new CastExpressionNode(tipo, this.parseUnary(), token.line);
        }

        if (token.type === 'OPERATOR' && ['&', '*', '!', '~', '++', '--'].includes(token.value)) {
            this.position++;
            const no = new UnaryExpressionNode(token.value, this.parseUnary(), token.line);
            if (token.value === '++' || token.value === '--') no.ehPrefixo = true;
            return no;
        }

        if (token.type === 'OPERATOR' && (token.value === '+' || token.value === '-')) {
            this.position++;
            const operando = this.parseUnary();
            if (token.value === '-' && operando.type === 'Literal' && operando.rawType === 'NUMBER') {
                return new LiteralNode(-operando.value, 'NUMBER', token.line, operando.tipo);
            }
            return new UnaryExpressionNode(token.value, operando, token.line);
        }

        return this.parsePostfix();
    }

    parsePostfix() { return this.parsePosfixoDe(this.parsePrimary()); }

    parsePosfixoDe(left) {
        while (true) {
            const t = this.peek();
            if (this.ehSimbolo('[')) {
                this.position++;
                const indice = this.parseExpression();
                this.consume('PUNCT', ']');
                left = new IndexExpressionNode(left, [indice], left.line || t.line);
            } else if (this.ehSimbolo('(')) {
                this.position++;
                const args = [];
                if (!this.ehSimbolo(')')) {
                    while (true) {
                        args.push(this.parseAtribuicao());
                        if (this.ehSimbolo(',')) { this.position++; continue; }
                        break;
                    }
                }
                if (!this.ehSimbolo(')')) {
                    const prox = this.peek();
                    throw new Error(`[Linha ${prox.line}] Esperado ',' ou ')' na chamada, encontrado '${prox.value}'.`);
                }
                this.position++;
                left = new CallExpressionNode(left, args, left.line || t.line);
            } else if (this.ehSimbolo('.')) {
                this.position++;
                const field = this.consume('IDENTIFIER').value;
                left = new MemberExpressionNode(left, field, false, left.line || t.line);
            } else if (this.ehSimbolo('->')) {
                this.position++;
                const field = this.consume('IDENTIFIER').value;
                left = new MemberExpressionNode(left, field, true, left.line || t.line);
            } else if (t.type === 'OPERATOR' && (t.value === '++' || t.value === '--')) {
                this.position++;
                left = new UnaryExpressionNode(t.value, left, t.line);
                left.ehPrefixo = false;
            } else {
                break;
            }
        }
        return left;
    }

    // Tipo de um literal numérico conforme a norma: 5 → int, 5.0 → double, 5.0f → float, 5u → unsigned int
    tipoDoNumero(t) {
        if (t.isChar) return 'int';
        const literal = String(t.literal !== undefined ? t.literal : t.value);
        const sufixo = String(t.suffix || '').toLowerCase();
        const ehHex = /^0[xX]/.test(literal);
        const corpo = literal.slice(0, literal.length - (t.suffix ? t.suffix.length : 0));
        if (!ehHex && (/[.eE]/.test(corpo) || sufixo.includes('f'))) {
            if (sufixo.includes('f')) return 'float';
            return sufixo.includes('l') ? 'long double' : 'double';
        }
        // O primeiro tipo da lista em que o valor cabe (C99 6.4.4.1). Decimal sem u só vai
        // para tipos com sinal; hexadecimal e octal também tentam os sem sinal.
        const ehUnsigned = sufixo.includes('u');
        const longs = (sufixo.match(/l/g) || []).length;
        const decimal = !ehHex && !/^0[0-7bB]/.test(literal);
        const base = ['int', 'long', 'long long'].slice(Math.min(longs, 2));
        const candidatos = [];
        for (const tipo of base) {
            if (!ehUnsigned) candidatos.push(tipo);
            if (ehUnsigned || !decimal) candidatos.push('unsigned ' + tipo);
        }
        for (const tipo of candidatos) if (t.value <= LIMITE_DO_TIPO[tipo]) return tipo;
        // Grande demais até para long long: o gcc avisa e usa um tipo sem sinal
        return longs >= 2 ? 'unsigned long long' : 'unsigned long';
    }

    parsePrimary() {
        const token = this.peek();

        if (token.type === 'IDENTIFIER') {
            this.position++;
            if (token.value === 'NULL') return new LiteralNode(0, 'NUMBER', token.line, 'void *');
            if (token.value === 'true') return new LiteralNode(1, 'NUMBER', token.line, 'int');
            if (token.value === 'false') return new LiteralNode(0, 'NUMBER', token.line, 'int');
            if (this.constantesEnum.has(token.value)) return new LiteralNode(this.constantesEnum.get(token.value), 'NUMBER', token.line, 'int');
            return new IdentifierNode(token.value, token.line);
        }

        if (token.type === 'NUMBER') {
            this.position++;
            const literal = new LiteralNode(token.value, 'NUMBER', token.line, this.tipoDoNumero(token));
            if (token.isChar) literal.ehChar = true;
            return literal;
        }

        if (token.type === 'STRING') {
            this.position++;
            let valor = token.value;
            let bytes = token.bytes ? [...token.bytes] : null;
            let codigos = token.codigos ? [...token.codigos] : null;
            let largo = !!token.isWide;
            // Literais vizinhos viram um só: "ab" "cd" → "abcd"
            while (this.peek().type === 'STRING') {
                const t = this.consume('STRING');
                valor += t.value;
                if (bytes && t.bytes) bytes.push(...t.bytes); else bytes = null;
                if (t.isWide) largo = true;
                if (codigos || t.codigos) codigos = [...(codigos || []), ...(t.codigos || [...t.value].map((c) => c.codePointAt(0)))];
            }
            const literal = new LiteralNode(valor, 'STRING', token.line);
            if (bytes) literal.bytes = bytes;
            if (largo) { literal.ehLargo = true; literal.codigos = codigos || [...valor].map((c) => c.codePointAt(0)); }
            return literal;
        }

        if (this.ehSimbolo('(')) {
            this.position++;
            const expr = this.parseExpression();
            this.consume('PUNCT', ')');
            return expr;
        }

        if (token.type === 'EOF') throw new Error(`[Linha ${token.line}] Fim de arquivo inesperado no meio de uma expressão.`);
        throw new Error(`[Linha ${token.line}] Expressão inválida iniciada com '${token.value}'.`);
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { IFSCeeParser };
}
