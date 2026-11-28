const { execFileSync, spawnSync } = require('child_process');
const { mkdtempSync, writeFileSync, rmSync, mkdirSync, readdirSync, readFileSync, statSync } = require('fs');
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
// opcoes.arquivos: arquivos (nome → texto) criados na pasta onde o programa roda; a resposta
// traz os arquivos da pasta no fim da execução, para comparar com os do IFSCee.
function rodaGccDetalhado(codigo, entrada = '', opcoes = {}) {
    const dir = mkdtempSync(join(tmpdir(), 'ifscee-gcc-'));
    const fonte = join(dir, 'prog.c');
    const binario = join(dir, 'prog');
    const pasta = join(dir, 'trabalho');
    mkdirSync(pasta);
    // Conteúdo em texto, ou Buffer/Uint8Array para arquivos binários
    for (const [nome, conteudo] of Object.entries(opcoes.arquivos || {})) writeFileSync(join(pasta, nome), conteudo);
    try {
        writeFileSync(fonte, codigo);
        const compilacao = spawnSync('gcc', ['-O0', '-std=c99', '-w', fonte, '-o', binario, '-lm'], {
            encoding: 'utf8'
        });
        if (compilacao.status !== 0) {
            return { compilou: false, stdout: '', sinal: null, codigoSaida: null, erro: compilacao.stderr };
        }
        const execucao = spawnSync(binario, [], { input: entrada, encoding: 'utf8', timeout: 5000, cwd: pasta });
        const arquivos = {};
        const bytesDosArquivos = {};
        for (const nome of readdirSync(pasta)) {
            if (!statSync(join(pasta, nome)).isFile()) continue;
            const conteudo = readFileSync(join(pasta, nome));
            arquivos[nome] = conteudo.toString('utf8');
            bytesDosArquivos[nome] = conteudo.toString('hex');
        }
        return {
            compilou: true,
            stdout: execucao.stdout,
            stderr: execucao.stderr,
            sinal: execucao.signal,
            codigoSaida: execucao.status,
            erro: execucao.signal ? `sinal ${execucao.signal}` : null,
            arquivos,
            bytesDosArquivos
        };
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

module.exports = { runGcc, rodaGccDetalhado };
