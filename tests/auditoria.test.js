import { describe, test, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const casos = require('./auditoria/casos.js');
const { runC } = require('./helpers/run-interpreter.js');
const { rodaGccDetalhado } = require('./helpers/run-gcc.js');

// Programas da auditoria de 28/11/2026. Casos com falhaConhecida usam test.fails:
// passam enquanto o bug existir e falham de propósito quando ele for corrigido,
// avisando que é hora de trocar falhaConhecida para false em tests/auditoria/casos.js.
describe('auditoria: programas de aluno comparados com o gcc', () => {
    for (const caso of casos) {
        const nome = `${caso.id} — ${caso.desc} [${caso.achado}]`;
        const executa = caso.falhaConhecida ? test.fails : test;
        executa(nome, () => verificaCaso(caso));
    }
});

function verificaCaso(caso) {
    const entrada = caso.entrada || '';
    const ifscee = runC(caso.code, entrada);

    if (caso.espera === 'aviso') {
        expect(ifscee.erro, 'o programa deveria rodar até o fim').toBeNull();
        expect(ifscee.avisos.length, 'o IFSCee deveria avisar').toBeGreaterThan(0);
        if (caso.avisoContem) expect(ifscee.avisos.join('\n')).toContain(caso.avisoContem);
        return;
    }

    if (caso.espera === 'erro') {
        expect(ifscee.erro, 'o IFSCee deveria acusar erro').toBeTruthy();
        if (caso.erroContem) expect(ifscee.erro).toContain(caso.erroContem);
        return;
    }

    const gcc = rodaGccDetalhado(caso.code, entrada);
    if (!gcc.compilou || gcc.sinal) {
        throw new Error(`o gcc não executou ${caso.id}: ${gcc.erro}`);
    }
    expect(ifscee.erro).toBeNull();
    expect(ifscee.stdout).toBe(gcc.stdout);
}
