'use strict';
/*
 * PingMed - assistant IA médical (application portable Windows).
 * Processus principal : fenêtre, stockage chiffré, moteurs IA, modules, mises à jour, licence.
 */
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const APP_NAME = 'PingMed';
const VERSION = require('./package.json').version;

app.setName(APP_NAME);
app.setAppUserModelId('com.onepro182.pingmed');

const ai = require('./core/ai');
const store = require('./core/store');
const updater = require('./core/updater');
const license = require('./core/license');
const modulesLib = require('./core/modules');
const local = require('./core/local');
const pdftext = require('./core/pdftext');
const hw = require('./core/hw');
const admin = require('./core/admin');

let mainWindow = null;
let DATA_DIR = null;
let APP_DIR = null;
let MODEL_DIR = null;
let HW = null; // mémoire, cœurs, GPU du poste (détecté une fois)

function pickDataDir() {
  const candidates = [];
  if (app.isPackaged) candidates.push(path.join(path.dirname(process.execPath), 'data'));
  candidates.push(path.join(__dirname, 'data'));
  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.accessSync(dir, fs.constants.W_OK);
      return dir;
    } catch (_) { /* suivant */ }
  }
  const fallback = path.join(app.getPath('userData'), 'data');
  fs.mkdirSync(fallback, { recursive: true });
  return fallback;
}

function pickModelDir() {
  // Dossier livré vide à côté de PingMed.exe : on y dépose le modèle local (.gguf).
  const candidates = [];
  if (app.isPackaged) candidates.push(path.join(path.dirname(process.execPath), 'model'));
  candidates.push(path.join(__dirname, 'model'));
  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.accessSync(dir, fs.constants.W_OK);
      return dir;
    } catch (_) { /* suivant */ }
  }
  return candidates[0] || path.join(__dirname, 'model');
}

function appDir() {
  if (!app.isPackaged) return __dirname;
  // ressources/app : le code est livré en clair (pas d'asar) pour que les mises à jour
  // de fichiers modifiés puissent s'appliquer sur place.
  return path.join(path.dirname(process.execPath), 'resources', 'app');
}

function iconPath() {
  const p = path.join(__dirname, 'ui', 'img', 'icon.png');
  return fs.existsSync(p) ? p : undefined;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    show: false,
    backgroundColor: '#f4f7f6',
    title: APP_NAME,
    icon: iconPath(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'ui', 'index.html'));
  mainWindow.once('ready-to-show', () => mainWindow.show());

  // Aucune navigation externe dans la fenêtre : les liens partent au navigateur.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });
}

const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    DATA_DIR = pickDataDir();
    APP_DIR = appDir();
    MODEL_DIR = pickModelDir();
    hw.detect().then((h) => { HW = h; }).catch(() => { HW = { ramGB: 0, cores: 0, gpu: { names: [], hasDedicated: false, label: '' } }; });
    createWindow();
  });

  app.on('window-all-closed', () => app.quit());
}

/* ------------------------------------------------------------------ */
/* IPC                                                                 */
/* ------------------------------------------------------------------ */

const streams = new Map();

function ok(data) { return Object.assign({ ok: true }, data || {}); }

