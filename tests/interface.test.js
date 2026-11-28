import { describe, test, expect, afterEach } from 'vitest';
import { JSDOM, VirtualConsole } from 'jsdom';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Testes da interface real (ifscee/index.html) rodando no jsdom.
const __dirname = dirname(fileURLToPath(import.meta.url));
const PAGINA = join(__dirname, '..', 'ifscee', 'index.html');
const espera = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Armazenamento falso em memória: o jsdom não tem IndexedDB
function criaArmazenamentoFalso(arquivos = {}) {
    const mapa = new Map(Object.entries(arquivos).map(([name, code]) => [name, { name, code, updatedAt: Date.now() }]));
    let rascunho = null;
    return {
        getDraft: async () => rascunho,
        setDraft: async (code) => { rascunho = { code }; },
        listFiles: async () => [...mapa.values()],
        loadFile: async (name) => mapa.get(name),
        saveFile: async (name, code) => { mapa.set(name, { name, code, updatedAt: Date.now() }); },
        deleteFile: async (name) => { mapa.delete(name); },
    };
}

const abertas = [];

async function abrePagina({ confirma = true, arquivos = {} } = {}) {
    const erros = [];
    const confirmacoes = [];
    const console = new VirtualConsole();
    console.on('jsdomError', (e) => erros.push(e.message));
    const armazenamento = criaArmazenamentoFalso(arquivos);
    const dom = await JSDOM.fromFile(PAGINA, {
        runScripts: 'dangerously',
        resources: 'usable',
        pretendToBeVisual: true,
        virtualConsole: console,
        beforeParse(window) {
            window.HTMLElement.prototype.scrollIntoView = function () {};
            window.alert = () => {};
            window.prompt = () => null;
            window.confirm = (mensagem) => { confirmacoes.push(mensagem); return confirma; };
            Object.defineProperty(window, 'IFSCeeStorage', { get: () => armazenamento, set: () => {} });
        },
    });
    await new Promise((resolve) => dom.window.addEventListener('load', resolve));
    await espera(50);
    abertas.push(dom);
    const d = dom.window.document;
    const pagina = {
        window: dom.window, d, erros, confirmacoes,
        el: (id) => d.getElementById(id),
        clica: (id) => d.getElementById(id).click(),
        saida: () => d.getElementById('output-panel').textContent,
        memoria: () => [...d.querySelectorAll('#memory-visualizer .memory-item')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()),
        entradaVisivel: () => !d.getElementById('entrada-programa').hidden,
        roda(codigo) {
            d.getElementById('code-editor').value = codigo;
            d.getElementById('btn-prepare').click();
        },
        digita(texto) {
            const campo = d.getElementById('campo-entrada');
            campo.value = texto;
            campo.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        },
    };
    return pagina;
}

afterEach(() => {
    while (abertas.length) abertas.pop().window.close();
});

