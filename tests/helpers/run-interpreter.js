const { IFSCeePreprocessor } = require('../../ifscee/preprocessor.js');
const { IFSCeeLexer } = require('../../ifscee/lexer.js');
const { IFSCeeParser } = require('../../ifscee/parser.js');
const { IFSCeeInterpreter } = require('../../ifscee/interpreter.js');

// Executa o programa no IFSCee e devolve a saída padrão como texto puro,
// a saída de erro (stderr), o código de saída, a mensagem de erro (de
// pré-processamento, léxico, parser ou execução), ou null quando não houve erro,
// e os avisos (pré-processador, léxico e execução), como textos.
// 'entrada' é o conteúdo da entrada padrão; quando acaba, scanf e getchar recebem EOF.
// opcoes.arquivos: arquivos que o programa encontra (nome → texto), como os do painel Arquivos.
// Devolve também os arquivos no fim da execução (nome → texto).
function runC(source, entrada = '', opcoes = {}) {
    let ast;
    const avisos = [];
    try {
        const pre = new IFSCeePreprocessor(source);
        const processed = pre.process();
        for (const a of pre.avisos) avisos.push(`[Linha ${a.linha}] ${a.mensagem}`);
        const lexer = new IFSCeeLexer(processed);
        const tokens = lexer.tokenize();
        for (const a of lexer.avisos) avisos.push(`[Linha ${a.linha}] ${a.mensagem}`);
        ast = new IFSCeeParser(tokens).parse();
    } catch (e) {
        return { stdout: '', stderr: '', exitCode: null, erro: e.message, avisos, arquivos: { ...(opcoes.arquivos || {}) } };
    }

    const interpretador = new IFSCeeInterpreter(ast, { entrada, arquivos: opcoes.arquivos });
    const gen = interpretador.interpret();
    let stdout = '';
    let stderr = '';
    let exitCode = 0;
    let erro = null;
    let steps = 0;
    const MAX_STEPS = 500000;

    try {
        let step = gen.next();
        while (!step.done) {
            const v = step.value;
            if (v && v.type === 'TERMINAL_PRINT') {
                if (v.fluxo === 'stderr') stderr += v.output;
                else stdout += v.output;
            } else if (v && v.type === 'PROGRAM_END') exitCode = v.exitCode;
            else if (v && v.type === 'ERROR') erro = v.message;
            else if (v && v.type === 'AVISO') avisos.push(v.mensagem);
            if (++steps > MAX_STEPS) throw new Error(`Interpreter exceeded ${MAX_STEPS} steps`);
            step = gen.next();
        }
    } catch (e) {
        if (!/^__EXIT_/.test(e.message)) erro = e.message;
    }

    const arquivos = {};
    const bytesDosArquivos = {};
    for (const [nome, bytes] of interpretador.memory.arquivos) {
        arquivos[nome] = new TextDecoder().decode(Uint8Array.from(bytes));
        bytesDosArquivos[nome] = Buffer.from(bytes).toString('hex');
    }
    return { stdout, stderr, exitCode, erro, avisos, arquivos, bytesDosArquivos };
}

module.exports = { runC };
