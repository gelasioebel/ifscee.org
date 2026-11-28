const { execFileSync, spawnSync } = require('child_process');
const { mkdtempSync, writeFileSync, rmSync } = require('fs');
const { join } = require('path');
const { tmpdir } = require('os');

function runGcc(sourcePath, stdin = '') {
    const dir = mkdtempSync(join(tmpdir(), 'ifscee-gcc-'));
    const bin = join(dir, 'prog');
    try {
        execFileSync('gcc', ['-O0', '-std=c99', '-w', sourcePath, '-o', bin, '-lm'], {
            stdio: ['ignore', 'pipe', 'pipe']
        });
        const out = execFileSync(bin, [], {
            input: stdin,
            encoding: 'utf8',
            timeout: 5000,
            stdio: ['pipe', 'pipe', 'pipe']
        });
        return { stdout: out };
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

// Compila e executa um código-fonte sem lançar exceção.
// Devolve se compilou, a saída padrão, o sinal (SIGSEGV, SIGFPE...) e o código de saída.
function rodaGccDetalhado(codigo, entrada = '') {
    const dir = mkdtempSync(join(tmpdir(), 'ifscee-gcc-'));
    const fonte = join(dir, 'prog.c');
    const binario = join(dir, 'prog');
    try {
        writeFileSync(fonte, codigo);
        const compilacao = spawnSync('gcc', ['-O0', '-std=c99', '-w', fonte, '-o', binario, '-lm'], {
            encoding: 'utf8'
        });
        if (compilacao.status !== 0) {
            return { compilou: false, stdout: '', sinal: null, codigoSaida: null, erro: compilacao.stderr };
        }
        const execucao = spawnSync(binario, [], { input: entrada, encoding: 'utf8', timeout: 5000 });
        return {
            compilou: true,
            stdout: execucao.stdout,
            sinal: execucao.signal,
            codigoSaida: execucao.status,
            erro: execucao.signal ? `sinal ${execucao.signal}` : null
        };
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

module.exports = { runGcc, rodaGccDetalhado };
