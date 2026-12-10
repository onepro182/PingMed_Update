'use strict';
/*
 * Mises à jour "fichiers modifiés uniquement" depuis un dépôt public.
 * manifest.json : { version, notes, published, files: [{ path, sha256 }] }
 * Chaque fichier est téléchargé à côté du manifeste, vérifié par empreinte, sauvegardé puis écrit.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function manifestUrl(input) {
  const raw = String(input || '').trim();
  if (!raw) throw new Error('Adresse du dépôt de mises à jour vide (Paramètres > Mises à jour).');
  if (/^https?:\/\/[^/]+\/[^/]+\/[^/]+\/releases/i.test(raw)) throw new Error('Indiquez l\'adresse du fichier manifest.json, pas une page de version.');
  if (/^https?:\/\//i.test(raw)) return raw;
  if (/^[\w.-]+\/[\w.-]+$/.test(raw)) return 'https://raw.githubusercontent.com/' + raw + '/main/manifest.json';
  throw new Error('Adresse de mise à jour non reconnue.');
}

function cmp(a, b) {
  const pa = String(a || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

async function check(payload, currentVersion) {
  const url = manifestUrl(payload.repoUrl);
  const bust = url + (url.includes('?') ? '&' : '?') + 't=' + Date.now();
  const resp = await fetch(bust, { headers: { 'Cache-Control': 'no-cache' } });
  if (!resp.ok) throw new Error('Manifeste inaccessible (HTTP ' + resp.status + '). Vérifiez le dépôt.');
  const j = await resp.json();
  if (!j || !j.version) throw new Error('Manifeste invalide : champ "version" manquant.');
  const files = Array.isArray(j.files) ? j.files.filter((f) => f && f.path) : [];
  return {
    available: cmp(j.version, currentVersion) > 0,
    currentVersion,
    version: String(j.version),
    notes: String(j.notes || ''),
    published: String(j.published || ''),
    files: files.map((f) => ({ path: String(f.path), sha256: String(f.sha256 || ''), size: f.size || null })),
    manifestUrl: url,
  };
}

function safeTarget(appDir, rel) {
  const clean = String(rel).replace(/\\/g, '/').replace(/^\/+/, '');
  if (clean.split('/').some((s) => s === '..' || s === '')) throw new Error('Chemin de mise à jour refusé : ' + rel);
  const abs = path.resolve(appDir, clean);
  if (!abs.startsWith(path.resolve(appDir) + path.sep)) throw new Error('Chemin de mise à jour refusé : ' + rel);
  return abs;
}

async function apply(payload, appDir, dataDir, currentVersion, onProgress) {
  const url = manifestUrl(payload.repoUrl);
  const files = Array.isArray(payload.files) ? payload.files : [];
  if (!files.length) throw new Error('Aucun fichier à mettre à jour.');
  const base = url.replace(/[^/]*$/, '');
  const version = String(payload.version || 'new');
  const backupDir = path.join(dataDir, 'backup-' + version.replace(/[^\w.-]/g, ''));
  fs.mkdirSync(backupDir, { recursive: true });

  let done = 0;
  for (const f of files) {
    const target = safeTarget(appDir, f.path);
    const src = /^https?:/i.test(f.path) ? f.path : base + String(f.path).replace(/^\/+/, '');
    const resp = await fetch(src);
    if (!resp.ok) {
      const hint = resp.status === 404
        ? ' — ce fichier n\'est pas présent dans le dépôt de mises à jour (le manifeste et les fichiers doivent être au même endroit).'
        : '';
      throw new Error('Téléchargement impossible (' + f.path + ') : HTTP ' + resp.status + hint);
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    if (f.sha256) {
      const got = crypto.createHash('sha256').update(buf).digest('hex');
      if (got.toLowerCase() !== String(f.sha256).toLowerCase()) {
        throw new Error('Empreinte incorrecte pour ' + f.path + ' : fichier corrompu, mise à jour annulée.');
      }
    }
    if (fs.existsSync(target)) {
      const bpath = path.join(backupDir, path.relative(appDir, target).replace(/[\\/]/g, '__'));
      fs.copyFileSync(target, bpath);
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, buf);
    done += 1;
    if (typeof onProgress === 'function') {
      onProgress({ done, total: files.length, path: f.path });
    }
  }
  return { applied: done, version, backupDir };
}

module.exports = { check, apply, manifestUrl, cmp };
