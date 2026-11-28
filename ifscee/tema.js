// Aplica o tema salvo (ou o do sistema) antes de a página aparecer, sem piscar.
// Fica num arquivo próprio porque a Content-Security-Policy não permite script embutido (SEC-07).
(function () {
    try {
        var t = localStorage.getItem('ifscee-theme');
        if (t !== 'dark' && t !== 'light') {
            t = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
        }
        document.documentElement.dataset.theme = t;
    } catch (e) { document.documentElement.dataset.theme = 'light'; }
})();
