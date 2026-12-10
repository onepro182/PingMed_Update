'use strict';
/*
 * Modules : paquets JSON qui ajoutent des scores/outils, des fiches de référence
 * et des modèles de questions, sans toucher au code de l'application.
 * Un module = { id, name, version, description, tools[], library[], prompts[] }
 */
const fs = require('fs');
const path = require('path');

const SAFE_ID = /^[a-z0-9][a-z0-9._-]{1,48}$/i;

function dirs(appDir, dataDir) {
  return [
    { dir: path.join(appDir, 'modules'), source: 'app' },
    { dir: path.join(dataDir, 'modules'), source: 'user' },
  ];
}

function validate(mod, origin) {
  if (!mod || typeof mod !== 'object') throw new Error('Module illisible.');
  const id = String(mod.id || '').trim();
  if (!SAFE_ID.test(id)) throw new Error('Identifiant de module invalide (lettres, chiffres, . _ -).');
  const name = String(mod.name || id).trim();
  const tools = Array.isArray(mod.tools) ? mod.tools : [];
  for (const t of tools) {
    if (!t || !t.id || !Array.isArray(t.fields)) throw new Error('Outil invalide dans le module ' + name + '.');
    if (t.formula && !/^[0-9a-zA-Z_+\-*/().,^%<>=!?: ]+$/.test(String(t.formula))) {
      throw new Error('Formule refusée dans le module ' + name + ' (caractères non autorisés).');
    }
  }
  return {
    id,
    name,
    version: String(mod.version || '1.0.0'),
    description: String(mod.description || ''),
    author: String(mod.author || ''),
    tools,
    library: Array.isArray(mod.library) ? mod.library : [],
    prompts: Array.isArray(mod.prompts) ? mod.prompts : [],
    source: origin.source,
    file: origin.file,
  };
}

function list(appDir, dataDir) {
  const out = [];
  const seen = new Set();
  for (const { dir, source } of dirs(appDir, dataDir)) {
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.json')).sort()) {
      const full = path.join(dir, file);
      try {
        const mod = validate(JSON.parse(fs.readFileSync(full, 'utf8')), { source, file: full });
        // Un module utilisateur remplace un module livré portant le même id.
        if (seen.has(mod.id) && source === 'app') continue;
        const idx = out.findIndex((m) => m.id === mod.id);
        if (idx >= 0) out[idx] = mod;
        else { out.push(mod); seen.add(mod.id); }
      } catch (_) { /* module invalide ignoré */ }
    }
  }
  return out;
}

function importOne(payload, dataDir) {
  const raw = payload.content != null ? payload.content : fs.readFileSync(payload.path, 'utf8');
  const mod = validate(JSON.parse(raw), { source: 'user', file: '' });
  const target = path.join(dataDir, 'modules');
  fs.mkdirSync(target, { recursive: true });
  const file = path.join(target, mod.id + '.json');
  fs.writeFileSync(file, JSON.stringify(mod, null, 2), 'utf8');
  return Object.assign({}, mod, { file });
}

function remove(id, dataDir) {
  const file = path.join(dataDir, 'modules', String(id).replace(/[^\w.-]/g, '') + '.json');
  if (fs.existsSync(file)) { fs.unlinkSync(file); return true; }
  return false;
}

module.exports = { list, importOne, remove };
