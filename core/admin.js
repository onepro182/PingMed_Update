'use strict';
/* PingMed — mot de passe de la section Administrateur.
 * Stocké localement, haché (scrypt + sel par installation), jamais en clair.
 * Fichier : <dossier de données>/admin.json — le supprimer remet le code d'usine 1506. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FACTORY = '1506';
const FILE = 'admin.json';
const KEYLEN = 32;

function filePath(dir) { return path.join(dir, FILE); }

function readRecord(dir) {
  try {
    const raw = fs.readFileSync(filePath(dir), 'utf8');
    const rec = JSON.parse(raw);
    if (rec && typeof rec.salt === 'string' && typeof rec.hash === 'string') return rec;
  } catch (_) { /* absent ou illisible : code d'usine */ }
  return null;
}

function hashWith(salt, code) {
  return crypto.scryptSync(String(code), Buffer.from(salt, 'hex'), KEYLEN).toString('hex');
}

function writeRecord(dir, code) {
  const salt = crypto.randomBytes(16).toString('hex');
  const rec = { v: 1, algo: 'scrypt', salt: salt, hash: hashWith(salt, code), changedAt: new Date().toISOString() };
  const tmp = filePath(dir) + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(rec, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, filePath(dir));
  return rec;
}

function status(dir) {
  const rec = readRecord(dir);
  return { custom: !!rec, changedAt: (rec && rec.changedAt) || null, file: filePath(dir), factoryDefault: !rec };
}

function verify(dir, code) {
  const rec = readRecord(dir);
  const given = String(code == null ? '' : code).trim();
  if (!given) return { ok: false, reason: 'empty' };
  const expected = rec ? rec.hash : hashWith(FACTORY, given); // pas de sel enregistré : on compare au code d'usine
  const got = rec ? hashWith(rec.salt, given) : null;
  if (!rec) return { ok: given === FACTORY, reason: given === FACTORY ? 'ok' : 'bad' };
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(got, 'hex');
  const same = a.length === b.length && crypto.timingSafeEqual(a, b);
  return { ok: same, reason: same ? 'ok' : 'bad' };
}

function change(dir, current, next, confirm) {
  const cur = String(current == null ? '' : current).trim();
  const nxt = String(next == null ? '' : next).trim();
  const cnf = String(confirm == null ? '' : confirm).trim();
  if (!cur) return { ok: false, reason: 'current-empty' };
  if (!verify(dir, cur).ok) return { ok: false, reason: 'current-bad' };
  if (!nxt) return { ok: false, reason: 'new-empty' };
  if (!/^[0-9]{4,8}$/.test(nxt)) return { ok: false, reason: 'new-format' };
  if (nxt !== cnf) return { ok: false, reason: 'mismatch' };
  if (nxt === cur) return { ok: false, reason: 'unchanged' };
  const rec = writeRecord(dir, nxt);
  return { ok: true, changedAt: rec.changedAt };
}

function reset(dir) {
  try { fs.unlinkSync(filePath(dir)); } catch (_) { /* déjà absent */ }
  return { ok: true, factory: FACTORY };
}

module.exports = { status, verify, change, reset, FACTORY, filePath };
