/* Base locale IndexedDB. Seul ai.js parle à l'extérieur.
   On n'augmente jamais le numéro de version : un ancien onglet resté ouvert bloquerait l'appli.
   Une nouvelle sorte de données va dans une base à part (voir EXTRA). */
(function () {
  'use strict';
  const STORES = ['items', 'accounts', 'events', 'photos', 'blobs', 'kv', 'texts'], EXTRA = 'qg-revente-textes';
  const home = {}; let mem = null;
  const wrap = r => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
  function openOne(name, stores) {
    const r = indexedDB.open(name);
    r.onupgradeneeded = () => stores.forEach(s => r.result.objectStoreNames.contains(s) || r.result.createObjectStore(s, { keyPath: 'id' }));
    return wrap(r).then(db => { db.onversionchange = () => db.close(); return db; });
  }
  async function open(onSlow) {
    const t = setTimeout(() => onSlow && onSlow(), 3000);
    try {
      const main = await openOne('qg-revente', STORES);
      STORES.forEach(s => { if (main.objectStoreNames.contains(s)) home[s] = main; });
      if (!home.texts) home.texts = await openOne(EXTRA, ['texts']);
    } catch (e) { mem = Object.fromEntries(STORES.map(s => [s, new Map()])); }
    clearTimeout(t);
    return !mem;
  }
  const all = s => mem ? Promise.resolve([...mem[s].values()]) : wrap(home[s].transaction(s).objectStore(s).getAll());
  const get = (s, id) => mem ? Promise.resolve(mem[s].get(id)) : wrap(home[s].transaction(s).objectStore(s).get(id));
  function putMany(s, recs) {
    if (mem) { recs.forEach(r => mem[s].set(r.id, structuredClone(r))); return Promise.resolve(); }
    return new Promise((ok, ko) => {
      const t = home[s].transaction(s, 'readwrite'), o = t.objectStore(s);
      recs.forEach(r => o.put(r)); t.oncomplete = () => ok(); t.onerror = t.onabort = () => ko(t.error);
    });
  }
  const put = (s, r) => putMany(s, [r]);
  function del(s, id) {
    if (mem) { mem[s].delete(id); return Promise.resolve(); }
    return new Promise((ok, ko) => { const t = home[s].transaction(s, 'readwrite'); t.objectStore(s).delete(id); t.oncomplete = () => ok(); t.onerror = () => ko(t.error); });
  }
  window.DB = { open, all, get, put, putMany, del, STORES };
})();
