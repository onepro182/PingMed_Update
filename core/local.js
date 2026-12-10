'use strict';
/*
 * Moteur local PingMed.
 *   - dossier "model" à côté de PingMed.exe : on y dépose un modèle .gguf (ou on le
 *     télécharge depuis l'application), il est détecté tout seul ;
 *   - téléchargement du modèle avec progression et vérification d'empreinte ;
 *   - enregistrement du modèle dans Ollama (hors ligne, via /api/create) ;
 *   - une fois le modèle dans le dossier, rien ne quitte le poste : Ollama écoute
 *     seulement sur 127.0.0.1 et aucun appel ne part vers Internet.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { execFile } = require('child_process');

const OLLAMA_DEFAULT = 'http://127.0.0.1:11434';
const REGISTERED = 'pingmed-local';
// Catalogue de secours (l'application peut aussi lire models.json du dépôt de mises à jour).
const CATALOG_URL = 'https://raw.githubusercontent.com/onepro182/PingMed_Update/main/models.json';
const HF = 'https://huggingface.co/ggml-org/';

const CATALOG = [
  {
    id: 'leger',
    label: 'L\u00e9ger \u2014 images simples',
    kind: 'vision',
    modelName: 'pingmed-leger',
    sizeBytes: 1705125856,
    minRamGB: 6,
    why: 'Le plus rapide. Lit une photo nette de r\u00e9sultats ou un compte rendu. Pour un tableau de biologie dense, la lecture reste approximative.',
    files: [
      {
        name: 'SmolVLM2-2.2B-Instruct-Q4_K_M.gguf',
        size: 1112602656,
        sha256: '0cf76814555b8665149075b74ab6b5c1d428ea1d3d01c1918c12012e8d7c9f58',
        url: HF + 'SmolVLM2-2.2B-Instruct-GGUF/resolve/main/SmolVLM2-2.2B-Instruct-Q4_K_M.gguf',
      },
      {
        name: 'mmproj-SmolVLM2-2.2B-Instruct-Q8_0.gguf',
        size: 592523200,
        sha256: 'ae07ea1facd07dd3230c4483b63e8cda96c6944ad2481f33d531f79e892dd024',
        url: HF + 'SmolVLM2-2.2B-Instruct-GGUF/resolve/main/mmproj-SmolVLM2-2.2B-Instruct-Q8_0.gguf',
        projector: true,
      },
    ],
  },
  {
    id: 'texte',
    label: 'Texte et PDF \u2014 meilleure pr\u00e9cision',
    kind: 'text',
    modelName: 'pingmed-texte',
    sizeBytes: 2104932768,
    minRamGB: 8,
    why: 'Le meilleur choix pour les comptes rendus et les PDF num\u00e9riques (le texte est extrait sur l\'ordinateur, puis lu par ce mod\u00e8le). Ne lit pas les photos.',
    files: [
      {
        name: 'qwen2.5-3b-instruct-q4_k_m.gguf',
        size: 2104932768,
        sha256: '626b4a6678b86442240e33df819e00132d3ba7dddfe1cdc4fbb18e0a9615c62d',
        url: 'https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF/resolve/main/qwen2.5-3b-instruct-q4_k_m.gguf',
      },
    ],
  },
  {
    id: 'vision',
    label: 'Images denses et arabe',
    kind: 'vision',
    modelName: 'pingmed-vision',
    sizeBytes: 2774658784,
    minRamGB: 12,
    why: 'Lit les tableaux de biologie serr\u00e9s et le texte arabe sur les photos. Demande un poste avec de la m\u00e9moire.',
    files: [
      {
        name: 'Qwen2.5-VL-3B-Instruct-Q4_K_M.gguf',
        size: 1929901056,
        sha256: 'd02fe9b69ad8cadbbd228e387667af66612c44bed29ffc8eb1e7caf9ac486c12',
        url: HF + 'Qwen2.5-VL-3B-Instruct-GGUF/resolve/main/Qwen2.5-VL-3B-Instruct-Q4_K_M.gguf',
      },
      {
        name: 'mmproj-Qwen2.5-VL-3B-Instruct-Q8_0.gguf',
        size: 844757728,
        sha256: '980c9b2f78c04e6cff93d277ada09e768394f112d75db3b4e9dea8a69f9fb904',
        url: HF + 'Qwen2.5-VL-3B-Instruct-GGUF/resolve/main/mmproj-Qwen2.5-VL-3B-Instruct-Q8_0.gguf',
        projector: true,
      },
    ],
  },
];

// Recommandation selon la machine : le plus capable qui tient en m\u00e9moire.
// En dessous de 6 Go, aucun mod\u00e8le local n'est propos\u00e9.
function recommendFor(ramGB) {
  const ram = Number(ramGB || 0);
  if (ram >= 12) return 'vision';
  if (ram >= 8) return 'texte';
  if (ram >= 6) return 'leger';
  return null;
}

function tierById(id) {
  return CATALOG.find((c) => c.id === id) || null;
}

const INSTALLER = {
  win: 'https://ollama.com/download/windows',
  other: 'https://ollama.com/download',
};

function trimSlash(u) { return String(u || '').replace(/\/+$/, ''); }

function ollamaBase(payload) {
  return trimSlash((payload && payload.ollamaUrl) || OLLAMA_DEFAULT);
}

function modelDirOf(payload) {
  const p = (payload && payload.modelDir) || '';
  if (!p) throw new Error('Dossier du modèle introuvable.');
  return p;
}

/* --------------------------- dossier du modèle --------------------------- */

