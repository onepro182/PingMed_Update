'use strict';
/*
 * Extraction du texte d'un PDF, sur le poste, sans réseau.
 * pdf.js (Mozilla, Apache-2.0) est fourni avec l'application (vendor/pdfjs).
 * - PDF numérique : le texte est extrait et donné au modèle local.
 * - PDF scanné (photo dans un PDF) : aucune couche de texte -> on le dit, sans inventer.
 */
const path = require('path');

let pdfjs = null;
function lib() {
  if (pdfjs) return pdfjs;
  // chemin relatif : resources/app/vendor/pdfjs/pdf.js
  pdfjs = require(path.join(__dirname, '..', 'vendor', 'pdfjs', 'pdf.js'));
  return pdfjs;
}

// Seuil : en dessous, on considère qu'il n'y a pas de texte exploitable.
const MIN_CHARS = 40;

async function extract(buffer, opts) {
  const o = opts || {};
  const data = new Uint8Array(buffer);
  const doc = await lib().getDocument({
    data,
    disableWorker: true,
    useWorkerFetch: false,
    isEvalSupported: false,
    verbosity: 0,
  }).promise;
  const pages = [];
  const max = Math.min(doc.numPages, o.maxPages || 40);
  for (let i = 1; i <= max; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    let last = null;
    let line = '';
    const lines = [];
    for (const it of tc.items) {
      const y = it.transform ? Math.round(it.transform[5]) : 0;
      if (last !== null && Math.abs(y - last) > 2 && line.trim()) { lines.push(line.trim()); line = ''; }
      line += it.str + (it.hasEOL ? ' ' : '');
      if (it.hasEOL) { lines.push(line.trim()); line = ''; }
      last = y;
    }
    if (line.trim()) lines.push(line.trim());
    pages.push({ page: i, text: lines.join('\n') });
  }
  const text = pages.map((p) => p.text).join('\n\n').replace(/[ \t]{2,}/g, ' ').trim();
  const chars = text.replace(/\s/g, '').length;
  return {
    pages: doc.numPages,
    pagesRead: pages.length,
    text,
    chars,
    hasText: chars >= (o.minChars || MIN_CHARS),
  };
}

module.exports = { extract, MIN_CHARS };
