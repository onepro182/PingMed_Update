/* PingMed — accès au processus principal.
 * Dans Electron, window.pingmed est fourni par preload.js.
 * Ouvert dans un navigateur (aperçu de développement), un pont simulé prend le relais. */
(function () {
  if (window.pingmed) return;

  const state = { firstRun: new Date().toISOString(), license: { code: '' } };
  const listeners = {};
  const emit = (channel, data) => (listeners[channel] || []).forEach((cb) => cb(data));

  const demoReply = [
    "**Hypothèses à discuter** (à confronter à l'examen et aux examens complémentaires) :",
    '',
    '- Douleur thoracique d\'effort chez un patient à haut risque cardiovasculaire : syndrome coronarien aigu à éliminer en priorité (ECG dans les 10 minutes, troponine).',
    '- Reflux gastro-œsophagien : possible mais ne doit pas retarder l\'élimination du SCA.',
    '- Anémie : contrôle hémogramme si non disponible.',
    '',
    '**Signes d\'alerte à rechercher** : douleur permanente > 20 min, sueurs, dyspnée, douleur irradiante, syncope.',
    '',
    '**À vérifier** : fonction rénale avant traitement, interactions avec le traitement en cours, allergie documentée.',
  ].join('\n');

  window.pingmed = {
    isElectron: false,
    platform: 'preview',
    on: (channel, cb) => {
      listeners[channel] = listeners[channel] || [];
      listeners[channel].push(cb);
      return () => { listeners[channel] = (listeners[channel] || []).filter((f) => f !== cb); };
    },
    invoke: async (channel, payload) => {
      payload = payload || {};
      switch (channel) {
        case 'app:info':
          return { ok: true, version: '1.0.0', name: 'PingMed', dataDir: 'C:\\PingMed\\data', appDir: '', platform: 'win32', arch: 'x64', electron: '45.7.0', chrome: '140', node: '22', packaged: true, host: 'CABINET-DR' };
        case 'store:load':
          return { ok: true, state: null };
        case 'store:save':
          return { ok: true };
        case 'ai:chat': {
          const id = payload.id;
          let i = 0;
          const text = demoReply;
          const timer = setInterval(() => {
            const step = 9;
            const chunk = text.slice(i, i + step);
            i += step;
            if (chunk) emit('ai:chunk', { id, delta: chunk });
            if (i >= text.length) {
              clearInterval(timer);
              emit('ai:done', { id, text });
            }
          }, 18);
          return { ok: true, id };
        }
        case 'ai:stop':
          return { ok: true, stopped: true };
        case 'ai:models':
          return { ok: true, models: ['qwen2.5:3b', 'llama3.2:3b', 'gemma2:2b'] };
        case 'ai:test':
          return { ok: true, result: { ok: true, ms: 640, model: payload.model || 'qwen2.5:3b', answer: 'OK', models: ['qwen2.5:3b'] } };
        case 'ai:caps':
          return { ok: true, caps: { vision: true, pdf: true, note: 'Aperçu : Gemini lit les photos de résultats, les comptes rendus et les PDF.' } };
        case 'file:pick-docs':
          return { ok: true, canceled: true, files: [] };
        case 'modules:list':
          return { ok: true, modules: [] };
        case 'license:info':
          return { ok: true, license: { machineId: 'AB3F-9K2M-QP7Z', activated: false, edition: 'ESSAI', trialDays: 14, daysLeft: 11, expired: false, firstRun: state.firstRun, code: '' } };
        case 'updates:check':
          return { ok: false, message: 'Aperçu : mises à jour désactivées.' };
        default:
          return { ok: false, message: 'Aperçu : action indisponible (' + channel + ').' };
      }
    },
  };
})();
