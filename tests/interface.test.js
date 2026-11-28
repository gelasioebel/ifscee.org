import { describe, test, expect, afterEach } from 'vitest';
import { JSDOM, VirtualConsole } from 'jsdom';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Testes da interface real (ifscee/index.html) rodando no jsdom.
const __dirname = dirname(fileURLToPath(import.meta.url));
const PAGINA = join(__dirname, '..', 'ifscee', 'index.html');
const espera = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Armazenamento falso em memória: o jsdom não tem IndexedDB
function criaArmazenamentoFalso(arquivos = {}, { rascunho: rascunhoInicial = null, atrasoDoRascunho = 0 } = {}) {
    const mapa = new Map(Object.entries(arquivos).map(([name, code]) => [name, { name, code, updatedAt: Date.now() }]));
    let rascunho = rascunhoInicial === null ? null : { code: rascunhoInicial };
    return {
        mapa,
        pegaRascunho: () => rascunho,
        getDraft: () => new Promise((resolve) => setTimeout(() => resolve(rascunho), atrasoDoRascunho)),
        setDraft: async (code) => { rascunho = { code }; },
        listFiles: async () => [...mapa.values()],
        loadFile: async (name) => mapa.get(name),
        saveFile: async (name, code) => { mapa.set(name, { name, code, updatedAt: Date.now() }); },
        deleteFile: async (name) => { mapa.delete(name); },
    };
}

const abertas = [];

