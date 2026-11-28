const btnPrepare = document.getElementById('btn-prepare');
const btnEdit = document.getElementById('btn-edit');
const [btnFirst, btnPrev, btnPlay, btnNext, btnLast] = ['btn-first', 'btn-prev', 'btn-play', 'btn-next', 'btn-last'].map(id => document.getElementById(id));
const btnToggleAST = document.getElementById('btn-toggle-ast');
const btnExportAST = document.getElementById('btn-export-ast');
const btnExpandAll = document.getElementById('btn-expand-all');
const btnCollapseAll = document.getElementById('btn-collapse-all');
const speedControl = document.getElementById('speed-control');
const speedDisplay = document.getElementById('speed-display');
const codeEditor = document.getElementById('code-editor');
const editorCaixa = document.getElementById('editor');
const editorLinhas = document.getElementById('editor-linhas');
const editorRealce = document.getElementById('editor-realce');
const statusEditor = document.getElementById('status-editor');
const abaSaida = document.getElementById('aba-saida');
const abaArquivos = document.getElementById('aba-arquivos');
const painelArquivosPrograma = document.getElementById('arquivos-programa');
const contadorArquivos = document.getElementById('contador-arquivos');
const executionView = document.getElementById('code-execution-view');
const memoryVisualizer = document.getElementById('memory-visualizer');
const watchPanel = document.getElementById('watch-panel');
const outputPanel = document.getElementById('output-panel');
const astPanel = document.getElementById('ast-panel');
const astVisualizer = document.getElementById('ast-visualizer');
const painelEntrada = document.getElementById('entrada-programa');
const campoEntrada = document.getElementById('campo-entrada');
const btnEnviarEntrada = document.getElementById('btn-enviar-entrada');
const btnEof = document.getElementById('btn-eof');

let executionEngine = null; let historico = []; let currentStepIndex = -1;
// Variáveis observadas, pelo endereço: em recursão cada chamada tem a sua (UI-19)
let watchedVariables = new Map(); // endereço → { nome }
let autoPlayInterval = null;
let playSpeed = 5;
let parsedAST = null;
let astVisible = false;

// Memória exibida: reconstruída a partir do diário do interpretador (PERF-01)
let visaoMemoria = null;
let ultimaPosicaoDesenhada = -1;
// Entrada pelo teclado (scanf, getchar, fgets)
let aguardandoEntrada = false;
let modoContinuo = null; // 'play' ou 'ultimo': retomado depois que a entrada chega
let motorTerminou = false;
// Saída incremental: cada evento guarda como o painel fica depois dele (PERF-04)
let saidaExibidaAte = -1;
let filhosNaSaida = 0, textoNoFim = 0, fimEhTexto = false, ultimaPosicao = 0;

outputPanel.dataset.vazio = 'A saída do programa aparece aqui.';

// "1 byte", "4 bytes"
const bytesPorExtenso = (n) => `${n} ${n === 1 ? 'byte' : 'bytes'}`;

function escapaHtml(texto) {
    return String(texto)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// JSON da AST: constantes inteiras enormes são BigInt, que o JSON.stringify recusa; viram texto
function jsonSeguro(valor, espacos) {
    return JSON.stringify(valor, (chave, v) => (typeof v === 'bigint' ? v.toString() : v), espacos);
}

const palavrasChave = new Set(['if', 'else', 'while', 'for', 'do', 'break', 'continue', 'return', 'sizeof',
    'switch', 'case', 'default', 'typedef', 'struct', 'union', 'enum', 'goto']);
const tiposC = new Set(['int', 'char', 'void', 'float', 'double', 'short', 'long', 'unsigned', 'signed',
    'const', 'static', 'extern', 'volatile', 'register', 'auto', '_Bool', 'bool', 'size_t', 'FILE']);
const funcoesPadrao = new Set(['printf', 'scanf', 'sscanf', 'fscanf', 'malloc', 'free', 'calloc', 'realloc',
    'puts', 'putchar', 'sprintf', 'snprintf', 'fprintf', 'fputs', 'fputc', 'putc', 'getchar', 'getc', 'fgetc',
    'gets', 'fgets', 'fflush', 'perror',
    'strlen', 'strcpy', 'strncpy', 'strcat', 'strncat', 'strcmp', 'strncmp',
    'strchr', 'strrchr', 'strstr', 'strdup', 'memcpy', 'memmove', 'memset', 'memcmp',
    'atoi', 'atof', 'atol', 'strtol', 'strtod', 'abs', 'labs', 'rand', 'srand', 'exit', 'system',
    'sin', 'cos', 'tan', 'sqrt', 'pow', 'ceil', 'floor', 'fabs', 'log', 'log10', 'exp', 'round', 'fmod',
    'isalpha', 'isdigit', 'isspace', 'isalnum', 'isupper', 'islower', 'toupper', 'tolower',
    'time', 'clock', 'setlocale']);

const padraoSintaxe = /(\/\/.*$|\/\*.*?\*\/)|(\/\*.*$)|(^\s*#\s*\w+.*$)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?)|(\b(?:0[xX][\da-fA-F]+|\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)[fFlLuU]*\b|\.\d+(?:[eE][+-]?\d+)?[fFlL]?\b)|(\b[A-Za-z_]\w*\b)/g;

// Realce de um trecho de linha. abriuComentario: a linha termina dentro de /* ... */
function realcaTrecho(linha) {
    let saida = '';
    let ultimo = 0;
    let abriuComentario = false;
    for (const m of linha.matchAll(padraoSintaxe)) {
        const [texto, comentario, comentarioAberto, diretiva, literal, numero, palavra] = m;
        saida += escapaHtml(linha.slice(ultimo, m.index));
        let classe = null;
        if (comentario) classe = 'syntax-comment';
        else if (comentarioAberto) { classe = 'syntax-comment'; abriuComentario = true; }
        else if (diretiva) classe = 'syntax-preprocessor';
        else if (literal) classe = 'syntax-string';
        else if (numero) classe = 'syntax-number';
        else if (palavrasChave.has(palavra)) classe = 'syntax-keyword';
        else if (tiposC.has(palavra)) classe = 'syntax-type';
        else if (funcoesPadrao.has(palavra) && /^\s*\(/.test(linha.slice(m.index + texto.length))) classe = 'syntax-function';
        saida += classe ? `<span class="${classe}">${escapaHtml(texto)}</span>` : escapaHtml(texto);
        ultimo = m.index + texto.length;
    }
    return { html: saida + escapaHtml(linha.slice(ultimo)), abriuComentario };
}

function realcaSintaxe(linha) { return realcaTrecho(linha).html; }

// Realce do programa inteiro, uma string de HTML por linha; /* ... */ pode atravessar linhas
function realcaLinhas(codigo) {
    let emComentario = false;
    return codigo.split('\n').map((linha) => {
        let html = '';
        let resto = linha;
        if (emComentario) {
            const fim = resto.indexOf('*/');
            if (fim < 0) return resto ? `<span class="syntax-comment">${escapaHtml(resto)}</span>` : '';
            html = `<span class="syntax-comment">${escapaHtml(resto.slice(0, fim + 2))}</span>`;
            resto = resto.slice(fim + 2);
            emComentario = false;
        }
        const r = realcaTrecho(resto);
        emComentario = r.abriuComentario;
        return html + r.html;
    });
}

// ═══════════════════════════════════════════════════════════════════════
// Editor: realce enquanto digita, números de linha, Tab e linha com erro (UI-17)
// ═══════════════════════════════════════════════════════════════════════

let linhaComErro = null;
let totalDeLinhasDesenhado = -1;
let realcePendente = false;

function atualizaLinhas(codigo) {
    const total = codigo.split('\n').length;
    if (total === totalDeLinhasDesenhado && !atualizaLinhas.forcar) return;
    atualizaLinhas.forcar = false;
    totalDeLinhasDesenhado = total;
    const numeros = [];
    for (let i = 1; i <= total; i++) numeros.push(i === linhaComErro ? `<span class="linha-erro">${i}</span>` : String(i));
    editorLinhas.innerHTML = numeros.join('\n');
}

// Redesenha o realce e os números de linha a partir do conteúdo do textarea
function atualizaEditor() {
    realcePendente = false;
    if (!editorRealce) return;
    const codigo = codeEditor.value;
    // Um pre não desenha a última linha vazia: o espaço mantém o realce do tamanho do textarea
    editorRealce.innerHTML = realcaLinhas(codigo).join('\n') + (codigo.endsWith('\n') || codigo === '' ? ' ' : '');
    atualizaLinhas(codigo);
}

function agendaRealce() {
    if (realcePendente) return;
    realcePendente = true;
    (window.requestAnimationFrame || ((f) => setTimeout(f, 16)))(atualizaEditor);
}

function marcaLinhaComErro(linha) {
    linhaComErro = linha;
    atualizaLinhas.forcar = true;
    atualizaLinhas(codeEditor.value);
    const marca = editorLinhas.querySelector('.linha-erro');
    if (marca && marca.scrollIntoView) marca.scrollIntoView({ block: 'center', behavior: comportamentoDaRolagem() });
}

// Rolagem suave, a não ser que o sistema peça menos movimento (A11Y-06)
function comportamentoDaRolagem() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

// Insere texto no lugar da seleção mantendo o desfazer (Ctrl+Z) do navegador
function insereNoEditor(texto, inicio = codeEditor.selectionStart, fim = codeEditor.selectionEnd) {
    codeEditor.setSelectionRange(inicio, fim);
    let ok = false;
    try { ok = typeof document.execCommand === 'function' && document.execCommand('insertText', false, texto); } catch (e) { ok = false; }
    if (!ok) {
        codeEditor.setRangeText(texto, inicio, fim, 'end');
        codeEditor.dispatchEvent(new Event('input', { bubbles: true }));
    }
}

const RECUO = '    ';
let tabLiberado = false; // depois de Esc, Tab sai do editor (sem armadilha de teclado)

codeEditor.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Escape') { tabLiberado = true; return; }
    if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) {
        if (tabLiberado) { tabLiberado = false; return; }
        event.preventDefault();
        const valor = codeEditor.value;
        const inicio = codeEditor.selectionStart, fim = codeEditor.selectionEnd;
        const variasLinhas = valor.slice(inicio, fim).includes('\n');
        if (!event.shiftKey && !variasLinhas) { insereNoEditor(RECUO); return; }
        // Recua ou avança todas as linhas tocadas pela seleção
        const comecoDaLinha = valor.lastIndexOf('\n', inicio - 1) + 1;
        const fimEfetivo = fim > inicio && valor[fim - 1] === '\n' ? fim - 1 : fim;
        const linhas = valor.slice(comecoDaLinha, fimEfetivo).split('\n');
        const novas = linhas.map((l) => (event.shiftKey ? l.replace(/^( {1,4}|\t)/, '') : RECUO + l));
        const texto = novas.join('\n');
        insereNoEditor(texto, comecoDaLinha, fimEfetivo);
        const primeiraMudou = novas[0].length - linhas[0].length;
        codeEditor.setSelectionRange(Math.max(comecoDaLinha, inicio + primeiraMudou), comecoDaLinha + texto.length);
        return;
    }
    tabLiberado = false;
    if (event.key === '}' && !event.ctrlKey && !event.altKey && !event.metaKey && codeEditor.selectionStart === codeEditor.selectionEnd) {
        // '}' no começo de uma linha recuada volta um nível
        const valor = codeEditor.value;
        const inicio = codeEditor.selectionStart;
        const comecoDaLinha = valor.lastIndexOf('\n', inicio - 1) + 1;
        const antes = valor.slice(comecoDaLinha, inicio);
        if (antes.length > 0 && /^[ \t]+$/.test(antes)) {
            event.preventDefault();
            insereNoEditor(antes.replace(/( {1,4}|\t)$/, '') + '}', comecoDaLinha, inicio);
        }
        return;
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) {
        // Nova linha com o mesmo recuo; depois de '{', um nível a mais
        const valor = codeEditor.value;
        const inicio = codeEditor.selectionStart;
        const comecoDaLinha = valor.lastIndexOf('\n', inicio - 1) + 1;
        const recuo = /^[ \t]*/.exec(valor.slice(comecoDaLinha, inicio))[0];
        const antes = valor.slice(comecoDaLinha, inicio).trimEnd();
        event.preventDefault();
        insereNoEditor('\n' + recuo + (antes.endsWith('{') ? RECUO : ''));
    }
});

