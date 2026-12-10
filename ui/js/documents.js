/* PingMed — Documents : lecture d'une photo de résultats, d'un compte rendu ou d'une imagerie. */
(function () {
  const A = window.APP;
  const VIEWS = A.VIEWS;
  const t = (k, v) => window.I18N.t(k, v);
  const esc = (s) => A.esc(s);
  const $ = (sel) => A.$(sel);

  const MODES = {
    bio: {
      label: 'docs.mode.bio', desc: 'docs.mode.bio.desc',
      prompt: [
        'Voici une photo de résultats de biologie.',
        '1) Extrais dans un tableau : paramètre | valeur | unité | norme si visible | interprétation (bas / normal / haut).',
        '2) Mets en tête les valeurs hors normes, avec l\'écart.',
        '3) Regroupe les anomalies qui vont ensemble et propose les hypothèses à discuter, sans diagnostic définitif.',
        '4) Termine par « À vérifier » : ce qui manque, ce qui doit être recontrôlé, ce qui est urgent.',
        'Si une valeur est illisible, écris « illisible ». N\'invente aucune valeur et n\'ajoute aucun chiffre absent du document.',
      ].join('\n'),
    },
    cr: {
      label: 'docs.mode.cr', desc: 'docs.mode.cr.desc',
      prompt: [
        'Voici le compte rendu d\'un autre médecin.',
        '1) Résume-le en cinq lignes maximum.',
        '2) Conclusions et diagnostics retenus par l\'auteur.',
        '3) Traitements et examens demandés.',
        '4) Points à vérifier ou informations manquantes.',
        '5) Ce que je dois faire ensuite.',
        'Ne réécris pas le compte rendu, ne complète pas ce qu\'il ne dit pas.',
      ].join('\n'),
    },
    imaging: {
      label: 'docs.mode.imaging', desc: 'docs.mode.imaging.desc',
      prompt: [
        'Voici une image d\'imagerie (radiographie, scanner, IRM ou échographie).',
        'Règle absolue : tu ne poses pas de diagnostic sur une image. Tu décris ce qui est visible et tu signales ce qui mérite l\'attention d\'un radiologue.',
        '1) Type d\'examen supposé et qualité de l\'image (ce qui est réellement lisible).',
        '2) Description factuelle des structures visibles, sans conclure.',
        '3) Points d\'attention : asymétries, opacités, élargissements, artefacts probables.',
        '4) Ce qui ne peut pas être évalué sur cette image.',
        '5) Recommandation : relecture par un radiologue, examens à discuter.',
        'Termine par : « Pré-lecture d\'aide. Ne remplace pas le compte rendu radiologique. »',
      ].join('\n'),
    },
  };

  function shrink(file) {
    return new Promise((resolve) => {
      if (!/^image\//.test(file.mime)) return resolve(file);
      const img = new Image();
      img.onload = () => {
        try {
          const max = 1600;
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          const big = c.toDataURL('image/jpeg', 0.86);
          const small = c.toDataURL('image/jpeg', 0.5);
          resolve({ name: file.name, mime: 'image/jpeg', data: big.split(',')[1], thumb: small });
        } catch (_) { resolve(file); }
      };
      img.onerror = () => resolve(file);
      img.src = 'data:' + file.mime + ';base64,' + file.data;
    });
  }

  async function pick() {
    const caps = A.caps || { vision: false };
    const r = await window.pingmed.invoke('file:pick-docs', { pdf: !!(caps && caps.pdf) });
    if (!r.ok) { A.toast(r.message, 'err'); return []; }
    if (r.canceled) return [];
    const out = [];
    for (const f of r.files) out.push(await shrink(f));
    return out;
  }

  A.pickImages = async () => {
    const caps = A.caps || {};
    const files = await pick();
    if (!files.length) return;
    const pdfs = files.filter((f) => f.mime === 'application/pdf');
    const imgs = files.filter((f) => /^image\//.test(f.mime));
    const texts = pdfs.filter((f) => f.hasText);
    const scans = pdfs.filter((f) => !f.hasText);
    if (texts.length) {
      const input = $('#composeInput');
      const block = texts.map((f) => '--- ' + f.name + ' ---\n' + String(f.text || '').slice(0, 12000)).join('\n\n');
      if (input) input.value = (input.value ? input.value + '\n\n' : '') + block;
    }
    if (scans.length) A.toast(t('docs.pdf.scan', { name: scans[0].name }), 'err');
    if (imgs.length && !caps.vision) A.toast(t('docs.vision.off'), 'err');
    else if (imgs.length) A.pendingImages = (A.pendingImages || []).concat(imgs).slice(0, 3);
    A.render();
  };

  /* ---------------- vue ---------------- */
  VIEWS.docs = function () {
    const caps = A.caps || { vision: false, note: '' };
    const mode = A.docMode || 'bio';
    const files = A.docFiles || [];
    const docs = (A.state.documents || []);
    const patients = A.state.patients || [];

    const modeCards = Object.keys(MODES).map((k) =>
      '<button class="mode-card ' + (mode === k ? 'on' : '') + '" data-act="doc-mode" data-mode="' + k + '">' +
        '<b>' + esc(t(MODES[k].label)) + '</b><span>' + esc(t(MODES[k].desc)) + '</span></button>').join('');

    const chips = files.map((f, i) => {
      const isPdf = f.mime === 'application/pdf';
      const state = isPdf ? (f.hasText ? t('docs.pdf.text', { pages: f.pages || 1 }) : t('docs.pdf.scan.short')) : '';
      return '<span class="attach-chip">' + (f.thumb ? '<img src="' + esc(f.thumb) + '" alt="">' : '') +
        '<span>' + esc(f.name) + (state ? ' · ' + esc(state) : '') + '</span>' +
        '<button class="x" data-act="doc-remove" data-i="' + i + '">✕</button></span>';
    }).join('');

    const hist = docs.length ? docs.map((d) =>
      '<div class="setting-row"><div class="lbl"><b>' + esc(t('docs.mode.' + d.mode)) + ' · ' + esc(d.fileName || '') + '</b>' +
        '<span>' + new Date(d.ts).toLocaleString() + (d.patientName ? ' · ' + esc(d.patientName) : '') + '</span></div>' +
      '<div class="ctl"><button class="btn btn-sm" data-act="doc-open" data-conv="' + esc(d.convId) + '">' + esc(t('docs.open')) + '</button></div></div>').join('')
      : '<div class="small muted">' + esc(t('docs.empty')) + '</div>';

    return '<div class="stack">' +
      '<div class="card"><div class="card-body" style="display:flex;gap:12px;align-items:flex-start">' +
        '<span class="badge ' + (caps.vision ? 'ok' : 'warn') + '">' + esc(caps.vision ? t('docs.vision.on') : t('docs.vision.off.badge')) + '</span>' +
        '<div class="small" style="line-height:1.6">' + esc(caps.note || '') +
          (caps.vision ? '' : ' <button class="btn btn-sm" data-act="go-settings" data-tab="engine" style="margin-inline-start:6px">' + esc(t('nav.settings')) + '</button>') +
        '</div></div></div>' +

      '<div class="card"><div class="card-head"><h2>' + esc(t('docs.title')) + '</h2></div><div class="card-body stack">' +
        '<div class="mode-grid">' + modeCards + '</div>' +
        '<div class="doc-drop">' +
          '<div class="stack" style="align-items:center;gap:10px">' +
            '<button class="btn btn-primary" data-act="doc-pick">' + esc(t('docs.pick')) + '</button>' +
            '<div class="small muted">' + esc(t('docs.pick.hint')) + '</div>' +
          '</div>' +
        '</div>' +
        (chips ? '<div class="compose-attach">' + chips + '</div>' : '') +
        '<div class="grid grid-2">' +
          '<div class="field"><label>' + esc(t('docs.patient')) + '</label><select class="select" id="docPatient">' +
            '<option value="">' + esc(t('side.none')) + '</option>' +
            patients.map((p) => '<option value="' + p.id + '">' + esc(p.name) + '</option>').join('') +
          '</select></div>' +
          '<div class="field"><label>' + esc(t('docs.note')) + ' <span class="muted tiny">(' + esc(t('common.optional')) + ')</span></label>' +
            '<input class="input" id="docNote" placeholder="' + esc(t('docs.note.hint')) + '"></div>' +
        '</div>' +
        '<div class="row"><button class="btn btn-primary" data-act="doc-run"' + ((!files.length) ? ' disabled' : '') + '>' + esc(t('docs.analyse')) + '</button>' +
          '<span class="small muted">' + esc(t('docs.reminder')) + '</span></div>' +
      '</div></div>' +

      '<div class="card"><div class="card-head"><h2>' + esc(t('docs.history')) + '</h2></div><div class="card-body">' + hist + '</div></div>' +
    '</div>';
  };

  A.actions['doc-mode'] = (el) => { A.docMode = el.dataset.mode; A.render(); };
  A.actions['doc-pick'] = async () => {
    const files = await pick();
    if (!files.length) return;
    A.docFiles = files.slice(0, 3);
    A.render();
  };
  A.actions['doc-remove'] = (el) => {
    A.docFiles = (A.docFiles || []).filter((_, i) => String(i) !== el.dataset.i);
    A.render();
  };
  A.actions['doc-open'] = (el) => {
    A.state.ui.activeConv = el.dataset.conv;
    A.save();
    A.go('assistant');
  };
  A.actions['doc-run'] = async () => {
    const files = A.docFiles || [];
    if (!files.length) { A.toast(t('docs.needfile'), 'err'); return; }
    const mode = A.docMode || 'bio';
    const note = (($('#docNote') || {}).value || '').trim();
    const patientId = (($('#docPatient') || {}).value || '') || null;
    const patient = patientId ? A.patientById(patientId) : null;

    // PDF scanné : aucune couche de texte. On le dit, on n'invente rien.
    const scans = files.filter((f) => f.mime === 'application/pdf' && !f.hasText);
    if (scans.length) { A.toast(t('docs.pdf.scan', { name: scans[0].name }), 'err'); return; }
    // PDF numérique : le texte a déjà été extrait sur le poste par l'application.
    const docs = files.filter((f) => f.mime === 'application/pdf' && f.hasText);
    const docText = docs.map((f) => '--- Document « ' + f.name + ' » (texte extrait sur cet ordinateur) ---\n' + String(f.text || '').slice(0, 12000)).join('\n\n');
    const images = files.filter((f) => /^image\//.test(f.mime));
    if (!docText && !images.length) { A.toast(t('docs.needfile'), 'err'); return; }
    const prompt = MODES[mode].prompt + (docText ? '\n\n' + docText : '') + (note ? '\n\nContexte donné par le médecin : ' + note : '');

    A.state.ui.activeConv = null;
    const conv = { id: A.uid(), title: t('docs.mode.' + mode) + ' · ' + (files[0].name || ''), patientId: patientId, messages: [], createdAt: Date.now(), updatedAt: Date.now() };
    A.state.conversations.unshift(conv);
    A.state.ui.activeConv = conv.id;
    A.state.documents = A.state.documents || [];
    A.state.documents.unshift({ id: A.uid(), mode: mode, fileName: files.map((f) => f.name).join(', '), patientId: patientId, patientName: patient ? patient.name : '', convId: conv.id, ts: Date.now() });
    A.docFiles = [];
    A.save();
    A.go('assistant');
    // PDF numériques : on prend le meilleur modèle texte installé (plus précis que la vision sur du texte).
    const textModel = (docs.length && A.localStatus && A.localStatus.textModel) ? A.localStatus.textModel : null;
    A.send(prompt, images, textModel ? { model: textModel } : null);
  };
})();
