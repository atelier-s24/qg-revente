/* Interface. Les règles sont dans core.js, le stockage dans db.js. */
(function () {
  'use strict';
  const C = Core, $ = (s, r) => (r || document).querySelector(s), view = () => $('#view');
  const esc = v => (v ?? '').toString().replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const eur = (n, d = 2) => n === null || n === undefined || !Number.isFinite(n) ? '?' : n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }) + ' €';
  const pct = n => n === null || !Number.isFinite(n) ? '?' : Math.round(n * 100) + ' %';
  const day = t => t ? new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '';
  const hour = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const iso = t => { if (!t) return ''; const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const fromIso = v => v ? new Date(v + 'T12:00').getTime() : null;
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const MONTHS = ['Janv', 'Févr', 'Mars', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sept', 'Oct', 'Nov', 'Déc'];

  const S = { items: [], accounts: [], events: [], photos: [], settings: { ...C.DEFAULT_SETTINGS } };
  const ui = { tab: 'jour', itemId: null, q: '', status: 'actifs', account: '', period: 'mois', moneyAccount: '', moneyCat: '', moneyOrigin: '', jAccount: '', persistent: true, sec: 'fiche' };
  const urls = new Map();
  const live = l => l.filter(x => !x.deleted);
  const ctx = () => ({ items: live(S.items), accounts: live(S.accounts), events: live(S.events), photos: live(S.photos), settings: S.settings, now: Date.now() });
  const itemOf = id => S.items.find(i => i.id === id), accOf = id => S.accounts.find(a => a.id === id && !a.deleted);

  /* ---------- Stockage ---------- */
  async function save(store, rec) {
    rec.updatedAt = Date.now();
    const l = S[store], i = l.findIndex(x => x.id === rec.id);
    if (i < 0) l.push(rec); else l[i] = rec;
    try { await DB.put(store, structuredClone(rec)); } catch (e) { toast('Enregistrement impossible : ' + e.message, null, true); }
  }
  const saveSettings = () => DB.put('kv', { id: 'settings', ...S.settings });
  async function log(type, item, reason, before, after) {
    const e = { id: uid(), type, at: Date.now(), accountId: item.accountId, itemId: item.id, title: item.title, reason: reason || '', before: before ?? '', after: after ?? '' };
    await save('events', e); return e;
  }
  async function change(item, patch, type, reason, message) {
    const before = structuredClone(item), next = { ...item, ...patch };
    await save('items', next);
    const e = await log(type, next, reason, C.STATUSES[before.status], C.STATUSES[next.status]);
    render();
    toast(message, async () => { await save('items', before); e.deleted = true; await save('events', e); render(); toast('Annulé'); });
  }

  /* ---------- Petits éléments ---------- */
  let toastTimer;
  function toast(msg, undo, bad) {
    const t = $('#toast'); t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button">Annuler</button>' : ''}`;
    t.className = 'show' + (bad ? ' bad' : ''); clearTimeout(toastTimer);
    if (undo) $('button', t).onclick = () => { t.className = ''; undo(); };
    toastTimer = setTimeout(() => { t.className = ''; }, undo ? 7000 : 3500);
  }
  function dialog(html, onOk) {
    return new Promise(ok => {
      const d = $('#dialog'); d.innerHTML = `<form method="dialog">${html}</form>`;
      d.onclose = () => ok(d.returnValue === 'ok');
      d.returnValue = ''; d.showModal();
const f = $('form', d), end = v => { if (v === 'ok' && (!f.reportValidity() || (onOk && onOk(new FormData(f)) === false))) return; d.close(v); };
      f.onsubmit = ev => { ev.preventDefault(); end('ok'); };
      d.querySelectorAll('button[value]').forEach(b => { b.type = 'button'; b.onclick = () => end(b.value); });
      d.onkeydown = ev => { if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') { ev.preventDefault(); end('ok'); } };
    });
  }
  const ask = (title, text, okLabel, danger) => dialog(`<h2>${esc(title)}</h2>${text}<div class="row end"><button value="cancel" class="btn" formnovalidate>Retour</button><button value="ok" class="btn ${danger ? 'danger' : 'primary'}">${esc(okLabel)}</button></div>`);
  async function copy(text, what) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) { const a = document.createElement('textarea'); a.value = text; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); }
    toast(`${what} copié`);
  }
  const chip = (level, text) => `<span class="chip ${level}">${esc(text)}</span>`;
  const list = (arr, cls) => arr.length ? `<ul class="notes ${cls}">${arr.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  const opts = (o, sel, empty) => (empty !== undefined ? `<option value="">${esc(empty)}</option>` : '') + Object.entries(o).map(([k, v]) => `<option value="${esc(k)}"${k === sel ? ' selected' : ''}>${esc(v)}</option>`).join('');
  const accOpts = (sel, empty) => opts(Object.fromEntries(live(S.accounts).filter(a => a.status !== 'archive' || a.id === sel).map(a => [a.id, a.name])), sel, empty);
  async function photoUrl(id) {
    if (urls.has(id)) return urls.get(id);
    const b = await DB.get('blobs', id); if (!b) return '';
    const u = URL.createObjectURL(new Blob([b.data], { type: b.type })); urls.set(id, u); return u;
  }
  function hydrate(root) { root.querySelectorAll('img[data-photo]').forEach(async i => { const u = await photoUrl(i.dataset.photo); if (u) i.src = u; }); }
  const cover = id => live(S.photos).filter(p => p.itemId === id && p.kind === 'annonce').sort((a, b) => (b.slot === 'face') - (a.slot === 'face'))[0];
  const BOX = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/></svg>';
  const pic = (id, c) => { const p = cover(id); return p ? `<img class="${c}" data-photo="${p.id}" alt="">` : `<span class="${c} empty">${BOX}</span>`; };
  const price = n => n === null ? '?' : n.toLocaleString('fr-FR', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' €';

  /* ---------- Aujourd'hui ---------- */
  function viewDay() {
    const x = ctx(), a = C.audit(x);
    const used = a.plan.filter(p => p.counters.total || x.items.some(i => i.accountId === p.account.id));
    const order = Object.keys(C.PLATFORMS), rank = p => (p.ready.length ? 0 : 10) + order.indexOf(p.account.platform);
    const shops = (used.length ? used : a.plan).slice().sort((p, q) => rank(p) - rank(q)).map(p => {
      const c = p.counters, wait = c.nextAt > x.now, first = p.ready[0];
      return `<li><button class="sh" data-act="shop" data-id="${p.account.id}"><span><strong>${esc(p.account.name)}</strong>${!c.left ? '<span class="st">Terminé pour aujourd\'hui</span>' : wait ? `<span class="st">Prochaine dans <b data-until="${c.nextAt}">${C.duration(c.nextAt - x.now)}</b></span>` : '<span class="st ok">Tu peux publier</span>'}</span><span class="left"><b>${c.left}</b>à poster</span></button>
        ${first ? `<button class="go" data-act="open" data-id="${first.item.id}">${pic(first.item.id, 'mini-pic')}<span>${esc(first.item.title)}<small>${p.waiting > 1 ? `${p.waiting} articles prêts` : 'Prêt à publier'}</small></span></button>` : ''}</li>`;
    }).join('');
    const acts = a.actions.map(t => `<li class="${t.level}"><${t.itemId ? `button data-act="open" data-id="${t.itemId}"` : 'button data-act="backup"'}>${t.itemId ? pic(t.itemId, 'mini-pic') : '<span class="mini-pic empty"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7.5 10.500L12 15l4.5-4.500M5 19.500h14"/></svg></span>'}<span class="t"><em>${esc(t.kind)}</em><strong>${esc(t.message)}</strong><span>${esc(t.detail)}</span></span></button></li>`).join('');
    return `${installHint()}
      <header class="page"><h1>Aujourd'hui</h1><p class="muted">${new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase())}</p></header>
      ${shops ? `<ul class="today">${shops}</ul>` : '<p class="muted">Aucune boutique active.</p>'}
      ${!x.items.length ? '<section class="start"><h2>Ajoute ton premier article</h2><p>Ou charge un exemple chiffré pour voir comment tout marche.</p><div class="row wrap"><button class="btn primary" data-act="new">Ajouter un article</button><button class="btn" data-act="demo">Charger l\'exemple</button></div></section>'
        : `<div class="row between head"><h2>À faire</h2><button class="link" data-act="paste">Mettre à jour les vues</button></div>${acts ? `<ul class="todo">${acts}</ul>` : '<p class="muted">Rien d\'urgent. Prépare un brouillon.</p>'}`}`;
  }
  function installHint() {
    const ios = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const app = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
    let s = '';
    if (!ui.persistent) s += '<p class="alert">Ce navigateur bloque l\'enregistrement. Ce que tu saisis ici sera perdu à la fermeture.</p>';
    if (ios && !app) s += '<p class="alert">Avant de saisir quoi que ce soit : bouton Partager, puis « Sur l\'écran d\'accueil ». Ouvre ensuite l\'app par son icône, car Safari et l\'icône ne partagent pas les mêmes données.</p>';
    return s;
  }

  /* ---------- Articles ---------- */
  const ACTIVE = ['idee', 'sourcing', 'commande', 'brouillon', 'controle', 'pret', 'publie', 'litige'];
  function filtered() {
    const q = C.norm(ui.q);
    return live(S.items).filter(i => (ui.status === 'actifs' ? ACTIVE.includes(i.status) : ui.status === 'tous' || i.status === ui.status)
      && (!ui.account || i.accountId === ui.account) && (!q || C.norm([i.title, i.category, i.source, i.brand].join(' ')).includes(q)))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }
  function rows() {
    const x = ctx(), l = filtered();
    if (!l.length) return '<p class="muted void">Aucun article ici.</p>';
    return `<ul class="rack">${l.map(i => {
      const a = accOf(i.accountId), m = C.margin(i, i.targetPrice, a, S.settings), r = C.risk(i, x), q = C.quantity(i), p = C.num(i.targetPrice);
      return `<li><button data-act="open" data-id="${i.id}"><span class="shot">${pic(i.id, 'full')}${p !== null ? `<b class="ticket">${price(p)}</b>` : ''}<i class="dot ${r.level}" title="Risque ${r.level}"></i></span>
        <strong>${esc(i.title || 'Sans titre')}</strong><span class="meta">${C.STATUSES[i.status]}${q > 1 ? `, reste ${C.remaining(i)}` : ''}</span><span class="meta">${i.halal === 'non' ? '<em class="neg">Non halal</em>' : m ? `<em class="${m.net < 0 ? 'neg' : 'pos'}">${m.net < 0 ? '' : '+'}${eur(m.net)}</em> net` : 'Marge à compléter'}</span></button></li>`;
    }).join('')}</ul>`;
  }
  function viewItems() {
    const n = {}; live(S.items).forEach(i => { n[i.status] = (n[i.status] || 0) + 1; });
    return `<header class="page row between"><h1>Articles</h1><button class="link" data-act="paste">Coller depuis Vinted</button></header>
      <div class="filters"><input type="search" id="q" placeholder="Chercher" aria-label="Chercher un article" value="${esc(ui.q)}">
      <select data-filter="account" aria-label="Boutique">${accOpts(ui.account, 'Toutes les boutiques')}</select></div>
      <div class="tabs" role="group" aria-label="Statut">${[['actifs', 'En cours'], ...Object.entries(C.STATUSES).filter(([k]) => n[k]), ['tous', 'Tous']].map(([k, v]) => `<button data-act="status" data-v="${k}" aria-pressed="${ui.status === k}">${v}${n[k] ? ` <span class="muted">${n[k]}</span>` : ''}</button>`).join('')}</div>
      <div id="rows">${rows()}</div>`;
  }

  /* ---------- Fiche article ---------- */
  const field = (label, name, val, o = {}) => `<label class="f ${o.wide ? 'wide' : ''}"><span>${label}</span>${o.html || (o.area
    ? `<textarea data-k="${name}" rows="${o.area}">${esc(val)}</textarea>`
    : `<input data-k="${name}" type="${o.type || 'text'}" ${o.num ? 'inputmode="decimal"' : ''} value="${esc(o.num && val != null ? val.toString().replace('.', ',') : val)}" placeholder="${esc(o.ph || '')}">`)}${o.help ? `<small>${o.help}</small>` : ''}</label>`;
  const select = (label, name, html, help) => field(label, name, '', { html: `<select data-k="${name}">${html}</select>`, help });
  const check = (label, name, on) => `<label class="check"><input type="checkbox" data-k="${name}"${on ? ' checked' : ''}><span>${label}</span></label>`;
  function photosBlock(i, kind) {
    const real = kind !== 'ia', store = kind === 'preuve' ? 'preuve' : 'annonce';
    const l = live(S.photos).filter(p => p.itemId === i.id && p.kind === store && (kind === 'preuve' || !!p.ia === !real));
    return `<div class="photos">${l.map(p => `<figure><img data-photo="${p.id}" alt="${esc(p.name || C.PHOTO_SLOTS[p.slot] || 'Preuve')}">
      ${store === 'annonce' ? `<select data-slot="${p.id}" aria-label="Type de photo">${opts(C.PHOTO_SLOTS, p.slot)}</select>` : `<figcaption>${esc(p.name || '')} ${day(p.createdAt)}</figcaption>`}
      <button class="x" data-act="photo-del" data-id="${p.id}" aria-label="Retirer la photo">×</button></figure>`).join('')}
      <label class="add"><input type="file" accept="image/*" multiple data-upload="${kind}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>Ajouter</span></label></div>`;
  }
  const SECS = { fiche: 'Fiche', photos: 'Photos', texte: 'Annonce', controle: 'Contrôle' };
  function viewItem() {
    const i = itemOf(ui.itemId); if (!i || i.deleted) { ui.itemId = null; return viewItems(); }
    const neuf = (i.origin || '').startsWith('neuf'), ck = i.checks || {}, d = i.decor, hasReal = live(S.photos).some(p => p.itemId === i.id && p.kind === 'annonce' && !p.ia);
    const parts = {
      fiche: `<section><div class="fields">
        ${field('Titre', 'title', i.title, { wide: 1, ph: 'Veste en jean bleu brut taille M' })}
        ${field('Prix d\'achat', 'buyPrice', i.buyPrice, { num: 1, ph: '4,00' })}${field('Prix de vente visé', 'targetPrice', i.targetPrice, { num: 1, ph: '15,00' })}
        ${field('Quantité', 'qty', i.qty, { num: 1 })}${field('Frais du lot', 'buyFees', i.buyFees, { num: 1, ph: 'Livraison' })}
        ${select('Boutique', 'accountId', accOpts(i.accountId, 'Choisir'))}${select('État', 'condition', opts({ Neuf: 'Neuf', 'Neuf sans étiquette': 'Neuf sans étiquette', 'Très bon état': 'Très bon état', 'Bon état': 'Bon état', Satisfaisant: 'Satisfaisant' }, i.condition, 'Choisir'))}
        ${select('Origine', 'origin', opts(C.ORIGINS, i.origin))}${select('Catégorie', 'category', opts(Object.fromEntries(C.CATEGORIES.map(c => [c, c])), i.category, 'Choisir'))}
        ${field('Sous-catégorie', 'subcategory', i.subcategory)}${field('Marque', 'brand', i.brand, { ph: 'Sans marque' })}
        ${select('Halal', 'halal', opts({ ok: 'Halal', doute: 'À vérifier', non: 'Non halal' }, i.halal))}${i.halal === 'non' ? field('Raison', 'halalReason', i.halalReason) : ''}
      </div></section>
      <section><div class="row between"><h2>Marché</h2><button class="link" data-act="market">Coller une recherche</button></div><div class="fields">
        ${field('Prix du marché', 'marketPrice', i.marketPrice, { num: 1 })}${select('Demande', 'demand', opts({ forte: 'Forte', moyenne: 'Moyenne', faible: 'Faible' }, i.demand, 'Pas vérifiée'))}
      </div><fieldset class="months"><legend>Mois où ça se vend</legend>${MONTHS.map((m, k) => `<button type="button" data-act="month" data-v="${k + 1}" aria-pressed="${(i.season || []).includes(k + 1)}">${m}</button>`).join('')}<button type="button" class="all" data-act="month" data-v="all" aria-pressed="${(i.season || []).length === 12}">Toute l'année</button></fieldset></section>
      <section><h2>Achat</h2><div class="fields">
        ${field('Fournisseur', 'source', i.source, { ph: 'Shein, Temu, brocante' })}${field('Lien', 'supplierUrl', i.supplierUrl, { type: 'url' })}
        ${field('Commandé le', 'orderedAt', iso(i.orderedAt), { type: 'date' })}${field('Reçu le', 'receivedAt', iso(i.receivedAt), { type: 'date' })}
        ${field('Délai annoncé, jours', 'supplierDays', i.supplierDays, { num: 1 })}${field('Marge de sécurité, jours', 'safetyDays', i.safetyDays, { num: 1 })}
      </div>${neuf ? check('Stock réel vérifié', 'checks.stock', ck.stock) + check('Avis récents lus', 'checks.reviews', ck.reviews) + check('Qualité vérifiée', 'checks.quality', ck.quality) : ''}</section>`,
      photos: `<section><h2>Photos réelles</h2><p class="muted">Deux au minimum. Recadrées en 3:4, position GPS effacée.</p>${photosBlock(i, 'reelle')}</section>
      <section><h2>Photos IA</h2><p class="muted">L'IA part de tes photos réelles et change seulement le décor.</p>
        <div class="decor">${d ? `<p>${esc(d.mur.replace(/^./, c => c.toUpperCase()))}, ${esc(d.support)}, ${esc(d.lumiere)}.</p>` : '<p class="muted">Le décor change tout seul d\'une annonce à l\'autre.</p>'}
        <div class="row wrap"><button class="btn small" data-act="ia-face"${hasReal ? '' : ' disabled'}>Copier demande face</button><button class="btn small" data-act="ia-tq"${hasReal ? '' : ' disabled'}>Copier demande trois quarts</button>${d ? '<button class="btn small" data-act="decor">Autre décor</button>' : ''}</div>
        <small class="muted">${hasReal ? 'Colle-la dans ChatGPT ou Gemini avec tes photos réelles, puis ajoute le résultat ici.' : 'Ajoute d\'abord une photo réelle.'}</small></div>${photosBlock(i, 'ia')}
        ${check('Toutes ces photos montrent bien l\'article que je vends, défauts compris', 'ownPhotos', i.ownPhotos)}</section>
      <section><h2>Coffre à preuves</h2><p class="muted">Captures d'achat, étiquette, colis. Gardées telles quelles pour un litige.</p>${photosBlock(i, 'preuve')}</section>`,
      texte: `<section><div class="fields">
        ${field('Taille', 'size', i.size)}${field('Dimensions', 'dimensions', i.dimensions)}${field('Matière', 'material', i.material)}${field('Couleur', 'color', i.color)}
        ${field('Défaut', 'defects', i.defects, { wide: 1, ph: 'Petite rayure sur le côté' })}</div>
        <div class="row wrap"><button class="btn" data-act="describe">Remplir la description</button><button class="btn" data-act="prompt">Copier demande pour Claude</button></div></section>
        <section><div class="fields">${field('Description', 'description', i.description, { wide: 1, area: 8 })}${field('Hashtags', 'hashtags', i.hashtags, { wide: 1 })}</div>
        <div class="row wrap"><button class="btn small" data-act="copy-title">Copier titre</button><button class="btn small" data-act="copy-desc">Copier description</button><button class="btn small" data-act="share-photos">Envoyer les photos</button></div></section>
        <section><div class="fields">${field('Notes pour moi', 'notes', i.notes, { wide: 1, area: 3 })}</div></section>`
    };
    if (ui.sec !== 'controle' && !parts[ui.sec]) ui.sec = 'fiche';
    return `<header class="item"><button class="round" data-act="back" aria-label="Retour aux articles"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.500L8 12l6.5 6.5"/></svg></button>${pic(i.id, 'mini-pic')}<div><h1 id="h-title">${esc(i.title || 'Nouvel article')}</h1><span class="muted">${C.STATUSES[i.status]}</span></div></header>
    <div class="seg" role="group" aria-label="Partie de la fiche">${Object.entries(SECS).map(([k, v]) => `<button data-act="sec" data-v="${k}" aria-pressed="${ui.sec === k}">${v}</button>`).join('')}</div>
    <div class="editor ${ui.sec === 'controle' ? 'ctl' : ''}"><div class="form">${parts[ui.sec === 'controle' ? 'fiche' : ui.sec]}</div><aside id="live">${livePanel(i)}</aside></div><div id="bar">${bar(i)}</div>`;
  }
  function bar(i) {
    const m = C.margin(i, i.targetPrice, accOf(i.accountId), S.settings);
    return `<span><b class="${m && m.net < 0 ? 'neg' : ''}">${m ? eur(m.net) : '?'}</b><small>${m ? 'net' + (m.multiple ? `, ×${m.multiple.toFixed(1).replace('.', ',')}` : '') : 'marge'}</small></span>${primary(i, C.readiness(i, ctx())).split('</button>')[0]}</button>`;
  }
  function salesBlock(i) {
    return `<section><h2>Ventes</h2>${(i.sales || []).length ? `<ul class="sales">${i.sales.map(s => `<li><span>${day(s.date)}</span><b>${eur(C.num(s.price))}</b><span class="muted">${s.refund ? 'Remboursé, ' + (s.refund === 'retour' ? 'article revenu' : 'article perdu') : 'net ' + eur(C.saleNet(i, s, accOf(s.accountId || i.accountId), S.settings))}</span>${s.refund ? '' : `<button class="link" data-act="refund" data-id="${s.id}">Rembourser</button>`}</li>`).join('')}</ul>` : '<p class="muted">Pas encore de vente.</p>'}</section>`;
  }
  function primary(i, r) {
    const b = (act, label, off) => `<button class="btn primary block" data-act="${act}"${off ? ' disabled' : ''}>${label}</button>`;
    switch (i.status) {
      case 'idee': return b('to-sourcing', 'Passer en sourcing');
      case 'sourcing': return (i.origin || '').startsWith('neuf') ? b('ordered', 'Marquer commandé') + '<button class="btn block" data-act="to-draft">Passer en brouillon</button>' : b('to-draft', 'Passer en brouillon');
      case 'commande': return b('received', 'Marquer reçu');
      case 'brouillon': case 'controle': return r.blocks.length ? b('see', `${r.blocks.length} point${r.blocks.length > 1 ? 's' : ''} à régler`) : b('to-ready', 'Valider, prêt à publier');
      case 'pret': return b('publish', 'Marquer publié');
      case 'publie': return b('sell', 'Marquer une vente') + '<button class="btn block" data-act="redo">Retirer et refaire</button>';
      case 'litige': return b('settle', 'Litige réglé');
      default: return '<button class="btn block" data-act="copy-item">Dupliquer en brouillon</button>';
    }
  }
  function livePanel(i) {
    const x = ctx(), a = accOf(i.accountId), r = C.readiness(i, x), k = C.risk(i, x), p = C.potential(i, x), m = C.margin(i, i.targetPrice, a, S.settings);
    const before = ['idee', 'sourcing', 'commande', 'brouillon', 'controle', 'pret'].includes(i.status);
    const rest = primary(i, r), more = [i.status === 'publie' || i.status === 'vendu' ? '<button class="btn small" data-act="dispute">Ouvrir un litige</button>' : '', i.status === 'publie' ? '<button class="btn small" data-act="redo">Retirer et refaire</button>' : '', i.status === 'sourcing' ? '<button class="btn small" data-act="to-draft">Passer en brouillon</button>' : ''].join('');
    return `<section class="act">${rest.split('</button>')[0]}</button></section>
      ${before ? `<section><h2>Avant de publier</h2>${r.blocks.length ? list(r.blocks, 'rouge') : '<p class="okline">Rien ne bloque.</p>'}${list(r.warnings, 'orange')}</section>` : `<section><h2>En ligne</h2><p class="muted">${i.publishedAt ? `Publié le ${day(i.publishedAt)}, il y a ${Math.floor((x.now - i.publishedAt) / C.DAY)} jours.` : ''} ${i.statsAt ? `Chiffres notés le ${day(i.statsAt)}` : ''}</p><div class="fields">${field('Vues', 'views', i.views, { num: 1 })}${field('Favoris', 'favs', i.favs, { num: 1 })}</div></section>${salesBlock(i)}`}
      <section><div class="row between"><h2>Marge</h2>${m && m.multiple !== null ? chip(i.origin === 'perso' || m.multiple >= S.settings.minMultiple ? 'vert' : 'orange', '×' + m.multiple.toFixed(1).replace('.', ',')) : ''}</div>
        ${m ? `<dl><dt>Vente</dt><dd>${eur(C.num(i.targetPrice))}</dd><dt>Coût réel</dt><dd>${eur(m.cost ? -m.cost : 0)}</dd><dt>Commission</dt><dd>${a && a.feePct == null ? 'à renseigner' : eur(m.commission ? -m.commission : 0)}</dd><dt>Urssaf</dt><dd>${eur(m.charges ? -m.charges : 0)}</dd><dt class="sum">Net</dt><dd class="sum ${m.net < 0 ? 'neg' : ''}">${eur(m.net)}</dd></dl>` : '<p class="muted">Renseigne achat et prix visé.</p>'}</section>
      <section><div class="row between"><h2>Potentiel</h2>${chip(p.advice.level, p.confidence < 60 ? 'incomplet' : p.score + ' sur 100')}</div><p>${esc(p.advice.text)}</p>
        <ul class="bars">${p.parts.map(z => `<li><span>${z.label}</span><i><b style="width:${z.value === null ? 0 : Math.round(z.value * 100)}%"></b></i><em>${z.value === null ? '?' : Math.round(z.value * 100)}</em></li>`).join('')}</ul></section>
      <section><div class="row between"><h2>Risque</h2>${chip(k.level, k.level + ' ' + k.score)}</div>${k.why.length ? list(k.why.map(w => `${w.message}, +${w.points}`), '') : '<p class="muted">Aucun signal.</p>'}</section>
      <section class="row wrap">${more}<button class="btn small" data-act="copy-item">Dupliquer</button><button class="btn small" data-act="archive">Archiver</button><button class="btn small danger" data-act="delete">Supprimer</button></section>`;
  }
  const refreshLive = () => { const l = $('#live'), i = itemOf(ui.itemId); if (l && i && !l.contains(document.activeElement)) l.innerHTML = livePanel(i); const b = $('#bar'); if (b && i) b.innerHTML = bar(i); };

  /* ---------- Argent ---------- */
  function viewMoney() {
    const now = Date.now(), from = ui.period === 'mois' ? C.startOfMonth(now) : ui.period === 'annee' ? new Date(new Date().getFullYear(), 0, 1).getTime() : 0;
    const base = { accountId: ui.moneyAccount, category: ui.moneyCat, origin: ui.moneyOrigin };
    const f = C.finance(live(S.items), live(S.accounts), S.settings, { ...base, from }), all = C.finance(live(S.items), live(S.accounts), S.settings, base);
    const d = new Date(), ms = Array.from({ length: 6 }, (_, k) => new Date(d.getFullYear(), d.getMonth() - 5 + k, 1)).map(m => ({ label: MONTHS[m.getMonth()], ...(all.byMonth[m.getFullYear() + '-' + String(m.getMonth() + 1).padStart(2, '0')] || { revenue: 0, net: 0 }) }));
    const max = Math.max(1, ...ms.map(m => Math.abs(m.net)));
    const line = (l, v) => `<dt>${l}</dt><dd>${v}</dd>`;
    return `<header class="page"><h1>Argent</h1></header>
      <div class="seg" role="group" aria-label="Période">${[['mois', 'Ce mois'], ['annee', 'Cette année'], ['tout', 'Tout']].map(([k, v]) => `<button data-act="period" data-v="${k}" aria-pressed="${ui.period === k}">${v}</button>`).join('')}</div>
      <section class="hero"><b class="${f.net < 0 ? 'neg' : ''}">${eur(f.net)}</b><p>de bénéfice net sur ${eur(f.revenue)} de ventes</p></section>
      <div class="chart" role="img" aria-label="Bénéfice net des 6 derniers mois">${ms.map((m, k) => `<div class="${k === 5 ? 'now' : ''}"><em>${m.revenue || m.net ? eur(m.net, 0) : ''}</em><i class="${m.net < 0 ? 'neg' : ''}" style="height:${Math.round(Math.abs(m.net) / max * 100)}%"></i><span>${m.label}</span></div>`).join('')}</div>
      ${f.unknown ? `<p class="alert">${f.unknown} vente${f.unknown > 1 ? 's' : ''} sans prix d'achat : le bénéfice est surestimé.</p>` : ''}
      <div class="cols"><section><h2>En détail</h2><dl class="big">${line('Articles vendus', f.sold)}${line('Marge nette', pct(f.rate))}${line('Panier moyen', eur(f.basket))}${line('Temps pour vendre', f.avgDays === null ? '?' : Math.round(f.avgDays) + ' jours')}${line('À garder pour l\'Urssaf', eur(f.charges))}${line(`Argent dans le stock, ${all.unitsHeld} pièces`, eur(all.capital))}</dl></section>
      <section><h2>Par boutique</h2><dl class="big">${live(S.accounts).map(a => { const r = f.byAccount[a.id] || { sold: 0, revenue: 0, net: 0 }; return line(`${esc(a.name)}<small>${r.sold} vendu${r.sold > 1 ? 's' : ''}, ${eur(r.revenue)}</small>`, eur(r.net)); }).join('')}</dl></section></div>
      <h2>Filtrer</h2><div class="filters"><select data-filter="moneyAccount" aria-label="Boutique">${accOpts(ui.moneyAccount, 'Toutes les boutiques')}</select><select data-filter="moneyCat" aria-label="Catégorie">${opts(Object.fromEntries(C.CATEGORIES.map(c => [c, c])), ui.moneyCat, 'Toutes catégories')}</select><select data-filter="moneyOrigin" aria-label="Origine">${opts(C.ORIGINS, ui.moneyOrigin, 'Toutes origines')}</select></div>
      <button class="btn" data-act="csv-items">Exporter en CSV</button>`;
  }

  /* ---------- Boutiques ---------- */
  function viewShops() {
    const x = ctx();
    return `<header class="page row between"><h1>Boutiques</h1><button class="btn primary" data-act="shop-new">Ajouter</button></header>
      ${C.accountsAlert(x.accounts).map(m => `<p class="muted">${esc(m)}</p>`).join('')}
      <div class="grid">${x.accounts.map(a => {
        const c = C.counters(a, x.events, x.now), pl = C.schedule(a, x, 7), rep = C.categoryRepeat(a, x.events, x.items, x.now), f = C.finance(x.items, x.accounts, S.settings, { accountId: a.id });
        return `<section class="shop"><div class="row between"><h3>${esc(a.name)}</h3>${chip(a.status === 'actif' ? 'vert' : 'gris', { actif: 'Active', pause: 'En pause', archive: 'Archivée' }[a.status])}</div>
          <p class="muted">${C.PLATFORMS[a.platform]}, compte ${a.type === 'pro' ? 'professionnel' : 'particulier'}</p>
          <dl><dt>Aujourd'hui</dt><dd>${c.today} sur ${c.quota}</dd><dt>7 derniers jours</dt><dd>${rep.total}</dd><dt>Total postées</dt><dd>${c.total}</dd><dt>Retraits du jour</dt><dd>${c.deletesToday} sur ${a.maxDeletesDay}</dd><dt>Bénéfice net</dt><dd>${eur(f.net)}</dd></dl>
          ${Object.keys(rep.split).length ? `<p class="muted">Sur 7 jours : ${Object.entries(rep.split).map(([k, v]) => `${esc(k)} ${v}`).join(', ')}.</p>` : ''}
          <h4>Planning proposé</h4>${pl.length ? `<ol class="mini">${pl.map(s => `<li><span class="muted">${day(s.at)} à ${hour(s.at)}</span> <button class="link" data-act="open" data-id="${s.item.id}">${esc(s.item.title)}</button></li>`).join('')}</ol>` : '<p class="muted">Aucun article prêt.</p>'}
          <button class="btn small" data-act="shop" data-id="${a.id}">Régler</button></section>`;
      }).join('')}</div>`;
  }
  async function shopDialog(id) {
    const a = id ? accOf(id) : { id: uid(), name: '', platform: 'leboncoin', type: 'pro', status: 'actif', quotaDay: 3, alertDay: 5, spacingHours: 3, maxDeletesDay: 2, feePct: null, feeFixed: null };
    const n = (l, k, h) => `<label class="f"><span>${l}</span><input name="${k}" inputmode="decimal" value="${esc((a[k] ?? '').toString().replace('.', ','))}">${h ? `<small>${h}</small>` : ''}</label>`;
    await dialog(`<h2>${id ? 'Régler la boutique' : 'Nouvelle boutique'}</h2><div class="fields">
      <label class="f wide"><span>Nom</span><input name="name" required value="${esc(a.name)}"></label>
      <label class="f"><span>Plateforme</span><select name="platform">${opts(C.PLATFORMS, a.platform)}</select></label>
      <label class="f"><span>Compte</span><select name="type">${opts({ perso: 'Particulier', pro: 'Professionnel' }, a.type)}</select></label>
      <label class="f"><span>Statut</span><select name="status">${opts({ actif: 'Active', pause: 'En pause', archive: 'Archivée' }, a.status)}</select></label>
      ${n('Annonces par jour', 'quotaDay')}${n('Blocage à', 'alertDay', 'annonces par jour')}${n('Écart minimum, en heures', 'spacingHours')}${n('Retraits par jour', 'maxDeletesDay')}
      ${n('Commission, en %', 'feePct', 'Lis-la sur ta facture')}${n('Frais fixes par vente', 'feeFixed')}</div>
      <div class="row end"><button value="cancel" class="btn" formnovalidate>Retour</button><button value="ok" class="btn primary">Enregistrer</button></div>`, fd => {
      const r = { ...a, name: fd.get('name').trim(), platform: fd.get('platform'), type: fd.get('type'), status: fd.get('status') };
      for (const [k, d] of [['quotaDay', 3], ['alertDay', 5], ['spacingHours', 3], ['maxDeletesDay', 2]]) r[k] = Math.max(1, C.num(fd.get(k)) ?? d);
      for (const k of ['feePct', 'feeFixed']) r[k] = C.num(fd.get(k));
      save('accounts', r).then(render);
    });
  }

  /* ---------- Plus : sauvegarde, réglages, journal ---------- */
  const EVENTS = { cree: 'Créé', statut: 'Étape', publie: 'Publié', retire: 'Retiré', vendu: 'Vendu', rembourse: 'Remboursé', litige: 'Litige', archive: 'Archivé', supprime: 'Supprimé', prix: 'Prix changé' };
  const journal = () => live(S.events).filter(e => !ui.jAccount || e.accountId === ui.jAccount).sort((a, b) => b.at - a.at);
  function viewMore() {
    const s = S.settings, j = journal(), n = (l, k, h) => `<label class="f"><span>${l}</span><input data-set="${k}" inputmode="decimal" value="${esc(s[k].toString().replace('.', ','))}">${h ? `<small>${h}</small>` : ''}</label>`;
    return `<header class="page row between"><h1>Plus</h1><button class="btn" data-act="tab" data-v="boutiques">Mes boutiques</button></header>
      <section><h2>Apparence</h2><div class="seg" role="group" aria-label="Apparence">${[['sombre', 'Sombre'], ['clair', 'Clair'], ['auto', 'Auto']].map(([k, v]) => `<button data-act="theme" data-v="${k}" aria-pressed="${(s.theme || 'sombre') === k}">${v}</button>`).join('')}</div></section>
      <section><h2>Sauvegarde et iPhone</h2><p>Chaque appareil garde ses propres données. Pour passer du PC à l'iPhone, enregistre le fichier ici puis ouvre-le là-bas. La version la plus récente de chaque fiche gagne.</p>
        <p class="muted">${s.lastBackupAt ? `Dernière sauvegarde le ${day(s.lastBackupAt)} à ${hour(s.lastBackupAt)}.` : 'Aucune sauvegarde pour l\'instant.'}</p>
        <div class="row wrap"><button class="btn primary" data-act="backup">Sauvegarder</button><label class="btn file">Ouvrir une sauvegarde<input type="file" accept=".json,application/json" data-import></label></div></section>
      <section><h2>Réglages</h2><div class="fields three">${n('Urssaf, en %', 'urssaf', '12,3 % pour la vente en 2026')}${n('Formation, en %', 'cfp')}${n('Emballage par envoi, en €', 'packaging')}${n('Marge minimum, ×', 'minMultiple')}${n('Annonce morte après, en jours', 'deadDays')}${n('Rappel de sauvegarde, en jours', 'backupEveryDays')}</div>
        <label class="check"><input type="checkbox" data-set="liberatoire"${s.liberatoire ? ' checked' : ''}><span>Versement libératoire de l'impôt, 1 % en plus</span></label></section>
      <section><div class="row between"><h2>Journal</h2><button class="btn small" data-act="csv-log">Exporter en CSV</button></div>
        <select data-filter="jAccount" aria-label="Boutique">${accOpts(ui.jAccount, 'Toutes les boutiques')}</select>
        ${j.length ? `<ul class="log">${j.slice(0, 100).map(e => `<li><time>${day(e.at)} ${hour(e.at)}</time><span><b>${EVENTS[e.type] || esc(e.type)}</b> ${esc(e.title || 'Sans titre')}<small>${esc([e.before && e.after && e.before !== e.after ? `${e.before}, puis ${e.after}` : '', e.reason].filter(Boolean).join('. '))}</small></span></li>`).join('')}</ul>${j.length > 100 ? `<p class="muted">Les 100 dernières sur ${j.length}. Le CSV contient tout.</p>` : ''}` : '<p class="muted">Vide pour l\'instant.</p>'}</section>
      ${S.items.some(i => i.demo && !i.deleted) ? '<button class="btn danger" data-act="demo-del">Effacer l\'exemple</button>' : ''}`;
  }

  /* ---------- Fichiers ---------- */
  async function deliver(files, title) {
    try { if (navigator.canShare && navigator.canShare({ files }) && /iPhone|iPad|Android/.test(navigator.userAgent + (navigator.maxTouchPoints > 1 && navigator.platform === 'MacIntel' ? 'iPad' : ''))) { await navigator.share({ files, title }); return true; } }
    catch (e) { if (e.name === 'AbortError') return false; }
    for (const f of files) { const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30e3); await new Promise(r => setTimeout(r, 250)); }
    return true;
  }
  const csvCell = v => { let s = (v ?? '').toString(); if (/^[=+\-@\t]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const csv = (name, r) => deliver([new File(['\ufeff' + r.map(l => l.map(csvCell).join(';')).join('\r\n')], name, { type: 'text/csv' })], name);
  const b64 = buf => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1] || ''); r.readAsDataURL(new Blob([buf])); });
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
  async function backup() {
    toast('Préparation de la sauvegarde');
    const blobs = [], keep = new Set(live(S.photos).map(p => p.id));
    for (const b of await DB.all('blobs')) if (keep.has(b.id)) blobs.push({ id: b.id, type: b.type, b64: await b64(b.data) });
    const data = JSON.stringify({ app: 'qg-revente', version: 1, exportedAt: Date.now(), items: S.items, accounts: S.accounts, events: S.events, photos: S.photos, settings: S.settings, blobs });
    const file = new File([data], `qg-revente-${iso(Date.now())}.json`, { type: 'application/json' });
    const go = await ask('Sauvegarde prête', `<p>${live(S.items).length} articles, ${blobs.length} photos, ${(file.size / 1e6).toFixed(1).replace('.', ',')} Mo. Garde le fichier dans un dossier privé.</p>`, 'Enregistrer le fichier');
    if (go && await deliver([file], file.name)) { S.settings.lastBackupAt = Date.now(); await saveSettings(); render(); toast('Sauvegarde créée'); }
  }
  async function restore(file) {
    let d; try { d = JSON.parse(await file.text()); } catch (e) { return toast('Ce fichier n\'est pas une sauvegarde.', null, true); }
    if (d.app !== 'qg-revente' || d.version !== 1) return toast('Ce fichier n\'est pas une sauvegarde du QG.', null, true);
    if (!await ask('Ouvrir cette sauvegarde ?', `<p>Elle date du ${day(d.exportedAt)} et contient ${(d.items || []).filter(i => !i.deleted).length} articles. Elle sera fusionnée avec cet appareil, rien n'est effacé.</p>`, 'Fusionner')) return;
    // Les 4 boutiques créées au premier lancement ont le même identifiant partout : pas de doublons.
    let n = 0;
    for (const s of ['accounts', 'items', 'events', 'photos']) { const r = C.mergeRecords(S[s], Array.isArray(d[s]) ? d[s] : []); S[s] = r.all; await DB.putMany(s, r.changed); if (s === 'items') n = r.changed.length; }
    const have = new Set((await DB.all('blobs')).map(b => b.id));
    for (const b of d.blobs || []) if (!have.has(b.id)) await DB.put('blobs', { id: b.id, type: /^image\/(jpeg|png|webp|gif|heic|heif)$/.test(b.type) ? b.type : 'image/jpeg', data: unb64(b.b64) });
    if (!S.settings.lastBackupAt && d.settings) { for (const k of Object.keys(C.DEFAULT_SETTINGS)) if (typeof d.settings[k] === typeof C.DEFAULT_SETTINGS[k]) S.settings[k] = d.settings[k]; await saveSettings(); }
    render(); toast(`${n} article${n > 1 ? 's' : ''} mis à jour`);
  }
  async function upload(files, kind) {
    const i = itemOf(ui.itemId); let ok = 0;
    for (const f of files) {
      try {
        const id = uid(), used = live(S.photos).filter(p => p.itemId === i.id && p.kind === 'annonce' && !!p.ia === (kind === 'ia')).map(p => p.slot);
        const r = kind === 'reelle' ? await Photo.clean(f) : kind === 'ia' ? await Photo.keep(f) : { data: await f.arrayBuffer(), type: f.type || 'image/jpeg' };
        await DB.put('blobs', { id, data: r.data, type: r.type });
        await save('photos', { id, itemId: i.id, kind: kind === 'preuve' ? 'preuve' : 'annonce', ia: kind === 'ia', slot: kind !== 'preuve' ? (['face', 'trois_quarts', 'detail'].find(s => !used.includes(s)) || 'autre') : null, hash: r.hash || null, name: kind === 'preuve' ? f.name : '', createdAt: Date.now() });
        ok++;
      } catch (e) { toast(e.message, null, true); }
    }
    if (ok && kind !== 'preuve' && i.ownPhotos) { i.ownPhotos = false; await save('items', i); }
    keepScroll(render); if (ok) toast(kind === 'reelle' ? `${ok} photo${ok > 1 ? 's' : ''} nettoyée${ok > 1 ? 's' : ''}` : kind === 'ia' ? 'Photo IA ajoutée, compare-la avec l\'article' : 'Preuve ajoutée');
  }
  function claudePrompt(i) {
    const facts = [['Article', i.title], ['Catégorie', i.category], ['État', i.condition], ['Marque', i.brand], ['Taille', i.size], ['Dimensions', i.dimensions], ['Matière', i.material], ['Couleur', i.color], ['Défaut', i.defects]].filter(f => f[1]).map(f => `${f[0]} : ${f[1]}`).join('\n');
    return `Écris un titre de 20 à 70 caractères, une description courte et 5 hashtags pour cette annonce de vente.\nUtilise seulement ces faits. S'il manque une information utile, demande-la moi au lieu de l'inventer.\n\n${facts}\n\nRègles : aucune promesse de délai d'envoi, aucune parenthèse, aucun tiret long, aucun crochet, pas de « bonjour » ni « je vends », pas de formule publicitaire, défauts cités clairement, aucune marque non citée ci-dessus.`;
  }

  /* ---------- Actions ---------- */
  const blank = () => { const a = live(S.accounts).find(x => x.status === 'actif') || live(S.accounts)[0]; return { id: uid(), status: 'brouillon', origin: 'occasion', accountId: a ? a.id : '', halal: 'doute', qty: 1, sales: [], checks: {}, season: [], createdAt: Date.now(), title: '' }; };
  const cur = () => itemOf(ui.itemId);
  const step = (status, msg, patch) => change(cur(), { status, ...patch }, 'statut', '', msg);
  const A = {
    tab(b) { swap(() => { ui.tab = b.dataset.v; ui.itemId = null; }); },
    sec(b) { ui.sec = b.dataset.v; render(); scrollTo(0, 0); },
    see() { ui.sec = 'controle'; render(); scrollTo(0, 0); $('#live .notes') && $('#live .notes').scrollIntoView({ block: 'nearest' }); },
    async theme(b) { S.settings.theme = b.dataset.v; applyTheme(); await saveSettings(); keepScroll(render); },
    paste: pasteStats, market: pasteMarket,
    'ia-face': () => iaPrompt('face'), 'ia-tq': () => iaPrompt('trois_quarts'),
    async decor() { const i = cur(); i.decor = C.nextDecor(i, S.items); i.decorAt = Date.now(); await save('items', i); keepScroll(render); },
    status(b) { ui.status = b.dataset.v; render(); }, period(b) { ui.period = b.dataset.v; render(); },
    open(b) { ui.back = scrollY; const i = itemOf(b.dataset.id); swap(() => { ui.tab = 'articles'; ui.itemId = b.dataset.id; ui.sec = i && ['publie', 'pret', 'litige', 'vendu'].includes(i.status) ? 'controle' : 'fiche'; }); },
    back() { ui.itemId = null; render(); scrollTo(0, ui.back || 0); ui.back = 0; },
    async new() { const i = blank(); await save('items', i); await log('cree', i); ui.tab = 'articles'; ui.itemId = i.id; ui.sec = 'fiche'; ui.back = 0; render(); scrollTo(0, 0); $('[data-k=title]').focus(); },
    async month(b) { const i = cur(), v = b.dataset.v; let s = new Set(i.season || []); if (v === 'all') s = s.size === 12 ? new Set() : new Set(MONTHS.map((_, k) => k + 1)); else s.has(+v) ? s.delete(+v) : s.add(+v); i.season = [...s].sort((x, y) => x - y); await save('items', i); keepScroll(render); },
    'to-sourcing': () => step('sourcing', 'Passé en sourcing'), 'to-draft': () => step('brouillon', 'Passé en brouillon'),
    ordered: () => step('commande', 'Commande notée', { orderedAt: cur().orderedAt || Date.now() }),
    received: () => step('brouillon', 'Reçu, passé en brouillon', { receivedAt: Date.now() }),
    'to-ready'() { if (!C.readiness(cur(), ctx()).blocks.length) step('pret', 'Prêt à publier'); },
    async publish() {
      const i = cur(), x = ctx(), r = C.readiness(i, x), a = accOf(i.accountId), t = a ? C.timing(a, x.events, x.now) : { blocks: [], warnings: [] }, b = [...r.blocks, ...t.blocks], w = [...r.warnings, ...t.warnings];
      if (b.length) return ask('Pas encore', list(b, 'rouge'), 'Compris');
      if (!await ask('Annonce mise en ligne ?', `<p>Confirme seulement si elle est déjà publiée sur ${esc(a.name)}.</p>${list(w, 'orange')}`, 'Oui, publiée')) return;
      change(i, { status: 'publie', publishedAt: Date.now(), views: null, favs: null, statsAt: null }, 'publie', eur(C.num(i.targetPrice)), 'Publié, le minuteur démarre');
    },
    async sell() {
      const i = cur(); let sale;
      await dialog(`<h2>Vente</h2><div class="fields"><label class="f"><span>Prix encaissé</span><input name="price" inputmode="decimal" required value="${esc((i.targetPrice ?? '').toString().replace('.', ','))}"></label><label class="f"><span>Frais à ta charge</span><input name="fees" inputmode="decimal" value="0"></label><label class="f"><span>Date</span><input type="date" name="date" value="${iso(Date.now())}"></label></div><p class="err" hidden>Écris un prix, par exemple 14,50.</p><div class="row end"><button value="cancel" class="btn" formnovalidate>Retour</button><button value="ok" class="btn primary">Enregistrer</button></div>`, fd => {
        const p = C.num(fd.get('price')); if (p === null || p < 0) { $('#dialog .err').hidden = false; return false; }
        sale = { id: uid(), price: p, fees: C.num(fd.get('fees')) || 0, date: fd.get('date') === iso(Date.now()) ? Date.now() : fromIso(fd.get('date')) || Date.now(), listedAt: i.publishedAt || null, accountId: i.accountId };
      });
      if (!sale) return;
      const n = { ...i, sales: [...(i.sales || []), sale] }, left = C.remaining(n);
      change(i, { sales: n.sales, status: left ? 'publie' : 'vendu' }, 'vendu', eur(sale.price), left ? `Vendu, il en reste ${left}` : 'Vendu');
    },
    async refund(b) {
      const i = cur(); let mode;
      await dialog('<h2>Rembourser</h2><p>L\'article est-il revenu chez toi ?</p><label class="check"><input type="radio" name="m" value="retour" checked><span>Oui, il retourne en stock</span></label><label class="check"><input type="radio" name="m" value="perdu"><span>Non, il est perdu</span></label><div class="row end"><button value="cancel" class="btn">Retour</button><button value="ok" class="btn primary">Enregistrer</button></div>', fd => { mode = fd.get('m'); });
      if (!mode) return;
      const sales = i.sales.map(s => s.id === b.dataset.id ? { ...s, refund: mode } : s);
      change(i, { sales, status: mode === 'retour' && i.status === 'vendu' ? 'brouillon' : i.status }, 'rembourse', mode === 'retour' ? 'Article revenu' : 'Article perdu', 'Remboursement noté');
    },
    async redo() {
      const i = cur(), a = accOf(i.accountId), r = a ? C.canRemove(i, a, ctx().events, Date.now()) : { blocks: [], warnings: [] };
      if (r.blocks.length) return ask('Garde-la en ligne', list(r.blocks, 'rouge'), 'Compris');
      if (!await ask('Retirer et refaire', `<p>Supprime d'abord l'annonce sur ${esc(a ? a.name : 'la plateforme')} : une seule annonce par article. La fiche repasse en brouillon pour changer photos, titre ou prix.</p>${list(r.warnings, 'orange')}`, 'C\'est retiré')) return;
      change(i, { status: 'brouillon', previous: { title: i.title, price: i.targetPrice }, redone: (i.redone || 0) + 1, publishedAt: null }, 'retire', 'À refaire', 'Repassé en brouillon');
    },
    dispute: () => change(cur(), { status: 'litige' }, 'litige', '', 'Litige ouvert'),
    settle() { const i = cur(); change(i, { status: C.remaining(i) ? 'publie' : 'vendu' }, 'statut', 'Litige réglé', 'Litige réglé'); },
    async 'copy-item'() { const o = cur(), i = { ...structuredClone(o), id: uid(), status: 'brouillon', sales: [], publishedAt: null, statsAt: null, views: null, favs: null, previous: null, redone: 0, ownPhotos: false, createdAt: Date.now(), title: (o.title || '') + ' copie' }; delete i.demo; await save('items', i); await log('cree', i, 'Copie de ' + o.title); ui.itemId = i.id; render(); scrollTo(0, 0); toast('Copie créée, sans les photos'); },
    archive: () => change(cur(), { status: 'archive' }, 'archive', '', 'Archivé'),
    async delete() { const i = cur(); if (!await ask('Supprimer cet article ?', '<p>Il disparaît des listes et des calculs. Pour garder l\'historique des ventes, archive-le plutôt.</p>', 'Supprimer', true)) return; ui.itemId = null; change(i, { deleted: true }, 'supprime', '', 'Article supprimé'); },
    async describe() { const i = cur(); if ((i.description || '').trim() && !await ask('Remplacer la description ?', '<p>Le texte actuel sera remplacé.</p>', 'Remplacer')) return; i.description = C.buildDescription(i, S.photos); await save('items', i); keepScroll(render); },
    prompt: () => copy(claudePrompt(cur()), 'Texte pour Claude'),
    'copy-title': () => copy(cur().title || '', 'Titre'), 'copy-desc': () => copy([cur().description, cur().hashtags].filter(Boolean).join('\n\n'), 'Description'),
    async 'share-photos'() {
      const i = cur(), order = Object.keys(C.PHOTO_SLOTS), l = live(S.photos).filter(p => p.itemId === i.id && p.kind === 'annonce').sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot));
      if (!l.length) return toast('Aucune photo sur cette fiche.', null, true);
      const files = []; for (const [n, p] of l.entries()) { const b = await DB.get('blobs', p.id); if (b) files.push(new File([b.data], `${C.slug(i.title)}-${n + 1}.${b.type === 'image/png' ? 'png' : b.type === 'image/webp' ? 'webp' : 'jpg'}`, { type: b.type })); }
      deliver(files, i.title);
    },
    async 'photo-del'(b) { const p = S.photos.find(x => x.id === b.dataset.id); p.deleted = true; await save('photos', p); keepScroll(render); toast('Photo retirée', async () => { p.deleted = false; await save('photos', p); keepScroll(render); }); },
    shop: b => shopDialog(b.dataset.id), 'shop-new': () => shopDialog(), backup,
    'csv-log': () => csv('journal.csv', [['Date', 'Boutique', 'Action', 'Article', 'Motif', 'Avant', 'Après'], ...journal().map(e => [new Date(e.at).toLocaleString('fr-FR'), (accOf(e.accountId) || {}).name, EVENTS[e.type] || e.type, e.title, e.reason, e.before, e.after])]),
    'csv-items': () => csv('articles.csv', [['Titre', 'Boutique', 'Statut', 'Origine', 'Catégorie', 'Quantité', 'Reste', 'Coût unitaire', 'Prix visé', 'Marge nette', 'Ventes', 'Net réel'], ...live(S.items).map(i => { const a = accOf(i.accountId), m = C.margin(i, i.targetPrice, a, S.settings), z = v => v === null || v === undefined ? '' : C.round2(v).toString().replace('.', ','); const f = C.finance([i], live(S.accounts), S.settings); return [i.title, a && a.name, C.STATUSES[i.status], C.ORIGINS[i.origin], i.category, C.quantity(i), C.remaining(i), z(C.unitCost(i)), z(C.num(i.targetPrice)), z(m && m.net), z(f.revenue), z(f.net)]; })]),
    demo: loadDemo,
    async 'demo-del'() { if (!await ask('Effacer l\'exemple ?', '<p>Seuls les articles de démonstration partent.</p>', 'Effacer', true)) return; const ids = new Set(S.items.filter(i => i.demo).map(i => i.id)); for (const i of S.items.filter(i => i.demo)) await save('items', { ...i, deleted: true }); for (const e of S.events.filter(e => ids.has(e.itemId))) await save('events', { ...e, deleted: true }); render(); toast('Exemple effacé'); }
  };
  async function iaPrompt(slot) {
    const i = cur();
    if (!i.decor) { i.decor = C.nextDecor(i, S.items); i.decorAt = Date.now(); await save('items', i); keepScroll(render); }
    copy(C.photoPrompt(i, i.decor, slot), 'Demande photo');
  }
  const pasteBox = (title, help, ph) => `<h2>${title}</h2><p class="muted">${help}</p><label class="f"><span>Texte copié</span><textarea name="t" rows="7" placeholder="${ph}"></textarea></label><p class="err" hidden>Aucun prix trouvé dans ce texte.</p><div class="row end"><button value="cancel" class="btn" formnovalidate>Retour</button><button value="ok" class="btn primary">Lire le texte</button></div>`;
  const askPaste = async (...a) => { let r = null; await dialog(pasteBox(...a), fd => { r = C.parsePaste(fd.get('t')); if (!r.length) { $('#dialog .err').hidden = false; r = null; return false; } }); return r; };
  async function pasteMarket() {
    const i = cur(), r = await askPaste('Prix du marché', 'Cherche un article proche sur Vinted, sélectionne tout, copie, puis colle ici.', 'Plateau laiton, Bon état, 12,00 €');
    if (!r) return;
    const m = C.median(r.map(x => x.price)), min = Math.min(...r.map(x => x.price)), max = Math.max(...r.map(x => x.price));
    if (!await ask(`${price(m)} au milieu`, `<p>${r.length} annonce${r.length > 1 ? 's' : ''} lue${r.length > 1 ? 's' : ''}, de ${price(min)} à ${price(max)}. Ce sont des prix demandés, pas des ventes.</p>`, 'Utiliser ce prix')) return;
    i.marketPrice = m; await save('items', i); keepScroll(render); toast('Prix du marché noté');
  }
  async function pasteStats() {
    const r = await askPaste('Coller depuis Vinted', 'Ouvre ton dressing sur Vinted, sélectionne tout, copie, puis colle ici. L\'app lit prix, vues et favoris.', 'Veste en jean, 18,00 €, 120 vues, 6 favoris');
    if (!r) return;
    const pub = live(S.items).filter(i => i.status === 'publie'), used = new Set();
    const guess = x => { const c = pub.filter(i => !used.has(i.id)).map(i => ({ i, s: C.similarity(i.title, x.title) + (C.num(i.targetPrice) === x.price ? 0.3 : 0) })).sort((a, b) => b.s - a.s)[0]; if (c && c.s >= 0.6) { used.add(c.i.id); return c.i.id; } return ''; };
    const l = r.slice(0, 60).map(x => ({ ...x, to: guess(x) })); let pick = null;
    await dialog(`<h2>${l.length} annonce${l.length > 1 ? 's' : ''} lue${l.length > 1 ? 's' : ''}</h2><p class="muted">Vérifie à quel article va chaque ligne.</p><ul class="match">${l.map((x, k) => `<li><span><strong>${esc(x.title || 'Sans titre')}</strong><small>${price(x.price)}${x.views !== null ? `, ${x.views} vues` : ''}${x.favs !== null ? `, ${x.favs} favoris` : ''}</small></span><select name="m${k}" aria-label="Article"><option value="">Ignorer</option><option value="+"${x.to || !x.title ? '' : ' selected'}>Nouvel article</option>${pub.map(i => `<option value="${i.id}"${i.id === x.to ? ' selected' : ''}>${esc(i.title || 'Sans titre')}</option>`).join('')}</select></li>`).join('')}</ul><div class="row end"><button value="cancel" class="btn" formnovalidate>Retour</button><button value="ok" class="btn primary">Enregistrer</button></div>`, fd => { pick = l.map((x, k) => ({ ...x, to: fd.get('m' + k) })); });
    if (!pick) return;
    let up = 0, add = 0; const v = live(S.accounts).find(a => a.platform === 'vinted' && a.status === 'actif');
    for (const x of pick) {
      if (x.to === '+') { const i = { ...blank(), title: x.title, targetPrice: x.price, status: 'publie', publishedAt: null, views: x.views, favs: x.favs, statsAt: x.views !== null || x.favs !== null ? Date.now() : null }; if (v) i.accountId = v.id; await save('items', i); await log('cree', i, 'Collé depuis Vinted'); add++; }
      else if (x.to) { const i = itemOf(x.to); if (x.views !== null) i.views = x.views; if (x.favs !== null) i.favs = x.favs; if (x.views !== null || x.favs !== null) i.statsAt = Date.now(); await save('items', i); up++; }
    }
    render(); toast(`${up} mis à jour, ${add} ajouté${add > 1 ? 's' : ''}`);
  }
  async function loadDemo() {
    const n = Date.now(), d = C.DAY, base = { ...blank(), demo: true, halal: 'ok', condition: 'Neuf', source: 'AliExpress', supplierDays: 14, safetyDays: 4, checks: { stock: true, reviews: true, quality: true } };
    const mk = o => ({ ...structuredClone(base), id: uid(), createdAt: n, ...o }), L = 'acc-leboncoin', V = 'acc-vinted', B = 'acc-boutique', src = { origin: 'neuf_stock' };
    const sale = (p, ago, pub) => ({ id: uid(), price: p, fees: 0, date: n - ago * d, listedAt: n - pub * d });
    const items = [
      mk({ ...src, title: 'Brûle-encens en métal doré', category: 'Maison et décoration', accountId: L, status: 'publie', qty: 10, buyPrice: 4, buyFees: 2, targetPrice: 15, marketPrice: 16, demand: 'forte', season: [1, 2, 3], receivedAt: n - 40 * d, publishedAt: n - 22 * d, statsAt: n, views: 140, favs: 6, sales: [sale(15, 2, 22), sale(14, 12, 22), sale(15, 34, 45)], description: 'État : Neuf\nMatière : Métal\nDéfaut : aucun repéré' }),
      mk({ ...src, title: 'Plateau rond en rotin 30 cm', category: 'Cuisine et table', accountId: B, status: 'commande', qty: 6, buyPrice: 5.5, buyFees: 9, targetPrice: 22, marketPrice: 24, demand: 'moyenne', orderedAt: n - 20 * d }),
      mk({ title: 'Veste en jean bleu brut taille M', category: 'Vêtements', accountId: V, origin: 'perso', status: 'brouillon', condition: 'Très bon état', buyPrice: 0, targetPrice: 18, marketPrice: 20, demand: 'moyenne', season: [3, 4, 5, 9, 10], size: 'M', description: 'État : Très bon état\nTaille : M\nDéfaut : aucun repéré' }),
      mk({ title: 'Sac banane en toile noire', category: 'Sacs et accessoires', accountId: V, status: 'brouillon', condition: 'Bon état', buyPrice: 3, buyFees: 0.5, targetPrice: 12, marketPrice: 13, demand: 'moyenne', season: [4, 5, 6, 7, 8], color: 'Noir', defects: 'petite marque au dos', description: 'État : Bon état\nCouleur : Noir\nDéfaut : petite marque au dos' })
    ];
    for (const i of items) await save('items', i);
    for (const [i, ago] of [[items[0], 22]]) await save('events', { id: uid(), type: 'publie', at: n - ago * d, accountId: i.accountId, itemId: i.id, title: i.title, reason: '15,00 €', before: 'Prêt à publier', after: 'Publié' });
    render(); toast('Exemple chargé, efface-le dans Plus');
  }

  const day2 = matchMedia('(prefers-color-scheme:light)');
  function applyTheme() {
    const t = S.settings.theme || 'sombre', v = t === 'auto' ? (day2.matches ? 'clair' : 'sombre') : t;
    document.documentElement.dataset.theme = v;
    $('meta[name=theme-color]').content = v === 'clair' ? '#ffffff' : '#000000';
  }
  day2.addEventListener('change', applyTheme);

  /* ---------- Rendu et évènements ---------- */
  function swap(fn) {
    const go = () => { fn(); render(); scrollTo(0, 0); };
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion:reduce)').matches) document.startViewTransition(go); else go();
  }
  function keepScroll(fn) { const y = scrollY; fn(); scrollTo(0, y); }
  const VIEWS = { jour: viewDay, articles: () => ui.itemId ? viewItem() : viewItems(), argent: viewMoney, boutiques: viewShops, plus: viewMore };
  function render() {
    view().innerHTML = VIEWS[ui.tab](); hydrate(view());
    document.body.classList.toggle('in-item', !!$('.editor'));
    document.querySelectorAll('nav [data-act=tab]').forEach(b => b.setAttribute('aria-current', b.dataset.v === ui.tab ? 'page' : 'false'));
  }
  const NUMERIC = new Set(['qty', 'buyPrice', 'buyFees', 'targetPrice', 'marketPrice', 'supplierDays', 'safetyDays', 'views', 'favs']);
  const timers = new Map();
  function onField(el, done) {
    const i = cur(); if (!i) return;
    const k = el.dataset.k, v = el.type === 'checkbox' ? el.checked : el.type === 'date' ? fromIso(el.value) : NUMERIC.has(k) ? C.num(el.value) : el.value;
    if (k.startsWith('checks.')) i.checks = { ...i.checks, [k.slice(7)]: v };
    else {
      if (k === 'targetPrice' && done && i.status === 'publie' && i.loggedPrice !== v) { log('prix', i, '', eur(i.loggedPrice ?? null), eur(v)); i.loggedPrice = v; }
      i[k] = v;
    }
    if (k === 'views' || k === 'favs') i.statsAt = Date.now();
    if (k === 'title') $('#h-title').textContent = v || 'Nouvel article';
    clearTimeout(timers.get(i.id)); timers.set(i.id, setTimeout(() => save('items', i), done ? 0 : 400));
    if (done && ['origin', 'halal'].includes(k)) keepScroll(render); else refreshLive();
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled && A[b.dataset.act]) { e.preventDefault(); A[b.dataset.act](b); } });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'q') { ui.q = t.value; $('#rows').innerHTML = rows(); hydrate($('#rows')); }
    else if (t.dataset.k && t.tagName !== 'SELECT' && t.type !== 'checkbox') onField(t, false);
  });
  document.addEventListener('focusin', e => { const i = cur(); if (i && e.target.dataset.k === 'targetPrice') i.loggedPrice = C.num(i.targetPrice); });
  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.k) onField(t, true);
    else if (t.dataset.filter) { ui[t.dataset.filter] = t.value; render(); }
    else if (t.dataset.slot) { const p = S.photos.find(x => x.id === t.dataset.slot); p.slot = t.value; await save('photos', p); refreshLive(); }
    else if (t.dataset.upload) { const f = [...t.files]; t.value = ''; await upload(f, t.dataset.upload); }
    else if ('import' in t.dataset) { const f = t.files[0]; t.value = ''; if (f) restore(f); }
    else if (t.dataset.set) { const k = t.dataset.set; S.settings[k] = t.type === 'checkbox' ? t.checked : Math.max(0, C.num(t.value) ?? C.DEFAULT_SETTINGS[k]); await saveSettings(); toast('Réglage enregistré'); }
  });
  // Vues et favoris sont dans le panneau : on le rafraîchit quand on en sort.
  document.addEventListener('focusout', e => { if ($('#live') && $('#live').contains(e.target)) setTimeout(refreshLive, 50); });
  setInterval(() => { document.querySelectorAll('[data-until]').forEach(b => { const r = b.dataset.until - Date.now(); if (r <= 0) render(); else b.textContent = C.duration(r); }); }, 20e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ui.tab === 'jour') render(); });

  async function start() {
    ui.persistent = await DB.open();
    for (const s of ['items', 'accounts', 'events', 'photos']) S[s] = await DB.all(s);
    const st = await DB.get('kv', 'settings'); if (st) { Object.assign(S.settings, st); delete S.settings.id; }
    if (!S.accounts.length) {
      const base = { status: 'actif', quotaDay: 3, alertDay: 5, spacingHours: 3, maxDeletesDay: 2, feePct: null, feeFixed: null, updatedAt: 1 };
      S.accounts = [
        { ...base, id: 'acc-vinted', name: 'Vinted', platform: 'vinted', type: 'perso', feePct: 0 },
        { ...base, id: 'acc-leboncoin', name: 'Leboncoin Pro', platform: 'leboncoin', type: 'pro' },
        { ...base, id: 'acc-ebay', name: 'eBay', platform: 'ebay', type: 'pro' },
        { ...base, id: 'acc-boutique', name: 'Ma boutique', platform: 'boutique', type: 'pro' }];
      await DB.putMany('accounts', S.accounts);
    }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    applyTheme(); render();
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  start();
})();