// O textarea nunca rola sozinho: quem rola é o contêiner, junto com o realce.
// Depois de cada mudança, o contêiner acompanha o cursor.
function revelaCursor() {
    const caixa = codeEditor.closest('.code-container');
    if (!caixa || !caixa.getBoundingClientRect || editorCaixa && editorCaixa.style.display === 'none') return;
    codeEditor.scrollTop = 0; codeEditor.scrollLeft = 0;
    const estilo = getComputedStyle(codeEditor);
    const alturaLinha = parseFloat(estilo.lineHeight) || 21;
    const margemTopo = parseFloat(estilo.paddingTop) || 0, margemEsquerda = parseFloat(estilo.paddingLeft) || 0;
    const antes = codeEditor.value.slice(0, codeEditor.selectionEnd);
    const inicioDaLinha = antes.lastIndexOf('\n') + 1;
    const linha = antes.length - antes.replace(/\n/g, '').length;
    let coluna = 0;
    for (const c of antes.slice(inicioDaLinha)) coluna = c === '\t' ? coluna + 4 - (coluna % 4) : coluna + 1;
    if (!revelaCursor.larguraDoCaractere) {
        const medida = document.createElement('span');
        medida.textContent = 'M'.repeat(20);
        editorRealce.appendChild(medida);
        revelaCursor.larguraDoCaractere = medida.getBoundingClientRect().width / 20 || 8;
        medida.remove();
    }
    const area = codeEditor.getBoundingClientRect();
    const visivel = caixa.getBoundingClientRect();
    const larguraDasLinhas = editorLinhas ? editorLinhas.getBoundingClientRect().width : 0;
    const topo = area.top + margemTopo + linha * alturaLinha;
    const esquerda = area.left + margemEsquerda + coluna * revelaCursor.larguraDoCaractere;
    const baseVisivel = visivel.top + caixa.clientHeight;
    const direitaVisivel = visivel.left + caixa.clientWidth;
    if (topo < visivel.top) caixa.scrollTop -= visivel.top - topo + alturaLinha;
    else if (topo + alturaLinha > baseVisivel) caixa.scrollTop += topo + alturaLinha - baseVisivel + alturaLinha;
    if (coluna === 0) caixa.scrollLeft = 0;
    else if (esquerda < visivel.left + larguraDasLinhas) caixa.scrollLeft -= visivel.left + larguraDasLinhas - esquerda + 40;
    else if (esquerda + 2 > direitaVisivel) caixa.scrollLeft += esquerda + 2 - direitaVisivel + 40;
}

codeEditor.addEventListener('input', () => {
    if (linhaComErro !== null) { linhaComErro = null; atualizaLinhas.forcar = true; }
    atualizaEditor();
    revelaCursor();
});
codeEditor.addEventListener('keyup', (event) => {
    if (/^(Arrow|Page|Home|End)/.test(event.key)) revelaCursor();
});
codeEditor.addEventListener('scroll', () => { codeEditor.scrollTop = 0; codeEditor.scrollLeft = 0; });

function emExecucao() { return executionView.style.display !== 'none'; }

function mostraEditor() {
    executionView.style.display = 'none';
    if (editorCaixa) editorCaixa.style.display = '';
    else codeEditor.style.display = 'block';
    atualizaEditor();
}

