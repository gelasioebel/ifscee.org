const btnPrepare = document.getElementById('btn-prepare');
const btnEdit = document.getElementById('btn-edit');
const [btnFirst, btnPrev, btnPlay, btnNext, btnLast] = ['btn-first', 'btn-prev', 'btn-play', 'btn-next', 'btn-last'].map(id => document.getElementById(id));
const btnToggleAST = document.getElementById('btn-toggle-ast');
const btnExportAST = document.getElementById('btn-export-ast');
const btnExpandAll = document.getElementById('btn-expand-all');
const btnCollapseAll = document.getElementById('btn-collapse-all');
const speedControl = document.getElementById('speed-control');
const speedDisplay = document.getElementById('speed-display');
const examplesDropdown = document.getElementById('examples-dropdown');
const codeEditor = document.getElementById('code-editor');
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

let executionEngine = null; let history = []; let currentStepIndex = -1;
let watchedVariables = new Set();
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

function escapaHtml(texto) {
    return String(texto)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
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

function realcaSintaxe(linha) {
    const padrao = /(\/\/.*$)|(#\w+.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\b\d+(?:\.\d+)?[fFlLuU]*\b)|(\b[A-Za-z_]\w*\b)/g;
    let saida = '';
    let ultimo = 0;
    for (const m of linha.matchAll(padrao)) {
        const [texto, comentario, diretiva, literal, numero, palavra] = m;
        saida += escapaHtml(linha.slice(ultimo, m.index));
        let classe = null;
        if (comentario) classe = 'syntax-comment';
        else if (diretiva) classe = 'syntax-preprocessor';
        else if (literal) classe = 'syntax-string';
        else if (numero) classe = 'syntax-number';
        else if (palavrasChave.has(palavra)) classe = 'syntax-keyword';
        else if (tiposC.has(palavra)) classe = 'syntax-type';
        else if (funcoesPadrao.has(palavra) && /^\s*\(/.test(linha.slice(m.index + texto.length))) classe = 'syntax-function';
        saida += classe ? `<span class="${classe}">${escapaHtml(texto)}</span>` : escapaHtml(texto);
        ultimo = m.index + texto.length;
    }
    return saida + escapaHtml(linha.slice(ultimo));
}

btnPrepare.addEventListener('click', () => {
    const sourceCode = codeEditor.value.trim();
    if (!sourceCode) return alert("Digite algum código C!");

    paraPlay();
    outputPanel.replaceChildren();
    memoryVisualizer.innerHTML = '<p class="empty-msg">Aguardando execução...</p>';
    history = [];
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
        const interpretador = new IFSCeeInterpreter(parsedAST, { interativo: true });
        const avisosIniciais = [...preprocessor.avisos, ...lexer.avisos].sort((a, b) => a.linha - b.linha);
        executionEngine = comAvisosIniciais(avisosIniciais, interpretador.interpret());
        visaoMemoria = new VisaoMemoria(interpretador.memory.diario);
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

btnNext.addEventListener('click', () => {
    if (currentStepIndex < history.length - 1) {
        currentStepIndex++;
        applyState(history[currentStepIndex]);
        return;
    }
    if (aguardandoEntrada) { campoEntrada.focus(); return; }
    const evento = avancaMotor();
    if (evento) {
        currentStepIndex = history.length - 1;
        applyState(evento);
    }
});

btnPrev.addEventListener('click', () => {
    if (currentStepIndex > 0) {
        currentStepIndex--;
        applyState(history[currentStepIndex]);
    }
});
btnFirst.addEventListener('click', () => { if (history.length > 0) { currentStepIndex = 0; applyState(history[0]); } });

function paraPlay() {
    if (autoPlayInterval) clearInterval(autoPlayInterval);
    autoPlayInterval = null;
    btnPlay.textContent = '▶ Play';
    btnPlay.classList.remove('playing');
}

function iniciaPlay() {
    btnPlay.textContent = '⏸ Pause';
    btnPlay.classList.add('playing');
    const delayMs = 1000 / playSpeed;
    autoPlayInterval = setInterval(() => {
        if (currentStepIndex < history.length - 1) {
            applyState(history[++currentStepIndex]);
            return;
        }
        if (aguardandoEntrada) { paraPlay(); modoContinuo = 'play'; campoEntrada.focus(); return; }
        const evento = avancaMotor();
        if (!evento) { paraPlay(); return; }
        currentStepIndex = history.length - 1;
        applyState(evento);
        if (ehFimDoPrograma(evento)) paraPlay();
        else if (evento.type === 'INPUT_REQUEST') { paraPlay(); modoContinuo = 'play'; campoEntrada.focus(); }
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
        currentStepIndex = history.length - 1;
        applyState(history[currentStepIndex]);
        modoContinuo = 'ultimo';
        campoEntrada.focus();
        return;
    }
    let passos = 0;
    let evento = avancaMotor();
    while (evento && !ehFimDoPrograma(evento) && evento.type !== 'INPUT_REQUEST' && ++passos < limitePassos) {
        evento = avancaMotor();
    }
    if (history.length === 0) return;
    currentStepIndex = history.length - 1;
    applyState(history[currentStepIndex]);
    if (aguardandoEntrada) { modoContinuo = 'ultimo'; campoEntrada.focus(); }
    if (passos >= limitePassos) {
        mostraAviso(`Parado após ${limitePassos.toLocaleString('pt-BR')} passos: possível laço infinito. Clique em Último para continuar.`);
    }
});

btnEdit.addEventListener('click', () => {
    executionView.style.display = 'none'; codeEditor.style.display = 'block';
    toggleButtons(false); executionEngine = null;
    aguardandoEntrada = false; modoContinuo = null;
    atualizaPainelEntrada();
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
        currentStepIndex = history.length - 1;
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
    const mostra = aguardandoEntrada && currentStepIndex === history.length - 1;
    painelEntrada.hidden = !mostra;
    if (mostra) campoEntrada.focus();
}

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
    history.push(evento);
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
        const marca = history[indice].marcaSaida;
        while (outputPanel.childNodes.length > marca.filhos) outputPanel.lastChild.remove();
        const ultimo = outputPanel.lastChild;
        if (marca.fimEhTexto && ultimo && ultimo.nodeType === 3 && ultimo.data.length > marca.texto) {
            ultimo.deleteData(marca.texto, ultimo.data.length - marca.texto);
        }
    } else {
        if (saidaExibidaAte < 0) outputPanel.replaceChildren();
        for (let i = saidaExibidaAte + 1; i <= indice; i++) aplicaContribuicao(history[i]);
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
                header.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
    if (typeof valor === 'number' && typeof tipo === 'string') {
        if (/\bfloat\b/.test(tipo) && !ehTipoPonteiro(tipo)) return escapaHtml(String(Number(valor.toPrecision(7))));
        if (/\bdouble\b/.test(tipo) && !ehTipoPonteiro(tipo)) return escapaHtml(String(Number(valor.toPrecision(15))));
    }
    return escapaHtml(valor);
}

// Para onde um ponteiro aponta: "v[1]", "x", "malloc(20)[+4]"
function destinoDoPonteiro(mem, endereco) {
    if (!endereco) return 'NULL';
    for (const [inicio, meta] of mem.allocations) {
        const tamanho = meta.tamanhoTotal || meta.byteSize || 1;
        if (endereco < inicio || endereco >= inicio + tamanho) continue;
        const deslocamento = endereco - inicio;
        if (!meta.active) return `${meta.name} (liberado)`;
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
        return `${campo.name}: ${v === null ? '?' : (ehTipoChar(campo.type) && v >= 32 && v < 127 ? `'${String.fromCharCode(v)}'` : v)}`;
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
        itemDiv.style.cursor = 'pointer';
        itemDiv.title = 'Clique com botão direito para observar';

        itemDiv.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            if (meta.name && meta.region !== 'HEAP' && meta.region !== 'RODATA' && !meta.name.startsWith('"') && !meta.name.startsWith('(')) {
                watchedVariables.add(meta.name);
                updateWatchPanel(mem);
            }
        });

        const regionBadge = `<span class="region-badge bg-${meta.region.toLowerCase()}">${meta.region}</span>`;

        if (meta.isStruct) {
            let html = `<div><strong>${escapaHtml(meta.name)}</strong> ${regionBadge}`;
            html += ` <span class="memoria-tipo-struct">${meta.ehUnion ? 'union' : 'struct'} ${escapaHtml(meta.structName)}</span>`;
            html += `<br><span class="memoria-detalhe">(${meta.totalSize} bytes | Addr: ${startAddress})</span></div>`;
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
            let html = `<div><strong>${escapaHtml(meta.name)}</strong> ${regionBadge} <br><span class="memoria-detalhe">(${escapaHtml(meta.type)}[${meta.dimensions.join('][')}] | ${meta.totalLength * meta.byteSize} bytes | Addr: ${startAddress})</span></div>`;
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
            itemDiv.innerHTML = `<strong>${escapaHtml(meta.name)}</strong> = ${display}${destino ? ` <span class="memoria-destino">→ ${escapaHtml(destino)}</span>` : ''} ${regionBadge} <div class="memoria-detalhe">Tipo: ${escapaHtml(meta.type)} | ${meta.byteSize} bytes | Addr: ${startAddress}</div>`;
        }
        memoryVisualizer.appendChild(itemDiv);
    }
}

function enterExecutionMode(source) {
    executionView.innerHTML = '';
    source.split('\n').forEach((line, i) => {
        const div = document.createElement('div');
        div.id = `line-${i + 1}`;
        div.className = 'code-line';
        div.innerHTML = realcaSintaxe(line);
        executionView.appendChild(div);
    });
    codeEditor.style.display = 'none'; executionView.style.display = 'block';
}

function updateLineHighlights(nextL, prevL) {
    document.querySelectorAll('.code-line').forEach(l => l.classList.remove('line-next-execute', 'line-just-executed'));
    if (prevL) document.getElementById(`line-${prevL}`)?.classList.add('line-just-executed');
    if (nextL) {
        const nEl = document.getElementById(`line-${nextL}`);
        if (nEl) { nEl.classList.add('line-next-execute'); nEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    }
}

function updateWatchPanel(mem) {
    if (watchedVariables.size === 0) {
        watchPanel.innerHTML = '<p class="empty-msg">Clique direito em uma variável para observá-la</p>';
        return;
    }
    watchPanel.innerHTML = '';
    watchedVariables.forEach(varName => {
        const watchItem = document.createElement('div');
        watchItem.className = 'watch-item';
        let value = 'não encontrada';
        let found = false;
        mem.allocations.forEach((meta, addr) => {
            if (meta.active && meta.name === varName) {
                found = true;
                if (meta.isStruct) {
                    value = resumoStruct(mem, addr, meta.structName);
                } else if (meta.isArray && ehTipoChar(meta.type)) {
                    value = `"${textoDeCharArray(mem, addr, meta.totalLength)}"`;
                } else if (meta.isArray) {
                    const values = [];
                    for (let i = 0; i < Math.min(meta.totalLength, 5); i++) {
                        const v = mem.read(addr + (i * meta.byteSize));
                        values.push(v === null ? '?' : v);
                    }
                    value = `[${values.join(', ')}${meta.totalLength > 5 ? ', ...' : ''}]`;
                } else {
                    const v = mem.read(addr);
                    value = v === null ? 'não inicializada' : v;
                    if (v !== null && ehTipoChar(meta.type) && v >= 32 && v < 127) value = `'${String.fromCharCode(v)}' (${v})`;
                }
            }
        });
        watchItem.innerHTML = `
            <div>
                <span class="watch-item-name"></span>
                <span> = </span>
                <span class="watch-item-value"></span>
            </div>
            <span class="watch-item-remove" title="Remover">✕</span>
        `;
        watchItem.querySelector('.watch-item-name').textContent = varName;
        watchItem.querySelector('.watch-item-value').textContent = found ? String(value) : 'fora de escopo';
        watchItem.querySelector('.watch-item-remove').addEventListener('click', () => {
            watchedVariables.delete(varName);
            updateWatchPanel(mem);
        });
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
        simpleDiv.innerHTML = `<span class="ast-value">${escapaHtml(JSON.stringify(node))}</span>`;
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
                propDiv.innerHTML = `<span class="ast-property">${escapaHtml(key)}:</span> <span class="ast-value">${escapaHtml(JSON.stringify(value))}</span>`;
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
    if (node.value !== undefined && node.type === 'Literal') details.push(`<span class="ast-value">= ${escapaHtml(JSON.stringify(node.value))}</span>`);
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
    if (!parsedAST) return alert('Nenhuma AST disponível!');
    const jsonStr = JSON.stringify(parsedAST, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'ast.json'; a.click();
    URL.revokeObjectURL(url);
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
    int *arr = (int*)malloc(12);

    arr[0] = 5;
    arr[1] = 10;
    arr[2] = 15;

    printf("arr[0] = %d\\n", arr[0]);
    printf("arr[1] = %d\\n", arr[1]);
    printf("arr[2] = %d\\n", arr[2]);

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
    // puts e putchar
    puts("Usando puts() - adiciona newline automatico");

    printf("Letras: ");
    for (int i = 65; i <= 90; i++) {
        putchar(i);
    }
    putchar(10); // newline

    // sprintf
    int buf[64];
    int idade = 25;
    printf("Formatado em buffer!\\n");

    return 0;
}`,

    // ── stdlib.h ─────────────────────────────────────────────────────
    'stdlib-1': `#include <stdio.h>
#include <stdlib.h>

int main() {
    // calloc vs malloc
    int *a = (int*)malloc(20);
    int *b = (int*)calloc(5, 4);

    printf("malloc (sem zerar):\\n");
    a[0] = 10;
    a[1] = 20;
    printf("a[0]=%d, a[1]=%d\\n", a[0], a[1]);

    printf("\\ncalloc (zerado):\\n");
    printf("b[0]=%d, b[1]=%d, b[2]=%d\\n", b[0], b[1], b[2]);
    b[0] = 100;
    printf("Após b[0]=100: %d\\n", b[0]);

    free(a);
    free(b);
    return 0;
}`,
    'stdlib-2': `#include <stdio.h>
#include <stdlib.h>

int main() {
    // rand e srand
    srand(42);

    printf("Números pseudo-aleatórios (seed=42):\\n");
    for (int i = 0; i < 5; i++) {
        printf("  rand() = %d\\n", rand() % 100);
    }

    // atoi
    printf("\\natoi e abs:\\n");
    printf("atoi 123 = %d\\n", 123);
    printf("abs(-42) = %d\\n", abs(-42));
    printf("abs(42) = %d\\n", abs(42));

    return 0;
}`,

    // ── string.h ─────────────────────────────────────────────────────
    'string-1': `#include <stdio.h>
#include <string.h>
#include <stdlib.h>

int main() {
    // Alocando buffer para strings
    int *buf = (int*)malloc(64);

    // strcpy e strlen
    strcpy(buf, "Hello");
    printf("String: %s\\n", buf);
    printf("Tamanho: %d\\n", strlen(buf));

    // strcat
    strcat(buf, ", World!");
    printf("Concatenado: %s\\n", buf);
    printf("Novo tamanho: %d\\n", strlen(buf));

    // strcmp
    printf("\\nComparações:\\n");
    printf("strcmp abc, abd = %d\\n", strcmp("abc", "abd"));
    printf("strcmp abc, abc = %d\\n", strcmp("abc", "abc"));
    printf("strcmp abd, abc = %d\\n", strcmp("abd", "abc"));

    free(buf);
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
};

examplesDropdown.addEventListener('change', (event) => {
    const selectedExample = event.target.value;
    if (selectedExample && examples[selectedExample]) {
        codeEditor.value = examples[selectedExample];
        examplesDropdown.value = '';
        // Avisa o painel de arquivos: um exemplo recém-carregado não é alteração do aluno
        codeEditor.dispatchEvent(new CustomEvent('ifscee:conteudo-carregado'));
    }
});

// ═══════════════════════════════════════════════════════════════════════
// Keyboard Shortcuts
// ═══════════════════════════════════════════════════════════════════════

document.addEventListener('keydown', (event) => {
    // Atalhos não valem enquanto se digita num campo (entrada do programa, por exemplo)
    const alvo = event.target;
    if (alvo && alvo !== codeEditor && (alvo.tagName === 'INPUT' || alvo.tagName === 'TEXTAREA' || alvo.tagName === 'SELECT' || alvo.isContentEditable)) return;
    if (codeEditor.style.display !== 'none') {
        if (event.ctrlKey && event.key === 'Enter') { event.preventDefault(); btnPrepare.click(); }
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