function scanDir(dir, tierId) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch (_) { return { exists: false, files: [], modelFile: null, mmprojFile: null, totalBytes: 0 }; }
  const files = [];
  for (const n of names) {
    if (!/\.gguf$/i.test(n)) continue;
    let st;
    try { st = fs.statSync(path.join(dir, n)); } catch (_) { continue; }
    if (!st.isFile()) continue;
    files.push({ name: n, sizeBytes: st.size, projector: /mmproj|projector|vision/i.test(n) });
  }
  files.sort((a, b) => b.sizeBytes - a.sizeBytes);
  let main = files.find((f) => !f.projector) || null;
  const tier = tierId ? tierById(tierId) : null;
  if (tier) {
    const wanted = files.find((f) => f.name === tier.files[0].name);
    if (wanted) main = wanted;
  }
  const proj = files.find((f) => f.projector) || null;
  const totalBytes = files.reduce((s, f) => s + f.sizeBytes, 0);
  return { exists: true, files, modelFile: main ? path.join(dir, main.name) : null, mmprojFile: proj ? path.join(dir, proj.name) : null, totalBytes };
}

/* ------------------------------- Ollama --------------------------------- */

async function withTimeout(ms, fn) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error('timeout')), ms);
  try { return await fn(ctrl.signal); } finally { clearTimeout(timer); }
}

