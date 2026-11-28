// Partes da página em volta do interpretador: tema, diálogos, exemplos,
// rascunho automático, arquivos salvos no navegador e manual.

// ═══════════════════════════════════════════════════════════════════════
// Tema claro e escuro
// ═══════════════════════════════════════════════════════════════════════
(function () {
    const root = document.documentElement;
    const themeBtn = document.getElementById('btn-theme');

    function syncThemeIcon() {
        if (!themeBtn) return;
        const dark = root.dataset.theme === 'dark';
        themeBtn.textContent = dark ? '☀️' : '🌙';
        themeBtn.title = dark ? 'Tema claro' : 'Tema escuro';
        themeBtn.setAttribute('aria-label', dark ? 'Usar tema claro' : 'Usar tema escuro');
    }
    syncThemeIcon();

    if (themeBtn) {
        themeBtn.addEventListener('click', () => {
            const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
            root.dataset.theme = next;
            try { localStorage.setItem('ifscee-theme', next); } catch (e) { /* sem localStorage: o tema vale só nesta visita */ }
            syncThemeIcon();
        });
    }
})();

// ═══════════════════════════════════════════════════════════════════════
// Diálogos abertos e fechados com ou sem suporte a showModal
// ═══════════════════════════════════════════════════════════════════════
function abreDialogo(dialogo) {
    if (typeof dialogo.showModal === 'function') dialogo.showModal();
    else dialogo.setAttribute('open', '');
}

function fechaDialogo(dialogo) {
    if (!dialogo.hasAttribute('open')) return;
    if (typeof dialogo.close === 'function') dialogo.close();
    else { dialogo.removeAttribute('open'); dialogo.dispatchEvent(new Event('close')); }
}

// Confirmações e perguntas com diálogo próprio, no lugar de confirm, prompt e alert (ARQ-07)
window.IFSCeeDialogo = (function () {
    const dialogo = document.getElementById('modal-dialogo');
    if (!dialogo) return null;
    const titulo = document.getElementById('dialogo-titulo');
    const mensagem = document.getElementById('dialogo-mensagem');
    const rotulo = document.getElementById('dialogo-rotulo');
    const campo = document.getElementById('dialogo-campo');
    const erro = document.getElementById('dialogo-erro');
    const btnConfirmar = document.getElementById('dialogo-confirmar');
    const btnCancelar = document.getElementById('dialogo-cancelar');
    const form = document.getElementById('dialogo-form');
    let pendente = null; // { resolve, comCampo, valida }
    let focoAnterior = null;

    function termina(resposta) {
        if (!pendente) return;
        const { resolve } = pendente;
        pendente = null;
        fechaDialogo(dialogo);
        if (focoAnterior && typeof focoAnterior.focus === 'function' && document.contains(focoAnterior)) focoAnterior.focus();
        resolve(resposta);
    }

    function confirma() {
        if (!pendente) return;
        if (!pendente.comCampo) { termina(true); return; }
        const problema = pendente.valida ? pendente.valida(campo.value) : null;
        if (problema) {
            erro.textContent = problema;
            erro.hidden = false;
            campo.setAttribute('aria-invalid', 'true');
            campo.focus();
            return;
        }
        termina(campo.value);
    }

    function cancela() {
        if (!pendente) return;
        termina(pendente.comCampo ? null : false);
    }

    btnConfirmar.addEventListener('click', confirma);
    btnCancelar.addEventListener('click', cancela);
    form.addEventListener('submit', (event) => { event.preventDefault(); confirma(); });
    campo.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') { event.preventDefault(); confirma(); }
    });
    campo.addEventListener('input', () => { erro.hidden = true; campo.removeAttribute('aria-invalid'); });
    // Esc fecha o diálogo nativo: vale como cancelar
    dialogo.addEventListener('cancel', (event) => { event.preventDefault(); cancela(); });
    dialogo.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') { event.preventDefault(); cancela(); }
    });
    dialogo.addEventListener('close', () => { if (pendente) cancela(); });

    function abre(opcoes, comCampo) {
        if (pendente) termina(comCampo ? null : false);
        return new Promise((resolve) => {
            pendente = { resolve, comCampo, valida: opcoes.valida || null };
            focoAnterior = document.activeElement;
            titulo.textContent = opcoes.titulo || 'Confirmar';
            mensagem.textContent = opcoes.mensagem || '';
            rotulo.hidden = !comCampo;
            campo.hidden = !comCampo;
            rotulo.textContent = opcoes.rotulo || 'Nome';
            campo.value = comCampo ? (opcoes.valor || '') : '';
            campo.removeAttribute('aria-invalid');
            erro.hidden = true;
            btnConfirmar.textContent = opcoes.confirmar || 'OK';
            btnConfirmar.className = 'btn ' + (opcoes.perigoso ? 'btn--perigo' : 'btn--primary');
            btnCancelar.hidden = !!opcoes.semCancelar;
            btnCancelar.textContent = opcoes.cancelar || 'Cancelar';
            abreDialogo(dialogo);
            if (comCampo) { campo.focus(); campo.select(); }
            else (opcoes.perigoso ? btnCancelar : btnConfirmar).focus();
        });
    }

    return {
        confirma: (opcoes) => abre(opcoes, false),
        pergunta: (opcoes) => abre(opcoes, true),
        informa: (opcoes) => abre({ ...opcoes, semCancelar: true }, false).then(() => undefined),
    };
})();