// confirma: resposta das confirmações (Descartar, Apagar, Substituir).
// respostas: textos digitados, em ordem, nas perguntas (null cancela).
async function abrePagina({ confirma = true, arquivos = {}, respostas = [], rascunho = null, atrasoDoRascunho = 0 } = {}) {
    const erros = [];
    const confirmacoes = [];
    const perguntas = [];
    const errosDeValidacao = [];
    const console = new VirtualConsole();
    console.on('jsdomError', (e) => erros.push(e.message));
    const armazenamento = criaArmazenamentoFalso(arquivos, { rascunho, atrasoDoRascunho });

    // Responde o diálogo próprio do IFSCee como um usuário faria
    function respondeDialogo(dialogo) {
        const doc = dialogo.ownerDocument;
        const campo = doc.getElementById('dialogo-campo');
        const cancelar = doc.getElementById('dialogo-cancelar');
        const confirmar = doc.getElementById('dialogo-confirmar');
        const mensagem = doc.getElementById('dialogo-titulo').textContent + ': ' + doc.getElementById('dialogo-mensagem').textContent;
        if (!campo.hidden) {
            perguntas.push(mensagem);
            const resposta = respostas.shift();
            if (resposta === null || resposta === undefined) { cancelar.click(); return; }
            campo.value = resposta;
            campo.dispatchEvent(new doc.defaultView.Event('input'));
            confirmar.click();
            if (dialogo.hasAttribute('open')) {
                errosDeValidacao.push(doc.getElementById('dialogo-erro').textContent);
                setTimeout(() => respondeDialogo(dialogo), 0);
            }
            return;
        }
        confirmacoes.push(mensagem);
        (confirma || cancelar.hidden ? confirmar : cancelar).click();
    }

    const dom = await JSDOM.fromFile(PAGINA, {
        runScripts: 'dangerously',
        resources: 'usable',
        pretendToBeVisual: true,
        virtualConsole: console,
        beforeParse(window) {
            window.HTMLElement.prototype.scrollIntoView = function () {};
            // O jsdom não implementa showModal e close
            window.HTMLDialogElement.prototype.showModal = function () {
                this.setAttribute('open', '');
                if (this.id === 'modal-dialogo') setTimeout(() => respondeDialogo(this), 0);
            };
            window.HTMLDialogElement.prototype.close = function () {
                this.removeAttribute('open');
                this.dispatchEvent(new window.Event('close'));
            };
            window.alert = () => { throw new Error('a página não deve usar alert()'); };
            window.prompt = () => { throw new Error('a página não deve usar prompt()'); };
            window.confirm = () => { throw new Error('a página não deve usar confirm()'); };
            Object.defineProperty(window, 'IFSCeeStorage', { get: () => armazenamento, set: () => {} });
        },
    });
    await new Promise((resolve) => dom.window.addEventListener('load', resolve));
    await espera(50);
    abertas.push(dom);
    const d = dom.window.document;
    const pagina = {
        window: dom.window, d, erros, confirmacoes, perguntas, errosDeValidacao, armazenamento,
        el: (id) => d.getElementById(id),
        tecla: (alvo, key, extra = {}) => alvo.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra })),
        linhaAtual: () => { const l = d.querySelector('.line-next-execute'); return l ? Number(l.dataset.linha) : null; },
        abreArquivo: (nome) => d.querySelector(`.file-item[data-name="${nome}"] .file-item__abrir`).click(),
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
        expect(p.el('btn-play').getAttribute('aria-label')).toBe('Reproduzir');
        p.digita('21');
        expect(p.el('btn-play').getAttribute('aria-label')).toBe('Pausar');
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
        expect(p.el('btn-play').getAttribute('aria-label')).toBe('Reproduzir');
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
        // Cada clique volta uma linha: o próximo passo passa a ser x = 3 (linha 7)
        for (let k = 0; k < 3; k++) p.clica('btn-prev');
        expect(p.linhaAtual()).toBe(7);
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

    test('inteiros de 64 bits e NaN aparecem na memória como no C', async () => {
        const p = await abrePagina();
        p.roda('#include <stdio.h>\n#include <limits.h>\n#include <math.h>\nstruct M { long long n; double d; };\nint main() {\n    unsigned long long u = ULLONG_MAX;\n    long long v[2] = {LLONG_MIN, 9007199254740993LL};\n    double z = 0.0;\n    double nan1 = z / z, nan2 = NAN, inf = -INFINITY;\n    struct M m = {LLONG_MAX, nan1};\n    printf("%llu %f %f %f\\n", u, nan1, nan2, inf);\n    return 0;\n}');
        p.clica('btn-last');
        const textos = p.memoria();
        expect(textos).toContain('u = 18446744073709551615 STACK Tipo: unsigned long long | 8 bytes | Addr: 1000👁');
        expect(textos.some((t) => t.includes('[0]-9223372036854775808[1]9007199254740993'))).toBe(true);
        expect(textos.some((t) => t.startsWith('nan1 = -nan '))).toBe(true);
        expect(textos.some((t) => t.startsWith('nan2 = nan '))).toBe(true);
        expect(textos.some((t) => t.startsWith('inf = -inf '))).toBe(true);
        expect(textos.some((t) => t.includes('.n (long long)9223372036854775807.d (double)-nan'))).toBe(true);
        expect(p.saida()).toBe('18446744073709551615 -nan nan -inf\nFim do programa (código 0)');
        // A árvore sintática mostra a constante enorme (BigInt) sem quebrar o JSON
        expect(p.el('ast-visualizer').textContent).toContain('9007199254740993');
        expect(p.erros).toEqual([]);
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
        await espera(20);
        expect(p.confirmacoes.length).toBe(1);
        expect(p.confirmacoes[0]).toContain('Descartar alterações?');
        expect(editor.value).toContain('não salvo');
    });

    test('abrir arquivo salvo pede confirmação antes de trocar o código', async () => {
        const p = await abrePagina({ confirma: false, arquivos: { 'exemplo.c': 'int main() { return 1; }' } });
        await espera(50);
        const editor = p.el('code-editor');
        editor.value = 'int main() { return 0; } // não salvo';
        expect(p.d.querySelector('.file-item[data-name="exemplo.c"]')).not.toBeNull();
        p.abreArquivo('exemplo.c');
        await espera(20);
        expect(p.confirmacoes.length).toBe(1);
        expect(editor.value).toContain('não salvo');
    });

    test('exemplo recém-carregado não conta como alteração', async () => {
        const p = await abrePagina({ confirma: false, arquivos: { 'exemplo.c': 'int main() { return 1; }' } });
        await espera(50);
        p.clica('btn-open-examples');
        p.d.querySelector('[data-exemplo="basic-1"]').click();
        await espera(20);
        expect(p.el('code-editor').value).toContain('Hello');
        p.abreArquivo('exemplo.c');
        await espera(20);
        expect(p.confirmacoes.length).toBe(0);
        expect(p.el('code-editor').value).toBe('int main() { return 1; }');
    });

    test('sem alterações, abrir arquivo não pergunta nada', async () => {
        const p = await abrePagina({ confirma: false, arquivos: { 'exemplo.c': 'int main() { return 1; }' } });
        await espera(50);
        p.abreArquivo('exemplo.c');
        await espera(20);
        expect(p.confirmacoes.length).toBe(0);
        expect(p.el('code-editor').value).toBe('int main() { return 1; }');
    });

    test('Salvar como valida o nome, acrescenta .c e Ctrl+S grava no mesmo arquivo', async () => {
        const p = await abrePagina({ respostas: ['a/b', 'meu programa'] });
        const editor = p.el('code-editor');
        editor.value = 'int main() { return 2; }';
        p.clica('btn-save-as');
        await espera(50);
        expect(p.errosDeValidacao[0]).toContain('não pode ter');
        expect(p.armazenamento.mapa.get('meu programa.c').code).toBe('int main() { return 2; }');
        expect(p.d.querySelector('.file-item--active').dataset.name).toBe('meu programa.c');
        const perguntasAntes = p.perguntas.length;
        editor.value = 'int main() { return 3; }';
        p.tecla(editor, 's', { ctrlKey: true });
        await espera(20);
        expect(p.perguntas.length).toBe(perguntasAntes);
        expect(p.armazenamento.mapa.get('meu programa.c').code).toBe('int main() { return 3; }');
    });

    test('carregar exemplo com código não salvo pede confirmação e atualiza o rascunho', async () => {
        const p = await abrePagina({ confirma: true });
        p.el('code-editor').value = 'int main() { return 9; } // não salvo';
        p.clica('btn-open-examples');
        p.d.querySelector('[data-exemplo="basic-5"]').click();
        await espera(30);
        expect(p.confirmacoes.length).toBe(1);
        expect(p.el('code-editor').value).toContain('for');
        expect(p.armazenamento.pegaRascunho().code).toContain('for');
    });

    test('o rascunho não sobrescreve o que o aluno já digitou', async () => {
        const p = await abrePagina({ rascunho: 'int main() { return 7; } // rascunho', atrasoDoRascunho: 200 });
        const editor = p.el('code-editor');
        editor.value = 'int main() { return 8; } // digitado agora';
        editor.dispatchEvent(new p.window.Event('input', { bubbles: true }));
        await espera(300);
        expect(editor.value).toContain('digitado agora');
    });

    test('a lista de arquivos usa botões, e a lixeira pede confirmação', async () => {
        const p = await abrePagina({ confirma: true, arquivos: { 'velho.c': 'int main() { return 0; }' } });
        await espera(50);
        const remover = p.d.querySelector('.file-item[data-name="velho.c"] .file-item__remove');
        expect(remover.tagName).toBe('BUTTON');
        expect(remover.getAttribute('aria-label')).toBe('Apagar velho.c');
        remover.click();
        await espera(30);
        expect(p.confirmacoes[0]).toContain('Apagar arquivo?');
        expect(p.armazenamento.mapa.has('velho.c')).toBe(false);
    });
});

