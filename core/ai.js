'use strict';
/*
 * Moteurs IA. Tous les appels réseau partent du processus principal (pas de CORS,
 * la clé API ne transite jamais par la page).
 *   ollama  : modèle local sur le PC (par défaut, rien ne sort)
 *   groq    : API compatible OpenAI, offre gratuite
 *   gemini  : Google AI Studio, offre gratuite
 *   custom  : toute API compatible OpenAI (OpenRouter, LM Studio, vLLM...)
 */
const DEFAULTS = {
  ollamaUrl: 'http://127.0.0.1:11434',
  groqUrl: 'https://api.groq.com/openai/v1',
  geminiUrl: 'https://generativelanguage.googleapis.com/v1beta',
};

function trimSlash(u) { return String(u || '').replace(/\/+$/, ''); }

// Modèles locaux capables de lire une image.
const VISION_RE = /(pingmed-local|llava|bakllava|moondream|qwen2\.?5?[-_.]?vl|qwen2\.5vl|minicpm-v|gemma3|llama3\.2-vision|pixtral|internvl|smolvlm|llama4)/i;

function capabilities(payload) {
  const p = payload || {};
  const provider = p.provider || 'ollama';
  const model = p.model || '';
  if (provider === 'gemini') {
    return { vision: true, pdf: true, note: 'Gemini lit les photos de résultats, les comptes rendus et les PDF.' };
  }
  if (provider === 'ollama') {
    const vision = VISION_RE.test(model);
    if (vision) {
      return {
        vision: true, pdf: true,
        note: 'Modèle local : les images restent sur le PC. Les PDF numériques sont lus ici (texte extrait sur cet ordinateur). Un PDF scanné n\'a pas de texte : faites une photo de la page.',
      };
    }
    return {
      vision: false, pdf: true,
      note: 'Le modèle local choisi ne lit pas les images, mais les PDF numériques sont lus ici (texte extrait sur cet ordinateur). Pour les photos, installez le modèle local proposé dans Paramètres > Moteur IA.',
    };
  }
  if (provider === 'groq') {
    return { vision: false, pdf: false, note: 'Groq ne lit pas les images de façon fiable ici : utilisez Gemini pour les documents.' };
  }
  return { vision: true, pdf: false, note: 'Lecture d\'images selon le modèle configuré.' };
}

function toOllama(messages) {
  return messages.map((m) => {
    const out = { role: m.role, content: m.content || '' };
    if (Array.isArray(m.images) && m.images.length) out.images = m.images.map((im) => im.data || im);
    return out;
  });
}

function toGemini(messages) {
  return messages.filter((m) => m.role !== 'system').map((m) => {
    const parts = [];
    if (m.content) parts.push({ text: m.content });
    (m.images || []).forEach((im) => parts.push({ inline_data: { mime_type: im.mime || 'image/png', data: im.data } }));
    return { role: m.role === 'assistant' ? 'model' : 'user', parts };
  });
}

function toOpenAI(messages) {
  return messages.map((m) => {
    if (!Array.isArray(m.images) || !m.images.length) return { role: m.role, content: m.content || '' };
    const parts = [{ type: 'text', text: m.content || '' }];
    m.images.forEach((im) => parts.push({ type: 'image_url', image_url: { url: 'data:' + (im.mime || 'image/png') + ';base64,' + im.data } }));
    return { role: m.role, content: parts };
  });
}

function withTimeout(signal, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error('timeout')), ms || 180000);
  const onAbort = () => ctrl.abort(new Error('stopped'));
  if (signal) {
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  return { signal: ctrl.signal, done: () => { clearTimeout(timer); if (signal) signal.removeEventListener('abort', onAbort); } };
}