// ═══════════════════════════════════════════════════════════════════════
// Arquivos: rascunho, lista salva no navegador, importar e baixar .c
// ═══════════════════════════════════════════════════════════════════════
(function () {
    const editor = document.getElementById('code-editor');
    const storage = window.IFSCeeStorage;
    const ide = window.IFSCeeEditor;
    const dialogo = window.IFSCeeDialogo;
    const list = document.getElementById('file-list');
    const painel = document.getElementById('painel-arquivos');
    const btnNew = document.getElementById('btn-new-file');
    const btnSave = document.getElementById('btn-save');
    const btnSaveAs = document.getElementById('btn-save-as');
    const btnImportar = document.getElementById('btn-importar');
    const btnExportar = document.getElementById('btn-exportar');
    const campoImportar = document.getElementById('campo-importar');
    const btnArquivos = document.getElementById('btn-arquivos');
    const btnFecharArquivos = document.getElementById('btn-fechar-arquivos');
    const modalExemplos = document.getElementById('modal-exemplos');
    const btnExemplos = document.getElementById('btn-open-examples');
    if (!editor || !ide || !dialogo) return;

    const status = (texto, tipo) => ide.mostraStatus(texto, tipo);
    let activeName = null;
    let nomeSugerido = null; // nome do último .c importado
    // Conteúdo de referência: o do arquivo aberto ou salvo por último, o exemplo
    // carregado ou o código inicial da página. Diferente disso = alteração não salva.
    let conteudoSalvo = editor.value;
    const temAlteracoes = () => editor.value !== conteudoSalvo && editor.value.trim() !== '';

    // Pede confirmação antes de trocar o conteúdo do editor quando há código não salvo
    async function confirmaDescarte(acao) {
        if (!temAlteracoes()) return true;
        return dialogo.confirma({
            titulo: 'Descartar alterações?',
            mensagem: `O código do editor não foi salvo e será descartado ao ${acao}.\nPara guardá-lo, cancele e use "Salvar".`,
            confirmar: 'Descartar',
            perigoso: true,
        });
    }

    // ── Rascunho automático ──────────────────────────────────────────
    let avisouFalhaDoRascunho = false;
    function avisaFalhaDoRascunho(err) {
        console.warn('Storage: rascunho', err);
        if (avisouFalhaDoRascunho) return;
        avisouFalhaDoRascunho = true;
        status('O navegador não deixou guardar o rascunho (modo privado?). Use ⬇ Baixar para não perder o código.', 'erro');
    }

    let timer = null;
    let rascunhoPendente = false;
    let tocado = false;
    const inicial = editor.value;

    function gravaRascunho() {
        if (!storage) return;
        if (timer) { clearTimeout(timer); timer = null; }
        rascunhoPendente = false;
        storage.setDraft(editor.value).catch(avisaFalhaDoRascunho);
    }

    editor.addEventListener('input', () => {
        tocado = true;
        rascunhoPendente = true;
        if (timer) clearTimeout(timer);
        timer = setTimeout(gravaRascunho, 500);
    });

    // Exemplo, arquivo aberto ou importado: vira a referência e o rascunho (ARQ-03)
    editor.addEventListener('ifscee:conteudo-carregado', () => {
        tocado = true;
        conteudoSalvo = editor.value;
        gravaRascunho();
    });

    // Ao sair da página, grava o que ainda estava esperando os 500 ms (ARQ-05)
    const descarrega = () => { if (rascunhoPendente) gravaRascunho(); };
    window.addEventListener('pagehide', descarrega);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') descarrega(); });

    if (storage) {
        storage.getDraft().then((draft) => {
            // Só restaura se o aluno ainda não mexeu no editor (ARQ-05)
            if (tocado || editor.value !== inicial) return;
            if (draft && typeof draft.code === 'string' && draft.code.length > 0 && draft.code !== editor.value) {
                ide.carrega(draft.code, { marcaComoSalvo: false });
            }
        }).catch(avisaFalhaDoRascunho);
    }

    // ── Lista de arquivos ────────────────────────────────────────────
    // Cópia dos arquivos salvos, que o interpretador entrega ao fopen do programa
    window.IFSCeeArquivosSalvos = new Map();

    async function refresh() {
        if (!storage) { renderList([], 'Sem armazenamento neste navegador'); return; }
        try {
            const arquivos = await storage.listFiles();
            window.IFSCeeArquivosSalvos = new Map(arquivos.map((f) => [f.name, typeof f.code === 'string' ? f.code : '']));
            renderList(arquivos);
        } catch (err) {
            console.warn('Storage: listFiles', err);
            renderList([], 'Não foi possível ler os arquivos salvos');
        }
    }

    function renderList(files, mensagemVazia = 'Nenhum arquivo salvo') {
        list.replaceChildren();
        if (!files.length) {
            const empty = document.createElement('li');
            empty.className = 'file-list__empty';
            empty.textContent = mensagemVazia;
            list.appendChild(empty);
            return;
        }
        for (const f of files) {
            const li = document.createElement('li');
            li.className = 'file-item' + (f.name === activeName ? ' file-item--active' : '');
            li.dataset.name = f.name;

            // Botões de verdade: foco e teclado funcionam (A11Y-02)
            const abrir = document.createElement('button');
            abrir.type = 'button';
            abrir.className = 'file-item__abrir';
            if (f.name === activeName) abrir.setAttribute('aria-current', 'true');
            const icone = document.createElement('span');
            icone.setAttribute('aria-hidden', 'true');
            icone.textContent = '📄';
            const nome = document.createElement('span');
            nome.className = 'file-item__nome';
            nome.textContent = f.name;
            abrir.append(icone, nome);

            const remover = document.createElement('button');
            remover.type = 'button';
            remover.className = 'file-item__remove';
            remover.title = 'Apagar';
            remover.setAttribute('aria-label', `Apagar ${f.name}`);
            remover.textContent = '🗑️';

            li.append(abrir, remover);
            list.appendChild(li);
        }
    }

    function marcaAtivo(nome) {
        activeName = nome;
        list.querySelectorAll('.file-item').forEach((el) => {
            const ativo = el.dataset.name === nome;
            el.classList.toggle('file-item--active', ativo);
            const abrir = el.querySelector('.file-item__abrir');
            if (abrir) { if (ativo) abrir.setAttribute('aria-current', 'true'); else abrir.removeAttribute('aria-current'); }
        });
    }

    list.addEventListener('click', async (event) => {
        const item = event.target.closest('.file-item');
        if (!item || !storage) return;
        const name = item.dataset.name;

        if (event.target.closest('.file-item__remove')) {
            const ok = await dialogo.confirma({ titulo: 'Apagar arquivo?', mensagem: `Apagar "${name}" deste navegador? Isso não pode ser desfeito.`, confirmar: 'Apagar', perigoso: true });
            if (!ok) return;
            try {
                await storage.deleteFile(name);
                if (activeName === name) { activeName = null; }
                status(`"${name}" apagado.`);
                refresh();
            } catch (err) {
                console.warn('Storage: deleteFile', err);
                status(`Não foi possível apagar "${name}".`, 'erro');
            }
            return;
        }

        if (!(await confirmaDescarte(`abrir "${name}"`))) return;
        try {
            const f = await storage.loadFile(name);
            if (f && typeof f.code === 'string') {
                ide.carrega(f.code);
                marcaAtivo(name);
                fechaGaveta();
            }
        } catch (err) {
            console.warn('Storage: loadFile', err);
            status(`Não foi possível abrir "${name}".`, 'erro');
        }
    });

    // ── Novo, salvar e salvar como ───────────────────────────────────
    if (btnNew) {
        btnNew.addEventListener('click', async () => {
            if (!(await confirmaDescarte('criar um arquivo novo'))) return;
            ide.carrega('');
            marcaAtivo(null);
            nomeSugerido = null;
            fechaGaveta();
            editor.focus();
        });
    }

    // Nome válido em qualquer sistema; sem extensão, ganha .c
    function normalizaNome(bruto) {
        const nome = String(bruto || '').trim();
        if (!nome) return { erro: 'Digite um nome para o arquivo.' };
        if (nome.length > 60) return { erro: 'Use no máximo 60 caracteres.' };
        // eslint-disable-next-line no-control-regex -- recusa caracteres de controle no nome do arquivo
        if (/[\\/:*?"<>|\u0000-\u001f]/.test(nome)) return { erro: 'O nome não pode ter \\ / : * ? " < > | nem caracteres de controle.' };
        if (/^\.+$/.test(nome)) return { erro: 'Escolha um nome com letras ou números.' };
        return { nome: /\.[A-Za-z0-9]{1,4}$/.test(nome) ? nome : nome + '.c' };
    }

    async function gravaArquivo(nome) {
        if (!storage) {
            await dialogo.informa({ titulo: 'Sem armazenamento', mensagem: 'Este navegador não deixa guardar arquivos. Use ⬇ Baixar para salvar o código no computador.' });
            return false;
        }
        try {
            await storage.saveFile(nome, editor.value);
            conteudoSalvo = editor.value;
            nomeSugerido = null;
            await refresh();
            marcaAtivo(nome);
            status(`"${nome}" salvo neste navegador.`);
            return true;
        } catch (err) {
            console.warn('Storage: saveFile', err);
            await dialogo.informa({
                titulo: 'Não foi possível salvar',
                mensagem: `O navegador recusou: ${err && err.message ? err.message : err}.\nUse ⬇ Baixar para guardar o código num arquivo .c.`,
            });
            return false;
        }
    }

    async function salvaComo() {
        const bruto = await dialogo.pergunta({
            titulo: 'Salvar como',
            mensagem: 'O arquivo fica guardado neste navegador.',
            rotulo: 'Nome do arquivo',
            valor: activeName || nomeSugerido || 'programa.c',
            confirmar: 'Salvar',
            valida: (texto) => normalizaNome(texto).erro || null,
        });
        if (bruto === null) return false;
        const { nome } = normalizaNome(bruto);
        let existente = null;
        try { existente = storage ? await storage.loadFile(nome) : null; } catch (e) { existente = null; }
        if (existente && nome !== activeName) {
            const ok = await dialogo.confirma({ titulo: 'Substituir arquivo?', mensagem: `Já existe um arquivo "${nome}". Substituir pelo código do editor?`, confirmar: 'Substituir', perigoso: true });
            if (!ok) return false;
        }
        return gravaArquivo(nome);
    }

    const salva = () => (activeName ? gravaArquivo(activeName) : salvaComo());

    if (btnSave) btnSave.addEventListener('click', salva);
    if (btnSaveAs) btnSaveAs.addEventListener('click', salvaComo);

    document.addEventListener('keydown', (event) => {
        if ((event.ctrlKey || event.metaKey) && !event.altKey && (event.key === 's' || event.key === 'S')) {
            event.preventDefault();
            if (document.querySelector('dialog[open]')) return;
            salva();
        }
    });

    // Arquivo gravado pelo programa (aba Arquivos do Programa) vai para o painel Arquivos
    async function salvaDoPrograma(nome, texto) {
        if (!storage) {
            await dialogo.informa({ titulo: 'Sem armazenamento', mensagem: 'Este navegador não deixa guardar arquivos. Use ⬇ para baixar o arquivo.' });
            return false;
        }
        let existente = null;
        try { existente = await storage.loadFile(nome); } catch (e) { existente = null; }
        if (existente && existente.code === texto) { status(`"${nome}" já está salvo com este conteúdo.`); return true; }
        if (existente) {
            const ok = await dialogo.confirma({ titulo: 'Substituir arquivo?', mensagem: `Já existe "${nome}" no painel Arquivos. Substituir pelo conteúdo que o programa gravou?`, confirmar: 'Substituir', perigoso: true });
            if (!ok) return false;
        }
        try {
            await storage.saveFile(nome, texto);
            await refresh();
            status(`"${nome}" salvo no painel Arquivos.`);
            return true;
        } catch (err) {
            console.warn('Storage: saveFile', err);
            await dialogo.informa({ titulo: 'Não foi possível salvar', mensagem: `O navegador recusou: ${err && err.message ? err.message : err}.\nUse ⬇ para baixar o arquivo.` });
            return false;
        }
    }
    window.IFSCeeArquivos = { salvaDoPrograma };

    // ── Importar e baixar .c ─────────────────────────────────────────
    if (btnExportar) {
        btnExportar.addEventListener('click', () => {
            const nome = activeName || nomeSugerido || 'programa.c';
            ide.baixaArquivo(nome, editor.value, 'text/x-csrc');
            status(`Baixando "${nome}".`);
        });
    }

    if (btnImportar && campoImportar) {
        btnImportar.addEventListener('click', () => campoImportar.click());
        campoImportar.addEventListener('change', async () => {
            const arquivo = campoImportar.files && campoImportar.files[0];
            campoImportar.value = ''; // o mesmo arquivo pode ser escolhido de novo
            if (!arquivo) return;
            if (arquivo.size > 1024 * 1024) {
                await dialogo.informa({ titulo: 'Arquivo grande demais', mensagem: `"${arquivo.name}" tem mais de 1 MB. O IFSCee abre programas de até 1 MB.` });
                return;
            }
            if (!(await confirmaDescarte(`abrir "${arquivo.name}"`))) return;
            try {
                const texto = await arquivo.text();
                ide.carrega(texto.replace(/\r\n?/g, '\n'));
                marcaAtivo(null);
                nomeSugerido = normalizaNome(arquivo.name).nome || null;
                fechaGaveta();
                status(`"${arquivo.name}" aberto. Use Salvar para guardá-lo no navegador.`);
            } catch (err) {
                console.warn('importar', err);
                status(`Não foi possível ler "${arquivo.name}".`, 'erro');
            }
        });
    }

    // ── Exemplos ─────────────────────────────────────────────────────
    if (modalExemplos && btnExemplos) {
        btnExemplos.addEventListener('click', () => abreDialogo(modalExemplos));
        modalExemplos.addEventListener('click', async (event) => {
            const card = event.target.closest('[data-exemplo]');
            if (card) {
                fechaDialogo(modalExemplos);
                if (!(await confirmaDescarte('carregar o exemplo'))) return;
                if (ide.carregaExemplo(card.dataset.exemplo)) { marcaAtivo(null); nomeSugerido = null; }
                return;
            }
            if (event.target.closest('[data-close-modal]') || event.target === modalExemplos) fechaDialogo(modalExemplos);
        });
    }

    // ── Gaveta de arquivos em telas estreitas (ARQ-04) ───────────────
    function abreGaveta() {
        if (!painel) return;
        painel.classList.add('panel--aberto');
        if (btnArquivos) btnArquivos.setAttribute('aria-expanded', 'true');
        const primeiro = painel.querySelector('button');
        if (primeiro) primeiro.focus();
    }
    function fechaGaveta() {
        if (!painel || !painel.classList.contains('panel--aberto')) return;
        painel.classList.remove('panel--aberto');
        if (btnArquivos) { btnArquivos.setAttribute('aria-expanded', 'false'); btnArquivos.focus(); }
    }
    if (btnArquivos) btnArquivos.addEventListener('click', () => (painel.classList.contains('panel--aberto') ? fechaGaveta() : abreGaveta()));
    if (btnFecharArquivos) btnFecharArquivos.addEventListener('click', fechaGaveta);
    if (painel) painel.addEventListener('keydown', (event) => { if (event.key === 'Escape') fechaGaveta(); });

    refresh();
})();

// ═══════════════════════════════════════════════════════════════════════
// Manual
// ═══════════════════════════════════════════════════════════════════════
(function () {
    const dialog = document.getElementById('modal-manual');
    const opener = document.getElementById('btn-manual');
    const frame = document.getElementById('manual-frame');
    if (!dialog || !opener) return;

    let jaCarregou = false;

    // Abre o manual; com âncora, vai direto à seção (por exemplo, #suporte)
    function abreManual(ancora) {
        if (frame) {
            if (ancora) frame.setAttribute('src', `manual.html#${ancora}`);
            else if (!jaCarregou) frame.setAttribute('src', 'manual.html');
            jaCarregou = true;
        }
        document.querySelectorAll('dialog[open]').forEach((aberto) => { if (aberto !== dialog) fechaDialogo(aberto); });
        abreDialogo(dialog);
    }

    opener.addEventListener('click', () => abreManual(null));
    // Botões e links com data-abre-manual="seção", inclusive os criados depois (console)
    document.addEventListener('click', (event) => {
        const alvo = event.target.closest('[data-abre-manual]');
        if (!alvo) return;
        event.preventDefault();
        abreManual(alvo.dataset.abreManual || null);
    });

    dialog.addEventListener('click', (event) => {
        if (event.target.closest('[data-close-manual]') || event.target === dialog) fechaDialogo(dialog);
    });
})();