async function tags(base, ms) {
  return withTimeout(ms || 2500, async (signal) => {
    const r = await fetch(base + '/api/tags', { signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    return (j.models || []).map((m) => ({ name: String(m.name || ''), sizeBytes: Number(m.size || 0) }));
  });
}

function ollamaOnDisk() {
  const cands = [];
  if (process.platform === 'win32') {
    if (process.env.LOCALAPPDATA) cands.push(path.join(process.env.LOCALAPPDATA, 'Programs', 'Ollama', 'ollama.exe'));
    if (process.env.PROGRAMFILES) cands.push(path.join(process.env.PROGRAMFILES, 'Ollama', 'ollama.exe'));
    cands.push('C:\\Program Files\\Ollama\\ollama.exe');
  } else {
    cands.push('/usr/local/bin/ollama', '/usr/bin/ollama', path.join(os.homedir(), '.ollama', 'bin', 'ollama'));
  }
  for (const c of cands) {
    try { if (c) { fs.accessSync(c, fs.constants.X_OK); return c; } } catch (_) { /* suivant */ }
  }
  return null;
}

/* ------------------------------- statut --------------------------------- */

async function status(payload) {
  const dir = modelDirOf(payload);
  const base = ollamaBase(payload);
  const scan = scanDir(dir);
  const hw = (payload && payload.hw) || { ramGB: 0, cores: 0, gpu: { names: [], hasDedicated: false, label: '' } };
  const recommendedId = recommendFor(hw.ramGB);
  let running = false;
  let models = [];
  let error = '';
  try {
    models = await tags(base, 2500);
    running = true;
  } catch (e) {
    error = (e && e.message) || String(e);
  }
  const has = (name) => models.some((m) => m.name === name || m.name === name + ':latest');
  const installedTiers = CATALOG.filter((c) => has(c.modelName)).map((c) => ({
    id: c.id,
    model: c.modelName,
    kind: c.kind,
    sizeBytes: (models.find((m) => m.name === c.modelName || m.name === c.modelName + ':latest') || {}).sizeBytes || 0,
  }));
  const multimodal = models.filter((m) => /qwen2\.?5[-_.]?vl|moondream|gemma3|llava|minicpm-v|smolvlm|internvl|pixtral|llama3\.2-vision/i.test(m.name));
  const tier = tierById((payload && payload.tier) || recommendedId);
  const wanted = tier ? path.join(dir, tier.files[0].name) : null;
  const tierFile = wanted && fs.existsSync(wanted) ? wanted : null;
  return {
    modelDir: dir,
    modelDirExists: scan.exists,
    files: scan.files,
    hasModel: !!scan.modelFile,
    modelFile: scan.modelFile,
    mmprojFile: scan.mmprojFile,
    totalBytes: scan.totalBytes,
    registered: installedTiers.length > 0,
    registeredName: (tier && tier.modelName) || REGISTERED,
    ollama: {
      running,
      installed: running || !!ollamaOnDisk(),
      base,
      models: models.map((m) => m.name),
      multimodal: multimodal.map((m) => ({ name: m.name, sizeBytes: m.sizeBytes })),
      error,
    },
    hw,
    recommendedId,
    tooSmall: !recommendedId,
    tierPresent: !!tierFile,
    installedTiers,
    // le meilleur modèle texte installé, utilisé pour les PDF numériques
    textModel: (installedTiers.find((t) => t.kind === 'text') || {}).model || null,
    visionModel: (installedTiers.find((t) => t.kind === 'vision') || {}).model || null,
    catalog: catalogSync(recommendedId),
    installer: INSTALLER,
  };
}

/* ------------------------------- catalogue ------------------------------ */

function catalogSync(recommendedId) {
  return CATALOG.map((c) => ({
    id: c.id,
    label: c.label,
    kind: c.kind,
    modelName: c.modelName,
    minRamGB: c.minRamGB,
    recommended: c.id === recommendedId,
    sizeBytes: c.sizeBytes,
    why: c.why,
    files: c.files.map((f) => ({ name: f.name, size: f.size, url: f.url, projector: !!f.projector })),
  }));
}

// Le catalogue peut être complété à distance (models.json du dépôt de mises à jour) :
// ainsi un modèle peut être livré plus tard sans reconstruire l'application.
async function catalogRemote(ms) {
  const base = catalogSync();
  try {
    const remote = await withTimeout(ms || 4000, async (signal) => {
      const r = await fetch(CATALOG_URL + '?t=' + Date.now(), { signal, headers: { 'Cache-Control': 'no-cache' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    });
    const list = Array.isArray(remote) ? remote : (remote && Array.isArray(remote.models) ? remote.models : []);
    const out = base.slice();
    for (const m of list) {
      if (!m || !m.id || !Array.isArray(m.files) || !m.files.length) continue;
      const entry = {
        id: String(m.id),
        label: String(m.label || m.id),
        recommended: !!m.recommended,
        sizeBytes: Number(m.sizeBytes || m.files.reduce((s, f) => s + Number(f.size || 0), 0)),
        why: String(m.why || ''),
        files: m.files.map((f) => ({ name: String(f.name || ''), size: Number(f.size || 0), url: String(f.url || ''), sha256: String(f.sha256 || ''), projector: !!f.projector })),
        remote: true,
      };
      if (!entry.files.every((f) => f.name && f.url)) continue;
      const i = out.findIndex((x) => x.id === entry.id);
      if (i >= 0) out[i] = entry; else out.push(entry);
    }
    return out;
  } catch (_) {
    return base;
  }
}

/* ---------------------------- téléchargement ---------------------------- */

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    const s = fs.createReadStream(file);
    s.on('data', (d) => h.update(d));
    s.on('error', reject);
    s.on('end', () => resolve(h.digest('hex')));
  });
}

function existsWithSize(file, size) {
  try {
    const st = fs.statSync(file);
    return st.isFile() && (!size || st.size === size);
  } catch (_) { return false; }
}

async function downloadFile(file, target, onProgress, signal, tag) {
  const part = target + '.part';
  try { fs.unlinkSync(part); } catch (_) { /* rien */ }
  const resp = await fetch(file.url, { signal, redirect: 'follow' });
  if (!resp.ok) throw new Error('HTTP ' + resp.status + ' pour ' + file.name);
  const total = Number(resp.headers.get('content-length') || file.size || 0);
  const out = fs.createWriteStream(part);
  let received = 0;
  try {
    for await (const chunk of resp.body) {
      received += chunk.length;
      if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
      if (typeof onProgress === 'function') onProgress({ phase: 'download', file: file.name, tag, received, total, pct: total ? Math.min(100, Math.round((received / total) * 100)) : 0 });
    }
  } finally {
    await new Promise((r) => out.end(r));
  }
  if (typeof onProgress === 'function') onProgress({ phase: 'verify', file: file.name, tag, received, total, pct: 100 });
  if (file.sha256) {
    const got = await sha256File(part);
    if (got.toLowerCase() !== String(file.sha256).toLowerCase()) {
      try { fs.unlinkSync(part); } catch (_) { /* rien */ }
      throw new Error('Fichier corrompu (' + file.name + ') : empreinte différente, téléchargement annulé.');
    }
  }
  try { fs.unlinkSync(target); } catch (_) { /* rien */ }
  fs.renameSync(part, target);
  return { name: file.name, sizeBytes: received };
}

async function download(payload, opts) {
  const o = opts || {};
  const dir = modelDirOf(payload);
  fs.mkdirSync(dir, { recursive: true });
  const id = (payload && payload.model) || (CATALOG.find((c) => c.id === recommendFor((payload && payload.hw && payload.hw.ramGB) || 0)) || CATALOG[0]).id;
  const list = await catalogRemote(4000);
  const entry = list.find((c) => c.id === id) || list[0];
  if (!entry) throw new Error('Modèle inconnu.');
  const done = [];
  for (const f of entry.files) {
    const target = path.join(dir, f.name);
    if (existsWithSize(target, f.size)) {
      if (f.sha256) {
        const got = await sha256File(target);
        if (got.toLowerCase() !== String(f.sha256).toLowerCase()) {
          try { fs.unlinkSync(target); } catch (_) { /* rien */ }
        } else {
          if (typeof o.onProgress === 'function') o.onProgress({ phase: 'done', file: f.name, tag: entry.id, received: f.size, total: f.size, pct: 100 });
          done.push({ name: f.name, sizeBytes: f.size, reused: true });
          continue;
        }
      } else {
        done.push({ name: f.name, sizeBytes: f.size, reused: true });
        continue;
      }
    }
    const r = await downloadFile(f, target, o.onProgress, o.signal, entry.id);
    done.push(r);
  }
  return { ok: true, model: entry.id, label: entry.label, modelDir: dir, files: done, totalBytes: done.reduce((s, f) => s + f.sizeBytes, 0) };
}

/* ------------------------ enregistrement Ollama -------------------------- */

function modelfileFor(modelFile, mmprojFile) {
  const norm = (p) => String(p).replace(/\\/g, '/');
  let s = 'FROM "' + norm(modelFile) + '"\n';
  if (mmprojFile) s += 'FROM "' + norm(mmprojFile) + '"\n';
  s += 'PARAMETER num_ctx 4096\n';
  return s;
}

function execFileP(cmd, args, options) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, Object.assign({ timeout: 300000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, options || {}), (err, stdout, stderr) => {
      if (err) {
        const msg = String((stderr || '') + ' ' + (stdout || '') + ' ' + (err.message || '')).trim();
        return reject(new Error(msg || 'ollama create a échoué'));
      }
      resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

// Enregistre le modèle du dossier dans Ollama. Passe par la commande "ollama create"
// (l'API /api/create de cette version exige des empreintes de blobs, pas un fichier local).
async function register(payload, opts) {
  const o = opts || {};
  const dir = modelDirOf(payload);
  const base = ollamaBase(payload);
  const scan = scanDir(dir);
  if (!scan.modelFile) throw new Error('Aucun modèle dans le dossier du modèle.');
  const exe = (payload && payload.ollamaExe) || ollamaOnDisk() || 'ollama';
  const modelfile = modelfileFor(scan.modelFile, scan.mmprojFile);
  const tmp = path.join(os.tmpdir(), 'pingmed-modelfile-' + Date.now() + '.txt');
  fs.writeFileSync(tmp, modelfile, 'utf8');
  try {
    const env = Object.assign({}, process.env);
    try {
      const u = new URL(base);
      env.OLLAMA_HOST = u.host;
    } catch (_) { /* env inchangé */ }
    try {
      await execFileP(exe, ['create', regName, '-f', tmp], { env });
    } catch (e) {
      if (/ENOENT|EACCES/.test(String(e && e.message)) && exe !== 'ollama') {
        await execFileP('ollama', ['create', regName, '-f', tmp], { env });
      } else { throw e; }
    }
  } finally {
    try { fs.unlinkSync(tmp); } catch (_) { /* rien */ }
  }
  const models = await tags(base, 8000);
  const hit = models.find((m) => m.name === regName || m.name === regName + ':latest');
  if (!hit) throw new Error('Le modèle n\'apparaît pas dans Ollama après enregistrement.');
  return { ok: true, model: regName, tier: tier ? tier.id : null, sizeBytes: hit.sizeBytes, modelDir: dir, hasVision: !!scan.mmprojFile };
}

/* ------------------------- lien à envoyer à un médecin ------------------- */

function shareLinks(payload) {
  const dir = (payload && payload.modelDir) || '';
  const rec = CATALOG.find((c) => c.recommended) || CATALOG[0];
  const gb = (n) => (n / 1e9).toFixed(1).replace('.', ',');
  const lines = [
    'PingMed — moteur local (facultatif, un seul téléchargement)',
    '',
    '1) Installer Ollama pour Windows : ' + INSTALLER.win,
    '2) Télécharger le modèle ' + rec.label + ' (' + gb(rec.sizeBytes) + ' Go, lecture des images) :',
    '   https://huggingface.co/ggml-org/SmolVLM2-2.2B-Instruct-GGUF',
    '   Mettre les fichiers .gguf dans le dossier « model » à côté de PingMed.exe' + (dir ? ' : ' + dir : ''),
    '',
    'Ensuite PingMed lit les documents sans Internet : rien ne quitte l\'ordinateur.',
  ];
  return { text: lines.join('\n'), model: rec.id, label: rec.label, sizeBytes: rec.sizeBytes, installer: INSTALLER.win };
}

module.exports = { status, download, register, shareLinks, catalogRemote, scanDir, recommendFor, tierById, REGISTERED, CATALOG, INSTALLER, OLLAMA_DEFAULT };
