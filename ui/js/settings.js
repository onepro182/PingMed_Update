/* PingMed — vue Paramètres : général, moteur IA, assistant, modules, mises à jour, licence, données. */
(function () {
  const A = window.APP;
  const t = (k, v) => window.I18N.t(k, v);
  const esc = (s) => A.esc(s);
  const $ = (sel) => A.$(sel);
  const $$ = (sel) => A.$$(sel);
  const TABS = ['general', 'assistant', 'modules', 'updates', 'license', 'data', 'admin'];
  let ADMIN_OPEN = false;   // déverrouillé pour la session seulement
  let ADMIN_STATUS = { custom: false, factoryDefault: true };

  /* ---------------- moteur local : dossier modèle, téléchargement ---------------- */
  let LOCAL = null;        // dernier statut connu du moteur local
  let LOCAL_BUSY = false;  // téléchargement en cours
  let LOCAL_PROG = null;   // dernière progression reçue

  const fmtSize = (bytes) => {
    const n = Number(bytes || 0);
    if (!n) return '—';
    if (n >= 1e9) return (n / 1e9).toFixed(1).replace('.', ',') + ' Go';
    return Math.round(n / 1048576) + ' Mo';
  };
  const recEntry = (st) => {
    const list = (st && st.catalog) || [];
    return list.find((c) => c.recommended) || list[0] || null;
  };

  async function refreshLocal() {
    const e = A.settings().engine;
    const r = await window.pingmed.invoke('local:status', { ollamaUrl: e.ollamaUrl });
    if (r && r.status) {
      const changed = JSON.stringify(r.status) !== JSON.stringify(LOCAL);
      LOCAL = r.status;
      A.localStatus = LOCAL;
      if (changed && (A.settingsTab === 'engine' || A.view === 'assistant')) A.render();
    }
    return LOCAL;
  }

  function paintProgress() {
    const bar = document.getElementById('localProgBar');
    const txt = document.getElementById('localProgText');
    const p = LOCAL_PROG;
    if (!p) return;
    const pct = Math.max(0, Math.min(100, p.pct || 0));
    if (bar) bar.style.width = pct + '%';
    if (txt) {
      if (p.phase === 'verify') txt.textContent = t('set.local.verifying');
      else if (p.phase === 'done') txt.textContent = t('set.local.registering');
      else txt.textContent = t('set.local.progress', { pct: pct, done: fmtSize(p.received), total: fmtSize(p.total) });
    }
  }

  function progressHtml() {
    return '<div id="localProg" style="margin-top:8px' + (LOCAL_BUSY ? '' : ';display:none') + '">' +
      '<div style="height:8px;border-radius:6px;background:rgba(0,0,0,.10);overflow:hidden">' +
        '<div id="localProgBar" style="height:100%;width:' + ((LOCAL_PROG && LOCAL_PROG.pct) || 0) + '%;background:#0b6b5a;transition:width .2s"></div>' +
      '</div>' +
      '<div class="small muted" id="localProgText" style="margin-top:4px">' + esc(t('set.local.once')) + '</div>' +
    '</div>';
  }

  function hwLine(st) {
    const h = (st && st.hw) || {};
    const gpu = h.gpu && h.gpu.label ? h.gpu.label : '';
    const parts = [];
    if (h.ramGB) parts.push(t('set.local.hw.ram', { ram: String(h.ramGB).replace('.', ',') }));
    if (h.cores) parts.push(t('set.local.hw.cores', { n: h.cores }));
    parts.push(gpu ? t('set.local.hw.gpu', { gpu: gpu }) : t('set.local.hw.nogpu'));
    return parts.join(' · ');
  }

  function localBlock() {
    const st = LOCAL;
    const dir = (st && st.modelDir) || (A.info && A.info.modelDir) || '';
    const tiers = (st && st.catalog) || [];
    const rec = tiers.find((c) => c.recommended) || null;
    const recSize = rec ? fmtSize(rec.sizeBytes) : '—';
    const running = !!(st && st.ollama && st.ollama.running);
    const installed = !!(st && st.ollama && st.ollama.installed);
    const installedTiers = (st && st.installedTiers) || [];
    const badge = running ? '<span class="badge ok">' + esc(t('set.local.ollama.ok')) + '</span>'
      : installed ? '<span class="badge gold">' + esc(t('set.local.ollama.stopped')) + '</span>'
      : '<span class="badge danger">' + esc(t('set.local.ollama.missing')) + '</span>';

    let html = '<div style="border-top:1px solid rgba(0,0,0,.08);margin:16px 0 4px"></div>' +
      '<div class="small" style="font-weight:700;margin-bottom:6px">' + esc(t('set.local.title')) + '</div>' +
      '<div class="small muted" style="margin-bottom:8px">' + esc(t('set.local.hw.title')) + ' : ' + esc(hwLine(st)) + '</div>' +
      row(t('set.local.ollama'), '', badge + ' <button class="btn btn-sm btn-ghost" data-act="local-refresh">' + esc(t('set.local.recheck')) + '</button>') +
      row(t('set.local.folder'), t('set.local.drop'),
        '<div style="max-width:420px"><div class="mono small" style="word-break:break-all;overflow-wrap:anywhere;max-width:100%">' + esc(dir || '—') + '</div>' +
        '<div class="small muted">' + esc((st && st.files && st.files.length) ? t('set.local.folder.one', { n: st.files.length, size: fmtSize(st.totalBytes) }) : t('set.local.folder.empty')) + '</div></div>');

    if (st && st.tooSmall) {
      html += row(t('set.local.toosmall'), t('set.local.toosmall.hint'),
        '<span class="badge danger">' + esc(t('set.local.toosmall.badge', { ram: String((st.hw && st.hw.ramGB) || 0).replace('.', ',') })) + '</span>');
      html += row(t('set.local.copy'), '', '<button class="btn btn-sm" data-act="local-links">' + esc(t('set.local.copy')) + '</button>');
      return html;
    }

    // liste des trois paliers, du plus léger au plus capable
    const rows = tiers.map((c) => {
      const has = installedTiers.some((x) => x.id === c.id);
      const isRec = !!c.recommended;
      const canRun = Number((st.hw && st.hw.ramGB) || 0) >= c.minRamGB;
      const btn = has
        ? '<button class="btn btn-sm btn-primary" data-act="local-use" data-model="' + esc(c.modelName) + '">' + esc(t('set.local.use')) + '</button>'
        : '<button class="btn btn-sm' + (isRec ? ' btn-primary' : '') + '" data-act="local-download" data-model="' + esc(c.id) + '"' + (LOCAL_BUSY || !canRun ? ' disabled' : '') + '>' +
          esc(t('set.local.download', { size: fmtSize(c.sizeBytes) })) + '</button>';
      return '<div class="setting-row" style="align-items:flex-start"><div class="lbl"><b>' + esc(c.label) +
        (isRec ? ' <span class="badge ok">' + esc(t('set.local.forthis')) + '</span>' : '') +
        (has ? ' <span class="badge">' + esc(t('set.local.installed')) + '</span>' : '') + '</b>' +
        '<span>' + esc(c.why) + '</span>' +
        '<span class="tiny muted">' + esc(t('set.local.tier.meta', { size: fmtSize(c.sizeBytes), ram: c.minRamGB })) +
        (canRun ? '' : ' · ' + esc(t('set.local.tier.toomuch'))) + '</span></div>' +
        '<div class="ctl">' + btn + '</div></div>';
    }).join('');

    html += '<div class="small" style="font-weight:700;margin:10px 0 2px">' + esc(t('set.local.tiers')) + '</div>' +
      rows +
      '<div class="small muted" style="margin:6px 0 0">' + esc(t('set.local.once')) + '</div>' +
      progressHtml() +
      (LOCAL_BUSY ? '<div class="row" style="margin-top:6px"><button class="btn btn-sm" data-act="local-cancel">' + esc(t('set.local.cancel')) + '</button></div>' : '');
    if (!installed) {
      html += row('', '', '<div class="small" style="max-width:460px">' +
        '<div><b>1.</b> <a href="#" data-act="open-url" data-url="' + esc((st && st.installer && st.installer.win) || 'https://ollama.com/download/windows') + '">' + esc(t('set.local.step1')) + '</a></div>' +
        '<div><b>2.</b> ' + esc(t('set.local.step2', { size: recSize })) + '</div>' +
        '</div>');
    }
    html += row(t('set.local.copy'), '', '<button class="btn btn-sm" data-act="local-links">' + esc(t('set.local.copy')) + '</button>');
    return html;
  }

  const row = (label, hint, ctl) =>
    '<div class="setting-row"><div class="lbl"><b>' + esc(label) + '</b>' + (hint ? '<span>' + esc(hint) + '</span>' : '') + '</div><div class="ctl">' + ctl + '</div></div>';

  const sw = (bind, checked) => '<label class="switch"><input type="checkbox" data-bind="' + bind + '"' + (checked ? ' checked' : '') + '><span class="track"></span></label>';

  /* ---------------- général ---------------- */
  function paneGeneral() {
    const s = A.settings();
    return '<div class="card"><div class="card-head"><h2>' + esc(t('set.tab.general')) + '</h2></div><div class="card-body">' +
      row(t('set.general.lang'), '', '<select class="select" data-bind="settings.lang" style="max-width:200px">' +
        [['fr', 'Français'], ['ar', 'العربية'], ['en', 'English']].map(([v, l]) => '<option value="' + v + '"' + (s.lang === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>') +
      row(t('set.general.theme'), '', '<select class="select" data-bind="settings.theme" style="max-width:200px">' +
        [['light', t('set.general.theme.light')], ['dark', t('set.general.theme.dark')]].map(([v, l]) => '<option value="' + v + '"' + (s.theme === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>') +
      row(t('set.general.cabinet'), '', '<input class="input" data-bind="settings.cabinet" value="' + esc(s.cabinet) + '" style="max-width:260px">') +
      row(t('set.general.doctor'), '', '<input class="input" data-bind="settings.doctor" value="' + esc(s.doctor) + '" style="max-width:260px">') +
      row(t('set.general.specialty'), '', '<input class="input" data-bind="settings.specialty" value="' + esc(s.specialty) + '" style="max-width:260px">') +
      '</div></div>';
  }

  /* ---------------- administrateur : moteur, paliers, matériel ---------------- */
  function adminBody() {
    const e = A.settings().engine;
    const cloud = e.provider !== 'ollama';
    const providers = [['ollama', t('set.engine.local')], ['gemini', t('set.engine.gemini')], ['groq', t('set.engine.groq')], ['custom', t('set.engine.custom')]];
    let fields = '';
    if (e.provider === 'ollama') {
      fields = row(t('set.engine.url'), 'http://127.0.0.1:11434', '<input class="input" data-bind="settings.engine.ollamaUrl" value="' + esc(e.ollamaUrl) + '" style="max-width:300px">') +
        row(t('set.engine.model'), t('set.engine.model.hint'), '<input class="input" data-bind="settings.engine.model" value="' + esc(e.model) + '" style="max-width:300px" list="modelList">');
    } else if (e.provider === 'gemini') {
      fields = row(t('set.engine.key'), t('set.engine.key.hint'), '<input class="input" type="password" data-bind="settings.engine.geminiKey" value="' + esc(e.geminiKey) + '" placeholder="AIza…" style="max-width:300px">') +
        row(t('set.engine.model'), t('set.engine.model.hint'), '<input class="input" data-bind="settings.engine.geminiModel" value="' + esc(e.geminiModel) + '" style="max-width:300px" list="modelList">');
    } else if (e.provider === 'groq') {
      fields = row(t('set.engine.key'), t('set.engine.key.hint'), '<input class="input" type="password" data-bind="settings.engine.groqKey" value="' + esc(e.groqKey) + '" placeholder="gsk_…" style="max-width:300px">') +
        row(t('set.engine.model'), t('set.engine.model.hint'), '<input class="input" data-bind="settings.engine.groqModel" value="' + esc(e.groqModel) + '" style="max-width:300px" list="modelList">');
    } else {
      fields = row(t('set.engine.url'), '', '<input class="input" data-bind="settings.engine.customUrl" value="' + esc(e.customUrl) + '" placeholder="https://…/v1" style="max-width:300px">') +
        row(t('set.engine.key'), t('set.engine.key.hint'), '<input class="input" type="password" data-bind="settings.engine.customKey" value="' + esc(e.customKey) + '" style="max-width:300px">') +
        row(t('set.engine.model'), '', '<input class="input" data-bind="settings.engine.customModel" value="' + esc(e.customModel) + '" style="max-width:300px">');
    }
    const models = (A.modelsCache || []).map((m) => '<option value="' + esc(m) + '">');
    return '<div class="card"><div class="card-head"><h2>' + esc(t('set.tab.admin')) + '</h2>' +
        '<span class="badge ' + (cloud ? 'gold' : 'ok') + '">' + esc(cloud ? t('chat.mode.cloud') : t('chat.mode.local')) + '</span></div><div class="card-body">' +
      row(t('set.engine.provider'), t('set.engine.provider.hint'), '<select class="select" data-act="engine-provider" style="max-width:300px">' +
        providers.map(([v, l]) => '<option value="' + v + '"' + (e.provider === v ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>') +
      fields +
      (e.provider === 'ollama' ? localBlock() : '') +
      '<datalist id="modelList">' + models.join('') + '</datalist>' +
      row(t('set.engine.temp'), '', '<input class="input" type="number" step="0.1" min="0" max="1.5" data-bind="settings.engine.temperature" data-type="number" value="' + esc(e.temperature) + '" style="max-width:110px">') +
      row(t('set.engine.maxtok'), '', '<input class="input" type="number" step="100" min="200" max="4000" data-bind="settings.engine.maxTokens" data-type="number" value="' + esc(e.maxTokens) + '" style="max-width:130px">') +
      row(t('set.engine.pseudo'), t('set.engine.pseudo.hint'), sw('settings.engine.pseudo', e.pseudo)) +
      (cloud ? row(t('set.assistant.strict'), t('set.assistant.strict.hint'), '<span class="badge ok">' + esc(t('common.on')) + '</span>') : '') +
      '<div class="row" style="margin-top:14px;gap:10px"><button class="btn btn-primary" data-act="test-engine">' + esc(t('set.engine.test')) + '</button>' +
        '<span id="engineTestOut" class="small muted"></span></div>' +
      '<div style="border-top:1px solid rgba(0,0,0,.08);margin:16px 0 6px"></div>' +
      row(t('set.admin.strict'), t('set.admin.strict.hint'), '<span class="badge ok">' + esc(t('set.admin.strict.on')) + '</span>') +
      '<div style="border-top:1px solid rgba(0,0,0,.08);margin:16px 0 8px"></div>' +
      '<div class="small" style="font-weight:700;margin-bottom:2px">' + esc(t('set.admin.repo.title')) + '</div>' +
      '<div class="small muted" style="margin-bottom:8px">' + esc(t('set.admin.repo.hint')) + '</div>' +
      '<input class="input mono" id="repoUrlIn" value="' + esc(A.settings().updates.repoUrl) + '" style="width:100%;max-width:none;font-size:12px">' +
      '<div class="row" style="gap:8px;margin-top:8px">' +
        '<button class="btn btn-primary btn-sm" data-act="upd-repo-save">' + esc(t('set.admin.repo.save')) + '</button>' +
        '<button class="btn btn-sm btn-ghost" data-act="upd-repo-reset">' + esc(t('set.admin.repo.reset')) + '</button>' +
        '<span id="repoMsg" class="small muted"></span>' +
      '</div>' +
      '<div style="border-top:1px solid rgba(0,0,0,.08);margin:16px 0 8px"></div>' +
      '<div class="small" style="font-weight:700;margin-bottom:2px">' + esc(t('set.admin.pw.title')) + '</div>' +
      '<div class="small muted" style="margin-bottom:8px">' + esc(t('set.admin.pw.hint')) + '</div>' +
      row(t('set.admin.pw.current'), '', '<input class="input" id="pwCurrent" type="password" inputmode="numeric" maxlength="8" style="max-width:140px">') +
      row(t('set.admin.pw.new'), '', '<input class="input" id="pwNew" type="password" inputmode="numeric" maxlength="8" style="max-width:140px">') +
      row(t('set.admin.pw.confirm'), '', '<input class="input" id="pwConfirm" type="password" inputmode="numeric" maxlength="8" style="max-width:140px">') +
      row('', '', '<button class="btn btn-primary btn-sm" data-act="admin-change">' + esc(t('set.admin.pw.save')) + '</button> <span id="adminPwMsg" class="small muted"></span>') +
      '<div class="tiny muted" style="margin-top:6px">' + esc(t('set.admin.pw.scope')) + '</div>' +
      row('', '', '<button class="btn btn-sm btn-ghost" data-act="admin-lock">' + esc(t('set.admin.lock')) + '</button>') +
      '</div></div>';
  }

  function adminLock() {
    return '<div class="card"><div class="card-head"><h2>' + esc(t('set.tab.admin')) + '</h2><span class="badge">' + esc(t('set.admin.locked')) + '</span></div><div class="card-body">' +
      '<div class="small muted" style="margin-bottom:10px">' + esc(t('set.admin.lock.hint')) + '</div>' +
      row(t('set.admin.code'), '', '<input class="input" id="adminCodeIn" type="password" inputmode="numeric" maxlength="4" style="max-width:120px" placeholder="••••"> ' +
        '<button class="btn btn-primary btn-sm" data-act="admin-unlock">' + esc(t('set.admin.unlock')) + '</button>') +
      '<div id="adminMsg" class="small" style="margin-top:6px"></div>' +
      '</div></div>';
  }

  function paneAdmin() {
    return ADMIN_OPEN ? adminBody() : adminLock();
  }

  /* ---------------- assistant ---------------- */
  function paneAssistant() {
    const a = A.settings().assistant;
    const tones = [['warm', t('set.assistant.tone.warm')], ['pro', t('set.assistant.tone.pro')], ['direct', t('set.assistant.tone.direct')]];
    const langs = [['auto', t('set.assistant.lang.auto')], ['fr', t('set.assistant.lang.fr')], ['ar', t('set.assistant.lang.ar')], ['darija', t('set.assistant.lang.darija')], ['en', t('set.assistant.lang.en')]];
    return '<div class="card"><div class="card-head"><h2>' + esc(t('set.tab.assistant')) + '</h2></div><div class="card-body">' +
      row(t('set.assistant.name'), t('set.assistant.name.hint'), '<input class="input" data-bind="settings.assistant.name" value="' + esc(a.name) + '" style="max-width:260px">') +
      row(t('set.assistant.tone'), '', '<select class="select" data-bind="settings.assistant.tone" style="max-width:220px">' +
        tones.map(([v, l]) => '<option value="' + v + '"' + (a.tone === v ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>') +
      row(t('set.assistant.lang'), '', '<select class="select" data-bind="settings.assistant.lang" style="max-width:220px">' +
        langs.map(([v, l]) => '<option value="' + v + '"' + (a.lang === v ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>') +
      '</div></div>';
  }

  /* ---------------- modules ---------------- */
  function paneModules() {
    const disabled = A.settings().modulesDisabled || [];
    const mods = A.modules || [];
    const list = mods.length ? mods.map((m) =>
      '<div class="setting-row"><div class="lbl"><b>' + esc(m.name) + ' <span class="badge">v' + esc(m.version) + '</span></b>' +
        '<span>' + esc(m.description || '') + ' · ' + (m.tools || []).length + ' outil(s), ' + (m.library || []).length + ' fiche(s)</span></div>' +
      '<div class="ctl">' + sw('modulesState.' + m.id, !disabled.includes(m.id)).replace('data-bind="modulesState.' + m.id + '"', 'data-act="mod-toggle" data-id="' + m.id + '"' + (disabled.includes(m.id) ? '' : ' checked')) +
        (m.source === 'user' ? '<button class="btn btn-sm btn-danger" data-act="mod-del" data-id="' + m.id + '">' + esc(t('common.delete')) + '</button>' : '') +
      '</div></div>').join('') : '<div class="small muted">' + esc(t('set.modules.empty')) + '</div>';

    return '<div class="card"><div class="card-head"><h2>' + esc(t('set.tab.modules')) + '</h2>' +
        '<button class="btn btn-primary btn-sm" data-act="mod-import">+ ' + esc(t('set.modules.import')) + '</button></div>' +
      '<div class="card-body">' + list + '<div class="tiny muted" style="margin-top:12px">' + esc(t('set.modules.import.hint')) + '</div></div></div>';
  }

  /* ---------------- mises à jour ---------------- */
  function paneUpdates() {
    const u = A.settings().updates;
    return '<div class="card"><div class="card-head"><h2>' + esc(t('set.tab.updates')) + '</h2>' +
        '<span class="badge">v' + esc((A.info && A.info.version) || '1.0.0') + '</span></div><div class="card-body">' +
      row('', '', '<label class="switch" style="gap:8px"><input type="checkbox" data-bind="settings.updates.autoCheck"' + (u.autoCheck ? ' checked' : '') + '><span class="track"></span><span class="small muted">auto</span></label>') +
      '<div class="row" style="margin-top:14px;gap:10px"><button class="btn btn-primary" data-act="upd-check">' + esc(t('set.updates.check')) + '</button>' +
        '<span id="updOut" class="small muted"></span></div>' +
      '<div id="updBox" style="margin-top:12px"></div>' +
      '</div></div>';
  }

  /* ---------------- licence ---------------- */
  function paneLicense() {
    const lic = A.lic || {};
    const state = lic.activated ? '<span class="badge ok">' + esc(t('lic.pro')) + '</span>'
      : lic.expired ? '<span class="badge danger">' + esc(t('lic.expired')) + '</span>'
        : '<span class="badge gold">' + esc(t('lic.trial', { d: lic.daysLeft })) + '</span>';
    return '<div class="card"><div class="card-head"><h2>' + esc(t('set.tab.license')) + '</h2>' + state + '</div><div class="card-body">' +
      row(t('set.license.machine'), t('set.license.machine.hint'), '<div class="mono" style="font-size:15px;letter-spacing:1px">' + esc(lic.machineId || '—') + '</div>') +
      row(t('set.license.code'), '', '<input class="input mono" id="licCode" placeholder="XXXX-XXXX-XXXX-XXXX" style="max-width:280px">' +
        '<button class="btn btn-primary" data-act="lic-activate">' + esc(t('set.license.activate')) + '</button>') +
      '</div></div>' +
      '<div class="card"><div class="card-head"><h2>' + esc(t('set.license.editor')) + '</h2></div><div class="card-body">' +
      '<div class="small muted" style="margin-bottom:10px">' + esc(t('set.license.editor.hint')) + '</div>' +
      row(t('set.license.machine'), '', '<input class="input mono" id="licMachine" placeholder="XXXX-XXXX-XXXX" style="max-width:240px">') +
      row(t('set.license.editor.password'), '', '<input class="input" type="password" id="licPass" style="max-width:200px">') +
      '<div class="row" style="margin-top:14px;gap:10px"><button class="btn" data-act="lic-gen">' + esc(t('set.license.generate')) + '</button>' +
        '<span id="licOut" class="small mono" style="color:var(--teal)"></span></div>' +
      '</div></div>';
  }

  /* ---------------- données ---------------- */
  function paneData() {
    const info = A.info || {};
    return '<div class="card"><div class="card-head"><h2>' + esc(t('set.tab.data')) + '</h2></div><div class="card-body">' +
      row(t('set.data.path'), '', '<div class="mono small" style="word-break:break-all;max-width:380px">' + esc(info.dataDir || '—') + '</div>') +
      row(t('set.data.export'), '', '<button class="btn" data-act="data-export">' + esc(t('set.data.export')) + '</button>') +
      row(t('set.data.wipe'), '', '<button class="btn btn-danger" data-act="data-wipe">' + esc(t('set.data.wipe')) + '</button>') +
      '</div></div>';
  }

  VIEWS.settings = function () {
    const tab = A.settingsTab || 'general';
    const nav = TABS.map((k) => '<button data-act="set-tab" data-tab="' + k + '" class="' + (tab === k ? 'on' : '') + '">' + esc(t('set.tab.' + k)) + '</button>').join('');
    const pane = { general: paneGeneral, assistant: paneAssistant, modules: paneModules, updates: paneUpdates, license: paneLicense, data: paneData, admin: paneAdmin }[tab] || paneGeneral;
    return '<div class="settings-wrap"><div class="settings-nav">' + nav + '</div><div class="settings-pane">' + pane() + '</div></div>';
  };

  A.actions['set-tab'] = (el) => { A.settingsTab = el.dataset.tab; A.render(); if (el.dataset.tab === 'admin' && ADMIN_OPEN) refreshLocal(); };

  A.actions['upd-repo-save'] = async () => {
    const el = document.getElementById('repoUrlIn');
    const msg = document.getElementById('repoMsg');
    const url = el ? el.value.trim() : '';
    const set = (ok, text) => { if (msg) msg.innerHTML = '<span class="badge ' + (ok ? 'ok' : 'danger') + '">' + esc(text) + '</span>'; };
    set(true, t('set.admin.repo.testing'));
    const r = await window.pingmed.invoke('updates:validate', { repoUrl: url });
    if (r && r.ok && r.version) {
      A.settings().updates.repoUrl = url;
      A.save();
      set(true, t('set.admin.repo.valid', { v: r.version }));
      A.render();
    } else {
      set(false, (r && r.message) || t('set.admin.repo.invalid'));
    }
  };

  A.actions['upd-repo-reset'] = async () => {
    const el = document.getElementById('repoUrlIn');
    const msg = document.getElementById('repoMsg');
    A.settings().updates.repoUrl = A.DEFAULT_REPO || 'onepro182/PingMed_Update';
    A.save();
    if (el) el.value = A.settings().updates.repoUrl;
    if (msg) msg.innerHTML = '<span class="badge ok">' + esc(t('set.admin.repo.reset.ok')) + '</span>';
  };

  A.actions['admin-unlock'] = async () => {
    const inp = document.getElementById('adminCodeIn');
    const msg = document.getElementById('adminMsg');
    const v = ((inp && inp.value) || '').trim();
    const r = await window.pingmed.invoke('admin:verify', { code: v });
    if (r && r.ok && r.ok === true && r.reason === 'ok') {
      ADMIN_OPEN = true;
      A.settingsTab = 'admin';
      A.render();
      refreshLocal();
      loadAdminStatus();
    } else if (msg) {
      msg.innerHTML = '<span class="badge danger">' + esc(r && r.reason === 'empty' ? t('set.admin.pw.empty') : t('set.admin.bad')) + '</span>';
    }
  };

  async function loadAdminStatus() {
    const r = await window.pingmed.invoke('admin:status', {});
    if (r && r.admin) ADMIN_STATUS = r.admin;
  }

  A.actions['admin-change'] = async () => {
    const g = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
    const out = document.getElementById('adminPwMsg');
    const r = await window.pingmed.invoke('admin:change', { current: g('pwCurrent'), next: g('pwNew'), confirm: g('pwConfirm') });
    const reason = (r && r.reason) || 'error';
    const text = {
      ok: t('set.admin.pw.ok'),
      'current-empty': t('set.admin.pw.empty'),
      'current-bad': t('set.admin.pw.badcurrent'),
      'new-empty': t('set.admin.pw.empty'),
      'new-format': t('set.admin.pw.format'),
      mismatch: t('set.admin.pw.mismatch'),
      unchanged: t('set.admin.pw.unchanged'),
      error: t('common.error'),
    }[reason] || t('common.error');
    if (out) out.innerHTML = '<span class="badge ' + (reason === 'ok' ? 'ok' : 'danger') + '">' + esc(text) + '</span>';
    if (reason === 'ok') {
      ['pwCurrent', 'pwNew', 'pwConfirm'].forEach((id) => { const el = document.getElementById(id); if (el) el.value = ''; });
      loadAdminStatus();
    }
  };

  A.actions['admin-lock'] = () => { ADMIN_OPEN = false; A.render(); };

  A.actions['engine-provider'] = (el) => {
    const v = el.value;
    if (v !== 'ollama' && !A.settings().engine.cloudConsent) {
      const ok = confirm('Moteur cloud : les questions (pseudonymisées) et les données du dossier joint quitteront ce poste pour le fournisseur choisi. Confirmer ?');
      if (!ok) { el.value = A.settings().engine.provider; return; }
      A.settings().engine.cloudConsent = true;
    }
    A.settings().engine.provider = v;
    A.save();
    A.render();
    if (A.refreshCaps) A.refreshCaps();
    A.toast(t('common.saved'), 'ok');
  };

  A.actions['test-engine'] = async (el) => {
    const out = document.getElementById('engineTestOut');
    if (out) out.textContent = t('set.engine.testing');
    el.disabled = true;
    const r = await window.pingmed.invoke('ai:test', A.engineCfg());
    el.disabled = false;
    if (!out) return;
    if (r.ok && r.result) {
      A.modelsCache = r.result.models || [];
      out.innerHTML = '<span class="badge ok">' + esc(t('set.engine.test.ok', { m: r.result.model || '—', ms: r.result.ms })) + '</span>';
      const dl = document.getElementById('modelList');
      if (dl) dl.innerHTML = A.modelsCache.map((m) => '<option value="' + esc(m) + '">').join('');
      A.toast(t('set.engine.test.ok', { m: r.result.model || '—', ms: r.result.ms }), 'ok');
    } else {
      out.innerHTML = '<span class="badge danger">' + esc(r.message || t('common.error')) + '</span>';
    }
  };

  A.actions['mod-import'] = async () => {
    const r = await window.pingmed.invoke('dialog:open-file', { title: t('set.modules.import'), filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (!r.ok || r.canceled) return;
    const imp = await window.pingmed.invoke('modules:import', { content: r.content });
    if (!imp.ok) { A.toast(imp.message, 'err'); return; }
    const mods = await window.pingmed.invoke('modules:list');
    A.modules = mods.ok ? mods.modules : [];
    A.save(); A.render();
    A.toast(t('common.saved'), 'ok');
  };

  A.actions['mod-toggle'] = (el) => {
    const id = el.dataset.id;
    const list = A.settings().modulesDisabled || [];
    A.settings().modulesDisabled = el.checked ? list.filter((x) => x !== id) : list.concat([id]);
    A.save();
    A.toast(t('common.saved'), 'ok');
  };

  A.actions['mod-del'] = async (el) => {
    const id = el.dataset.id;
    if (!confirm(t('set.modules.delete.confirm', { n: id }))) return;
    const r = await window.pingmed.invoke('modules:delete', { id });
    if (!r.ok) { A.toast(r.message, 'err'); return; }
    const mods = await window.pingmed.invoke('modules:list');
    A.modules = mods.ok ? mods.modules : [];
    A.render();
  };

  /* ---------------- mises à jour ---------------- */
  async function checkUpdates(silent) {
    const out = document.getElementById('updOut');
    if (out) out.textContent = t('set.updates.checking');
    const r = await window.pingmed.invoke('updates:check', { repoUrl: A.settings().updates.repoUrl });
    const box = document.getElementById('updBox');
    if (!r.ok) {
      if (out) out.innerHTML = '<span class="badge danger">' + esc(r.message) + '</span>';
      if (!silent) A.toast(r.message, 'err');
      return null;
    }
    const u = r.update;
    if (out) out.textContent = '';
    if (!u.available) {
      if (out) out.innerHTML = '<span class="badge ok">' + esc(t('set.updates.none', { v: u.currentVersion })) + '</span>';
      if (box) box.innerHTML = '';
      return u;
    }
    if (out) out.innerHTML = '<span class="badge gold">' + esc(t('set.updates.available', { v: u.version })) + '</span>';
    if (box) {
      box.innerHTML = '<div class="card" style="background:var(--panel-2)"><div class="card-body stack">' +
        '<div><b>' + esc(u.version) + '</b> <span class="small muted">' + esc(u.published) + '</span></div>' +
        (u.notes ? '<div class="small" style="white-space:pre-wrap">' + esc(u.notes) + '</div>' : '') +
        '<div class="small muted">' + esc(t('set.updates.files', { n: u.files.length })) + '</div>' +
        '<div><button class="btn btn-primary btn-sm" data-act="upd-apply">' + esc(t('set.updates.apply')) + '</button></div></div></div>';
    }
    return u;
  }
  A.checkUpdates = checkUpdates;
  A.actions['upd-check'] = () => checkUpdates(false);
  A.actions['upd-apply'] = async () => {
    const out = document.getElementById('updOut');
    const u = await checkUpdates(true);
    if (!u || !u.available) return;
    if (out) out.textContent = t('set.updates.applying', { d: 0, t: u.files.length });
    window.pingmed.on('updates:progress', (p) => {
      if (out) out.textContent = t('set.updates.applying', { d: p.done, t: p.total });
    });
    const r = await window.pingmed.invoke('updates:apply', { repoUrl: A.settings().updates.repoUrl, files: u.files, version: u.version });
    if (!r.ok) { A.toast(r.message, 'err'); if (out) out.innerHTML = '<span class="badge danger">' + esc(r.message) + '</span>'; return; }
    if (out) out.innerHTML = '<span class="badge ok">' + esc(t('set.updates.done')) + '</span>';
    A.toast(t('set.updates.done'), 'ok');
  };

  /* ---------------- licence ---------------- */
  A.actions['lic-activate'] = async () => {
    const code = (document.getElementById('licCode') || {}).value || '';
    const r = await window.pingmed.invoke('license:activate', { code: code, state: A.state });
    if (!r.ok) { A.toast(r.message, 'err'); return; }
    A.state.license.code = r.license.code;
    A.save(true);
    const info = await window.pingmed.invoke('license:info', { state: A.state });
    A.lic = info.ok ? info.license : A.lic;
    A.render();
    A.toast(t('lic.pro'), 'ok');
  };

  A.actions['lic-gen'] = async () => {
    const machineCode = (document.getElementById('licMachine') || {}).value || '';
    const password = (document.getElementById('licPass') || {}).value || '';
    const r = await window.pingmed.invoke('license:generate', { machineCode: machineCode, password: password, editorPassword: 'onepro' });
    const out = document.getElementById('licOut');
    if (!r.ok) { A.toast(r.message, 'err'); if (out) out.textContent = r.message; return; }
    if (out) out.textContent = t('set.license.generated', { c: r.code });
  };

  /* ---------------- données ---------------- */
  A.actions['local-refresh'] = async () => { await refreshLocal(); };
  A.actions['local-use'] = () => {
    const e = A.settings().engine;
    e.provider = 'ollama';
    e.model = (LOCAL && LOCAL.registeredName) || 'pingmed-local';
    A.save();
    A.render();
    if (A.refreshCaps) A.refreshCaps();
    A.toast(t('set.local.done', { size: fmtSize(LOCAL && LOCAL.totalBytes) }), 'ok');
  };
  A.actions['local-links'] = async () => {
    const r = await window.pingmed.invoke('local:links', {});
    const text = (r && r.links && r.links.text) || '';
    if (text) { await window.pingmed.invoke('clipboard:write', { text }); A.toast(t('set.local.copied'), 'ok'); }
  };
  A.actions['local-cancel'] = async () => { await window.pingmed.invoke('local:cancel', { id: 'local' }); };
  A.actions['local-download'] = async (el) => {
    if (!window.confirm(t('set.local.confirm', { size: fmtSize((recEntry(LOCAL) || {}).sizeBytes) }))) return;
    const model = (el && el.dataset && el.dataset.model) || '';
    LOCAL_BUSY = true;
    LOCAL_PROG = null;
    A.render();
    const r = await window.pingmed.invoke('local:download', { id: 'local', model });
    LOCAL_BUSY = false;
    if (!r || !r.ok) {
      LOCAL_PROG = null;
      const l = await window.pingmed.invoke('local:links', {});
      const text = (l && l.links && l.links.text) || '';
      if (text) await window.pingmed.invoke('clipboard:write', { text });
      await refreshLocal();
      A.render();
      A.toast((r && r.message) ? (r.message + ' ' + t('set.local.link.fail')) : t('set.local.link.fail'), 'err');
      return;
    }
    const e = A.settings().engine;
    if (r.registered && r.registered.ok) { e.provider = 'ollama'; e.model = r.registered.model; A.save(); }
    await refreshLocal();
    A.render();
    if (A.refreshCaps) A.refreshCaps();
    A.toast(t('set.local.done', { size: fmtSize(r.result && r.result.totalBytes) }), 'ok');
  };

  A.actions['data-open'] = () => { window.pingmed.invoke('app:open-path', { path: (A.info || {}).dataDir || '' }); };
  A.actions['data-export'] = async () => {
    const payload = JSON.stringify(A.state, null, 2);
    const r = await window.pingmed.invoke('dialog:save-text', {
      title: t('set.data.export'),
      defaultName: 'pingmed-export-' + new Date().toISOString().slice(0, 10) + '.json',
      content: payload,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (r.ok && !r.canceled) A.toast(t('common.saved'), 'ok');
  };
  A.actions['data-wipe'] = async () => {
    if (!confirm(t('set.data.wipe.confirm'))) return;
    A.state.patients = [];
    A.state.conversations = [];
    A.state.protocols = [];
    A.state.ui = { activeConv: null };
    await A.save(true);
    A.render();
    A.toast(t('set.data.wipe.done'), 'ok');
  };

  A.refreshLocal = refreshLocal;
  A.getLocalStatus = () => LOCAL;

  if (window.pingmed && window.pingmed.on) {
    window.pingmed.on('local:progress', (p) => {
      if (!p) return;
      LOCAL_PROG = p;
      paintProgress();
    });
  }
})();