// Volta para a edição: para a execução e esconde a entrada
function saiDaExecucao() {
    const ultimo = historico[historico.length - 1];
    mostraEditor();
    toggleButtons(false); executionEngine = null;
    aguardandoEntrada = false; modoContinuo = null;
    atualizaPainelEntrada();
    // Erro em tempo de execução: marca a linha no editor também
    if (ultimo && ultimo.type === 'ERROR') {
        const m = /\[Linha (\d+)/.exec(ultimo.message || '');
        const linha = m ? Number(m[1]) : ultimo.previousLine;
        if (linha) marcaLinhaComErro(linha);
    }
}

// Troca o conteúdo do editor por código de fora (exemplo, arquivo, rascunho).
// Sai do modo de execução, que mostraria o programa antigo (UI-09).
// marcaComoSalvo: o conteúdo novo é a referência para "alterações não salvas".
function carregaNoEditor(codigo, { marcaComoSalvo = true } = {}) {
    if (emExecucao()) saiDaExecucao();
    codeEditor.value = codigo;
    linhaComErro = null; atualizaLinhas.forcar = true;
    atualizaEditor();
    if (marcaComoSalvo) codeEditor.dispatchEvent(new CustomEvent('ifscee:conteudo-carregado'));
}

let temporizadorDoStatus = null;
function mostraStatus(texto, tipo = 'info') {
    if (!statusEditor) return;
    statusEditor.textContent = texto;
    statusEditor.classList.toggle('status-editor--erro', tipo === 'erro');
    if (temporizadorDoStatus) clearTimeout(temporizadorDoStatus);
    temporizadorDoStatus = tipo === 'erro' ? null : setTimeout(() => { statusEditor.textContent = ''; }, 5000);
}

// Download de um arquivo gerado na página. A URL só é revogada depois,
// porque revogar logo após o click() cancela o download em alguns navegadores (UI-15).
function baixaArquivo(nome, conteudo, tipo = 'text/plain') {
    const url = URL.createObjectURL(new Blob([conteudo], { type: tipo.startsWith('text/') || tipo.endsWith('json') ? `${tipo};charset=utf-8` : tipo }));
    const a = document.createElement('a');
    a.href = url; a.download = nome; a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

btnPrepare.addEventListener('click', () => {
    // Sem trim(): as linhas do erro têm de bater com as do editor (UI-12)
    const sourceCode = codeEditor.value;
    if (!sourceCode.trim()) { mostraStatus('Digite algum código C antes de executar.', 'erro'); codeEditor.focus(); return; }

    paraPlay();
    outputPanel.replaceChildren();
    memoryVisualizer.innerHTML = '<p class="empty-msg">Aguardando execução...</p>';
    historico = [];
    currentStepIndex = -1;
    reiniciaSaida();
    aguardandoEntrada = false;
    modoContinuo = null;
    motorTerminou = false;
    atualizaPainelEntrada();

    try {
        const preprocessor = new IFSCeePreprocessor(sourceCode);
        const processedCode = preprocessor.process();

        const lexer = new IFSCeeLexer(processedCode);
        parsedAST = new IFSCeeParser(lexer.tokenize()).parse();
        // O programa encontra, para o fopen, os arquivos salvos no painel Arquivos
        const interpretador = new IFSCeeInterpreter(parsedAST, { interativo: true, arquivos: window.IFSCeeArquivosSalvos || new Map() });
        const avisosIniciais = [...preprocessor.avisos, ...lexer.avisos].sort((a, b) => a.linha - b.linha);
        executionEngine = comAvisosIniciais(avisosIniciais, interpretador.interpret());
        visaoMemoria = new VisaoMemoria(interpretador.memory.diario, interpretador.memory.arquivosIniciais);
        renderArquivosDoPrograma(visaoMemoria);
        ultimaPosicaoDesenhada = -1;

        enterExecutionMode(sourceCode); toggleButtons(true);
        renderAST(parsedAST);
        outputPanel.dataset.vazio = 'Sistema pronto. Clique em "Próximo".';
    } catch (e) {
        executionEngine = null;
        outputPanel.replaceChildren();
        const aviso = document.createElement('div');
        aviso.className = 'saida-erro';
        aviso.textContent = e.message;
        outputPanel.append(aviso);
        // Recurso fora do subconjunto: aponta para a lista do que funciona
        if (/não (é|são) suportad/.test(e.message || '')) {
            const link = document.createElement('button');
            link.type = 'button';
            link.className = 'saida-link';
            link.dataset.abreManual = 'suporte';
            link.textContent = 'Veja o que o IFSCee suporta no Manual';
            outputPanel.append(link);
        }
        const m = /\[Linha (\d+)/.exec(e.message || '');
        if (m) marcaLinhaComErro(Number(m[1]));
    }
});

// Avisos do pré-processador e do léxico entram como os primeiros eventos da execução
function* comAvisosIniciais(avisos, motor) {
    for (const a of avisos) yield { type: 'AVISO', mensagem: `[Linha ${a.linha}] ${a.mensagem}`, pos: 0 };
    let resposta;
    for (;;) {
        const r = resposta === undefined ? motor.next() : motor.next(resposta);
        if (r.done) return r.value;
        resposta = yield r.value;
    }
}

// ═══════════════════════════════════════════════════════════════════════
// Avanço da execução
// ═══════════════════════════════════════════════════════════════════════

// Pede o próximo evento ao interpretador e o guarda no histórico.
// Devolve o evento, ou null se o programa acabou ou está esperando entrada.
function avancaMotor(entrada) {
    if (!executionEngine || motorTerminou) return null;
    if (aguardandoEntrada && entrada === undefined) return null;
    const resultado = entrada === undefined ? executionEngine.next() : executionEngine.next(entrada);
    if (entrada !== undefined) aguardandoEntrada = false;
    if (resultado.done) { motorTerminou = true; return null; }
    const evento = resultado.value;
    registraEvento(evento);
    if (evento.type === 'INPUT_REQUEST') aguardandoEntrada = true;
    if (evento.type === 'PROGRAM_END' || evento.type === 'ERROR') motorTerminou = true;
    return evento;
}

function ehFimDoPrograma(evento) {
    return evento && (evento.type === 'PROGRAM_END' || evento.type === 'ERROR');
}

// Eventos em que Próximo, Anterior e Play param. Atualizações de memória e
// impressões acompanham o passo da linha, sem exigir cliques próprios (UI-11).
const TIPOS_DE_PARADA = new Set(['STEP', 'INPUT_REQUEST', 'AVISO', 'ERROR', 'PROGRAM_END']);
const ehParada = (evento) => !!evento && TIPOS_DE_PARADA.has(evento.type);
const LIMITE_EVENTOS_POR_PASSO = 10000;

// Avança até a próxima parada, pelo histórico ou pedindo eventos ao interpretador.
// Devolve o evento exibido, ou null se não havia para onde ir.
function avancaUmPasso() {
    let indice = currentStepIndex;
    for (let n = 0; n < LIMITE_EVENTOS_POR_PASSO; n++) {
        if (indice < historico.length - 1) indice++;
        else {
            if (aguardandoEntrada || motorTerminou || !avancaMotor()) break;
            indice = historico.length - 1;
        }
        if (ehParada(historico[indice])) break;
    }
    if (indice === currentStepIndex) return null;
    currentStepIndex = indice;
    applyState(historico[indice]);
    return historico[indice];
}

function voltaUmPasso() {
    let indice = currentStepIndex - 1;
    while (indice > 0 && !ehParada(historico[indice])) indice--;
    if (indice < 0) return;
    currentStepIndex = indice;
    applyState(historico[indice]);
}

btnNext.addEventListener('click', () => {
    if (aguardandoEntrada && currentStepIndex === historico.length - 1) { campoEntrada.focus(); return; }
    avancaUmPasso();
});

btnPrev.addEventListener('click', voltaUmPasso);

btnFirst.addEventListener('click', () => {
    if (historico.length === 0) return;
    const primeira = historico.findIndex(ehParada);
    currentStepIndex = primeira < 0 ? 0 : primeira;
    applyState(historico[currentStepIndex]);
});

// Play e Pause trocam só o ícone e o nome acessível do botão (UI-14)
function marcaBotaoPlay(tocando) {
    const icone = btnPlay.querySelector('span') || btnPlay;
    icone.textContent = tocando ? '⏸' : '▶';
    btnPlay.setAttribute('aria-label', tocando ? 'Pausar' : 'Reproduzir');
    btnPlay.title = tocando ? 'Pausar (Espaço)' : 'Reproduzir (Espaço)';
    btnPlay.classList.toggle('playing', tocando);
}

function paraPlay() {
    if (autoPlayInterval) clearInterval(autoPlayInterval);
    autoPlayInterval = null;
    marcaBotaoPlay(false);
}

function iniciaPlay() {
    marcaBotaoPlay(true);
    const delayMs = 1000 / playSpeed;
    autoPlayInterval = setInterval(() => {
        if (aguardandoEntrada && currentStepIndex === historico.length - 1) { paraPlay(); modoContinuo = 'play'; campoEntrada.focus(); return; }
        const evento = avancaUmPasso();
        if (!evento) { paraPlay(); return; }
        if (ehFimDoPrograma(evento)) paraPlay();
        else if (evento.type === 'INPUT_REQUEST' && currentStepIndex === historico.length - 1) { paraPlay(); modoContinuo = 'play'; campoEntrada.focus(); }
    }, delayMs);
}

btnPlay.addEventListener('click', () => {
    if (autoPlayInterval) paraPlay();
    else iniciaPlay();
});

speedControl.addEventListener('input', (e) => {
    playSpeed = parseInt(e.target.value);
    speedDisplay.textContent = `${playSpeed}x`;
    if (autoPlayInterval) {
        clearInterval(autoPlayInterval); autoPlayInterval = null;
        btnPlay.click();
    }
});

const limitePassos = 100000;
btnLast.addEventListener('click', () => {
    if (aguardandoEntrada) {
        currentStepIndex = historico.length - 1;
        applyState(historico[currentStepIndex]);
        modoContinuo = 'ultimo';
        campoEntrada.focus();
        return;
    }
    let passos = 0;
    let evento = avancaMotor();
    while (evento && !ehFimDoPrograma(evento) && evento.type !== 'INPUT_REQUEST' && ++passos < limitePassos) {
        evento = avancaMotor();
    }
    if (historico.length === 0) return;
    currentStepIndex = historico.length - 1;
    applyState(historico[currentStepIndex]);
    if (aguardandoEntrada) { modoContinuo = 'ultimo'; campoEntrada.focus(); }
    if (passos >= limitePassos) {
        mostraAviso(`Parado após ${limitePassos.toLocaleString('pt-BR')} passos: possível laço infinito. Clique em Último para continuar.`);
    }
});

btnEdit.addEventListener('click', () => {
    saiDaExecucao();
    codeEditor.focus();
});

// ═══════════════════════════════════════════════════════════════════════
// Entrada pelo teclado
// ═══════════════════════════════════════════════════════════════════════

// Envia uma linha ao programa; null envia fim de arquivo (EOF)
function enviaEntrada(texto) {
    if (!aguardandoEntrada) return;
    campoEntrada.value = '';
    const evento = avancaMotor(texto === null ? null : texto + '\n');
    if (evento) {
        currentStepIndex = historico.length - 1;
        applyState(evento);
    } else {
        atualizaPainelEntrada();
    }
    const modo = modoContinuo;
    modoContinuo = null;
    if (aguardandoEntrada || motorTerminou) return;
    if (modo === 'play') iniciaPlay();
    else if (modo === 'ultimo') btnLast.click();
}

function atualizaPainelEntrada() {
    if (!painelEntrada) return;
    const mostra = aguardandoEntrada && currentStepIndex === historico.length - 1;
    painelEntrada.hidden = !mostra;
    if (mostra) campoEntrada.focus();
}

if (painelEntrada) painelEntrada.addEventListener('submit', (event) => event.preventDefault());

if (campoEntrada) {
    campoEntrada.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') { event.preventDefault(); enviaEntrada(campoEntrada.value); }
        else if (event.key === 'd' && event.ctrlKey) { event.preventDefault(); enviaEntrada(null); }
    });
    btnEnviarEntrada.addEventListener('click', () => enviaEntrada(campoEntrada.value));
    btnEof.addEventListener('click', () => enviaEntrada(null));
}

// ═══════════════════════════════════════════════════════════════════════
// Estado de cada passo
// ═══════════════════════════════════════════════════════════════════════

function applyState(state) {
    renderizaSaida(currentStepIndex);

    if (visaoMemoria && state.pos !== undefined && state.pos !== ultimaPosicaoDesenhada) {
        visaoMemoria.irPara(state.pos);
        ultimaPosicaoDesenhada = state.pos;
        renderMemory(visaoMemoria);
        updateWatchPanel(visaoMemoria);
        renderArquivosDoPrograma(visaoMemoria);
    }

    if (state.type === 'ERROR' || state.type === 'PROGRAM_END') {
        updateLineHighlights(null, state.previousLine);
        highlightASTNode(null);
    } else if (state.type === 'STEP') {
        updateLineHighlights(state.nextLine, state.previousLine);
        highlightASTNode(state.nextLine);
    } else if (state.type === 'INPUT_REQUEST') {
        updateLineHighlights(state.previousLine, null);
    }
    atualizaPainelEntrada();
}

// ── Saída incremental ────────────────────────────────────────────────

function reiniciaSaida() {
    saidaExibidaAte = -1;
    filhosNaSaida = 0; textoNoFim = 0; fimEhTexto = false; ultimaPosicao = 0;
}

// O que cada evento acrescenta ao painel de saída
function contribuicaoDeSaida(evento) {
    switch (evento.type) {
        case 'TERMINAL_PRINT':
            return evento.fluxo === 'stderr' ? { tag: 'span', classe: 'saida-stderr', texto: evento.output } : { texto: evento.output };
        case 'INPUT_ECHO': return { tag: 'span', classe: 'saida-eco', texto: evento.texto };
        case 'AVISO': return { tag: 'div', classe: 'saida-aviso', texto: '⚠ ' + evento.mensagem };
        case 'ERROR': return { tag: 'div', classe: 'saida-erro', texto: evento.message };
        case 'PROGRAM_END': return { tag: 'div', classe: 'saida-fim', texto: `Fim do programa (código ${evento.exitCode})` };
    }
    return null;
}

// Guarda o evento no histórico com a posição da memória e o tamanho da saída depois dele
function registraEvento(evento) {
    if (evento.pos === undefined) evento.pos = ultimaPosicao;
    ultimaPosicao = evento.pos;
    const c = contribuicaoDeSaida(evento);
    if (c) {
        if (c.tag === undefined) {
            if (fimEhTexto) textoNoFim += c.texto.length;
            else { filhosNaSaida++; textoNoFim = c.texto.length; fimEhTexto = true; }
        } else {
            filhosNaSaida++; textoNoFim = 0; fimEhTexto = false;
        }
    }
    evento.marcaSaida = { filhos: filhosNaSaida, texto: textoNoFim, fimEhTexto };
    historico.push(evento);
}

function aplicaContribuicao(evento) {
    const c = contribuicaoDeSaida(evento);
    if (!c) return;
    if (c.tag === undefined) {
        const ultimo = outputPanel.lastChild;
        if (ultimo && ultimo.nodeType === 3) ultimo.appendData(c.texto);
        else outputPanel.appendChild(document.createTextNode(c.texto));
    } else {
        const el = document.createElement(c.tag);
        el.className = c.classe;
        el.textContent = c.texto;
        outputPanel.appendChild(el);
    }
}

// Deixa o painel como ele estava depois do evento 'indice', mexendo só no que mudou
function renderizaSaida(indice) {
    if (indice < 0) { outputPanel.replaceChildren(); saidaExibidaAte = -1; return; }
    if (saidaExibidaAte > indice) {
        const marca = historico[indice].marcaSaida;
        while (outputPanel.childNodes.length > marca.filhos) outputPanel.lastChild.remove();
        const ultimo = outputPanel.lastChild;
        if (marca.fimEhTexto && ultimo && ultimo.nodeType === 3 && ultimo.data.length > marca.texto) {
            ultimo.deleteData(marca.texto, ultimo.data.length - marca.texto);
        }
    } else {
        if (saidaExibidaAte < 0) outputPanel.replaceChildren();
        for (let i = saidaExibidaAte + 1; i <= indice; i++) aplicaContribuicao(historico[i]);
    }
    saidaExibidaAte = indice;
    outputPanel.scrollTop = outputPanel.scrollHeight;
}

// Compatibilidade: refaz a saída inteira até o passo atual
function rebuildOutput() {
    saidaExibidaAte = -1;
    renderizaSaida(currentStepIndex);
}

function mostraAviso(texto) {
    const aviso = document.createElement('div');
    aviso.className = 'saida-aviso';
    aviso.textContent = texto;
    outputPanel.append(aviso);
}

function highlightASTNode(line) {
    document.querySelectorAll('.ast-node-header.executing').forEach(h => h.classList.remove('executing'));
    if (!line || !astVisible) return;
    document.querySelectorAll('.ast-node-header').forEach(header => {
        if (header.dataset.line && parseInt(header.dataset.line) === line) {
            header.classList.add('executing');
            let parent = header.closest('.ast-node');
            while (parent) {
                parent.classList.remove('ast-collapsed');
                const toggle = parent.querySelector('.ast-toggle');
                if (toggle && toggle.textContent === '▶') toggle.textContent = '▼';
                parent = parent.parentElement.closest('.ast-node');
            }
            if (document.querySelector('.ast-node-header.executing') === header) {
                header.scrollIntoView({ behavior: comportamentoDaRolagem(), block: 'center' });
            }
        }
    });
}

// ═══════════════════════════════════════════════════════════════════════
// Memória
// ═══════════════════════════════════════════════════════════════════════

const LIMITE_CELULAS = 64;      // arrays grandes: só as primeiras células (PERF-04)
const LIMITE_LINHAS_2D = 16;
const LIMITE_ELEMENTOS_STRUCT = 16;
const ORDEM_REGIOES = { STACK: 0, GLOBAL: 1, HEAP: 2, RODATA: 3 };

function ehTerminador(valor) {
    return valor === '\0' || valor === 0;
}

function ehTipoChar(tipo) {
    return typeof tipo === 'string' && /\bchar\b/.test(tipo) && !tipo.includes('*') && !tipo.includes('[');
}

function ehTipoPonteiro(tipo) {
    return typeof tipo === 'string' && /\*\s*(const\s*)?$/.test(tipo);
}

// Valor de uma célula para exibição
function exibeValorMemoria(valor, tipo) {
    if (valor === null || valor === undefined) return '<span class="uninitialized-memory">lixo</span>';
    if (ehTipoChar(tipo)) {
        if (ehTerminador(valor)) return '<span class="null-terminator">\\0</span>';
        if (typeof valor === 'string') return escapaHtml(`'${valor}'`);
        const escapes = { 10: '\\n', 9: '\\t', 13: '\\r' };
        if (escapes[valor]) return escapaHtml(`'${escapes[valor]}' (${valor})`);
        if (valor >= 32 && valor < 127) return escapaHtml(`'${String.fromCharCode(valor)}' (${valor})`);
        return escapaHtml(String(valor));
    }
    return escapaHtml(textoDoValor(valor, tipo));
}

// Texto de um escalar como o C mostra: float com 7 algarismos, double com 15,
// nan e -nan, inf, e inteiros de 64 bits sem perder dígitos
function textoDoValor(valor, tipo) {
    if (typeof valor === 'number' && Number.isFinite(valor) && typeof tipo === 'string' && !ehTipoPonteiro(tipo)) {
        if (/\bfloat\b/.test(tipo)) return String(Number(valor.toPrecision(7)));
        if (/\bdouble\b/.test(tipo)) return String(Number(valor.toPrecision(15)));
    }
    return TypeSystem.textoDoValor(valor);
}

// Para onde um ponteiro aponta: "v[1]", "x", "malloc(20)[+4]"
function destinoDoPonteiro(mem, endereco) {
    if (!endereco) return 'NULL';
    for (const [inicio, meta] of mem.allocations) {
        const tamanho = meta.tamanhoTotal || meta.byteSize || 1;
        if (endereco < inicio || endereco >= inicio + tamanho) continue;
        const deslocamento = endereco - inicio;
        if (!meta.active) return `${meta.name} (${meta.isFile ? 'fechado' : 'liberado'})`;
        if (deslocamento === 0) return meta.name;
        if (meta.isArray && meta.byteSize && deslocamento % meta.byteSize === 0) return `${meta.name}[${deslocamento / meta.byteSize}]`;
        return `${meta.name} + ${deslocamento}`;
    }
    return null;
}

function textoDeCharArray(mem, inicio, limite) {
    const bytes = [];
    for (let k = 0; k < limite; k++) {
        const v = mem.read(inicio + k);
        if (v === null || v === 0) break;
        bytes.push(Number(v) & 0xFF);
    }
    try { return new TextDecoder().decode(Uint8Array.from(bytes)); } catch (e) { return String.fromCharCode(...bytes); }
}

function resumoStruct(mem, endereco, nomeStruct, profundidade = 0) {
    const def = TypeSystem.pegaStructDef(nomeStruct);
    if (!def || profundidade > 2) return '{...}';
    const partes = def.fields.map((campo) => {
        const e = endereco + campo.offset;
        if (campo.ehArray && ehTipoChar(campo.type)) return `${campo.name}: "${textoDeCharArray(mem, e, campo.totalLength)}"`;
        if (campo.ehArray) return `${campo.name}: [...]`;
        if (/^(const )?struct /.test(campo.type) && !ehTipoPonteiro(campo.type)) return `${campo.name}: ${resumoStruct(mem, e, campo.type.replace(/^(const )?struct /, ''), profundidade + 1)}`;
        const v = mem.read(e);
        return `${campo.name}: ${v === null ? '?' : (ehTipoChar(campo.type) && v >= 32 && v < 127 ? `'${String.fromCharCode(v)}'` : textoDoValor(v, campo.type))}`;
    });
    return `{${partes.join(', ')}}`;
}

// Bloco do calloc: as posições que ainda não foram escritas valem 0
function leitorDoBloco(memoria, inicio, meta) {
    if (meta.region !== 'HEAP' || !meta.zerado) return memoria;
    const fim = inicio + (meta.tamanhoBloco || 0);
    const leitor = Object.create(memoria);
    leitor.read = (e) => {
        const v = memoria.read(e);
        return v === null && e >= inicio && e < fim ? 0 : v;
    };
    return leitor;
}

function renderMemory(memoria) {
    memoryVisualizer.innerHTML = '';
    if (!memoria || memoria.allocations.size === 0) return;

    const alocacoes = [...memoria.allocations.entries()]
        .filter(([, meta]) => meta.active)
        .sort((a, b) => (ORDEM_REGIOES[a[1].region] - ORDEM_REGIOES[b[1].region]) || (a[0] - b[0]));

    for (const [startAddress, meta] of alocacoes) {
        const mem = leitorDoBloco(memoria, startAddress, meta);
        const itemDiv = document.createElement('div');
        itemDiv.className = 'memory-item';
        itemDiv.dataset.endereco = String(startAddress);
        const podeObservar = !!meta.name && meta.region !== 'HEAP' && meta.region !== 'RODATA' && !meta.name.startsWith('"') && !meta.name.startsWith('(');
        if (podeObservar) itemDiv.title = 'Use o botão 👁 (ou o clique direito) para observar';

        itemDiv.addEventListener('contextmenu', (e) => {
            if (!podeObservar) return;
            e.preventDefault();
            alternaObservacao(startAddress, meta.name);
        });

        const regionBadge = `<span class="region-badge bg-${meta.region.toLowerCase()}">${meta.region}</span>`;

        if (meta.isFile) {
            // FILE do fopen: mostra o arquivo, o modo e onde está a leitura, não os bytes internos
            const a = meta.arquivo;
            const posicao = Number(memoria.read(startAddress)) || 0;
            const fim = Number(memoria.read(startAddress + 8)) ? ' · fim do arquivo (EOF)' : '';
            const erro = Number(memoria.read(startAddress + 12)) ? ' · erro' : '';
            itemDiv.classList.add('memory-item--arquivo');
            itemDiv.innerHTML = `<strong>FILE</strong> para <span class="memoria-string">"${escapaHtml(a.nome)}"</span> ${regionBadge} <div class="memoria-detalhe">modo "${escapaHtml(a.modo)}" · posição ${posicao}${fim}${erro} | Addr: ${startAddress}</div>`;
            memoryVisualizer.appendChild(itemDiv);
            continue;
        }

        if (meta.isStruct) {
            let html = `<div><strong>${escapaHtml(meta.name)}</strong> ${regionBadge}`;
            html += ` <span class="memoria-tipo-struct">${meta.ehUnion ? 'union' : 'struct'} ${escapaHtml(meta.structName)}</span>`;
            html += `<br><span class="memoria-detalhe">(${bytesPorExtenso(meta.totalSize)} | Addr: ${startAddress})</span></div>`;
            html += `<div class="struct-fields-container"><div class="struct-fields-titulo">Campos da struct</div>`;
            for (const field of meta.fields) {
                const addr = startAddress + field.offset;
                if (field.ehArray) {
                    const tamanhoElemento = TypeSystem.getSize(field.type);
                    html += `<div class="struct-campo">`;
                    html += `<span class="struct-campo-nome">.${escapaHtml(field.name)}</span>`;
                    html += ` <span class="memoria-detalhe">(${escapaHtml(field.type)}[${field.totalLength}] offset:${field.offset})</span>`;
                    if (ehTipoChar(field.type)) html += ` <span class="memoria-string">"${escapaHtml(textoDeCharArray(mem, addr, field.totalLength))}"</span>`;
                    html += `<div class="array-container">`;
                    for (let k = 0; k < Math.min(field.totalLength, 32); k++) {
                        const cellAddr = addr + (k * tamanhoElemento);
                        html += `<div class="array-cell" title="RAM: ${cellAddr}"><span class="array-index">[${k}]</span>${exibeValorMemoria(mem.read(cellAddr), field.type)}</div>`;
                    }
                    if (field.totalLength > 32) html += `<div class="array-cell">... +${field.totalLength - 32}</div>`;
                    html += `</div></div>`;
                } else if (/^(const )?struct /.test(field.type) && !ehTipoPonteiro(field.type)) {
                    html += `<div class="struct-campo struct-campo--linha"><span><span class="struct-campo-nome">.${escapaHtml(field.name)}</span> <span class="memoria-detalhe">(${escapaHtml(field.type)})</span></span>`;
                    html += `<span class="struct-campo-valor">${escapaHtml(resumoStruct(mem, addr, field.type.replace(/^(const )?struct /, '')))}</span></div>`;
                } else {
                    const val = mem.read(addr);
                    const destino = ehTipoPonteiro(field.type) && val !== null ? destinoDoPonteiro(mem, val) : null;
                    html += `<div class="struct-campo struct-campo--linha"><span><span class="struct-campo-nome">.${escapaHtml(field.name)}</span> <span class="memoria-detalhe">(${escapaHtml(field.type)})</span></span>`;
                    html += `<span class="struct-campo-valor">${exibeValorMemoria(val, field.type)}${destino ? ` <span class="memoria-destino">→ ${escapaHtml(destino)}</span>` : ''}</span></div>`;
                }
            }
            html += `</div>`;
            itemDiv.innerHTML = html;
            itemDiv.classList.add('memory-item--struct');
        } else if (meta.isArray) {
            const ehStructElemento = /^struct /.test(meta.type);
            let html = `<div><strong>${escapaHtml(meta.name)}</strong> ${regionBadge} <br><span class="memoria-detalhe">(${escapaHtml(meta.type)}[${meta.dimensions.join('][')}] | ${bytesPorExtenso(meta.totalLength * meta.byteSize)} | Addr: ${startAddress})</span></div>`;
            if (ehTipoChar(meta.type)) html += `<div class="memoria-string">"${escapaHtml(textoDeCharArray(mem, startAddress, Math.min(meta.totalLength, 256)))}"</div>`;

            if (ehStructElemento) {
                const nomeStruct = meta.type.replace(/^struct /, '');
                const n = Math.min(meta.totalLength, LIMITE_ELEMENTOS_STRUCT);
                html += `<div class="array-structs">`;
                for (let i = 0; i < n; i++) {
                    const addr = startAddress + i * meta.byteSize;
                    html += `<div class="array-struct-item" title="RAM: ${addr}"><span class="array-index">[${i}]</span> ${escapaHtml(resumoStruct(mem, addr, nomeStruct))}</div>`;
                }
                if (meta.totalLength > n) html += `<div class="array-struct-item">... +${meta.totalLength - n} elementos</div>`;
                html += `</div>`;
            } else if (meta.dimensions.length === 2) {
                const rows = meta.dimensions[0]; const cols = meta.dimensions[1];
                const linhas = Math.min(rows, LIMITE_LINHAS_2D), colunas = Math.min(cols, LIMITE_LINHAS_2D);
                html += `<div class="array-2d" style="grid-template-columns: repeat(${colunas + (cols > colunas ? 1 : 0)}, max-content);">`;
                for (let r = 0; r < linhas; r++) {
                    for (let c = 0; c < colunas; c++) {
                        const addr = startAddress + (((r * cols) + c) * meta.byteSize);
                        html += `<div class="array-2d-celula" title="RAM: ${addr}"><span class="array-2d-indice">[${r}][${c}]</span>${exibeValorMemoria(mem.read(addr), meta.type)}</div>`;
                    }
                    if (cols > colunas) html += `<div class="array-2d-celula">…</div>`;
                }
                html += `</div>`;
                if (rows > linhas) html += `<div class="memoria-detalhe">... +${rows - linhas} linhas</div>`;
            } else {
                const n = Math.min(meta.totalLength, LIMITE_CELULAS);
                html += `<div class="array-container">`;
                for (let i = 0; i < n; i++) {
                    const addr = startAddress + (i * meta.byteSize);
                    html += `<div class="array-cell" title="RAM: ${addr}"><span class="array-index">[${i}]</span>${exibeValorMemoria(mem.read(addr), meta.type)}</div>`;
                }
                if (meta.totalLength > n) html += `<div class="array-cell">... +${meta.totalLength - n}</div>`;
                html += `</div>`;
            }
            itemDiv.innerHTML = html;
        } else {
            const val = mem.read(startAddress);
            const display = val === null ? '<span class="uninitialized-memory">Não inic.</span>' : exibeValorMemoria(val, meta.type);
            const destino = ehTipoPonteiro(meta.type) && val !== null ? destinoDoPonteiro(mem, val) : null;
            // FILE é um typedef opaco (void): para um ponteiro que aponta para um FILE, mostra FILE *
            const alvo = val ? memoria.allocations.get(val) : null;
            const tipo = alvo && alvo.isFile && meta.type === 'void *' ? 'FILE *' : meta.type;
            itemDiv.innerHTML = `<strong>${escapaHtml(meta.name)}</strong> = ${display}${destino ? ` <span class="memoria-destino">→ ${escapaHtml(destino)}</span>` : ''} ${regionBadge} <div class="memoria-detalhe">Tipo: ${escapaHtml(tipo)} | ${bytesPorExtenso(meta.byteSize)} | Addr: ${startAddress}</div>`;
        }
        if (podeObservar) {
            const observada = watchedVariables.has(startAddress);
            const botao = document.createElement('button');
            botao.type = 'button';
            botao.className = 'btn-observar';
            botao.textContent = '👁';
            botao.setAttribute('aria-pressed', String(observada));
            botao.setAttribute('aria-label', `Observar ${meta.name}`);
            botao.title = observada ? 'Parar de observar' : 'Observar no painel de variáveis';
            botao.addEventListener('click', () => alternaObservacao(startAddress, meta.name));
            itemDiv.appendChild(botao);
        }
        memoryVisualizer.appendChild(itemDiv);
    }
}

// ═══════════════════════════════════════════════════════════════════════
// Arquivos do programa: o que ele abriu, com o conteúdo e a posição de cada FILE
// ═══════════════════════════════════════════════════════════════════════

const LIMITE_BYTES_EXIBIDOS = 8000;
const decodificadorDeArquivo = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null;
const textoDosBytes = (bytes) => (decodificadorDeArquivo ? decodificadorDeArquivo.decode(Uint8Array.from(bytes)) : String.fromCharCode(...bytes));

// Arquivo binário (fwrite de ints, structs...): tem byte 0, controle fora de \t \n \r, ou não é UTF-8
function ehBinario(bytes) {
    const amostra = bytes.length > LIMITE_BYTES_EXIBIDOS ? bytes.slice(0, LIMITE_BYTES_EXIBIDOS) : bytes;
    if (amostra.some((b) => b === 0 || b === 127 || (b < 32 && b !== 9 && b !== 10 && b !== 13))) return true;
    if (typeof TextDecoder === 'undefined') return false;
    // stream: um caractere cortado no fim da amostra não conta como erro
    try { new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(amostra), { stream: true }); return false; } catch (e) { return true; }
}

