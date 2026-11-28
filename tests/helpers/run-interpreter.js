const { IFSCeePreprocessor } = require('../../ifscee/preprocessor.js');
const { IFSCeeLexer } = require('../../ifscee/lexer.js');
const { IFSCeeParser } = require('../../ifscee/parser.js');
const { IFSCeeInterpreter } = require('../../ifscee/interpreter.js');

// Executa o programa no IFSCee e devolve a saída como texto puro,
// o código de saída e a mensagem de erro (de pré-processamento, léxico,
// parser ou execução), ou null quando não houve erro.
function runC(source) {
    let ast;
    try {
        const processed = new IFSCeePreprocessor(source).process();
        const tokens = new IFSCeeLexer(processed).tokenize();
        ast = new IFSCeeParser(tokens).parse();
    } catch (e) {
        return { stdout: '', exitCode: null, erro: e.message };
    }

    const gen = new IFSCeeInterpreter(ast).interpret();
    let stdout = '';
    let exitCode = 0;
    let erro = null;
    let steps = 0;
    const MAX_STEPS = 500000;

    try {
        let step = gen.next();
        while (!step.done) {
            const v = step.value;
            if (v && v.type === 'TERMINAL_PRINT') stdout += v.output;
            else if (v && v.type === 'PROGRAM_END') exitCode = v.exitCode;
            else if (v && v.type === 'ERROR') erro = v.message;
            if (++steps > MAX_STEPS) throw new Error(`Interpreter exceeded ${MAX_STEPS} steps`);
            step = gen.next();
        }
    } catch (e) {
        if (!/^__EXIT_/.test(e.message)) erro = e.message;
    }

    return { stdout, exitCode, erro };
}

module.exports = { runC };
