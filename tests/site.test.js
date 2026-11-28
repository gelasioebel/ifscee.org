import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// O site publicado sai de scripts/monta-site.sh. Estes testes conferem que ele leva
// tudo o que as páginas usam (sem links quebrados) e nada do que não deve ir ao ar.
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
let site;
let arquivos;

beforeAll(() => {
    site = mkdtempSync(join(tmpdir(), 'ifscee-site-'));
    execFileSync('bash', [join(RAIZ, 'scripts', 'monta-site.sh'), site], { cwd: RAIZ, stdio: 'pipe' });
    arquivos = execFileSync('find', ['.', '-type', 'f'], { cwd: site, encoding: 'utf8' })
        .split('\n').filter(Boolean).map((a) => a.replace(/^\.\//, ''));
});

afterAll(() => { if (site) rmSync(site, { recursive: true, force: true }); });

describe('site publicado', () => {
    test('tem as páginas e a versão', () => {
        for (const necessario of ['index.html', 'ifscee/index.html', 'ifscee/manual.html', 'documentation/index.html', 'manual/manual.html', 'versao.txt']) {
            expect(arquivos, necessario).toContain(necessario);
        }
        expect(readFileSync(join(site, 'versao.txt'), 'utf8').trim()).not.toBe('');
    });

    test('não leva rascunhos, fontes de documentos nem arquivos do repositório', () => {
        const proibidos = arquivos.filter((a) => /\.(md|pptx|docx|mmd|ttf)$/.test(a)
            || /^(tests|node_modules|experimentos|docs|scripts|\.github|\.idea)\//.test(a)
            || /testemvp|package(-lock)?\.json|vitest\.config/.test(a)
            || a.startsWith('src/Lexend/static/'));
        expect(proibidos).toEqual([]);
    });

    test('todo link e recurso local das páginas existe no site', () => {
        const quebrados = [];
        for (const pagina of arquivos.filter((a) => a.endsWith('.html'))) {
            const html = readFileSync(join(site, pagina), 'utf8');
            const refs = [...html.matchAll(/\s(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
            const refresh = /http-equiv="refresh" content="\d+;\s*url=([^"]+)"/.exec(html);
            if (refresh) refs.push(refresh[1]);
            for (const ref of refs) {
                if (/^(https?:|mailto:|data:|blob:|#|javascript:)/.test(ref)) continue;
                const caminho = ref.split('#')[0].split('?')[0];
                if (!caminho) continue;
                let alvo = resolve(join(site, dirname(pagina)), decodeURIComponent(caminho));
                if (existsSync(alvo) && statSync(alvo).isDirectory()) alvo = join(alvo, 'index.html');
                if (!existsSync(alvo)) quebrados.push(`${pagina} → ${ref}`);
                else expect(relative(site, alvo).startsWith('..'), `${pagina} → ${ref} sai do site`).toBe(false);
            }
        }
        expect(quebrados).toEqual([]);
    });

    test('todo url() das folhas de estilo existe no site', () => {
        const quebrados = [];
        for (const folha of arquivos.filter((a) => a.endsWith('.css'))) {
            const css = readFileSync(join(site, folha), 'utf8');
            for (const [, bruto] of css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
                if (/^(data:|https?:|#)/.test(bruto)) continue;
                if (!existsSync(resolve(join(site, dirname(folha)), bruto.split(/[?#]/)[0]))) quebrados.push(`${folha} → ${bruto}`);
            }
        }
        expect(quebrados).toEqual([]);
    });

    test('as âncoras internas do manual apontam para seções que existem', () => {
        const html = readFileSync(join(site, 'ifscee/manual.html'), 'utf8');
        const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
        const ancoras = [...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
        expect(ancoras.filter((a) => !ids.has(a))).toEqual([]);
        expect(ids.has('suporte')).toBe(true);
    });

    test('as páginas declaram Content-Security-Policy e não têm script embutido', () => {
        for (const pagina of arquivos.filter((a) => a.endsWith('.html'))) {
            const html = readFileSync(join(site, pagina), 'utf8');
            expect(html, pagina).toMatch(/http-equiv="Content-Security-Policy"/);
            expect(html, pagina).not.toMatch(/<script(?![^>]*\ssrc=)[^>]*>/);
            expect(html, pagina).not.toMatch(/\son(click|load|submit|error)=/i);
            expect(html, pagina).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
        }
    });
});