function friendly(provider, err) {
  const msg = (err && err.message) || String(err);
  if (/timeout/.test(msg)) return 'Délai dépassé : le moteur ne répond pas.';
  if (/ECONNREFUSED|fetch failed|ENOTFOUND|EAI_AGAIN/i.test(msg)) {
    if (provider === 'ollama') return 'Ollama ne répond pas. Vérifiez qu\'il est lancé (icône dans la barre des tâches) et que l\'adresse est correcte.';
    return 'Connexion impossible au service. Vérifiez la connexion Internet et l\'adresse du moteur.';
  }
  if (/401|403|invalid.*key|API key/i.test(msg)) return 'Clé API refusée. Vérifiez la clé dans Paramètres > Moteur IA.';
  if (/404/.test(msg)) return 'Modèle introuvable sur ce moteur. Choisissez un autre modèle dans Paramètres > Moteur IA.';
  if (/429/.test(msg)) return 'Quota atteint sur ce moteur. Réessayez plus tard ou changez de moteur.';
  return msg;
}

async function readLines(resp) {
  const out = [];
  const decoder = new TextDecoder();
  let buf = '';
  for await (const chunk of resp.body) {
    buf += decoder.decode(chunk, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).replace(/\r$/, '');
      buf = buf.slice(idx + 1);
      if (line.trim()) out.push(line);
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}

/** Appel en flux. onDelta(delta) est appelé pour chaque fragment de texte. */
async function chat(payload, { signal, onDelta } = {}) {
  const p = payload || {};
  const provider = p.provider || 'ollama';
  const messages = Array.isArray(p.messages) ? p.messages : [];
  const temperature = typeof p.temperature === 'number' ? p.temperature : 0.3;
  const maxTokens = typeof p.maxTokens === 'number' ? p.maxTokens : 900;
  const emit = (t) => { if (t && typeof onDelta === 'function') onDelta(t); };

  if (provider === 'offline') throw new Error('Aucun moteur IA sélectionné (mode hors ligne).');

  if (provider === 'ollama') {
    const base = trimSlash(p.url || DEFAULTS.ollamaUrl);
    const model = p.model || 'qwen2.5:3b';
    const t = withTimeout(signal, 300000);
    try {
      const resp = await fetch(base + '/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: toOllama(messages),
          stream: true,
          options: { temperature, num_predict: maxTokens, num_ctx: p.numCtx || 8192 },
        }),
        signal: t.signal,
      });
      if (!resp.ok) throw new Error('HTTP ' + resp.status + ' ' + (await resp.text()).slice(0, 300));
      let text = '';
      for (const line of await readLines(resp)) {
        let j;
        try { j = JSON.parse(line); } catch (_) { continue; }
        const delta = j.message && j.message.content ? j.message.content : '';
        if (delta) { text += delta; emit(delta); }
        if (j.error) throw new Error(j.error);
      }
      return { text, model, usage: null };
    } catch (e) {
      throw new Error(friendly('ollama', e));
    } finally { t.done(); }
  }

  if (provider === 'gemini') {
    const base = trimSlash(p.url || DEFAULTS.geminiUrl);
    const model = p.model || 'gemini-2.5-flash';
    const key = p.key || '';
    if (!key) throw new Error('Aucune clé API Google AI Studio enregistrée.');
    const sys = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
    const contents = toGemini(messages);
    const t = withTimeout(signal, 120000);
    try {
      const url = base + '/models/' + encodeURIComponent(model) + ':streamGenerateContent?alt=sse&key=' + encodeURIComponent(key);
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: sys ? { parts: [{ text: sys }] } : undefined,
          contents,
          generationConfig: { temperature, maxOutputTokens: maxTokens },
        }),
        signal: t.signal,
      });
      if (!resp.ok) throw new Error('HTTP ' + resp.status + ' ' + (await resp.text()).slice(0, 300));
      let text = '';
      for (const line of await readLines(resp)) {
        if (!line.startsWith('data:')) continue;
        const raw = line.slice(5).trim();
        if (!raw || raw === '[DONE]') continue;
        let j;
        try { j = JSON.parse(raw); } catch (_) { continue; }
        const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
        for (const part of parts) {
          if (part.text) { text += part.text; emit(part.text); }
        }
        if (j.promptFeedback && j.promptFeedback.blockReason) {
          throw new Error('Réponse bloquée par le filtre Google (' + j.promptFeedback.blockReason + ').');
        }
      }
      return { text, model, usage: null };
    } catch (e) {
      throw new Error(friendly('gemini', e));
    } finally { t.done(); }
  }

  // groq + custom : API compatible OpenAI
  const base = trimSlash(provider === 'groq' ? (p.url || DEFAULTS.groqUrl) : p.url || '');
  const model = p.model || (provider === 'groq' ? 'llama-3.3-70b-versatile' : '');
  const key = p.key || '';
  if (!base) throw new Error('Adresse du moteur manquante.');
  if (!key) throw new Error('Aucune clé API enregistrée pour ce moteur.');
  const t = withTimeout(signal, 120000);
  try {
    const resp = await fetch(base + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ model, messages: toOpenAI(messages), stream: true, temperature, max_tokens: maxTokens }),
      signal: t.signal,
    });
    if (!resp.ok) throw new Error('HTTP ' + resp.status + ' ' + (await resp.text()).slice(0, 300));
    let text = '';
    for (const line of await readLines(resp)) {
      if (!line.startsWith('data:')) continue;
      const raw = line.slice(5).trim();
      if (!raw || raw === '[DONE]') continue;
      let j;
      try { j = JSON.parse(raw); } catch (_) { continue; }
      const choice = (j.choices && j.choices[0]) || {};
      const delta = (choice.delta && choice.delta.content) || '';
      if (delta) { text += delta; emit(delta); }
    }
    return { text, model, usage: null };
  } catch (e) {
    throw new Error(friendly(provider, e));
  } finally { t.done(); }
}