describe('interface: entrada pelo teclado', () => {
    test('Último para no scanf e continua depois do Enter', async () => {
        const p = await abrePagina();
        p.roda('#include <stdio.h>\nint main() {\n    int a, b;\n    printf("Dois numeros: ");\n    scanf("%d %d", &a, &b);\n    printf("Soma: %d\\n", a + b);\n    return 0;\n}');
        p.clica('btn-last');
        expect(p.entradaVisivel()).toBe(true);
        expect(p.saida()).toBe('Dois numeros: ');
        p.digita('20 22');
        expect(p.entradaVisivel()).toBe(false);
        expect(p.saida()).toBe('Dois numeros: 20 22\nSoma: 42\nFim do programa (código 0)');
        expect(p.erros).toEqual([]);
    });

    test('Play pausa na entrada e volta a tocar depois do Enter', async () => {
        const p = await abrePagina();
        p.roda('#include <stdio.h>\nint main() {\n    int n;\n    scanf("%d", &n);\n    printf("%d\\n", n * 2);\n    return 0;\n}');
        const velocidade = p.el('speed-control');
        velocidade.value = '10';
        velocidade.dispatchEvent(new p.window.Event('input'));
        p.clica('btn-play');
        await espera(800);
        expect(p.entradaVisivel()).toBe(true);
        expect(p.el('btn-play').textContent).toContain('Play');
        p.digita('21');
        expect(p.el('btn-play').textContent).toContain('Pause');
        await espera(1200);
        expect(p.saida()).toBe('21\n42\nFim do programa (código 0)');
    });

    test('Próximo não avança enquanto o programa espera entrada; voltar esconde o campo', async () => {
        const p = await abrePagina();
        p.roda('#include <stdio.h>\nint main() {\n    int n;\n    scanf("%d", &n);\n    return n;\n}');
        p.clica('btn-last');
        expect(p.entradaVisivel()).toBe(true);
        p.clica('btn-next');
        expect(p.entradaVisivel()).toBe(true);
        p.clica('btn-prev');
        expect(p.entradaVisivel()).toBe(false);
        p.clica('btn-next');
        expect(p.entradaVisivel()).toBe(true);
    });

    test('o botão EOF encerra a entrada', async () => {
        const p = await abrePagina();
        p.roda('#include <stdio.h>\nint main() {\n    int c, n = 0;\n    while ((c = getchar()) != EOF) n++;\n    printf("%d caracteres\\n", n);\n    return 0;\n}');
        p.clica('btn-last');
        p.digita('abc');
        p.clica('btn-eof');
        expect(p.saida()).toBe('abc\n4 caracteres\nFim do programa (código 0)');
    });

    test('atalhos de teclado não disparam enquanto se digita no campo', async () => {
        const p = await abrePagina();
        p.roda('#include <stdio.h>\nint main() {\n    int n;\n    scanf("%d", &n);\n    return 0;\n}');
        p.clica('btn-last');
        const campo = p.el('campo-entrada');
        campo.dispatchEvent(new p.window.KeyboardEvent('keydown', { key: ' ', bubbles: true }));
        expect(p.el('btn-play').textContent).toContain('Play');
        expect(p.entradaVisivel()).toBe(true);
    });
});

describe('interface: histórico e memória', () => {
    test('voltar e avançar mostram a memória e a saída de cada passo', async () => {
        const p = await abrePagina();
        p.roda('#include <stdio.h>\nint main() {\n    int x = 1;\n    printf("a");\n    x = 2;\n    printf("b");\n    x = 3;\n    printf("c\\n");\n    return 0;\n}');
        p.clica('btn-last');
        expect(p.memoria()[0]).toMatch(/^x = 3 /);
        expect(p.saida()).toBe('abc\nFim do programa (código 0)');
        for (let k = 0; k < 6; k++) p.clica('btn-prev');
        expect(p.memoria()[0]).toMatch(/^x = 2 /);
        expect(p.saida()).toBe('ab');
        p.clica('btn-first');
        expect(p.memoria()).toEqual([]);
        expect(p.saida()).toBe('');
        for (let k = 0; k < 30; k++) p.clica('btn-next');
        expect(p.memoria()[0]).toMatch(/^x = 3 /);
        expect(p.saida()).toBe('abc\nFim do programa (código 0)');
    });

    test('painel resume arrays grandes e mostra ponteiros, structs, char[] e heap com tipo', async () => {
        const p = await abrePagina();
        p.roda('#include <stdio.h>\n#include <stdlib.h>\nstruct P { int x; char nome[8]; };\nint main() {\n    int v[500];\n    for (int i = 0; i < 500; i++) v[i] = i;\n    struct P ps[2] = {{1, "Ana"}, {2, "Bia"}};\n    int *dinamico = malloc(3 * sizeof(int));\n    dinamico[1] = 7;\n    char s[] = "oi";\n    int *p = &v[3];\n    printf("%d\\n", *p);\n    return 0;\n}');
        p.clica('btn-last');
        const itens = p.d.querySelectorAll('#memory-visualizer .memory-item');
        expect(itens[0].querySelectorAll('.array-cell').length).toBe(65);
        expect(itens[0].textContent).toContain('... +436');
        const textos = p.memoria();
        expect(textos.some((t) => t.includes('[0] {x: 1, nome: "Ana"}'))).toBe(true);
        expect(textos.some((t) => /^p = \d+ → v\[3\]/.test(t))).toBe(true);
        expect(textos.some((t) => t.startsWith('s STACK') && t.includes('"oi"'))).toBe(true);
        expect(textos.some((t) => t.startsWith('malloc(12) HEAP (int[3]'))).toBe(true);
    });

    test('Último num laço longo termina rápido', async () => {
        const p = await abrePagina();
        p.roda('#include <stdio.h>\nint main() {\n    int v[1000];\n    for (int i = 0; i < 3000; i++) v[i % 1000] = i;\n    printf("%d\\n", v[999]);\n    return 0;\n}');
        const inicio = Date.now();
        p.clica('btn-last');
        expect(Date.now() - inicio).toBeLessThan(5000);
        expect(p.saida()).toBe('2999\nFim do programa (código 0)');
    });
});

