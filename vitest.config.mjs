import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        environment: 'node',
        include: ['tests/**/*.test.js'],
        testTimeout: 15000,
        // Cobertura (CI-06): mede o pré-processador, o léxico, o parser e o interpretador,
        // que os testes carregam direto. A interface roda dentro do jsdom e fica de fora.
        coverage: {
            provider: 'v8',
            include: ['ifscee/preprocessor.js', 'ifscee/lexer.js', 'ifscee/parser.js', 'ifscee/interpreter.js'],
            reporter: ['text-summary', 'html'],
            reportsDirectory: 'coverage',
            // Um pouco abaixo do medido em novembro de 2026 (80,6 / 66,6 / 84,2 / 83,5%):
            // a CI falha se uma mudança tirar testes ou trouxer muito código sem teste
            thresholds: { statements: 78, branches: 63, functions: 82, lines: 81 },
        },
    },
});
