/* IA Google Gemini avec la clé gratuite de l'utilisateur. Appel direct depuis l'appareil, aucun serveur au milieu.
   La clé reste dans la base locale (kv/ai) : jamais dans une sauvegarde, jamais dans le dépôt. */
(function () {
  'use strict';
  const URL_ = 'https://generativelanguage.googleapis.com/v1beta/models/';
  // Du plus généreux en gratuit au plus limité. Si un modèle disparaît ou sature, on passe au suivant.
  const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];
  let key = '';
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const fail = (code, msg) => Object.assign(new Error(msg), { code });
  async function once(model, body, k) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 60e3);
    let r, d;
    try {
      r = await fetch(URL_ + model + ':generateContent', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': k }, body, signal: c.signal });
      d = await r.json().catch(() => ({}));
    } catch (e) { throw c.signal.aborted ? fail('lent', 'L\'IA met trop de temps. Réessaie.') : fail('reseau', 'Pas de connexion avec l\'IA. Vérifie internet.'); }
    finally { clearTimeout(t); }
    if (!r.ok) {
      const m = JSON.stringify(d.error || {});
      if (/API_KEY_INVALID|API key not valid|API key expired/i.test(m) || r.status === 401) throw fail('cle', 'Google refuse cette clé. Recopie-la en entier.');
      if (r.status === 403) throw fail('cle', 'Cette clé n\'a pas le droit d\'utiliser Gemini. Crée-en une dans Google AI Studio.');
      if (r.status === 429) throw fail('quota', 'Limite gratuite atteinte. Réessaie dans une minute, ou demain.');
      if (r.status === 404 || r.status >= 500) throw fail('modele', 'L\'IA de Google est indisponible. Réessaie plus tard.');
      throw fail('refus', 'L\'IA a refusé la demande. Réessaie avec d\'autres photos.');
    }
    const p = d.candidates && d.candidates[0], text = p && p.content && (p.content.parts || []).filter(x => !x.thought).map(x => x.text || '').join('').trim();
    if (!text) throw fail('vide', 'L\'IA n\'a rien répondu. Réessaie avec d\'autres photos.');
    return text;
  }
  // images : tableau de base64 JPEG.
  async function ask(prompt, images, o) {
    o = o || {}; const k = o.key || key; if (!k) throw fail('cle', 'Branche d\'abord l\'IA dans Réglages.');
    const parts = [...(images || []).map(data => ({ inlineData: { mimeType: 'image/jpeg', data } })), { text: prompt }];
    const body = JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { temperature: o.temperature ?? 0.4, ...(o.json ? { responseMimeType: 'application/json' } : {}) } });
    let last;
    for (let turn = 0; turn <= (o.patience || 0); turn++) {
      if (turn) await wait(AI.pause);
      for (const m of MODELS) {
        try { return await once(m, body, k); } catch (e) { last = e; if (!['quota', 'modele'].includes(e.code)) throw e; }
      }
    }
    throw last;
  }
  const AI = {
    pause: 20e3, ask, on: () => !!key,
    async load() { const r = await DB.get('kv', 'ai'); key = (r && r.key) || ''; },
    async set(k) { await ask('Réponds seulement : ok', [], { key: k }); key = k; await DB.put('kv', { id: 'ai', key: k }); },
    async clear() { key = ''; await DB.del('kv', 'ai'); }
  };
  window.AI = AI;
})();
