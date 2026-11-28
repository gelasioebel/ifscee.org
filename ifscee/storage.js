(function () {
    const DB_NAME = 'ifscee-db';
    const DB_VERSION = 1;
    const STORE_DRAFT = 'currentDraft';
    const STORE_FILES = 'savedFiles';
    const DRAFT_KEY = 'default';

    let dbPromise = null;

    // Abre o banco. Uma falha não fica guardada: a próxima operação tenta de novo (ARQ-06).
    function openDB() {
        if (dbPromise) return dbPromise;
        dbPromise = new Promise((resolve, reject) => {
            if (typeof indexedDB === 'undefined') {
                reject(new Error('este navegador não oferece IndexedDB'));
                return;
            }
            let req;
            try { req = indexedDB.open(DB_NAME, DB_VERSION); } catch (err) { reject(err); return; }
            req.onupgradeneeded = (event) => {
                const db = event.target.result;
                if (!db.objectStoreNames.contains(STORE_DRAFT)) {
                    db.createObjectStore(STORE_DRAFT, { keyPath: 'id' });
                }
                if (!db.objectStoreNames.contains(STORE_FILES)) {
                    const store = db.createObjectStore(STORE_FILES, { keyPath: 'name' });
                    store.createIndex('byUpdatedAt', 'updatedAt');
                }
            };
            req.onsuccess = () => {
                const db = req.result;
                // Outra aba atualizou o banco ou o navegador o fechou: reabre na próxima operação
                db.onversionchange = () => { db.close(); dbPromise = null; };
                db.onclose = () => { dbPromise = null; };
                resolve(db);
            };
            req.onerror = () => reject(req.error || new Error('não foi possível abrir o banco de dados'));
            req.onblocked = () => reject(new Error('outra aba do IFSCee está bloqueando o banco de dados; feche as outras abas e tente de novo'));
        }).catch((err) => {
            dbPromise = null;
            throw err;
        });
        return dbPromise;
    }

    function wrap(request) {
        return new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async function withStore(storeName, mode, fn, tentativa = 0) {
        const db = await openDB();
        let tx;
        try {
            tx = db.transaction(storeName, mode);
        } catch (err) {
            // Conexão fechada por baixo dos panos: abre de novo uma vez
            dbPromise = null;
            if (tentativa === 0) return withStore(storeName, mode, fn, 1);
            throw err;
        }
        return new Promise((resolve, reject) => {
            const store = tx.objectStore(storeName);
            let result;
            Promise.resolve(fn(store))
                .then((r) => { result = r; })
                .catch(reject);
            tx.oncomplete = () => resolve(result);
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
        });
    }

    async function getDraft() {
        return withStore(STORE_DRAFT, 'readonly', (s) => wrap(s.get(DRAFT_KEY)));
    }

    async function setDraft(code) {
        return withStore(STORE_DRAFT, 'readwrite', (s) =>
            wrap(s.put({ id: DRAFT_KEY, code: String(code), updatedAt: Date.now() }))
        );
    }

    async function listFiles() {
        const all = await withStore(STORE_FILES, 'readonly', (s) => wrap(s.getAll()));
        return (all || []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }

    async function loadFile(name) {
        return withStore(STORE_FILES, 'readonly', (s) => wrap(s.get(name)));
    }

    async function saveFile(name, code) {
        return withStore(STORE_FILES, 'readwrite', async (s) => {
            const existing = await wrap(s.get(name));
            const now = Date.now();
            return wrap(s.put({
                name: String(name),
                code: String(code),
                createdAt: existing && existing.createdAt ? existing.createdAt : now,
                updatedAt: now
            }));
        });
    }

    async function deleteFile(name) {
        return withStore(STORE_FILES, 'readwrite', (s) => wrap(s.delete(name)));
    }

    window.IFSCeeStorage = {
        openDB,
        getDraft,
        setDraft,
        listFiles,
        loadFile,
        saveFile,
        deleteFile
    };
})();