// Aucun message technique ni chemin de fichier ne doit atteindre l'écran.
function humanError(err) {
  const code = (err && err.code) || '';
  const raw = String((err && err.message) || err || '');
  if (code === 'ENOENT') return 'Fichier ou dossier introuvable.';
  if (code === 'EACCES' || code === 'EPERM') return 'Accès refusé : vérifiez les droits du dossier de données.';
  if (code === 'ENOSPC') return 'Espace disque insuffisant sur ce poste.';
  if (code === 'EBUSY' || code === 'EPERM ') return 'Fichier utilisé par un autre programme.';
  if (code === 'EMFILE' || code === 'ENFILE') return 'Trop de fichiers ouverts, réessayez.';
  if (/fetch failed|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|network/i.test(raw)) return 'Connexion impossible : vérifiez la connexion Internet.';
  const cleaned = raw
    .replace(/[A-Za-z]:\\[^\s'"]+/g, '')
    .replace(/\/(?:[\w.@-]+\/)+[\w.@-]+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!cleaned) return 'Une erreur est survenue. Réessayez.';
  return cleaned.length > 240 ? cleaned.slice(0, 240) + '…' : cleaned;
}

function fail(err) { return { ok: false, message: humanError(err) }; }

ipcMain.handle('app:info', () => ok({
  version: VERSION,
  name: APP_NAME,
  dataDir: DATA_DIR,
  appDir: APP_DIR,
  modelDir: MODEL_DIR,
  hw: HW,
  platform: process.platform,
  arch: process.arch,
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  node: process.versions.node,
  packaged: app.isPackaged,
  host: os.hostname(),
}));

ipcMain.handle('store:load', () => {
  try { return ok({ state: store.load(DATA_DIR) }); } catch (e) { return fail(e); }
});

ipcMain.handle('store:save', (event, state) => {
  try { store.save(DATA_DIR, state); return ok({}); } catch (e) { return fail(e); }
});

ipcMain.handle('ai:chat', async (event, payload) => {
  const id = (payload && payload.id) || String(Date.now());
  const controller = new AbortController();
  streams.set(id, controller);
  const sender = event.sender;
  try {
    const result = await ai.chat(payload || {}, {
      signal: controller.signal,
      onDelta: (delta) => {
        if (!sender.isDestroyed()) sender.send('ai:chunk', { id, delta });
      },
    });
    if (!sender.isDestroyed()) sender.send('ai:done', { id, text: result.text, usage: result.usage, model: result.model });
    return ok({ id, text: result.text });
  } catch (e) {
    let message = e && e.name === 'AbortError' ? 'stopped' : ((e && e.message) || String(e));
    if ((payload || {}).provider === 'ollama' && /ne répond pas|ECONNREFUSED|fetch failed/i.test(message)) {
      try {
        const st = await local.status({ modelDir: MODEL_DIR, ollamaUrl: (payload || {}).url });
        const rec = (st.catalog || []).find((c) => c.recommended) || (st.catalog || [])[0];
        const gb = rec ? (rec.sizeBytes / 1e9).toFixed(1).replace('.', ',') + ' Go' : '';
        if (!st.hasModel) {
          message = 'Aucun modèle local installé : mettez le fichier du modèle dans le dossier « ' + st.modelDir + ' » ou téléchargez-le ici (' + gb + ', une seule fois) depuis l\'écran d\'accueil ou Paramètres > Moteur IA.';
        } else if (!st.ollama.running) {
          message = 'Le modèle est prêt dans « ' + st.modelDir + ' », mais Ollama n\'est pas lancé. Installez-le ou démarrez-le (ollama.com/download/windows), puis réessayez.';
        }
      } catch (_) { /* message d'origine */ }
    }
    if (!sender.isDestroyed()) sender.send('ai:error', { id, message });
    return { ok: false, id, message, aborted: e && e.name === 'AbortError' };
  } finally {
    streams.delete(id);
  }
});

ipcMain.handle('ai:stop', (event, payload) => {
  const c = streams.get(payload && payload.id);
  if (c) c.abort();
  return ok({ stopped: !!c });
});

ipcMain.handle('ai:models', async (event, payload) => {
  try { return ok({ models: await ai.listModels(payload || {}) }); } catch (e) { return fail(e); }
});

ipcMain.handle('ai:caps', (event, payload) => ok({ caps: ai.capabilities(payload || {}) }));

ipcMain.handle('file:pick-docs', async (event, payload) => {
  const p = payload || {};
  const filters = p.pdf
    ? [{ name: 'Images et PDF', extensions: ['png', 'jpg', 'jpeg', 'webp', 'pdf'] }]
    : [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }];
  const res = await dialog.showOpenDialog(mainWindow, { title: p.title || 'Choisir un document', properties: ['openFile', 'multiSelections'], filters });
  if (res.canceled || !res.filePaths.length) return ok({ canceled: true, files: [] });
  const files = [];
  for (const f of res.filePaths.slice(0, 4)) {
    let stat;
    try { stat = fs.statSync(f); } catch (e) { return fail(e); }
    if (stat.size > 12 * 1024 * 1024) return fail(new Error('Fichier trop volumineux (maximum 12 Mo).'));
    const ext = path.extname(f).toLowerCase().replace('.', '');
    const mime = ext === 'pdf' ? 'application/pdf' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
    let buf;
    try { buf = fs.readFileSync(f); } catch (e) { return fail(e); }
    const entry = { name: path.basename(f), mime, size: stat.size, data: buf.toString('base64') };
    if (mime === 'application/pdf') {
      // PDF : le texte est extrait ici, sur le poste, avec pdf.js fourni dans l'application.
      try {
        const ex = await pdftext.extract(buf, { maxPages: 40 });
        entry.text = ex.text;
        entry.pages = ex.pages;
        entry.chars = ex.chars;
        entry.hasText = ex.hasText;
      } catch (e) {
        entry.text = '';
        entry.hasText = false;
        entry.textError = humanError(e);
      }
    }
    files.push(entry);
  }
  return ok({ files });
});

ipcMain.handle('ai:test', async (event, payload) => {
  try { return ok({ result: await ai.test(payload || {}) }); } catch (e) { return fail(e); }
});

/* ------------------------- moteur local (modèle) ------------------------- */

const localJobs = new Map();


ipcMain.handle('updates:validate', async (event, payload) => {
  try {
    const url = String((payload || {}).repoUrl || '').trim();
    if (!url) return fail(new Error('Adresse vide : indiquez l\'adresse du fichier manifest.json.'));
    const r = await updater.check({ repoUrl: url }, '0.0.0');
    return ok({ version: r.version, manifestUrl: r.manifestUrl, files: r.files.length });
  } catch (e) { return fail(e); }
});
ipcMain.handle('admin:status', () => {
  try { return ok({ admin: admin.status(DATA_DIR) }); } catch (e) { return fail(e); }
});
ipcMain.handle('admin:verify', (event, payload) => {
  try { return ok(admin.verify(DATA_DIR, (payload || {}).code)); } catch (e) { return fail(e); }
});
ipcMain.handle('admin:change', (event, payload) => {
  try {
    const p = payload || {};
    return ok(admin.change(DATA_DIR, p.current, p.next, p.confirm));
  } catch (e) { return fail(e); }
});

ipcMain.handle('local:status', async (event, payload) => {
  try {
    if (!HW) { try { HW = await hw.detect(); } catch (_) { HW = { ramGB: 0, cores: 0, gpu: { names: [], hasDedicated: false, label: '' } }; } }
    const p = Object.assign({ modelDir: MODEL_DIR, hw: HW }, payload || {});
    return ok({ status: await local.status(p) });
  } catch (e) { return fail(e); }
});

ipcMain.handle('local:links', (event, payload) => {
  try { return ok({ links: local.shareLinks(Object.assign({ modelDir: MODEL_DIR }, payload || {})) }); } catch (e) { return fail(e); }
});

ipcMain.handle('local:download', async (event, payload) => {
  const sender = event.sender;
  const id = (payload && payload.id) || 'local';
  const ctrl = new AbortController();
  localJobs.set(id, ctrl);
  const emit = (p) => { if (!sender.isDestroyed()) sender.send('local:progress', Object.assign({ id }, p)); };
  try {
    const res = await local.download(Object.assign({ modelDir: MODEL_DIR, hw: HW }, payload || {}), { signal: ctrl.signal, onProgress: emit });
    let reg = null;
    try { reg = await local.register(Object.assign({ modelDir: MODEL_DIR, hw: HW }, payload || {})); } catch (e) { reg = { ok: false, message: humanError(e) }; }
    return ok({ result: res, registered: reg });
  } catch (e) {
    return { ok: false, message: e && e.name === 'AbortError' ? 'stopped' : humanError(e) };
  } finally { localJobs.delete(id); }
});

ipcMain.handle('local:register', async (event, payload) => {
  try { return ok({ result: await local.register(Object.assign({ modelDir: MODEL_DIR, hw: HW }, payload || {})) }); } catch (e) { return fail(e); }
});

ipcMain.handle('local:cancel', (event, payload) => {
  const c = localJobs.get((payload && payload.id) || 'local');
  if (c) c.abort();
  return ok({ stopped: !!c });
});

ipcMain.handle('modules:list', () => {
  try {
    return ok({ modules: modulesLib.list(APP_DIR, DATA_DIR) });
  } catch (e) { return fail(e); }
});

ipcMain.handle('modules:import', (event, payload) => {
  try {
    return ok({ module: modulesLib.importOne(payload || {}, DATA_DIR) });
  } catch (e) { return fail(e); }
});

ipcMain.handle('modules:delete', (event, payload) => {
  try { return ok({ removed: modulesLib.remove(payload && payload.id, DATA_DIR) }); } catch (e) { return fail(e); }
});

ipcMain.handle('updates:check', async (event, payload) => {
  try {
    return ok({ update: await updater.check(payload || {}, VERSION) });
  } catch (e) { return fail(e); }
});

ipcMain.handle('updates:apply', async (event, payload) => {
  const sender = event.sender;
  try {
    const res = await updater.apply(payload || {}, APP_DIR, DATA_DIR, VERSION, (p) => {
      if (!sender.isDestroyed()) sender.send('updates:progress', p);
    });
    return ok({ result: res });
  } catch (e) { return fail(e); }
});

ipcMain.handle('license:info', (event, payload) => {
  try { return ok({ license: license.info(payload && payload.state) }); } catch (e) { return fail(e); }
});

ipcMain.handle('license:activate', (event, payload) => {
  try { return ok({ license: license.activate(payload || {}) }); } catch (e) { return fail(e); }
});

ipcMain.handle('license:generate', (event, payload) => {
  try { return ok({ code: license.generate(payload || {}) }); } catch (e) { return fail(e); }
});

ipcMain.handle('dialog:save-text', async (event, payload) => {
  const p = payload || {};
  const res = await dialog.showSaveDialog(mainWindow, {
    title: p.title || 'Enregistrer',
    defaultPath: p.defaultName || 'export.txt',
    filters: p.filters || [{ name: 'Texte', extensions: ['txt'] }],
  });
  if (res.canceled || !res.filePath) return ok({ canceled: true });
  try {
    fs.writeFileSync(res.filePath, p.content || '', 'utf8');
  } catch (e) { return fail(e); }
  return ok({ path: res.filePath });
});

ipcMain.handle('dialog:open-file', async (event, payload) => {
  const p = payload || {};
  const res = await dialog.showOpenDialog(mainWindow, {
    title: p.title || 'Ouvrir',
    properties: ['openFile'],
    filters: p.filters || [{ name: 'JSON', extensions: ['json'] }],
  });
  if (res.canceled || !res.filePaths.length) return ok({ canceled: true });
  try {
    return ok({ path: res.filePaths[0], content: fs.readFileSync(res.filePaths[0], 'utf8') });
  } catch (e) { return fail(e); }
});

ipcMain.handle('app:open-path', (event, payload) => {
  const p = (payload && payload.path) || '';
  if (!p) return fail(new Error('chemin vide'));
  shell.openPath(p);
  return ok({});
});

ipcMain.handle('app:open-external', (event, payload) => {
  const url = (payload && payload.url) || '';
  if (!/^https?:/i.test(url)) return fail(new Error('lien refusé'));
  shell.openExternal(url);
  return ok({});
});

ipcMain.handle('clipboard:write', (event, payload) => {
  clipboard.writeText((payload && payload.text) || '');
  return ok({});
});