// Linha de 16 bytes: posição, bytes em hexadecimal e os que são texto (os outros viram '.')
const BYTES_POR_LINHA = 16;
const LARGURA_DA_LINHA_HEXA = 6 + 2 + BYTES_POR_LINHA * 3 - 1 + 2 + BYTES_POR_LINHA + 2 + 1;
function linhaHexadecimal(bytes, inicio) {
    const fatia = bytes.slice(inicio, inicio + BYTES_POR_LINHA);
    const hexa = Array.from({ length: BYTES_POR_LINHA }, (_, k) => (k < fatia.length ? fatia[k].toString(16).padStart(2, '0') : '  ')).join(' ');
    const texto = fatia.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('').padEnd(BYTES_POR_LINHA, ' ');
    return `${inicio.toString(16).padStart(6, '0')}  ${hexa}  |${texto}|\n`;
}

// Visão hexadecimal de um arquivo binário, com as marcas de posição dos FILE abertos
function hexadecimalComCursores(bytes, cursores) {
    const pre = document.createElement('pre');
    pre.className = 'arquivo-conteudo arquivo-conteudo--hexa';
    const limite = Math.min(bytes.length, LIMITE_BYTES_EXIBIDOS);
    let texto = '';
    for (let i = 0; i < limite; i += BYTES_POR_LINHA) texto += linhaHexadecimal(bytes, i);
    // A posição p fica antes do byte p, na coluna dele
    const deslocamento = (p) => Math.min(texto.length, Math.floor(p / BYTES_POR_LINHA) * LARGURA_DA_LINHA_HEXA + (p % BYTES_POR_LINHA === 0 && p >= limite ? 0 : 8 + (p % BYTES_POR_LINHA) * 3));
    const marcas = cursores.filter((c) => c.posicao <= limite).map((c) => ({ ...c, em: deslocamento(c.posicao) })).sort((a, b) => a.em - b.em);
    let inicio = 0;
    for (const cursor of marcas) {
        if (cursor.em > inicio) pre.appendChild(document.createTextNode(texto.slice(inicio, cursor.em)));
        inicio = Math.max(inicio, cursor.em);
        const marca = document.createElement('span');
        marca.className = 'arquivo-cursor';
        marca.title = `${cursor.rotulo}: posição ${cursor.posicao}`;
        const rotulo = document.createElement('span');
        rotulo.className = 'arquivo-cursor__rotulo';
        rotulo.textContent = cursor.rotulo;
        marca.appendChild(rotulo);
        pre.appendChild(marca);
    }
    if (texto.length > inicio) pre.appendChild(document.createTextNode(texto.slice(inicio)));
    if (bytes.length > limite) pre.appendChild(document.createTextNode(`… mais ${bytes.length - limite} bytes`));
    return pre;
}

