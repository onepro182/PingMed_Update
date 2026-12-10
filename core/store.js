'use strict';
/*
 * Stockage local chiffré (AES-256-GCM).
 * Le fichier de données et la clé restent dans le dossier "data" à côté de l'exe (portable).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const FILE = 'pingmed.dat';
const KEY = '.pingmed.key';
const MAGIC = Buffer.from('PM1');

function keyFile(dir) { return path.join(dir, KEY); }
function dataFile(dir) { return path.join(dir, FILE); }

function readKey(dir) {
  const p = keyFile(dir);
  try { fs.mkdirSync(dir, { recursive: true }); } catch (_) {}
  if (fs.existsSync(p)) {
    const raw = fs.readFileSync(p);
    if (raw.length >= 32) return raw.subarray(0, 32);
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(p, key, { mode: 0o600 });
  try { fs.chmodSync(p, 0o600); } catch (_) {}
  return key;
}

function load(dir) {
  const file = dataFile(dir);
  if (!fs.existsSync(file)) return null;
  try { fs.mkdirSync(dir, { recursive: true }); } catch (_) {}
  const raw = fs.readFileSync(file);
  if (raw.length < MAGIC.length + 12 + 16 || !raw.subarray(0, 3).equals(MAGIC)) return null;
  const iv = raw.subarray(3, 15);
  const tag = raw.subarray(15, 31);
  const body = raw.subarray(31);
  const key = readKey(dir);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(body), decipher.final()]);
  return JSON.parse(plain.toString('utf8'));
}

function save(dir, state) {
  let key;
  try { key = readKey(dir); } catch (e) { throw new Error('Impossible d\'écrire dans le dossier de données. Vérifiez que le dossier n\'est pas en lecture seule.'); }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plain = Buffer.from(JSON.stringify(state == null ? {} : state), 'utf8');
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  const out = Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]);
  const file = dataFile(dir);
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, out);
  fs.renameSync(tmp, file);
  return true;
}

module.exports = { load, save, dataFile, keyFile };
