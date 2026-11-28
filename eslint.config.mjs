// ESLint (CI-06). Os arquivos de ifscee/ são scripts clássicos do navegador que
// compartilham o escopo global (a página carrega um depois do outro); os testes
// são módulos ES, e os ajudantes dos testes são CommonJS.
import js from '@eslint/js';
import globals from 'globals';

// O que cada script do interpretador deixa no escopo global para os outros
const globaisDoIfscee = {
    IFSCeePreprocessor: 'readonly',
    IFSCeeLexer: 'readonly',
    IFSCeeParser: 'readonly',
    IFSCeeInterpreter: 'readonly',
    TypeSystem: 'readonly',
    VisaoMemoria: 'readonly',
    abreDialogo: 'readonly',
    fechaDialogo: 'readonly',
};

export default [
    { ignores: ['node_modules/', 'staging/', 'coverage/', 'experimentos/', 'documentation/', 'docs/'] },
    js.configs.recommended,
    {
        files: ['ifscee/**/*.js'],
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: 'script',
            globals: { ...globals.browser, ...globaisDoIfscee, module: 'readonly' },
        },
        rules: {
            // As funções nativas do interpretador são geradores mesmo sem yield: todas
            // são chamadas com yield*, porque algumas pedem entrada ou emitem avisos
            'require-yield': 'off',
            // Cada script declara funções e constantes usadas pelos outros scripts da página
            'no-unused-vars': ['error', { vars: 'local', args: 'none', caughtErrors: 'none' }],
            'no-redeclare': ['error', { builtinGlobals: false }],
        },
    },
    {
        files: ['tests/**/*.js', 'eslint.config.mjs', 'vitest.config.mjs'],
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: 'module',
            globals: { ...globals.node },
        },
        rules: { 'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }] },
    },
    {
        files: ['tests/helpers/**/*.js', 'tests/auditoria/**/*.js', 'tests/programas/**/*.js'],
        languageOptions: { sourceType: 'commonjs' },
    },
];