function mostraAba(qual) {
    const arquivos = qual === 'arquivos';
    abaSaida.classList.toggle('aba--ativa', !arquivos);
    abaArquivos.classList.toggle('aba--ativa', arquivos);
    abaSaida.setAttribute('aria-selected', String(!arquivos));
    abaArquivos.setAttribute('aria-selected', String(arquivos));
    abaSaida.tabIndex = arquivos ? -1 : 0;
    abaArquivos.tabIndex = arquivos ? 0 : -1;
    outputPanel.hidden = arquivos;
    painelArquivosPrograma.hidden = !arquivos;
    if (arquivos && visaoMemoria) renderArquivosDoPrograma(visaoMemoria);
}

if (abaSaida && abaArquivos) {
    abaSaida.addEventListener('click', () => mostraAba('saida'));
    abaArquivos.addEventListener('click', () => mostraAba('arquivos'));
    // Setas trocam de aba, como pede o padrão de abas acessíveis
    [abaSaida, abaArquivos].forEach((aba) => aba.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const outra = aba === abaSaida ? abaArquivos : abaSaida;
        outra.focus();
        mostraAba(outra === abaArquivos ? 'arquivos' : 'saida');
    }));
}

// Conteúdo com uma marca em cada posição de leitura e escrita
function conteudoComCursores(bytes, cursores) {
    const pre = document.createElement('pre');
    pre.className = 'arquivo-conteudo';
    if (bytes.length === 0) {
        const vazio = document.createElement('span');
        vazio.className = 'arquivo-conteudo__vazio';
        vazio.textContent = '(arquivo vazio)';
        pre.appendChild(vazio);
    }
    const limite = Math.min(bytes.length, LIMITE_BYTES_EXIBIDOS);
    const marcas = cursores.filter((c) => c.posicao <= limite).sort((a, b) => a.posicao - b.posicao);
    let inicio = 0;
    const poeMarca = (cursor) => {
        const marca = document.createElement('span');
        marca.className = 'arquivo-cursor';
        marca.title = `${cursor.rotulo}: posição ${cursor.posicao}`;
        const rotulo = document.createElement('span');
        rotulo.className = 'arquivo-cursor__rotulo';
        rotulo.textContent = cursor.rotulo;
        marca.appendChild(rotulo);
        pre.appendChild(marca);
    };
    for (const cursor of marcas) {
        if (cursor.posicao > inicio) pre.appendChild(document.createTextNode(textoDosBytes(bytes.slice(inicio, cursor.posicao))));
        inicio = Math.max(inicio, cursor.posicao);
        poeMarca(cursor);
    }
    if (limite > inicio) pre.appendChild(document.createTextNode(textoDosBytes(bytes.slice(inicio, limite))));
    if (bytes.length > limite) pre.appendChild(document.createTextNode(`\n… mais ${bytes.length - limite} bytes`));
    return pre;
}

