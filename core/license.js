'use strict';
/*
 * Licence hors ligne : code machine + code d'activation signé (HMAC).
 * Aucun serveur, aucun appel réseau. L'éditeur génère le code depuis le code machine du client.
 */
const crypto = require('crypto');
const os = require('os');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SECRET = 'pingmed::onepro182::v1::6f3a91c7b25e4d80';
const TRIAL_DAYS = 14;

function base32(buf, len) {
  let out = '';
  for (let i = 0; i < len; i++) out += ALPHABET[buf[i % buf.length] % ALPHABET.length];
  return out;
}

function group(s, size) {
  const parts = [];
  for (let i = 0; i < s.length; i += size) parts.push(s.slice(i, i + size));
  return parts.join('-');
}

function normalize(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function machineId() {
  const cpu = (os.cpus()[0] || {}).model || '';
  const seed = [os.hostname(), os.platform(), os.arch(), cpu, Math.round(os.totalmem() / 1e9)].join('|');
  const h = crypto.createHash('sha256').update(seed).digest();
  return group(base32(h, 12), 4);
}

function expectedCode(id) {
  const h = crypto.createHmac('sha256', SECRET).update('act|' + normalize(id)).digest();
  return group(base32(h, 16), 4);
}

function verify(code, id) {
  return normalize(code).length === 16 && normalize(code) === normalize(expectedCode(id));
}

function daysBetween(a, b) {
  return Math.floor((b - a) / 86400000);
}

/** État de licence à partir de l'état applicatif enregistré. */
function info(state) {
  const id = machineId();
  const lic = (state && state.license) || {};
  const first = lic.firstRun ? new Date(lic.firstRun).getTime() : Date.now();
  const activated = verify(lic.code, id);
  const elapsed = daysBetween(first, Date.now());
  const daysLeft = Math.max(0, TRIAL_DAYS - elapsed);
  return {
    machineId: id,
    activated,
    edition: activated ? 'PRO' : 'ESSAI',
    trialDays: TRIAL_DAYS,
    daysLeft,
    expired: !activated && daysLeft <= 0,
    firstRun: new Date(first).toISOString(),
    code: lic.code || '',
  };
}

function activate({ code, state }) {
  const id = machineId();
  if (!verify(code, id)) throw new Error('Code d\'activation invalide pour ce poste.');
  return { machineId: id, activated: true, edition: 'PRO', code: normalize(code) };
}

function generate({ machineCode, password, editorPassword }) {
  const expected = String(editorPassword || 'onepro');
  if (String(password || '') !== expected) throw new Error('Mot de passe éditeur incorrect.');
  const id = String(machineCode || '').trim();
  if (normalize(id).length !== 12) throw new Error('Code machine invalide (12 caractères attendus).');
  return expectedCode(id);
}

module.exports = { machineId, info, activate, generate, verify, TRIAL_DAYS };
