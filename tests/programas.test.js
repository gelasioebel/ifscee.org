import { describe, test, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const programas = require('./programas/programas.js');
const { runC } = require('./helpers/run-interpreter.js');
const { rodaGccDetalhado } = require('./helpers/run-gcc.js');

// Programas de aluno com entrada pelo teclado: a saída do IFSCee deve ser igual à do gcc.
describe('programas típicos comparados com o gcc', () => {
    for (const p of programas) {
        test(p.id, () => {
            const entrada = p.entrada || '';
            const gcc = rodaGccDetalhado(p.code, entrada);
            if (!gcc.compilou || gcc.sinal) throw new Error(`o gcc não executou ${p.id}: ${gcc.erro}`);
            const ifscee = runC(p.code, entrada);
            expect(ifscee.erro).toBeNull();
            expect(ifscee.stdout).toBe(gcc.stdout);
        });
    }
});