function renderArquivosDoPrograma(visao) {
    if (!painelArquivosPrograma || !visao || !visao.toques) return;
    const nomes = [...visao.toques.keys()].sort((a, b) => a.localeCompare(b));
    contadorArquivos.hidden = nomes.length === 0;
    contadorArquivos.textContent = String(nomes.length);
    abaArquivos.setAttribute('aria-label', nomes.length ? `Arquivos do Programa (${nomes.length})` : 'Arquivos do Programa');
    if (painelArquivosPrograma.hidden) return; // só desenha com a aba visível

    painelArquivosPrograma.replaceChildren();
    if (nomes.length === 0) {
        const vazio = document.createElement('p');
        vazio.className = 'empty-msg';
        vazio.textContent = 'O programa ainda não usou nenhum arquivo. Ele pode ler com fopen("nome", "r") os arquivos salvos no painel Arquivos.';
        painelArquivosPrograma.appendChild(vazio);
        return;
    }
    // FILEs abertos agora, por arquivo
    const abertos = new Map();
    for (const [endereco, meta] of visao.allocations) {
        if (!meta.isFile || !meta.active) continue;
        const lista = abertos.get(meta.arquivo.nome) || [];
        lista.push({ endereco, meta, posicao: Number(visao.read(endereco)) || 0 });
        abertos.set(meta.arquivo.nome, lista);
    }
    for (const nome of nomes) {
        const bytes = visao.arquivos.get(nome);
        const handles = abertos.get(nome) || [];
        const cartao = document.createElement('article');
        cartao.className = 'arquivo-cartao';
        cartao.setAttribute('aria-label', `Arquivo ${nome}`);
        const topo = document.createElement('div');
        topo.className = 'arquivo-cartao__topo';
        const titulo = document.createElement('span');
        titulo.className = 'arquivo-cartao__nome';
        titulo.textContent = `📄 ${nome}`;
        const info = document.createElement('span');
        info.className = 'arquivo-cartao__info';
        const estado = document.createElement('span');
        estado.className = 'arquivo-cartao__estado';
        const binario = !!bytes && ehBinario(bytes);
        if (!bytes) {
            estado.classList.add('arquivo-cartao__estado--apagado');
            estado.textContent = 'apagado';
        } else {
            info.textContent = binario ? `${bytesPorExtenso(bytes.length)} · binário` : bytesPorExtenso(bytes.length);
            estado.textContent = handles.length
                ? handles.map((h) => `aberto com "${h.meta.arquivo.modo}" (FILE em ${h.endereco}), posição ${h.posicao}`).join(' · ')
                : 'fechado';
        }
        topo.append(titulo, info, estado);
        if (bytes) {
            const acoes = document.createElement('div');
            acoes.className = 'arquivo-cartao__acoes';
            const salvar = document.createElement('button');
            salvar.type = 'button';
            salvar.className = 'btn btn--ghost btn--xs';
            salvar.textContent = '💾 Salvar';
            salvar.setAttribute('aria-label', `Salvar ${nome} no painel Arquivos`);
            if (binario) {
                // O painel Arquivos guarda texto: os bytes de um arquivo binário não voltariam iguais
                salvar.disabled = true;
                salvar.title = 'Arquivo binário: o painel Arquivos guarda só texto. Use ⬇ para baixar os bytes.';
            } else {
                salvar.title = 'Salvar este conteúdo no painel Arquivos';
                salvar.addEventListener('click', () => {
                    if (window.IFSCeeArquivos) window.IFSCeeArquivos.salvaDoPrograma(nome, textoDosBytes(bytes));
                });
            }
            const baixar = document.createElement('button');
            baixar.type = 'button';
            baixar.className = 'btn btn--ghost btn--xs';
            baixar.textContent = '⬇';
            baixar.title = 'Baixar este arquivo';
            baixar.setAttribute('aria-label', `Baixar ${nome}`);
            baixar.addEventListener('click', () => (binario
                ? baixaArquivo(nome, Uint8Array.from(bytes), 'application/octet-stream')
                : baixaArquivo(nome, textoDosBytes(bytes))));
            acoes.append(salvar, baixar);
            topo.appendChild(acoes);
        }
        cartao.appendChild(topo);
        if (bytes) {
            const cursores = handles.map((h, k) => ({ posicao: h.posicao, rotulo: handles.length > 1 ? `FILE ${k + 1}` : 'FILE' }));
            cartao.appendChild(binario ? hexadecimalComCursores(bytes, cursores) : conteudoComCursores(bytes, cursores));
        }
        painelArquivosPrograma.appendChild(cartao);
    }
}

// Liga ou desliga a observação da variável que mora no endereço
function alternaObservacao(endereco, nome) {
    if (watchedVariables.has(endereco)) watchedVariables.delete(endereco);
    else watchedVariables.set(endereco, { nome });
    if (!visaoMemoria) return;
    const botao = memoryVisualizer.querySelector(`.memory-item[data-endereco="${endereco}"] .btn-observar`);
    if (botao) {
        botao.setAttribute('aria-pressed', String(watchedVariables.has(endereco)));
        botao.title = watchedVariables.has(endereco) ? 'Parar de observar' : 'Observar no painel de variáveis';
    }
    updateWatchPanel(visaoMemoria);
}

function enterExecutionMode(source) {
    executionView.innerHTML = '';
    const linhas = realcaLinhas(source);
    executionView.style.setProperty('--digitos', String(String(linhas.length).length));
    linhas.forEach((html, i) => {
        const div = document.createElement('div');
        div.id = `line-${i + 1}`;
        div.className = 'code-line';
        div.dataset.linha = String(i + 1);
        div.innerHTML = html;
        executionView.appendChild(div);
    });
    if (editorCaixa) editorCaixa.style.display = 'none';
    else codeEditor.style.display = 'none';
    executionView.style.display = 'block';
}

function updateLineHighlights(nextL, prevL) {
    executionView.querySelectorAll('.line-next-execute, .line-just-executed').forEach(l => l.classList.remove('line-next-execute', 'line-just-executed'));
    if (prevL) document.getElementById(`line-${prevL}`)?.classList.add('line-just-executed');
    if (nextL) {
        const nEl = document.getElementById(`line-${nextL}`);
        if (nEl) { nEl.classList.add('line-next-execute'); nEl.scrollIntoView({ behavior: comportamentoDaRolagem(), block: 'center' }); }
    }
}

function valorObservado(mem, addr, meta) {
    if (meta.isStruct) return resumoStruct(mem, addr, meta.structName);
    if (meta.isArray && ehTipoChar(meta.type)) return `"${textoDeCharArray(mem, addr, meta.totalLength)}"`;
    if (meta.isArray) {
        const values = [];
        for (let i = 0; i < Math.min(meta.totalLength, 5); i++) {
            const v = mem.read(addr + (i * meta.byteSize));
            values.push(v === null ? '?' : textoDoValor(v, meta.type));
        }
        return `[${values.join(', ')}${meta.totalLength > 5 ? ', ...' : ''}]`;
    }
    const v = mem.read(addr);
    if (v === null) return 'não inicializada';
    if (ehTipoChar(meta.type) && v >= 32 && v < 127) return `'${String.fromCharCode(v)}' (${v})`;
    return textoDoValor(v, meta.type);
}

function updateWatchPanel(mem) {
    if (watchedVariables.size === 0) {
        watchPanel.innerHTML = '<p class="empty-msg">Use o botão 👁 de uma variável na memória para observá-la</p>';
        return;
    }
    watchPanel.innerHTML = '';
    // Nomes repetidos (recursão, escopos aninhados) mostram o endereço para diferenciar
    const contagem = new Map();
    watchedVariables.forEach(({ nome }) => contagem.set(nome, (contagem.get(nome) || 0) + 1));
    watchedVariables.forEach(({ nome }, endereco) => {
        const meta = mem && mem.allocations.get(endereco);
        const ativa = !!meta && meta.active && meta.name === nome;
        const watchItem = document.createElement('div');
        watchItem.className = 'watch-item';
        const texto = document.createElement('div');
        const nomeSpan = document.createElement('span');
        nomeSpan.className = 'watch-item-name';
        nomeSpan.textContent = nome;
        texto.appendChild(nomeSpan);
        if (contagem.get(nome) > 1) {
            const end = document.createElement('span');
            end.className = 'watch-item-endereco';
            end.textContent = ` @${endereco}`;
            texto.appendChild(end);
        }
        texto.appendChild(document.createTextNode(' = '));
        const valorSpan = document.createElement('span');
        valorSpan.className = 'watch-item-value';
        valorSpan.textContent = ativa ? String(valorObservado(leitorDoBloco(mem, endereco, meta), endereco, meta)) : 'fora de escopo';
        texto.appendChild(valorSpan);
        const remover = document.createElement('button');
        remover.type = 'button';
        remover.className = 'watch-item-remove';
        remover.textContent = '✕';
        remover.title = 'Parar de observar';
        remover.setAttribute('aria-label', `Parar de observar ${nome}`);
        remover.addEventListener('click', () => alternaObservacao(endereco, nome));
        watchItem.append(texto, remover);
        watchPanel.appendChild(watchItem);
    });
}

function toggleButtons(isExec) {
    btnPrepare.style.display = isExec ? 'none' : 'inline-block';
    btnEdit.style.display = isExec ? 'inline-block' : 'none';
    btnToggleAST.style.display = isExec ? 'inline-block' : 'none';
    btnExportAST.style.display = isExec ? 'inline-block' : 'none';
    [btnFirst, btnPrev, btnPlay, btnNext, btnLast].forEach(b => b.disabled = !isExec);
    speedControl.disabled = !isExec;
    if (!isExec) paraPlay();
}

// ═══════════════════════════════════════════════════════════════════════
// AST Visualizer
// ═══════════════════════════════════════════════════════════════════════

function renderAST(ast) {
    astVisualizer.innerHTML = '';
    const rootDiv = document.createElement('div');
    rootDiv.className = 'ast-root';
    rootDiv.innerHTML = '🌳 Program AST';
    astVisualizer.appendChild(rootDiv);
    if (ast.body && ast.body.length > 0) {
        ast.body.forEach((node, index) => {
            astVisualizer.appendChild(createASTNode(node, `root-${index}`));
        });
    }
}