describe('interface: arquivos do programa', () => {
    test('fopen lê o painel Arquivos, a aba mostra cada arquivo passo a passo e salva no painel', async () => {
        const p = await abrePagina({ arquivos: { 'dados.txt': '5 7' } });
        await espera(50);
        p.roda('#include <stdio.h>\nint main() {\n    FILE *e = fopen("dados.txt", "r");\n    int a, b;\n    fscanf(e, "%d %d", &a, &b);\n    fclose(e);\n    FILE *s = fopen("soma.txt", "w");\n    fprintf(s, "%d\\n", a + b);\n    fclose(s);\n    return 0;\n}');
        // Na linha do fscanf, o FILE aparece na memória
        for (let k = 0; k < 20 && p.linhaAtual() !== 5; k++) p.clica('btn-next');
        expect(p.memoria().some((t) => t.startsWith('FILE para "dados.txt"'))).toBe(true);
        p.clica('btn-last');
        expect(p.saida()).toContain('Fim do programa (código 0)');
        expect(p.el('contador-arquivos').textContent).toBe('2');

        p.clica('aba-arquivos');
        expect(p.el('output-panel').hidden).toBe(true);
        expect(p.el('aba-arquivos').getAttribute('aria-selected')).toBe('true');
        const cartao = (nome) => p.d.querySelector(`#arquivos-programa .arquivo-cartao[aria-label="Arquivo ${nome}"]`);
        expect([...p.d.querySelectorAll('#arquivos-programa .arquivo-cartao')].length).toBe(2);
        expect(cartao('soma.txt').querySelector('.arquivo-conteudo').textContent).toBe('12\n');
        expect(cartao('soma.txt').textContent).toContain('fechado');

        // Voltando para antes do fprintf, soma.txt está aberto, vazio, com o cursor no começo
        for (let k = 0; k < 20 && p.linhaAtual() !== 8; k++) p.clica('btn-prev');
        expect(p.linhaAtual()).toBe(8);
        expect(cartao('soma.txt').querySelector('.arquivo-conteudo__vazio')).not.toBeNull();
        expect(cartao('soma.txt').querySelector('.arquivo-cursor')).not.toBeNull();
        expect(cartao('soma.txt').textContent).toContain('aberto com "w"');

        p.clica('btn-last');
        cartao('soma.txt').querySelector('button[aria-label="Salvar soma.txt no painel Arquivos"]').click();
        await espera(50);
        expect(p.armazenamento.mapa.get('soma.txt').code).toBe('12\n');
        expect(p.d.querySelector('.file-item[data-name="soma.txt"]')).not.toBeNull();

        p.clica('aba-saida');
        expect(p.el('output-panel').hidden).toBe(false);
        expect(p.el('arquivos-programa').hidden).toBe(true);
    });

    test('arquivo binário do fwrite aparece em hexadecimal, com o cursor do FILE, e não vai para o painel', async () => {
        const p = await abrePagina();
        p.roda('#include <stdio.h>\nint main() {\n    int v[5] = {1, 256, -1, 65, 0x41424344};\n    FILE *f = fopen("v.bin", "wb");\n    fwrite(v, sizeof(int), 5, f);\n    fclose(f);\n    f = fopen("v.bin", "rb");\n    int x;\n    fread(&x, sizeof x, 1, f);\n    printf("%d\\n", x);\n    fclose(f);\n    return 0;\n}');
        // Logo depois do fread: o FILE está aberto, na posição 4
        for (let k = 0; k < 30 && p.linhaAtual() !== 10; k++) p.clica('btn-next');
        expect(p.linhaAtual()).toBe(10);
        p.clica('aba-arquivos');
        const cartao = p.d.querySelector('#arquivos-programa .arquivo-cartao[aria-label="Arquivo v.bin"]');
        expect(cartao.textContent).toContain('20 bytes · binário');
        const hexa = cartao.querySelector('.arquivo-conteudo--hexa');
        const semCursor = hexa.cloneNode(true);
        semCursor.querySelectorAll('.arquivo-cursor').forEach((c) => c.remove());
        expect(semCursor.textContent).toBe('000000  01 00 00 00 00 01 00 00 ff ff ff ff 41 00 00 00  |............A...|\n'
            + '000010  44 43 42 41                                      |DCBA            |\n');
        // O cursor do FILE fica antes do quinto byte: o primeiro int (4 bytes) já foi lido
        const cursor = hexa.querySelector('.arquivo-cursor');
        expect(cursor.title).toBe('FILE: posição 4');
        expect(cursor.previousSibling.textContent).toBe('000000  01 00 00 00 ');
        const salvar = cartao.querySelector('button[aria-label="Salvar v.bin no painel Arquivos"]');
        expect(salvar.disabled).toBe(true);
        expect(salvar.title).toContain('binário');
        p.clica('btn-last');
        expect(p.saida()).toBe('1\nFim do programa (código 0)');
        expect(p.erros).toEqual([]);
    });
});

