/* PingMed — vues Patients, Scores et calculs, Références, À propos. */
(function () {
  const A = window.APP;
  const VIEWS = A.VIEWS;
  const t = (k, v) => window.I18N.t(k, v);
  const esc = (s) => A.esc(s);
  const $ = (sel) => A.$(sel);
  const $$ = (sel) => A.$$(sel);
  const lang = () => (A.settings().lang || 'fr');
  const L = (obj) => (obj && (obj[lang()] || obj.fr || obj.en)) || '';

  /* ============================ PATIENTS ============================ */
  VIEWS.patients = function () {
    const q = (A.patientsQ || '').toLowerCase();
    const list = (A.state.patients || []).filter((p) => !q || (p.name || '').toLowerCase().includes(q) || (p.chronic || '').toLowerCase().includes(q));
    const rows = list.map((p) => {
      const age = A.ageOf(p.birth);
      return '<tr>' +
        '<td class="name">' + esc(p.name || '—') + '</td>' +
        '<td>' + (age != null ? age + ' ans' : '—') + ' · ' + esc(p.sex === 'f' ? t('form.sex.f') : p.sex === 'm' ? t('form.sex.m') : '—') + '</td>' +
        '<td>' + (p.allergies ? '<span class="tag warn">' + esc(p.allergies) + '</span>' : '<span class="muted">—</span>') + '</td>' +
        '<td class="small muted">' + esc((p.chronic || '—').slice(0, 70)) + '</td>' +
        '<td class="small muted">' + (p.updatedAt ? new Date(p.updatedAt).toLocaleDateString() : '—') + '</td>' +
        '<td style="text-align:end;white-space:nowrap">' +
          '<button class="btn btn-ghost btn-sm" data-act="patient-use" data-id="' + p.id + '">' + esc(t('nav.assistant')) + '</button>' +
          '<button class="btn btn-ghost btn-sm" data-act="patient-edit" data-id="' + p.id + '">' + esc(t('patients.edit')) + '</button>' +
          '<button class="btn btn-ghost btn-sm" data-act="patient-del" data-id="' + p.id + '" style="color:var(--danger)">' + esc(t('patients.delete')) + '</button>' +
        '</td></tr>';
    }).join('');

    return '<div class="stack">' +
      '<div class="row">' +
        '<input class="input" id="patientSearch" data-act="search-patients" placeholder="' + esc(t('patients.search')) + '" value="' + esc(A.patientsQ || '') + '" style="max-width:340px">' +
        '<div class="spacer"></div>' +
        '<button class="btn btn-primary" data-act="patient-new">+ ' + esc(t('patients.add')) + '</button>' +
      '</div>' +
      '<div class="card">' +
        (list.length ? '<table class="table"><thead><tr>' +
          ['patients.col.name', 'patients.col.age', 'patients.col.allergies', 'patients.col.chronic', 'patients.col.updated', ''].map((k) => '<th>' + esc(k ? t(k) : '') + '</th>').join('') +
          '</tr></thead><tbody>' + rows + '</tbody></table>'
          : '<div class="empty">' + esc(t('patients.empty')) + '</div>') +
      '</div>' +
    '</div>';
  };

  function patientForm(p) {
    p = p || {};
    const body = '<div class="grid grid-2">' +
      '<div class="field" style="grid-column:1/-1"><label>' + esc(t('form.name')) + '</label><input class="input" id="pf-name" value="' + esc(p.name || '') + '"></div>' +
      '<div class="field"><label>' + esc(t('form.sex')) + '</label><select class="select" id="pf-sex">' +
        '<option value="m"' + (p.sex === 'm' ? ' selected' : '') + '>' + esc(t('form.sex.m')) + '</option>' +
        '<option value="f"' + (p.sex === 'f' ? ' selected' : '') + '>' + esc(t('form.sex.f')) + '</option></select></div>' +
      '<div class="field"><label>' + esc(t('form.birth')) + '</label><input class="input" type="date" id="pf-birth" value="' + esc(p.birth || '') + '"></div>' +
      '<div class="field"><label>' + esc(t('form.phone')) + '</label><input class="input" id="pf-phone" value="' + esc(p.phone || '') + '"></div>' +
      '<div class="field"><label>' + esc(t('form.allergies')) + '</label><input class="input" id="pf-allergies" value="' + esc(p.allergies || '') + '"></div>' +
      '<div class="field" style="grid-column:1/-1"><label>' + esc(t('form.chronic')) + '</label><textarea class="input" id="pf-chronic">' + esc(p.chronic || '') + '</textarea></div>' +
      '<div class="field" style="grid-column:1/-1"><label>' + esc(t('form.treatment')) + '</label><textarea class="input" id="pf-treatment">' + esc(p.treatment || '') + '</textarea></div>' +
      '<div class="field" style="grid-column:1/-1"><label>' + esc(t('form.notes')) + '</label><textarea class="input" id="pf-notes">' + esc(p.notes || '') + '</textarea></div>' +
      '</div>';
    const foot = '<button class="btn" data-act="modal-close">' + esc(t('form.cancel')) + '</button>' +
      '<button class="btn btn-primary" data-act="patient-save" data-id="' + (p.id || '') + '">' + esc(t('form.save')) + '</button>';
    A.modal(t(p.id ? 'patients.edit' : 'patients.add'), body, foot);
  }

  A.actions['patient-new'] = () => patientForm(null);
  A.actions['patient-edit'] = (el) => patientForm(A.patientById(el.dataset.id));
  A.actions['patient-save'] = (el) => {
    const id = el.dataset.id;
    const data = {
      name: ($('#pf-name').value || '').trim(),
      sex: $('#pf-sex').value,
      birth: $('#pf-birth').value,
      phone: ($('#pf-phone').value || '').trim(),
      allergies: ($('#pf-allergies').value || '').trim(),
      chronic: ($('#pf-chronic').value || '').trim(),
      treatment: ($('#pf-treatment').value || '').trim(),
      notes: ($('#pf-notes').value || '').trim(),
      updatedAt: Date.now(),
    };
    if (!data.name) { A.toast(t('form.name'), 'err'); return; }
    if (id) {
      const p = A.patientById(id);
      Object.assign(p, data);
    } else {
      A.state.patients.unshift(Object.assign({ id: A.uid(), createdAt: Date.now() }, data));
    }
    A.save(); A.closeModal(); A.render();
  };
  A.actions['patient-del'] = (el) => {
    const p = A.patientById(el.dataset.id);
    if (!p) return;
    if (!confirm(t('form.delete.confirm'))) return;
    A.state.patients = A.state.patients.filter((x) => x.id !== p.id);
    A.state.conversations.forEach((c) => { if (c.patientId === p.id) c.patientId = null; });
    A.save(); A.render();
  };
  A.actions['patient-use'] = (el) => {
    const conv = A.state.conversations.find((c) => c.id === A.state.ui.activeConv);
    if (conv) conv.patientId = el.dataset.id;
    A.save(); A.go('assistant');
  };

  /* ============================ SCORES & CALCULS ============================ */
  const CATS = ['all', 'general', 'cardio', 'pneumo', 'nephro', 'neuro', 'metab', 'infect', 'urg', 'custom'];

  function allTools() {
    const base = (window.PINGTOOLS && window.PINGTOOLS.tools) || [];
    const mods = (A.modules || []).filter((m) => !(A.settings().modulesDisabled || []).includes(m.id));
    const extra = [];
    mods.forEach((m) => (m.tools || []).forEach((tool) => {
      extra.push({
        id: 'mod:' + m.id + ':' + tool.id,
        cat: 'custom',
        name: tool.name || { fr: tool.id },
        desc: tool.desc || { fr: m.name },
        fields: tool.fields || [],
        formula: tool.formula,
        unit: tool.unit || '',
        module: m.name,
        levels: tool.levels || null,
      });
    }));
    return base.concat(extra);
  }

  function evalFormula(expr, vars) {
    const keys = Object.keys(vars);
    const body = 'return (' + expr + ');';
    // eslint-disable-next-line no-new-func
    const fn = new Function(...keys, body);
    return fn.apply(null, keys.map((k) => vars[k]));
  }

  function computeModule(tool, values) {
    const v = {};
    (tool.fields || []).forEach((f) => { v[f.key] = parseFloat(values[f.key]) || 0; });
    let out;
    try { out = evalFormula(tool.formula, v); } catch (e) { return { value: '—', unit: '', level: 'warn', note: 'Formule invalide.' }; }
    if (typeof out !== 'number' || !isFinite(out)) return { value: '—', unit: '', level: 'warn', note: '—' };
    const val = Math.round(out * 100) / 100;
    let level = 'ok';
    let note = '';
    const lv = tool.levels;
    if (lv) {
      if (lv.danger && ((lv.danger.min != null && val >= lv.danger.min) || (lv.danger.max != null && val <= lv.danger.max))) { level = 'danger'; note = lv.danger.note || ''; }
      else if (lv.warn && ((lv.warn.min != null && val >= lv.warn.min) || (lv.warn.max != null && val <= lv.warn.max))) { level = 'warn'; note = lv.warn.note || ''; }
      else note = (lv.ok && lv.ok.note) || '';
    }
    return { value: String(val), unit: tool.unit || '', level, note };
  }

  function toolModal(tool) {
    const fields = (tool.fields || []).map((f) => {
      const label = L(f.label);
      if (f.type === 'select') {
        return '<div class="field"><label>' + esc(label) + '</label><select class="select" data-tf="' + f.key + '">' +
          (f.options || []).map((o) => '<option value="' + esc(o.v) + '">' + esc(L(o.l)) + '</option>').join('') +
          '</select></div>';
      }
      return '<div class="field"><label>' + esc(label) + (f.unit ? ' <span class="muted tiny">(' + esc(f.unit) + ')</span>' : '') + '</label>' +
        '<input class="input" type="number" step="' + (f.step || 'any') + '" data-tf="' + f.key + '" placeholder="' + esc(f.placeholder || '') + '"></div>';
    }).join('');

    const body = '<div class="small muted" style="line-height:1.6">' + esc(L(tool.desc)) + '</div>' +
      '<div class="grid grid-2">' + fields + '</div>' +
      '<div id="toolResult"><div class="result-box"><span class="val muted">—</span></div></div>' +
      '<div class="tiny muted">' + esc(t('lib.warn')) + '</div>';

    A.modal(L(tool.name), body, '<button class="btn" data-act="modal-close">' + esc(t('common.close')) + '</button>');

    const run = () => {
      const values = {};
      document.querySelectorAll('[data-tf]').forEach((el) => { values[el.dataset.tf] = el.value; });
      let res;
      if (tool.formula) res = computeModule(tool, values);
      else {
        try { res = tool.compute(values) || {}; } catch (e) { res = { value: '—' }; }
      }
      const host = $('#toolResult');
      if (!host) return;
      const note = res.note ? (typeof res.note === 'string' ? res.note : L(res.note)) : '';
      host.innerHTML = '<div class="result-box ' + (res.level || '') + '">' +
        '<span class="val">' + esc(res.value != null ? res.value : '—') + '</span>' +
        '<span class="unit">' + esc(res.unit || '') + '</span></div>' +
        (note ? '<div class="result-note" style="margin-top:10px">' + esc(note) + '</div>' : '');
    };
    document.querySelectorAll('[data-tf]').forEach((el) => {
      el.addEventListener('input', run);
      el.addEventListener('change', run);
    });
    run();
  }

  VIEWS.tools = function () {
    const tools = allTools();
    const cat = A.toolsCat || 'all';
    const q = (A.toolsQ || '').toLowerCase();
    const list = tools.filter((tool) => (cat === 'all' || tool.cat === cat) &&
      (!q || L(tool.name).toLowerCase().includes(q) || L(tool.desc).toLowerCase().includes(q)));
    const chips = CATS.filter((c) => c === 'all' || c === 'custom' || tools.some((x) => x.cat === c)).map((c) =>
      '<button class="chip" data-act="tool-cat" data-cat="' + c + '" style="' + (c === cat ? 'border-color:var(--teal);color:var(--teal);font-weight:600' : '') + '">' + esc(t('tools.cat.' + c)) + '</button>').join('');

    return '<div class="stack">' +
      '<div class="row row-wrap">' +
        '<input class="input" id="toolSearch" data-act="search-tools" placeholder="' + esc(t('tools.search')) + '" value="' + esc(A.toolsQ || '') + '" style="max-width:320px">' +
        '<div class="spacer"></div><div class="row row-wrap">' + chips + '</div>' +
      '</div>' +
      (list.length ? '<div class="tool-grid">' + list.map((tool) =>
        '<button class="tool-card" data-act="tool-open" data-id="' + esc(tool.id) + '">' +
          '<span class="cat">' + esc(tool.module || t('tools.cat.' + tool.cat)) + '</span>' +
          '<b>' + esc(L(tool.name)) + '</b>' +
          '<span>' + esc(L(tool.desc)) + '</span>' +
        '</button>').join('') + '</div>' : '<div class="card"><div class="empty">' + esc(t('tools.search')) + '</div></div>') +
    '</div>';
  };

  A.actions['tool-cat'] = (el) => { A.toolsCat = el.dataset.cat; A.render(); };
  A.actions['tool-open'] = (el) => {
    const tool = allTools().find((x) => x.id === el.dataset.id);
    if (tool) toolModal(tool);
  };

  /* ============================ RÉFÉRENCES ============================ */
  VIEWS.library = function () {
    const lib = (window.PINGLIB && window.PINGLIB.entries) || [];
    const open = A.libOpen || {};
    const accs = lib.map((e, i) => {
      const key = e.id || String(i);
      const isOpen = !!open[key];
      return '<div class="acc"><button data-act="acc-toggle" data-key="' + key + '"><span>' + esc(L(e.title)) + '</span><span class="muted">' + (isOpen ? '−' : '+') + '</span></button>' +
        (isOpen ? '<div class="acc-body">' + e.body + '</div>' : '') + '</div>';
    }).join('');

    const protocols = (A.state.protocols || []).map((p) =>
      '<div class="acc"><button data-act="acc-toggle" data-key="p:' + p.id + '"><span>' + esc(p.title) + '</span><span class="muted">' + ((open['p:' + p.id]) ? '−' : '+') + '</span></button>' +
      (open['p:' + p.id] ? '<div class="acc-body"><div style="white-space:pre-wrap">' + esc(p.body) + '</div>' +
        '<div class="row" style="margin-top:10px"><button class="btn btn-sm btn-danger" data-act="note-del" data-id="' + p.id + '">' + esc(t('common.delete')) + '</button></div></div>' : '') + '</div>').join('');

    return '<div class="stack">' +
      '<div class="card"><div class="card-body" style="display:flex;gap:10px;align-items:flex-start">' +
        '<span class="badge warn">!</span><div class="small" style="line-height:1.6">' + esc(t('lib.warn')) + '</div></div></div>' +
      '<div class="card"><div class="card-head"><h2>' + esc(t('nav.library')) + '</h2></div><div class="card-body">' + accs + '</div></div>' +
      '<div class="card"><div class="card-head"><h2>' + esc(t('lib.notes')) + '</h2>' +
        '<button class="btn btn-sm" data-act="note-add">+ ' + esc(t('lib.notes.add')) + '</button></div>' +
        '<div class="card-body">' + (protocols || '<div class="small muted">' + esc(t('lib.notes.empty')) + '</div>') + '</div></div>' +
    '</div>';
  };

  A.actions['acc-toggle'] = (el) => {
    A.libOpen = A.libOpen || {};
    const k = el.dataset.key;
    A.libOpen[k] = !A.libOpen[k];
    A.render();
  };
  A.actions['note-add'] = () => {
    const body = '<div class="field"><label>' + esc(t('lib.notes.title')) + '</label><input class="input" id="note-title"></div>' +
      '<div class="field"><label>' + esc(t('lib.notes.body')) + '</label><textarea class="input" id="note-body" style="min-height:160px"></textarea></div>';
    A.modal(t('lib.notes.add'), body, '<button class="btn" data-act="modal-close">' + esc(t('common.cancel')) + '</button>' +
      '<button class="btn btn-primary" data-act="note-save">' + esc(t('common.save')) + '</button>');
  };
  A.actions['note-save'] = () => {
    const title = ($('#note-title').value || '').trim();
    const body = ($('#note-body').value || '').trim();
    if (!title) return;
    A.state.protocols.unshift({ id: A.uid(), title: title, body: body, ts: Date.now() });
    A.save(); A.closeModal(); A.render();
  };
  A.actions['note-del'] = (el) => {
    A.state.protocols = A.state.protocols.filter((p) => p.id !== el.dataset.id);
    A.save(); A.render();
  };

  /* ============================ À PROPOS ============================ */
  VIEWS.about = function () {
    const info = A.info || {};
    const lic = A.lic || {};
    return '<div class="grid grid-2" style="align-items:start">' +
      '<div class="card"><div class="card-body stack">' +
        '<div class="row" style="gap:14px">' +
          '<div class="brand-mark" aria-hidden="true"><svg viewBox="0 0 100 100" width="52" height="52">' +
            '<rect width="100" height="100" rx="22" fill="#0F7C69"/>' +
            '<g fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round">' +
              '<path d="M19 54 V20 H29 A10 10 0 0 1 29 40 H19"/>' +
              '<path d="M55 54 V20 L68 46 L81 20 V54"/>' +
            '</g>' +
            '<path d="M22 73 H36 L42 65 L48 81 L54 71 H78" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>' +
          '</svg></div>' +
          '<div><b class="wordmark">PingMed</b><div class="small muted">' + esc(t('brand.tagline')) + '</div></div>' +
        '</div>' +
        '<div class="small"><b>' + esc(t('about.version')) + ' :</b> ' + esc(info.version || '1.0.0') + '</div>' +
        '<div class="small"><b>' + esc(t('set.license.status')) + ' :</b> ' + esc(lic.activated ? t('lic.pro') : (lic.expired ? t('lic.expired') : t('lic.trial', { d: lic.daysLeft }))) + '</div>' +
        '<div class="small"><b>' + esc(t('about.contact')) + ' :</b> Jamal — 06 63 31 94 46 · capnoor</div>' +
        '<div class="small muted" style="line-height:1.6">' + esc(t('about.legal')) + '</div>' +
        '<div class="small muted" style="line-height:1.6">' + esc(t('about.data')) + '</div>' +
      '</div></div>' +
      '<div class="stack">' +
        '<div class="card"><div class="card-head"><h3>' + esc(t('about.shortcuts')) + '</h3></div>' +
          '<div class="card-body small muted">' + esc(t('about.shortcuts.body')) + '</div></div>' +
        '<div class="card"><div class="card-head"><h3>' + esc(t('set.data.path')) + '</h3></div>' +
          '<div class="card-body stack"><div class="mono small" style="word-break:break-all">' + esc(info.dataDir || '—') + '</div>' +
          '<div class="row"><button class="btn btn-sm" data-act="data-open">' + esc(t('set.data.open')) + '</button></div></div></div>' +
      '</div>' +
    '</div>';
  };
})();
