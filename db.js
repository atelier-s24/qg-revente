/* Base locale IndexedDB. Rien ne quitte l'appareil. */
(function () {
  'use strict';
  const STORES = ['items', 'accounts', 'events', 'photos', 'blobs', 'kv', 'texts'];
  let db = null, mem = null;
  const wrap = r => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
  async function open(onBlocked) {
    try {
      const r = indexedDB.open('qg-revente', 2);
      r.onupgradeneeded = () => STORES.forEach(s => r.result.objectStoreNames.contains(s) || r.result.createObjectStore(s, { keyPath: 'id' }));
      r.onblocked = () => onBlocked && onBlocked();
      db = await wrap(r); db.onversionchange = () => db.close();
    } catch (e) { mem = Object.fromEntries(STORES.map(s => [s, new Map()])); }
    return !!db;
  }
  const all = s => mem ? Promise.resolve([...mem[s].values()]) : wrap(db.transaction(s).objectStore(s).getAll());
  const get = (s, id) => mem ? Promise.resolve(mem[s].get(id)) : wrap(db.transaction(s).objectStore(s).get(id));
  function putMany(s, recs) {
    if (mem) { recs.forEach(r => mem[s].set(r.id, structuredClone(r))); return Promise.resolve(); }
    return new Promise((ok, ko) => {
      const t = db.transaction(s, 'readwrite'), o = t.objectStore(s);
      recs.forEach(r => o.put(r)); t.oncomplete = () => ok(); t.onerror = t.onabort = () => ko(t.error);
    });
  }
  const put = (s, r) => putMany(s, [r]);
  function del(s, id) {
    if (mem) { mem[s].delete(id); return Promise.resolve(); }
    return new Promise((ok, ko) => { const t = db.transaction(s, 'readwrite'); t.objectStore(s).delete(id); t.oncomplete = () => ok(); t.onerror = () => ko(t.error); });
  }
  window.DB = { open, all, get, put, putMany, del, STORES };
})();