function createASTNode(node, path) {
    if (!node || typeof node !== 'object') {
        const simpleDiv = document.createElement('div');
        simpleDiv.className = 'ast-node';
        simpleDiv.innerHTML = `<span class="ast-value">${escapaHtml(jsonSeguro(node))}</span>`;
        return simpleDiv;
    }
    const nodeDiv = document.createElement('div');
    nodeDiv.className = 'ast-node';
    nodeDiv.dataset.path = path;
    const headerDiv = document.createElement('div');
    headerDiv.className = 'ast-node-header';
    if (node.line) headerDiv.dataset.line = node.line;
    const hasChildren = hasASTChildren(node);
    const toggle = document.createElement('span');
    toggle.className = 'ast-toggle';
    toggle.textContent = hasChildren ? '▼' : '◦';
    const typeSpan = document.createElement('span');
    typeSpan.className = 'ast-type';
    typeSpan.textContent = node.type || 'Unknown';
    const detailsSpan = document.createElement('span');
    detailsSpan.className = 'ast-details';
    detailsSpan.innerHTML = getNodeDetails(node);
    headerDiv.appendChild(toggle);
    headerDiv.appendChild(typeSpan);
    headerDiv.appendChild(detailsSpan);
    nodeDiv.appendChild(headerDiv);
    if (hasChildren) {
        const childrenDiv = document.createElement('div');
        childrenDiv.className = 'ast-children';
        Object.keys(node).forEach(key => {
            if (key === 'type' || key === 'line') return;
            const value = node[key];
            if (value && typeof value === 'object') {
                const propHeader = document.createElement('div');
                propHeader.style.marginTop = '5px';
                propHeader.innerHTML = `<span class="ast-property">${escapaHtml(key)}:</span>`;
                childrenDiv.appendChild(propHeader);
                if (Array.isArray(value)) {
                    value.forEach((item, index) => childrenDiv.appendChild(createASTNode(item, `${path}-${key}-${index}`)));
                } else {
                    childrenDiv.appendChild(createASTNode(value, `${path}-${key}`));
                }
            } else if (value !== null && value !== undefined) {
                const propDiv = document.createElement('div');
                propDiv.style.marginLeft = '20px';
                propDiv.innerHTML = `<span class="ast-property">${escapaHtml(key)}:</span> <span class="ast-value">${escapaHtml(jsonSeguro(value))}</span>`;
                childrenDiv.appendChild(propDiv);
            }
        });
        nodeDiv.appendChild(childrenDiv);
        headerDiv.addEventListener('click', (e) => {
            e.stopPropagation();
            nodeDiv.classList.toggle('ast-collapsed');
            toggle.textContent = nodeDiv.classList.contains('ast-collapsed') ? '▶' : '▼';
        });
    }
    return nodeDiv;
}

function hasASTChildren(node) {
    return Object.keys(node).some(key => {
        if (key === 'type' || key === 'line') return false;
        return node[key] && typeof node[key] === 'object';
    });
}

function getNodeDetails(node) {
    const details = [];
    if (node.name) details.push(`<span class="ast-value">"${escapaHtml(node.name)}"</span>`);
    if (node.structName) details.push(`<span class="ast-value">struct ${escapaHtml(node.structName)}</span>`);
    if (node.varName) details.push(`<span class="ast-value">${escapaHtml(node.varName)}</span>`);
    if (node.field) details.push(`<span class="ast-value">.${escapaHtml(node.field)}</span>`);
    if (node.operator) details.push(`<span class="ast-value">op: ${escapaHtml(node.operator)}</span>`);
    if (node.value !== undefined && node.type === 'Literal') details.push(`<span class="ast-value">= ${escapaHtml(jsonSeguro(node.value))}</span>`);
    if (node.varType) details.push(`<span class="ast-property">type: ${escapaHtml(node.varType)}</span>`);
    if (node.returnType) details.push(`<span class="ast-property">returns: ${escapaHtml(node.returnType)}</span>`);
    if (node.ehSeta !== undefined) details.push(`<span class="ast-property">${node.ehSeta ? '->' : '.'}</span>`);
    if (node.line) details.push(`<span style="color: #999;">line ${node.line}</span>`);
    return details.length > 0 ? ' ' + details.join(' ') : '';
}

btnToggleAST.addEventListener('click', () => {
    astVisible = !astVisible;
    astPanel.style.display = astVisible ? 'flex' : 'none';
    btnToggleAST.textContent = astVisible ? '🌳 Ocultar AST' : '🌳 Mostrar AST';
});

btnExportAST.addEventListener('click', () => {
    if (!parsedAST) { mostraStatus('Prepare a execução para gerar a AST.', 'erro'); return; }
    baixaArquivo('ast.json', jsonSeguro(parsedAST, 2), 'application/json');
});

btnExpandAll.addEventListener('click', () => {
    document.querySelectorAll('.ast-node').forEach(node => {
        node.classList.remove('ast-collapsed');
        const toggle = node.querySelector('.ast-toggle');
        if (toggle && toggle.textContent !== '◦') toggle.textContent = '▼';
    });
});

btnCollapseAll.addEventListener('click', () => {
    document.querySelectorAll('.ast-node').forEach(node => {
        if (node.querySelector(':scope > .ast-children')) {
            node.classList.add('ast-collapsed');
            const toggle = node.querySelector('.ast-toggle');
            if (toggle) toggle.textContent = '▶';
        }
    });
});

// ═══════════════════════════════════════════════════════════════════════
// Examples — Incluindo Structs, stdio, stdlib
// ═══════════════════════════════════════════════════════════════════════