describe('interface: saída', () => {
    test('aviso didático, stderr e uma única mensagem de fim', async () => {
        const p = await abrePagina();
        p.roda('#include <stdio.h>\n#include <stdlib.h>\nint main() {\n    system("pause");\n    fprintf(stderr, "erro!\\n");\n    printf("ok\\n");\n    return 0;\n}');
        p.clica('btn-last');
        const painel = p.el('output-panel');
        expect(painel.querySelectorAll('.saida-aviso').length).toBe(1);
        expect(painel.querySelector('.saida-stderr').textContent).toBe('erro!\n');
        expect(painel.querySelectorAll('.saida-fim').length).toBe(1);
        expect(p.saida()).toContain('ok\n');
    });

    test('HTML impresso pelo programa aparece como texto', async () => {
        const p = await abrePagina();
        p.roda('#include <stdio.h>\nint main() {\n    printf("<b>negrito</b> <img src=x>\\n");\n    return 0;\n}');
        p.clica('btn-last');
        expect(p.el('output-panel').querySelector('b, img')).toBeNull();
        expect(p.saida()).toContain('<b>negrito</b> <img src=x>');
    });
});

describe('interface: arquivos', () => {
    test('Novo arquivo pede confirmação e preserva o código se cancelar', async () => {
        const p = await abrePagina({ confirma: false });
        const editor = p.el('code-editor');
        editor.value = 'int main() { return 0; } // não salvo';
        p.clica('btn-new-file');
        expect(p.confirmacoes.length).toBe(1);
        expect(editor.value).toContain('não salvo');
    });

    test('abrir arquivo salvo pede confirmação antes de trocar o código', async () => {
        const p = await abrePagina({ confirma: false, arquivos: { 'exemplo.c': 'int main() { return 1; }' } });
        await espera(50);
        const editor = p.el('code-editor');
        editor.value = 'int main() { return 0; } // não salvo';
        const item = p.d.querySelector('.file-item[data-name="exemplo.c"]');
        expect(item).not.toBeNull();
        item.click();
        await espera(20);
        expect(p.confirmacoes.length).toBe(1);
        expect(editor.value).toContain('não salvo');
    });

    test('exemplo recém-carregado não conta como alteração', async () => {
        const p = await abrePagina({ confirma: false, arquivos: { 'exemplo.c': 'int main() { return 1; }' } });
        await espera(50);
        const dropdown = p.el('examples-dropdown');
        dropdown.value = 'basic-1';
        dropdown.dispatchEvent(new p.window.Event('change'));
        p.d.querySelector('.file-item[data-name="exemplo.c"]').click();
        await espera(20);
        expect(p.confirmacoes.length).toBe(0);
        expect(p.el('code-editor').value).toBe('int main() { return 1; }');
    });

    test('sem alterações, abrir arquivo não pergunta nada', async () => {
        const p = await abrePagina({ confirma: false, arquivos: { 'exemplo.c': 'int main() { return 1; }' } });
        await espera(50);
        p.d.querySelector('.file-item[data-name="exemplo.c"]').click();
        await espera(20);
        expect(p.confirmacoes.length).toBe(0);
        expect(p.el('code-editor').value).toBe('int main() { return 1; }');
    });
});