async function listModels(payload) {
  const p = payload || {};
  const provider = p.provider || 'ollama';
  if (provider === 'ollama') {
    const base = trimSlash(p.url || DEFAULTS.ollamaUrl);
    const t = withTimeout(null, 8000);
    try {
      const resp = await fetch(base + '/api/tags', { signal: t.signal });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const j = await resp.json();
      return (j.models || []).map((m) => m.name).sort();
    } catch (e) {
      throw new Error(friendly('ollama', e));
    } finally { t.done(); }
  }
  if (provider === 'gemini') {
    const key = p.key || '';
    if (!key) throw new Error('Aucune clé API enregistrée.');
    const base = trimSlash(p.url || DEFAULTS.geminiUrl);
    const resp = await fetch(base + '/models?key=' + encodeURIComponent(key));
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const j = await resp.json();
    return (j.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, ''));
  }
  const base = trimSlash(provider === 'groq' ? (p.url || DEFAULTS.groqUrl) : p.url || '');
  const key = p.key || '';
  if (!base || !key) throw new Error('Adresse ou clé API manquante.');
  const resp = await fetch(base + '/models', { headers: { Authorization: 'Bearer ' + key } });
  if (!resp.ok) throw new Error('HTTP ' + resp.status);
  const j = await resp.json();
  return (j.data || []).map((m) => m.id).sort();
}

/** Test court : un aller-retour réel avec le moteur. */
async function test(payload) {
  const started = Date.now();
  const models = await listModels(payload).catch((e) => { throw e; });
  const res = await chat(
    Object.assign({}, payload, {
      messages: [
        { role: 'system', content: 'Réponds uniquement par le mot OK.' },
        { role: 'user', content: 'Test de connexion.' },
      ],
      maxTokens: 12,
      temperature: 0,
    }),
    {}
  );
  return {
    ok: true,
    ms: Date.now() - started,
    model: res.model,
    answer: (res.text || '').trim().slice(0, 80),
    models,
  };
}

module.exports = { chat, listModels, test, capabilities, DEFAULTS };