const examples = {
    // ── Básicos ──────────────────────────────────────────────────────
    'basic-1': `#include <stdio.h>

int main() {
    printf("Hello, World!");
    return 0;
}`,
    'basic-2': `#include <stdio.h>

int main() {
    int age = 25;
    float height = 1.75;
    char grade = 'A';

    printf("Age: %d\\n", age);
    printf("Height: %f\\n", height);
    printf("Grade: %c\\n", grade);
    return 0;
}`,
    'basic-3': `#include <stdio.h>

int main() {
    int a = 10;
    int b = 3;

    printf("Soma: %d\\n", a + b);
    printf("Subtração: %d\\n", a - b);
    printf("Multiplicação: %d\\n", a * b);
    printf("Divisão: %d\\n", a / b);
    printf("Módulo: %d\\n", a % b);
    return 0;
}`,
    'basic-4': `#include <stdio.h>

int main() {
    int score = 85;

    if (score >= 90) {
        printf("Nota: A\\n");
    } else if (score >= 80) {
        printf("Nota: B\\n");
    } else if (score >= 70) {
        printf("Nota: C\\n");
    } else {
        printf("Nota: F\\n");
    }
    return 0;
}`,
    'basic-5': `#include <stdio.h>

int main() {
    int sum = 0;

    for (int i = 1; i <= 5; i++) {
        sum += i;
        printf("i=%d, soma=%d\\n", i, sum);
    }
    printf("Soma final: %d\\n", sum);
    return 0;
}`,
    'basic-6': `#include <stdio.h>

int main() {
    int countdown = 5;

    while (countdown > 0) {
        printf("Contagem: %d\\n", countdown);
        countdown--;
    }
    printf("Liftoff!\\n");
    return 0;
}`,
    'basic-7': `#include <stdio.h>

int main() {
    int numbers[5];

    numbers[0] = 10;
    numbers[1] = 20;
    numbers[2] = 30;
    numbers[3] = 40;
    numbers[4] = 50;

    for (int i = 0; i < 5; i++) {
        printf("numbers[%d] = %d\\n", i, numbers[i]);
    }
    return 0;
}`,
    'basic-8': `#include <stdio.h>

int square(int x) {
    return x * x;
}

int main() {
    int num = 7;
    int result = square(num);
    printf("Quadrado de %d = %d\\n", num, result);
    return 0;
}`,
    'basic-9': `#include <stdio.h>

int main() {
    int value = 42;
    int *ptr = &value;

    printf("Valor: %d\\n", value);
    printf("Endereço: %p\\n", ptr);
    printf("Desreferência: %d\\n", *ptr);

    *ptr = 100;
    printf("Novo valor: %d\\n", value);
    return 0;
}`,
    'basic-10': `#include <stdio.h>
#include <stdlib.h>

int main() {
    int n = 3;
    // sizeof(int) em vez de um número fixo: o tamanho certo em qualquer máquina
    int *arr = malloc(n * sizeof(int));
    if (arr == NULL) {
        printf("Sem memória!\\n");
        return 1;
    }

    for (int i = 0; i < n; i++) {
        arr[i] = (i + 1) * 5;
    }
    for (int i = 0; i < n; i++) {
        printf("arr[%d] = %d\\n", i, arr[i]);
    }

    free(arr);
    return 0;
}`,

    // ── Structs ──────────────────────────────────────────────────────
    'struct-1': `#include <stdio.h>

struct Point {
    int x;
    int y;
};

int main() {
    struct Point p;
    p.x = 10;
    p.y = 20;

    printf("Ponto: (%d, %d)\\n", p.x, p.y);

    int soma = p.x + p.y;
    printf("Soma: %d\\n", soma);
    return 0;
}`,
    'struct-2': `#include <stdio.h>

typedef struct {
    int x;
    int y;
} Ponto;

Ponto soma(Ponto a, Ponto b) {
    Ponto r;
    r.x = a.x + b.x;
    r.y = a.y + b.y;
    return r;
}

int main() {
    Ponto p1;
    p1.x = 3;
    p1.y = 4;

    Ponto p2;
    p2.x = 10;
    p2.y = 20;

    Ponto resultado = soma(p1, p2);
    printf("Resultado: (%d, %d)\\n", resultado.x, resultado.y);
    return 0;
}`,
    'struct-3': `#include <stdio.h>

struct Aluno {
    int idade;
    float nota;
    int matricula;
};

void imprime(struct Aluno *a) {
    printf("Matrícula: %d\\n", a->matricula);
    printf("Idade: %d\\n", a->idade);
    printf("Nota: %f\\n", a->nota);
}

int main() {
    struct Aluno aluno;
    aluno.matricula = 12345;
    aluno.idade = 20;
    aluno.nota = 9.5;

    printf("=== Dados do Aluno ===\\n");
    imprime(&aluno);

    return 0;
}`,
    'struct-4': `#include <stdio.h>

struct Retangulo {
    int largura;
    int altura;
};

int area(struct Retangulo r) {
    return r.largura * r.altura;
}

int perimetro(struct Retangulo r) {
    return 2 * (r.largura + r.altura);
}

int main() {
    struct Retangulo ret;
    ret.largura = 5;
    ret.altura = 3;

    printf("Retângulo %dx%d\\n", ret.largura, ret.altura);
    printf("Área: %d\\n", area(ret));
    printf("Perímetro: %d\\n", perimetro(ret));

    return 0;
}`,
    'struct-5': `#include <stdio.h>

typedef struct {
    int real;
    int imag;
} Complexo;

Complexo multiplicar(Complexo a, Complexo b) {
    Complexo r;
    r.real = a.real * b.real - a.imag * b.imag;
    r.imag = a.real * b.imag + a.imag * b.real;
    return r;
}

int main() {
    Complexo a;
    a.real = 3;
    a.imag = 2;

    Complexo b;
    b.real = 1;
    b.imag = 4;

    printf("a = %d + %di\\n", a.real, a.imag);
    printf("b = %d + %di\\n", b.real, b.imag);

    Complexo prod = multiplicar(a, b);
    printf("a * b = %d + %di\\n", prod.real, prod.imag);

    return 0;
}`,

    // ── stdio.h Avançado ─────────────────────────────────────────────
    'stdio-1': `#include <stdio.h>

int main() {
    // Width e precision no printf
    printf("Inteiros:\\n");
    printf("[%10d]\\n", 42);
    printf("[%-10d]\\n", 42);
    printf("[%+d]\\n", 42);
    printf("[%+d]\\n", -42);
    printf("[%05d]\\n", 42);

    printf("\\nFloats:\\n");
    printf("[%.2f]\\n", 3.14159);
    printf("[%10.4f]\\n", 3.14159);
    printf("[%-10.2f]\\n", 3.14159);

    printf("\\nHex/Octal:\\n");
    printf("Hex: %x\\n", 255);
    printf("HEX: %X\\n", 255);
    printf("Oct: %o\\n", 255);
    printf("Hex #: %#x\\n", 255);

    return 0;
}`,
    'stdio-2': `#include <stdio.h>

int main() {
    // puts escreve a string e pula linha sozinho
    puts("Usando puts(): o \\\\n vem automático");

    // putchar escreve um caractere por vez
    printf("Letras: ");
    for (char c = 'A'; c <= 'Z'; c++) {
        putchar(c);
    }
    putchar('\\n');

    // sprintf escreve num vetor de char em vez de escrever na tela
    char buf[64];
    int idade = 25;
    sprintf(buf, "Tenho %d anos", idade);
    printf("Formatado em buffer: \\"%s\\"\\n", buf);

    return 0;
}`,

    // ── stdlib.h ─────────────────────────────────────────────────────
    'stdlib-1': `#include <stdio.h>
#include <stdlib.h>

int main() {
    int n = 5;
    // malloc só reserva: o conteúdo começa como lixo
    int *a = malloc(n * sizeof(int));
    // calloc reserva e zera tudo
    int *b = calloc(n, sizeof(int));

    printf("malloc (sem zerar): preencha antes de ler\\n");
    a[0] = 10;
    a[1] = 20;
    printf("a[0]=%d, a[1]=%d\\n", a[0], a[1]);

    printf("\\ncalloc (zerado):\\n");
    printf("b[0]=%d, b[1]=%d, b[2]=%d\\n", b[0], b[1], b[2]);
    b[0] = 100;
    printf("Depois de b[0]=100: %d\\n", b[0]);

    free(a);
    free(b);
    return 0;
}`,
    'stdlib-2': `#include <stdio.h>
#include <stdlib.h>

int main() {
    // rand e srand: a mesma semente gera a mesma sequência
    srand(42);
    printf("Números pseudoaleatórios (semente 42):\\n");
    for (int i = 0; i < 5; i++) {
        printf("  rand() %% 100 = %d\\n", rand() % 100);
    }

    // atoi converte texto em número e para no primeiro caractere inválido
    printf("\\natoi e abs:\\n");
    printf("atoi(\\"123\\") = %d\\n", atoi("123"));
    printf("atoi(\\"42abc\\") = %d\\n", atoi("42abc"));
    printf("abs(-42) = %d\\n", abs(-42));
    printf("abs(42) = %d\\n", abs(42));

    return 0;
}`,

    // ── string.h ─────────────────────────────────────────────────────
    'string-1': `#include <stdio.h>
#include <string.h>

int main() {
    // Texto mora num vetor de char com espaço para o '\\0' do fim
    char buf[64];

    // strcpy e strlen (strlen devolve size_t: imprima com %zu)
    strcpy(buf, "Hello");
    printf("String: %s\\n", buf);
    printf("Tamanho: %zu\\n", strlen(buf));

    // strcat cola no fim; buf precisa ter espaço para o resultado
    strcat(buf, ", World!");
    printf("Concatenado: %s\\n", buf);
    printf("Novo tamanho: %zu\\n", strlen(buf));

    // strcmp: negativo, zero ou positivo
    printf("\\nComparações:\\n");
    printf("strcmp(\\"abc\\", \\"abd\\") = %d\\n", strcmp("abc", "abd"));
    printf("strcmp(\\"abc\\", \\"abc\\") = %d\\n", strcmp("abc", "abc"));
    printf("strcmp(\\"abd\\", \\"abc\\") = %d\\n", strcmp("abd", "abc"));

    return 0;
}`,

    // ── Switch/Case ──────────────────────────────────────────────────
    'switch-1': `#include <stdio.h>

int main() {
    int dia = 3;

    switch (dia) {
        case 1:
            printf("Segunda-feira\\n");
            break;
        case 2:
            printf("Terça-feira\\n");
            break;
        case 3:
            printf("Quarta-feira\\n");
            break;
        case 4:
            printf("Quinta-feira\\n");
            break;
        case 5:
            printf("Sexta-feira\\n");
            break;
        default:
            printf("Fim de semana!\\n");
            break;
    }

    return 0;
}`,

    // ── Operadores Bitwise ───────────────────────────────────────────
    'bitwise-1': `#include <stdio.h>

int main() {
    int a = 0b1010;
    int b = 0b1100;

    printf("a = %d (0b1010)\\n", a);
    printf("b = %d (0b1100)\\n", b);
    printf("a & b = %d (AND)\\n", a & b);
    printf("a | b = %d (OR)\\n", a | b);
    printf("a ^ b = %d (XOR)\\n", a ^ b);
    printf("~a = %d (NOT)\\n", ~a);
    printf("a << 2 = %d (shift left)\\n", a << 2);
    printf("b >> 1 = %d (shift right)\\n", b >> 1);

    return 0;
}`,

    // ── Ternário ─────────────────────────────────────────────────────
    'ternary-1': `#include <stdio.h>

int main() {
    int a = 10;
    int b = 20;

    int max = (a > b) ? a : b;
    int min = (a < b) ? a : b;

    printf("a = %d, b = %d\\n", a, b);
    printf("Máximo: %d\\n", max);
    printf("Mínimo: %d\\n", min);

    // Ternário aninhado
    int x = 15;
    char *cat = (x > 20) ? "grande" : (x > 10) ? "médio" : "pequeno";
    printf("%d é %s\\n", x, cat);

    return 0;
}`,

    // ── Escape sequences (mantidos) ──────────────────────────────────
    'escape-1': `#include <stdio.h>

int main() {
    printf("Line 1\\nLine 2\\nLine 3\\n");
    printf("Tab:\\tValor1\\tValor2\\n");
    printf("Backslash: \\\\\\n");
    printf("Aspas: \\"Hello\\"\\n");
    return 0;
}`,
    'escape-7': `#include <stdio.h>

int main() {
    int decimal = 255;
    int octal = 0377;
    int hex = 0xFF;
    int binary = 0b11111111;

    printf("Decimal: %d\\n", decimal);
    printf("Octal 0377: %d\\n", octal);
    printf("Hex 0xFF: %d\\n", hex);
    printf("Binary 0b11111111: %d\\n", binary);
    return 0;
}`,
    'arquivo-1': `#include <stdio.h>

int main() {
    // "w" cria o arquivo (ou apaga o que havia nele)
    FILE *f = fopen("notas.txt", "w");
    if (f == NULL) {
        printf("Não consegui criar o arquivo\\n");
        return 1;
    }
    fprintf(f, "Ana 8.5\\n");
    fprintf(f, "Bruno 7.0\\n");
    fprintf(f, "Carla 9.25\\n");
    fclose(f);

    // "r" lê do começo; veja a aba Arquivos do Programa
    f = fopen("notas.txt", "r");
    if (f == NULL) {
        printf("Não consegui abrir o arquivo\\n");
        return 1;
    }
    char nome[20];
    float nota;
    float soma = 0;
    int n = 0;
    // fscanf devolve quantos valores leu: 2 enquanto houver linhas
    while (fscanf(f, "%19s %f", nome, &nota) == 2) {
        printf("%s tirou %.2f\\n", nome, nota);
        soma += nota;
        n++;
    }
    fclose(f);

    printf("Média: %.2f\\n", soma / n);
    return 0;
}`,
    'arquivo-2': `#include <stdio.h>

// Antes de executar, salve no painel Arquivos um arquivo
// chamado numeros.txt com alguns números, por exemplo:
// 10 20
// 30
int main() {
    FILE *f = fopen("numeros.txt", "r");
    if (f == NULL) {
        printf("Não achei numeros.txt.\\n");
        printf("Crie o arquivo no painel Arquivos e execute de novo.\\n");
        return 1;
    }

    int x;
    int soma = 0;
    int quantos = 0;
    while (fscanf(f, "%d", &x) == 1) {
        soma += x;
        quantos++;
    }
    fclose(f);

    printf("Li %d números; a soma é %d\\n", quantos, soma);
    return 0;
}`,
    'arquivo-3': `#include <stdio.h>
#include <string.h>

int main() {
    // "a" acrescenta no fim; o arquivo é criado se não existir
    FILE *f = fopen("diario.txt", "a");
    if (f == NULL) return 1;
    fputs("Hoje aprendi arquivos em C\\n", f);
    fputs("fgets lê uma linha por vez\\n", f);
    printf("O arquivo tem %ld bytes\\n", ftell(f));
    fclose(f);

    f = fopen("diario.txt", "r");
    if (f == NULL) return 1;

    // fgets guarda a linha com o \\n do fim
    char linha[100];
    int numero = 0;
    while (fgets(linha, sizeof linha, f) != NULL) {
        numero++;
        printf("%d: %s", numero, linha);
    }

    // rewind volta ao começo; fgetc lê um caractere por vez
    rewind(f);
    int c;
    int espacos = 0;
    while ((c = fgetc(f)) != EOF) {
        if (c == ' ') espacos++;
    }
    printf("Espaços: %d\\n", espacos);

    fclose(f);
    return 0;
}`,
};

// Carrega um exemplo no editor (a confirmação de descarte fica no chrome.js)
function carregaExemplo(nome) {
    if (!examples[nome]) return false;
    carregaNoEditor(examples[nome]);
    return true;
}

// ═══════════════════════════════════════════════════════════════════════
// Keyboard Shortcuts
// ═══════════════════════════════════════════════════════════════════════

document.addEventListener('keydown', (event) => {
    // Com um diálogo aberto (exemplos, manual, confirmação), as teclas são dele (UI-13)
    if (document.querySelector('dialog[open]')) return;
    // Atalhos não valem enquanto se digita num campo (entrada do programa, velocidade)
    const alvo = event.target;
    if (alvo && alvo !== codeEditor && (alvo.tagName === 'INPUT' || alvo.tagName === 'TEXTAREA' || alvo.tagName === 'SELECT' || alvo.isContentEditable)) return;
    // Espaço e Enter num botão focado acionam o próprio botão
    if (alvo && (alvo.tagName === 'BUTTON' || alvo.tagName === 'A') && (event.key === ' ' || event.key === 'Enter')) return;
    if (!emExecucao()) {
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); btnPrepare.click(); }
        return;
    }
    switch (event.key) {
        case 'Escape': btnEdit.click(); break;
        case ' ': if (!btnPlay.disabled) { event.preventDefault(); btnPlay.click(); } break;
        case 'ArrowRight': if (!btnNext.disabled) { event.preventDefault(); btnNext.click(); } break;
        case 'ArrowLeft': if (!btnPrev.disabled) { event.preventDefault(); btnPrev.click(); } break;
        case 'Home': if (!btnFirst.disabled) { event.preventDefault(); btnFirst.click(); } break;
        case 'End': if (!btnLast.disabled) { event.preventDefault(); btnLast.click(); } break;
    }
});

// Funções usadas pelo chrome.js (arquivos, exemplos, rascunho)
window.IFSCeeEditor = {
    carrega: carregaNoEditor,
    carregaExemplo,
    exemplos: examples,
    saiDaExecucao,
    emExecucao,
    baixaArquivo,
    mostraStatus,
    atualiza: atualizaEditor,
};

atualizaEditor();