describe('interface: passos e editor', () => {
    test('Próximo avança uma linha por clique, sem cliques extras para memória e saída', async () => {
        const p = await abrePagina();
        p.roda('#include <stdio.h>\nint main() {\n    int x = 1;\n    printf("a");\n    x = 2;\n    return 0;\n}');
        const linhas = [];
        for (let k = 0; k < 4; k++) { p.clica('btn-next'); linhas.push(p.linhaAtual()); }
        expect(linhas).toEqual([3, 4, 5, 6]);
        expect(p.saida()).toBe('a');
    });

    test('erro de compilação marca a linha certa mesmo com linhas em branco no começo', async () => {
        const p = await abrePagina();
        p.roda('\n\n#include <stdio.h>\nint main() {\n    int x = 1\n    return 0;\n}');
        expect(p.saida()).toMatch(/Linha [56]/);
        const marcada = p.d.querySelector('#editor-linhas .linha-erro');
        expect(marcada).not.toBeNull();
        expect(p.saida()).toContain(`Linha ${marcada.textContent}`);
    });

    test('carregar um exemplo durante a execução volta para a edição', async () => {
        const p = await abrePagina();
        p.roda('#include <stdio.h>\nint main() {\n    printf("x");\n    return 0;\n}');
        p.clica('btn-next');
        expect(p.el('code-execution-view').style.display).toBe('block');
        p.clica('btn-open-examples');
        p.d.querySelector('[data-exemplo="basic-1"]').click();
        await espera(20);
        expect(p.el('code-execution-view').style.display).toBe('none');
        expect(p.el('btn-next').disabled).toBe(true);
        expect(p.el('code-editor').value).toContain('Hello');
    });

    test('atalhos não agem com um diálogo aberto', async () => {
        const p = await abrePagina();
        p.roda('#include <stdio.h>\nint main() {\n    return 0;\n}');
        p.clica('btn-open-examples');
        p.tecla(p.d.body, 'Escape');
        expect(p.el('code-execution-view').style.display).toBe('block');
        p.tecla(p.d.body, 'ArrowRight');
        expect(p.linhaAtual()).toBeNull();
    });

    test('Tab insere quatro espaços e Shift+Tab recua as linhas selecionadas', async () => {
        const p = await abrePagina();
        const editor = p.el('code-editor');
        editor.value = 'ab';
        editor.focus();
        editor.setSelectionRange(1, 1);
        p.tecla(editor, 'Tab');
        expect(editor.value).toBe('a    b');
        editor.value = '    x\n    y';
        editor.setSelectionRange(0, editor.value.length);
        p.tecla(editor, 'Tab', { shiftKey: true });
        expect(editor.value).toBe('x\ny');
        expect(p.d.querySelector('#editor-realce')).not.toBeNull();
    });

    test('avisos do pré-processador aparecem no começo da execução', async () => {
        const p = await abrePagina();
        p.roda('int main() {\n    printf("oi\\n");\n    return 0;\n}');
        p.clica('btn-last');
        expect(p.saida()).toContain('printf() é usada sem #include <stdio.h>');
        expect(p.saida()).toContain('oi\n');
    });

    test('o botão 👁 observa a variável pelo endereço, uma por chamada recursiva', async () => {
        const p = await abrePagina();
        p.roda('#include <stdio.h>\nint f(int n) {\n    if (n == 0) return 0;\n    return f(n - 1) + 1;\n}\nint main() {\n    printf("%d\\n", f(2));\n    return 0;\n}');
        // Avança até haver dois n na pilha
        const botoesDeN = () => [...p.d.querySelectorAll('#memory-visualizer .btn-observar')].filter((b) => b.getAttribute('aria-label') === 'Observar n');
        for (let k = 0; k < 40 && botoesDeN().length < 2; k++) p.clica('btn-next');
        const botoes = botoesDeN();
        expect(botoes.length).toBe(2);
        botoes.forEach((b) => b.click());
        const itens = [...p.d.querySelectorAll('#watch-panel .watch-item')].map((e) => e.textContent);
        expect(itens.length).toBe(2);
        expect(itens[0]).toMatch(/^n @\d+ = 2/);
        expect(itens[1]).toMatch(/^n @\d+ = 1/);
    });
});
