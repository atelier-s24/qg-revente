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

  const VERSION = '5.4';
  const S = { items: [], accounts: [], events: [], photos: [], texts: [], settings: { ...C.DEFAULT_SETTINGS } };
  const ui = { tab: 'jour', itemId: null, q: '', status: 'actifs', account: '', period: 'mois', moneyAccount: '', moneyCat: '', moneyOrigin: '', jAccount: '', persistent: true, sec: 'fiche', sel: null, parcel: 'a_envoyer', msgItem: '', offer: '', last: false, lot: [], year: new Date().getFullYear(), step: 'mois', flow: 1, manual: false, ticks: new Set(), allActs: false, busy: '', batch: null, buyer: '', reply: '', sort: 'recent', table: false, skip: new Set(), touring: false };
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
  const cover = id => live(S.photos).filter(p => p.itemId === id && p.kind === 'annonce').sort((a, b) => !!a.ia - !!b.ia || (b.slot === 'face') - (a.slot === 'face'))[0];
  const BOX = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/></svg>';
  const pic = (id, c) => { const p = cover(id); return p ? `<img class="${c}" data-photo="${p.id}" alt="">` : `<span class="${c} empty">${BOX}</span>`; };
  const price = n => n === null ? '?' : n.toLocaleString('fr-FR', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' €';

  /* ---------- Aujourd'hui ---------- */
  const CAM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z"/></svg>';
  const I = {
    lot: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4.5h11.500V16H8zM4.500 8v11.500H16M11 13l2.500-3 2 2 1.500-1.500"/></svg>',
    scan: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.500 8.500v-4h4M15.500 4.500h4v4M19.500 15.500v4h-4M8.500 19.500h-4v-4M8 12h8"/></svg>',
    msg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.500 5.500h15v10H11l-4 3.500v-3.500H4.500z"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h9M4.5 12h6M4.5 17h5M14 11.500v8l6-4z"/></svg>', up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 16.5l5-5 3.500 3.500 6.500-7M14.500 8h5v5"/></svg>', spark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4l1.800 5.200L19 11l-5.200 1.800L12 18l-1.800-5.200L5 11l5.200-1.800zM18.500 16v4M16.500 18h4"/></svg>'
  };
  const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;
  const shotsInput = (kind, multiple) => `<input type="file" accept="image/*" ${multiple === false ? '' : 'multiple '}data-shot="${kind}">`;
  const aiCard = () => AI.on() ? '' : `<button class="plug" data-act="tab" data-v="ia"><span class="ico">${I.spark}</span><span><strong>Branche l'IA gratuite</strong><small>3 minutes, une seule fois. Ensuite les annonces s'écrivent seules.</small></span></button>`;
  const batchBox = () => ui.batch ? `<div class="batch" id="batch"><p><b>L'IA écrit tes annonces</b> <span>${ui.batch.done} sur ${ui.batch.total}</span></p><i><b style="width:${Math.round(ui.batch.done / ui.batch.total * 100)}%"></b></i></div>` : '';
  const lastMonths = (all, n) => { const d = new Date(); return Array.from({ length: n }, (_, k) => new Date(d.getFullYear(), d.getMonth() - n + 1 + k, 1)).map(m => ({ label: MONTHS[m.getMonth()], ...(all.byMonth[m.getFullYear() + '-' + String(m.getMonth() + 1).padStart(2, '0')] || { revenue: 0, net: 0 }) })); };
  function viewDay() {
    const x = ctx(), now = x.now, hint = installHint();
    if (!x.items.length) return `${hint}<header class="page first"><h1>Tu prends la photo, l'annonce s'écrit.</h1></header><button class="hero-btn" data-act="start">${CAM}<span>Vendre un article</span></button>${aiCard()}
      <ul class="quick two-up"><li><button data-act="many"><span class="ico">${I.lot}</span><strong>Préparer un lot</strong><small>20 photos, 5 annonces</small></button></li><li><label><span class="ico">${I.scan}</span><strong>Lire mon Vinted</strong><small>Depuis tes captures d'écran</small>${shotsInput('shop')}</label></li></ul>
      <p class="center"><button class="link" data-act="demo">Voir avec un exemple</button></p>`;
    const a = C.audit(x), f = C.finance(x.items, x.accounts, S.settings, { from: C.startOfMonth(now) }), all = C.finance(x.items, x.accounts, S.settings, {});
    const drafts = x.items.filter(i => ['brouillon', 'controle', 'pret'].includes(i.status)).sort((p, q) => (q.status === 'pret') - (p.status === 'pret') || (q.updatedAt || 0) - (p.updatedAt || 0));
    const pub = x.items.filter(i => i.status === 'publie'), sum = k => pub.reduce((t, i) => t + (C.num(i[k]) || 0), 0), views = sum('views'), favs = sum('favs');
    const value = pub.reduce((t, i) => t + (C.num(i.targetPrice) || 0) * C.remaining(i), 0), ship = C.shipments(x.items, now).filter(p => p.state === 'a_envoyer').length;
    // Une seule ligne pour toutes les annonces sans chiffres, au lieu d'une par article.
    const blind = a.actions.filter(t => t.kind === 'Chiffres'), acts = a.actions.filter(t => t.kind !== 'Chiffres' && !(t.kind === 'Sauvegarde' && x.items.length < 3));
    if (blind.length) acts.push({ level: 'gris', kind: 'Vues et favoris', message: `${plural(blind.length, 'annonce')} sans chiffres récents`, detail: 'Fais une capture de ton dressing, l\'appli la lit.', act: 'shots' });
    const row = t => `<li class="${t.level}"><button ${t.act ? `data-act="${t.act}"` : t.go ? `data-act="tab" data-v="${t.go}"` : t.itemId ? `data-act="open" data-id="${t.itemId}"` : 'data-act="backup"'}>${t.itemId ? pic(t.itemId, 'mini-pic') : `<span class="mini-pic empty">${BOX}</span>`}<span class="t"><em>${esc(t.kind)}</em><strong>${esc(t.message)}</strong><span>${esc(t.detail)}</span></span></button></li>`;
    const todo = tourSteps().length, shown = ui.allActs ? acts : acts.slice(0, 4), ms = lastMonths(all, 6), max = Math.max(1, ...ms.map(m => Math.abs(m.net)));
    const wait = a.plan.filter(p => p.counters.today && p.counters.nextAt > now).map(p => `${esc(p.account.name)} : prochaine annonce conseillée dans <b data-until="${p.counters.nextAt}">${C.duration(p.counters.nextAt - now).replace(/ /g, '\u00a0')}</b>.`);
    const top = pub.filter(i => C.num(i.views) !== null || C.num(i.favs) !== null).sort((p, q) => (C.num(q.favs) || 0) - (C.num(p.favs) || 0) || (C.num(q.views) || 0) - (C.num(p.views) || 0)).slice(0, 5);
    const stat = (v, l, act) => `<li><button ${act}><b>${v}</b><span>${l}</span></button></li>`;
    return `${hint}${batchBox()}<div class="dash"><div class="main-col">
      <section class="money"><div><p>Gagné ce mois-ci</p><h1>${eur(f.net)}</h1><p>${f.sold ? `${plural(f.sold, 'vente')}, ${eur(f.revenue)} encaissés` : 'Pas encore de vente ce mois-ci'}</p>${f.unknown ? `<p>${plural(f.unknown, 'vente')} sans prix d'achat, pas comptée${f.unknown > 1 ? 's' : ''}</p>` : ''}</div><div class="spark" role="img" aria-label="Bénéfice des 6 derniers mois : ${ms.map(m => `${m.label} ${eur(m.net, 0)}`).join(', ')}">${ms.map((m, k) => `<div${k === 5 ? ' class="now"' : ''}><i style="height:${Math.max(4, Math.round(Math.max(0, m.net) / max * 100))}%"></i><span>${m.label}</span></div>`).join('')}</div></section>
      <ul class="stats">${stat(pub.length, `en ligne, ${eur(value, 0)}`, 'data-act="to-status" data-v="publie"')}${stat(ship, 'colis à envoyer', 'data-act="tab" data-v="colis"')}${stat(views.toLocaleString('fr-FR'), 'vues', 'data-act="rank" data-v="views"')}${stat(favs.toLocaleString('fr-FR'), views ? `favoris, ${(favs / views * 100).toFixed(1).replace('.', ',')} % des vues` : 'favoris', 'data-act="rank" data-v="favs"')}</ul>
      <div class="heroes"><button class="hero-btn" data-act="tab" data-v="tournee">${I.play}<span>Tournée</span>${todo ? `<i>${todo}</i>` : ''}</button><button class="hero-btn alt" data-act="start">${CAM}<span>Vendre</span></button></div>${wait.length ? `<p class="muted center">${wait.join('<br>')}</p>` : ''}
      <ul class="quick"><li><button data-act="many"><span class="ico">${I.lot}</span><strong>Lot</strong></button></li><li><label><span class="ico">${I.scan}</span><strong>Lire Vinted</strong>${shotsInput('shop')}</label></li><li><button data-act="tab" data-v="messages"><span class="ico">${I.msg}</span><strong>Répondre</strong></button></li><li><button data-act="tab" data-v="relance"><span class="ico">${I.up}</span><strong>Relancer</strong></button></li></ul>${aiCard()}
      ${top.length ? `<section class="card"><div class="row between"><h2>Ce qui plaît le plus</h2><button class="link" data-act="rank" data-v="favs">Tout voir</button></div>${table(top, true)}</section>` : ''}</div>
      <div class="side-col">${acts.length ? `<section class="card"><div class="row between"><h2>À faire</h2>${acts.length > 4 ? `<button class="link" data-act="all-acts">${ui.allActs ? 'Réduire' : `Tout voir, ${acts.length}`}</button>` : ''}</div><ul class="todo">${shown.map(row).join('')}</ul></section>` : ''}
      ${drafts.length ? `<section class="card"><h2>À finir</h2><div class="strip">${drafts.slice(0, 12).map(i => `<button data-act="resume" data-id="${i.id}">${pic(i.id, 'full')}<strong>${esc(i.title || 'Sans titre')}</strong><span>${ui.busy === i.id ? 'L\'IA écrit' : i.status === 'pret' ? 'Prêt à publier' : NEXT[flowStep(i)]}</span></button>`).join('')}</div></section>` : ''}</div></div>`;
  }
  // Tableau des annonces : le même sur l'accueil et dans Articles.
  function table(l, short) {
    const cell = v => v === null ? '<span class="muted">?</span>' : v.toLocaleString('fr-FR');
    return `<div class="tablebox"><table class="${short ? 'short' : ''}"><thead><tr><th>Article</th><th>Prix</th><th>Net</th><th>Vues</th><th>Favoris</th><th class="more">En ligne depuis</th></tr></thead><tbody>${l.map(i => { const m = C.margin(i, i.targetPrice, accOf(i.accountId), S.settings), p = C.num(i.targetPrice), on = ui.sel && ui.sel.has(i.id); return `<tr data-act="${ui.sel && !short ? 'pick' : 'open'}" data-id="${i.id}"${on ? ' class="on"' : ''}><td><button data-act="${ui.sel && !short ? 'pick' : 'open'}" data-id="${i.id}"${ui.sel && !short ? ` aria-pressed="${on}"` : ''}>${pic(i.id, 'mini-pic')}<span><strong>${esc(i.title || 'Sans titre')}</strong><small>${C.STATUSES[i.status]}</small></span></button></td><td>${p === null ? '?' : price(p)}</td><td class="${m ? (m.net < 0 ? 'neg' : 'pos') : 'muted'}">${m ? eur(m.net) : '?'}</td><td>${cell(C.num(i.views))}</td><td>${cell(C.num(i.favs))}</td><td class="more">${i.publishedAt ? plural(Math.max(0, Math.floor((Date.now() - i.publishedAt) / C.DAY)), 'jour') : '?'}</td></tr>`; }).join('')}</tbody></table></div>`;
  }

  /* ---------- Ma tournée : l'appli prépare et enchaîne, la personne valide sur le site ---------- */
  const complete = i => i.status === 'pret' || flowStep(i) === 4;
  const tourSteps = () => C.tour(ctx(), ui.skip, complete);
  const unwritten = () => live(S.items).filter(i => i.status === 'brouillon' && realPhotos(i) && !written(i));
  const KINDS = { colis: 'Colis à envoyer', recu: 'Commande arrivée ?', publier: 'Annonce à publier', relance: 'Annonce à relancer', finir: 'Fiche à finir' };
  function viewTour() {
    const l = tourSteps(), t = l[0], blank = unwritten(), head = sub2('Ma tournée', 'jour', 'l\'accueil');
    const write = blank.length && AI.on() && !ui.batch ? `<button class="plug" data-act="tour-write"><span class="ico">${I.spark}</span><span><strong>Écrire ${plural(blank.length, 'annonce')} d'un coup</strong><small>L'IA s'en occupe pendant que tu avances.</small></span></button>` : '';
    if (!t) return `${head}${batchBox()}${write}<div class="done short"><div class="tickbig"></div><h1>Tout est fait</h1><p class="muted">Reviens demain. Pour relancer, il faut des chiffres récents : lis ton Vinted.</p><label class="btn primary block file big-btn">Lire mes captures Vinted${shotsInput('shop')}</label><button class="btn block" data-act="reminder">Me le rappeler chaque jour</button></div>`;
    const i = t.item, big = (act, label, x) => `<button class="btn primary block big-btn" data-act="${act}" data-id="${i.id}" ${x || ''}>${label}</button>`, side = (act, label, x) => `<button class="btn block" data-act="${act}" data-id="${i.id}" ${x || ''}>${label}</button>`;
    const sale = t.sale ? `data-sale="${t.sale.id}"` : '', open = '<a class="btn block" href="https://www.vinted.fr/" target="_blank" rel="noopener noreferrer">Ouvrir Vinted</a>';
    const body = {
      colis: () => `<p>${esc(t.label)}${i.location ? `. Rangé : ${esc(i.location)}` : ''}.</p>${big('sent', 'C\'est envoyé', sale)}${side('warehouse', 'Envoyer la liste à l\'entrepôt')}${side('parcel-msg', 'Copier le message à l\'acheteur', sale)}`,
      recu: () => `<p>Commandé il y a ${plural(t.days, 'jour')}. Mets-le en vente une fois arrivé en stock, vérifié et pris en photo.</p>${big('tour-got', 'Oui, il est en stock')}`,
      publier: () => `<p>${price(C.num(i.targetPrice))}${(m => m ? `, tu gagnes ${eur(m.net)}` : '')(C.margin(i, i.targetPrice, accOf(i.accountId), S.settings))}. Tout est prêt à copier.</p>${big('resume', 'Publier')}`,
      relance: () => `<p>${esc(t.why)}</p>${t.cut ? `${big('boost-cut', `Baisser à ${price(t.cut)}`, `data-v="${t.cut}"`)}` : ''}${side('boost-msg', 'Copier le message favori', `data-v="${t.cut || ''}"`)}${open}${side('boost-ok', 'C\'est fait')}`,
      finir: () => `<p>${NEXT[flowStep(i)]}.</p>${big('resume', 'Finir cette fiche')}`
    }[t.kind]();
    return `${head}${batchBox()}${write}<p class="count">${l.length === 1 ? 'Dernière chose à faire' : `Encore ${l.length} choses à faire`}</p><section class="card step">${pic(i.id, 'step-pic')}<p class="kind">${KINDS[t.kind]}</p><h2>${esc(i.title || 'Sans titre')}</h2>${body}<button class="link skip" data-act="tour-skip" data-v="${t.key}">Passer</button></section>`;
  }

  /* ---------- Relancer : réveiller les annonces sans jamais les supprimer ni utiliser de robot ---------- */
  function viewBoost() {
    const l = C.boosts(ctx()), due = l.filter(b => b.due), later = l.filter(b => !b.due);
    const card = b => { const i = b.item, fresh = ui.fresh === i.id; return `<li class="card"><div class="boost">${pic(i.id, 'mini-pic')}<div><strong>${esc(i.title || 'Sans titre')}</strong><small>${[price(C.num(i.targetPrice)), b.age === null ? '' : plural(b.age, 'jour'), b.views === null ? '' : plural(b.views, 'vue'), plural(b.favs, 'favori')].filter(Boolean).join(', ')}</small></div></div><p>${esc(b.why)}</p>
      <div class="acts">${b.cut ? `<button class="btn primary" data-act="boost-cut" data-id="${i.id}" data-v="${b.cut}">Baisser à ${price(b.cut)}</button>` : ''}${realPhotos(i) ? `<button class="btn" data-act="boost-text" data-id="${i.id}"${ui.busy ? ' disabled' : ''}>${ui.busy === i.id ? 'L\'IA écrit' : 'Nouveau texte'}</button>` : ''}<button class="btn" data-act="boost-msg" data-id="${i.id}" data-v="${b.cut || ''}">Message favori</button><button class="btn" data-act="boost-ok" data-id="${i.id}">C'est fait</button></div>
      ${fresh ? `<div class="reply gap"><p><b>${esc(i.title)}</b></p><p>${esc(i.description).replace(/\n/g, '<br>')}</p><div class="two"><button class="btn" data-act="boost-copy" data-id="${i.id}" data-v="title">Copier titre</button><button class="btn" data-act="boost-copy" data-id="${i.id}" data-v="description">Copier texte</button></div></div>` : ''}</li>`; };
    return `${sub2('Relancer', 'jour', 'l\'accueil')}<p>Modifie l'annonce au lieu de la supprimer : elle garde ses vues et ses favoris.</p><a class="btn block" href="https://www.vinted.fr/" target="_blank" rel="noopener noreferrer">Ouvrir Vinted</a>
      ${due.length ? `<ul class="boosts">${due.map(card).join('')}</ul>` : `<p class="muted void">${l.length ? 'Rien à relancer aujourd\'hui.' : 'Aucune annonce en ligne. Lis ton dressing depuis l\'accueil.'}</p>`}
      ${later.length ? `<h2>Plus tard</h2><ul class="notes">${later.slice(0, 20).map(b => `<li>${esc(b.item.title || 'Sans titre')}${b.rest ? `, dans ${plural(b.rest, 'jour')}` : ', trop récente'}</li>`).join('')}</ul>` : ''}`;
  }

  /* ---------- Vendre un article : photo, annonce, prix, publication ---------- */
  const NEXT = { 1: 'Photos à ajouter', 2: 'Annonce à écrire', 3: 'Prix à choisir', 4: 'Reste à publier' };
  const realPhotos = i => live(S.photos).filter(p => p.itemId === i.id && p.kind === 'annonce' && !p.ia).length;
  const written = i => (i.title || '').trim() && (i.description || '').trim();
  const flowStep = i => realPhotos(i) < 2 ? 1 : !written(i) || !i.condition ? 2 : C.num(i.targetPrice) === null || C.num(i.buyPrice) === null ? 3 : 4;
  const CONDITIONS = C.CONDITIONS;
  function viewFlow() {
    const i = cur(); if (!i || i.deleted) { ui.tab = 'jour'; return viewDay(); }
    const n = ui.flow, a = accOf(i.accountId), q = (t, s) => `<div class="askrow">${n > 1 ? pic(i.id, 'ask-pic') : ''}<h1 class="ask">${t}</h1></div>${s ? `<p class="muted">${s}</p>` : ''}`;
    let body;
    if (n === 1) body = `${q('Prends ton article en photo', 'De face, puis un peu de côté. Ajoute l\'étiquette et les défauts si tu peux.')}${photosBlock(i, 'reelle')}${realPhotos(i) ? tipsBox(i) : ''}`;
    if (n === 2) {
      const h = C.findHalal(i), b = C.findBrands(i), open = written(i) || ui.manual, on = AI.on(), busy = ui.busy === i.id;
      if (busy) body = `${q('L\'IA regarde tes photos')}<div class="writing" role="status"><p>Elle écrit le titre, la description et estime le prix. Quelques secondes.</p><i></i><i></i><i></i><i></i></div>`;
      else body = `${q(written(i) ? 'Relis ton annonce' : on ? 'Fais écrire l\'annonce' : 'Fais écrire l\'annonce', written(i) ? '' : on ? 'L\'IA regarde tes photos et remplit tout.' : 'Branche l\'IA gratuite une fois, et cette étape se fait toute seule.')}
        ${on ? `<div class="one"><button class="btn ${written(i) ? '' : 'primary'}" data-act="ai-write">${written(i) ? 'Réécrire avec l\'IA' : 'Écrire l\'annonce'}</button></div>` : `${aiCard()}<details class="by-hand"${written(i) ? '' : ''}><summary>Faire sans, avec mon appli Claude ou ChatGPT</summary><div class="two"><button class="btn" data-act="ai-send">Envoyer les photos</button><button class="btn" data-act="ai-paste">Coller la réponse</button></div></details>`}
        ${open ? `${(ui.check || []).length ? `<p class="alert">À vérifier toi-même : ${ui.check.map(k => ({ brand: 'la marque', size: 'la taille', material: 'la matière', condition: 'l\'état' }[k])).join(', ')}.</p>` : ''}${b.length ? `<p class="alert">Marque citée : ${esc(b.join(', '))}. Garde-la seulement si l'article est authentique.</p>` : ''}${h.length ? `<p class="alert">Mot à vérifier pour le halal : ${esc(h.join(', '))}.</p>` : ''}
        <fieldset class="chips"><legend>État de l'article</legend>${CONDITIONS.map(c => `<button type="button" data-act="cond" data-v="${c}" aria-pressed="${i.condition === c}">${c}</button>`).join('')}</fieldset>
        <div class="fields">${field('Titre', 'title', i.title, { wide: 1, ph: 'Veste en jean bleu brut' })}${field('Taille', 'size', i.size)}${field('Marque', 'brand', i.brand, { ph: 'Sans marque' })}${field('Défaut', 'defects', i.defects, { wide: 1, ph: 'Rien à signaler' })}${field('Description', 'description', i.description, { wide: 1, area: 7 })}${field('Hashtags', 'hashtags', i.hashtags, { wide: 1 })}</div>`
          : '<p class="center"><button class="link" data-act="manual">Je préfère écrire moi-même</button></p>'}`;
    }
    if (n === 3) {
      const sug = C.suggestPrice(i, a, S.settings);
      body = `${q('Choisis ton prix')}<div class="fields">${field('Payé', 'buyPrice', i.buyPrice, { num: 1, ph: '4,00' })}${field('Vendu', 'targetPrice', i.targetPrice, { num: 1, ph: '15,00' })}</div><div id="gain">${gainBox(i)}</div>
        ${i.aiPrice && !i.marketPrice ? `<div class="hint"><p><b>L'IA estime ${price(i.aiPrice)}</b><br><span class="muted">Une idée, pas un prix de vente constaté.</span></p>${C.num(i.targetPrice) === i.aiPrice ? '' : `<button class="btn small" data-act="use-price" data-v="${i.aiPrice}">Mettre</button>`}</div>` : ''}<section class="tip"><h2>Prix chez les autres</h2>${i.marketPrice ? `<p>Prix du milieu : <b>${price(C.num(i.marketPrice))}</b></p>` : `<p class="muted">${AI.on() ? 'Ouvre la recherche, fais une capture d\'écran, puis donne-la ici.' : 'Ouvre la recherche, sélectionne tout, copie, puis reviens coller.'}</p>`}<div class="two"><a class="btn" href="${esc(C.searchLink(i))}" target="_blank" rel="noopener noreferrer">Voir sur Vinted</a>${AI.on() ? `<label class="btn file">Lire ma capture${shotsInput('price')}</label>` : '<button class="btn" data-act="price-paste">Coller les prix</button>'}</div>
        ${sug && i.marketPrice ? `<div class="row between"><span class="muted">${esc(sug.why)}</span><button class="btn small primary" data-act="use-price" data-v="${sug.price}">Mettre ${price(sug.price)}</button></div>` : ''}</section>`;
    }
    if (n === 4) {
      const t = (k, l, v) => `<li><button data-act="give" data-v="${k}" class="${ui.ticks.has(k) ? 'ok' : ''}"><i></i><span><strong>${l}</strong><small>${v}</small></span><em>${k === 'photos' ? 'Envoyer' : 'Copier'}</em></button></li>`, link = C.SELL_LINKS[a && a.platform];
      body = `${q('Mets-la en ligne', 'Touche chaque ligne dans l\'ordre, et colle dans l\'annonce.')}
        <label class="f"><span>Où ?</span><select data-k="accountId">${accOpts(i.accountId, 'Choisir')}</select></label>
        ${link ? `<a class="btn block gap" href="${link}" target="_blank" rel="noopener noreferrer">Ouvrir ${esc(C.PLATFORMS[a.platform])}</a>` : ''}
        <ul class="give">${t('photos', 'Photos', `${live(S.photos).filter(p => p.itemId === i.id && p.kind === 'annonce').length} photos propres, sans position GPS`)}${t('titre', 'Titre', esc(i.title))}${t('texte', 'Description', esc(C.listingText(i, S.photos).slice(0, 90)) + '…')}${t('prix', 'Prix', price(C.num(i.targetPrice)))}</ul>
        ${check('L\'article est à moi, en stock, et ces photos le montrent, défauts compris', 'ownPhotos', i.ownPhotos)}`;
    }
    if (n === 5) {
      const m = C.margin(i, i.targetPrice, a, S.settings);
      return `<div class="done"><div class="tickbig"></div><h1>C'est en ligne</h1><p>${m ? `S'il part à ${price(C.num(i.targetPrice))}, tu gagnes <b>${eur(m.net)}</b>.` : ''}</p><p class="muted">Dans 7 jours, l'accueil te dira s'il faut baisser le prix ou refaire les photos.</p>${ui.touring ? `<button class="hero-btn" data-act="tab" data-v="tournee">${I.play}<span>Suite de la tournée</span></button>` : `<button class="hero-btn" data-act="start">${CAM}<span>Vendre un autre article</span></button>`}<button class="btn block" data-act="tab" data-v="jour">Retour à l'accueil</button></div>`;
    }
    return `<header class="flow"><button class="round" data-act="flow-back" aria-label="${n === 1 ? 'Fermer' : 'Étape précédente'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${n === 1 ? 'M6 6l12 12M18 6L6 18' : 'M14.5 5.5L8 12l6.5 6.5'}"/></svg></button><div class="steps" role="img" aria-label="Étape ${n} sur 4">${[1, 2, 3, 4].map(k => `<i class="${k <= n ? 'on' : ''}"></i>`).join('')}</div><button class="link" data-act="open" data-id="${i.id}" data-full="1">Fiche</button></header>
      <div class="flow-body">${body}</div><div id="bar" class="flowbar">${flowBar(i)}</div>`;
  }
  function tipsBox(i) {
    const t = ui.tips && ui.tips.id === i.id ? ui.tips : null;
    return `${t ? `<div class="reply gap"><p><b>Tes photos : ${t.note} sur 10</b></p>${t.good ? `<p>${esc(t.good)}</p>` : ''}${list(t.fix, 'orange')}${t.miss.length ? `<p><b>À ajouter</b></p>${list(t.miss, '')}` : ''}</div>` : ''}<button class="btn block gap" data-act="photo-tips"${ui.busy ? ' disabled' : ''}>${ui.busy === 'tips' ? 'L\'IA regarde' : t ? 'Redemander un avis' : 'Mes photos sont bonnes ?'}</button>`;
  }
  function gainBox(i) {
    const m = C.margin(i, i.targetPrice, accOf(i.accountId), S.settings);
    return m ? `<p class="gainbox"><span>Tu gagnes</span><b class="${m.net < 0 ? 'neg' : m.net > 0 ? 'pos' : ''}">${eur(m.net)}</b><small>après ${eur(m.cost)} d'achat${m.charges ? ` et ${eur(m.charges)} d'Urssaf` : ''}${m.commission ? ` et ${eur(m.commission)} de commission` : ''}</small></p>` : '<p class="gainbox"><span>Écris les deux prix pour voir ton bénéfice.</span></p>';
  }
  function flowBar(i) {
    const b = (act, l, off) => `<button class="btn primary" data-act="${act}"${off ? ' disabled' : ''}>${l}</button>`, r = realPhotos(i);
    if (ui.flow === 1) return b('flow-next', r >= 2 ? 'Continuer' : r ? 'Encore une photo' : 'Ajoute deux photos', r < 2);
    if (ui.flow === 2 && ui.busy === i.id) return b('flow-next', 'L\'IA écrit', true);
    if (ui.flow === 2) return b('flow-next', !written(i) ? 'Il manque le texte' : !i.condition ? 'Choisis l\'état' : 'Continuer', !written(i) || !i.condition);
    if (ui.flow === 3) { const no = C.num(i.targetPrice) === null || C.num(i.buyPrice) === null; return b('flow-next', no ? 'Il manque un prix' : 'Continuer', no); }
    return b('flow-publish', i.ownPhotos ? 'C\'est publié' : 'Coche la case du dessus', !i.ownPhotos);
  }
  // Un brouillon ouvert puis quitté sans rien dedans ne doit pas rester dans la liste.
  function dropEmpty() { const i = ui.tab === 'vendre' && cur(); if (i && !i.deleted && i.status === 'brouillon' && !realPhotos(i) && !(i.title || '').trim() && !(i.sales || []).length) save('items', { ...i, deleted: true }); }
  async function readClipboard(title, help) {
    try { const t = await navigator.clipboard.readText(); if (t && t.trim()) return t; } catch (e) { /* refusé : on ouvre la zone de texte */ }
    let v = null; await dialog(`<h2>${title}</h2><p class="muted">${help}</p><label class="f"><span>Texte copié</span><textarea name="t" rows="8" required></textarea></label><div class="row end"><button value="cancel" class="btn" formnovalidate>Retour</button><button value="ok" class="btn primary">Remplir</button></div>`, fd => { v = fd.get('t'); }); return v;
  }
  async function photoFiles(i, max) {
    const order = Object.keys(C.PHOTO_SLOTS), l = live(S.photos).filter(p => p.itemId === i.id && p.kind === 'annonce' && (!max || !p.ia)).sort((a, b) => !!a.ia - !!b.ia || order.indexOf(a.slot) - order.indexOf(b.slot)).slice(0, max || 99), out = [];
    for (const [n, p] of l.entries()) { const b = await DB.get('blobs', p.id); if (b) out.push(new File([b.data], `${C.slug(i.title)}-${n + 1}.${b.type === 'image/png' ? 'png' : b.type === 'image/webp' ? 'webp' : 'jpg'}`, { type: b.type })); }
    return out;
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
      && (!ui.account || i.accountId === ui.account) && (!q || C.norm([i.title, i.category, i.source, i.brand, i.sku, i.location].join(' ')).includes(q)))
      .sort(SORTS[ui.sort].by);
  }
  const desc = f => (a, b) => (f(b) ?? -Infinity) - (f(a) ?? -Infinity) || (b.updatedAt || 0) - (a.updatedAt || 0);
  const SORTS = {
    recent: { l: 'Récents', by: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0) }, favs: { l: 'Favoris', by: desc(i => C.num(i.favs)) }, views: { l: 'Vues', by: desc(i => C.num(i.views)) },
    net: { l: 'Bénéfice', by: desc(i => (m => m ? m.net : null)(C.margin(i, i.targetPrice, accOf(i.accountId), S.settings))) }, price: { l: 'Prix', by: desc(i => C.num(i.targetPrice)) }, old: { l: 'En ligne depuis longtemps', by: (a, b) => (a.publishedAt || Infinity) - (b.publishedAt || Infinity) || 0 }
  };
  function rows() {
    const x = ctx(), l = filtered();
    if (!l.length) return '<p class="muted void">Aucun article ici.</p>';
    if (ui.table) return table(l);
    return `<ul class="rack">${l.map(i => {
      const a = accOf(i.accountId), m = C.margin(i, i.targetPrice, a, S.settings), r = C.risk(i, x), q = C.quantity(i), p = C.num(i.targetPrice);
      const on = ui.sel && ui.sel.has(i.id);
      return `<li><button data-act="${ui.sel ? 'pick' : 'open'}" data-id="${i.id}"${ui.sel ? ` aria-pressed="${on}"` : ''}><span class="shot">${pic(i.id, 'full')}${p !== null ? `<b class="ticket">${price(p)}</b>` : ''}<i class="dot ${r.level}" title="Risque ${r.level}"></i>${ui.sel ? `<i class="tick${on ? ' on' : ''}"></i>` : ''}</span>
        <strong>${esc(i.title || 'Sans titre')}</strong><span class="meta">${C.STATUSES[i.status]}${q > 1 ? `, reste ${C.remaining(i)}` : ''}</span><span class="meta">${i.halal === 'non' ? '<em class="neg">Non halal</em>' : m ? `<em class="${m.net < 0 ? 'neg' : 'pos'}">${m.net < 0 ? '' : '+'}${eur(m.net)}</em> net` : 'Marge à compléter'}</span></button></li>`;
    }).join('')}</ul>`;
  }
  function viewItems() {
    const n = {}; live(S.items).forEach(i => { n[i.status] = (n[i.status] || 0) + 1; });
    return `<header class="page row between"><h1>Articles</h1><span class="row"><button class="link" data-act="add">Importer</button><button class="link" data-act="select">${ui.sel ? 'Annuler' : 'Choisir'}</button></span></header>
      <div class="filters"><input type="search" id="q" placeholder="Chercher" aria-label="Chercher un article" value="${esc(ui.q)}">
      <select data-filter="account" aria-label="Boutique"> ${accOpts(ui.account, 'Toutes les boutiques')}</select><select data-filter="sort" aria-label="Trier">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}"${k === ui.sort ? ' selected' : ''}>Tri : ${v.l}</option>`).join('')}</select><button class="btn" data-act="table">${ui.table ? 'Voir en photos' : 'Voir en tableau'}</button></div>${batchBox()}
      <div class="tabs" role="group" aria-label="Statut">${[['actifs', 'En cours'], ...Object.entries(C.STATUSES).filter(([k]) => n[k]), ['tous', 'Tous']].map(([k, v]) => `<button data-act="status" data-v="${k}" aria-pressed="${ui.status === k}">${v}${n[k] ? ` <span class="muted">${n[k]}</span>` : ''}</button>`).join('')}</div>
      <div id="rows">${rows()}</div>${ui.sel ? `<div id="bar" class="sel"><span><b>${ui.sel.size}</b><small>choisi${ui.sel.size > 1 ? 's' : ''}</small></span><button class="btn" data-act="sel-all">Tout</button><button class="btn" data-act="ai-lot"${ui.sel.size ? '' : ' disabled'}>IA</button><button class="btn primary" data-act="bulk"${ui.sel.size ? '' : ' disabled'}>Modifier</button></div>` : ''}`;
  }

  /* ---------- Fiche article ---------- */
  const field = (label, name, val, o = {}) => `<label class="f ${o.wide ? 'wide' : ''}"><span>${label}</span>${o.html || (o.area
    ? `<textarea data-k="${name}" rows="${o.area}">${esc(val)}</textarea>`
    : `<input data-k="${name}" type="${o.type || 'text'}" ${o.num ? 'inputmode="decimal"' : ''} value="${esc(o.num && val != null ? (/Price$|Fees$/.test(name) && val % 1 ? val.toFixed(2) : val.toString()).replace('.', ',') : val)}" placeholder="${esc(o.ph || '')}">`)}${o.help ? `<small>${o.help}</small>` : ''}</label>`;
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
        ${field('Prix minimum accepté', 'minPrice', i.minPrice, { num: 1, ph: (m => m === null ? '' : 'Conseil ' + m.toString().replace('.', ','))(C.minPrice({ ...i, minPrice: null }, accOf(i.accountId), S.settings)) })}${field('Quantité', 'qty', i.qty, { num: 1 })}
        ${field('Frais du lot', 'buyFees', i.buyFees, { num: 1, ph: 'Livraison' })}${field('Emplacement', 'location', i.location, { ph: 'Étagère B2' })}
        ${field('Numéro', 'sku', i.sku)}
        ${select('Boutique', 'accountId', accOpts(i.accountId, 'Choisir'))}${select('État', 'condition', opts({ Neuf: 'Neuf', 'Neuf sans étiquette': 'Neuf sans étiquette', 'Très bon état': 'Très bon état', 'Bon état': 'Bon état', Satisfaisant: 'Satisfaisant' }, i.condition, 'Choisir'))}
        ${select('Origine', 'origin', opts(C.ORIGINS, i.origin))}${select('Catégorie', 'category', opts(Object.fromEntries(C.CATEGORIES.map(c => [c, c])), i.category, 'Choisir'))}
        ${field('Sous-catégorie', 'subcategory', i.subcategory)}${field('Marque', 'brand', i.brand, { ph: 'Sans marque' })}
        ${select('Halal', 'halal', opts({ ok: 'Halal', doute: 'À vérifier', non: 'Non halal' }, i.halal))}${i.halal === 'non' ? field('Raison', 'halalReason', i.halalReason) : ''}
      </div></section>
      <section><div class="row between"><h2>Marché</h2><button class="link" data-act="market">Coller une recherche</button></div><div class="fields">
        ${field('Prix du marché', 'marketPrice', i.marketPrice, { num: 1 })}${select('Demande', 'demand', opts({ forte: 'Forte', moyenne: 'Moyenne', faible: 'Faible' }, i.demand, 'Pas vérifiée'))}
      </div>${(p => p ? `<div class="hint"><p><b>Prix conseillé : ${price(p.price)}</b><br><span class="muted">${esc(p.why)}</span></p><button class="btn small" data-act="use-price" data-v="${p.price}">Utiliser</button></div>` : '')(C.suggestPrice(i, accOf(i.accountId), S.settings))}<fieldset class="months"><legend>Mois où ça se vend</legend>${MONTHS.map((m, k) => `<button type="button" data-act="month" data-v="${k + 1}" aria-pressed="${(i.season || []).includes(k + 1)}">${m}</button>`).join('')}<button type="button" class="all" data-act="month" data-v="all" aria-pressed="${(i.season || []).length === 12}">Toute l'année</button></fieldset></section>
      <section><h2>Achat</h2><div class="fields">
        ${field('Fournisseur', 'source', i.source, { ph: 'Leboncoin, grossiste' })}${field('Lien', 'supplierUrl', i.supplierUrl, { type: 'url' })}
        ${field('Commandé le', 'orderedAt', iso(i.orderedAt), { type: 'date' })}${field('Reçu le', 'receivedAt', iso(i.receivedAt), { type: 'date' })}
        ${field('Délai annoncé, jours', 'supplierDays', i.supplierDays, { num: 1 })}${field('Marge de sécurité, jours', 'safetyDays', i.safetyDays, { num: 1 })}
      </div>${neuf ? check('Stock réel vérifié', 'checks.stock', ck.stock) + check('Avis récents lus', 'checks.reviews', ck.reviews) + check('Qualité vérifiée', 'checks.quality', ck.quality) : ''}</section>`,
      photos: `<section><h2>Photos réelles</h2><p class="muted">Deux au minimum. Vise quatre. Recadrées en 3:4, position GPS effacée. Garde les originaux dans ton iPhone.</p>${photosBlock(i, 'reelle')}</section>
      <section><h2>Photos IA</h2><p class="muted">En complément, jamais en première photo : l'appli envoie toujours une vraie photo d'abord. L'IA change seulement le décor. Vinted demande des photos prises par toi et sans retouche : garde celles-ci pour tes autres sites.</p>
        <div class="decor">${d ? `<p>${esc(d.mur.replace(/^./, c => c.toUpperCase()))}, ${esc(d.support)}, ${esc(d.lumiere)}.</p>` : '<p class="muted">Le décor change tout seul d\'une annonce à l\'autre.</p>'}
        <div class="row wrap"><button class="btn small" data-act="ia-face"${hasReal ? '' : ' disabled'}>Demander la face</button><button class="btn small" data-act="ia-tq"${hasReal ? '' : ' disabled'}>Demander le trois quarts</button>${d ? '<button class="btn small" data-act="decor">Autre décor</button>' : ''}</div>
        <small class="muted">${hasReal ? 'La demande est copiée. Choisis Gemini, colle-la avec tes photos, puis ajoute le résultat ici.' : 'Ajoute d\'abord une photo réelle.'}</small></div>${photosBlock(i, 'ia')}
        ${check('Toutes ces photos montrent bien l\'article que je vends, défauts compris', 'ownPhotos', i.ownPhotos)}</section>
      <section><h2>Coffre à preuves</h2><p class="muted">Captures d'achat, étiquette, colis. Gardées telles quelles pour un litige.</p>${photosBlock(i, 'preuve')}</section>`,
      texte: `<section><div class="fields">
        ${field('Taille', 'size', i.size)}${field('Dimensions', 'dimensions', i.dimensions)}${field('Matière', 'material', i.material)}${field('Couleur', 'color', i.color)}
        ${field('Défaut', 'defects', i.defects, { wide: 1, ph: 'Petite rayure sur le côté' })}</div>
        <div class="row wrap"><button class="btn" data-act="describe">Remplir la description</button><button class="btn" data-act="use-tpl">Appliquer un modèle</button><button class="btn" data-act="prompt">Copier demande pour Claude</button></div></section>
        <section><div class="fields">${field('Description', 'description', i.description, { wide: 1, area: 8 })}${field('Hashtags', 'hashtags', i.hashtags, { wide: 1 })}</div>
        <div class="row wrap"><button class="btn small" data-act="copy-title">Copier titre</button><button class="btn small" data-act="copy-desc">Copier description</button><button class="btn small" data-act="share-photos">Envoyer les photos</button><button class="btn small" data-act="save-tpl">Garder comme modèle</button></div></section>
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
      ${before ? `<section><h2>Avant de publier</h2>${r.blocks.length ? list(r.blocks, 'rouge') : '<p class="okline">Rien ne bloque.</p>'}${list(r.warnings, 'orange')}</section>` : `<section><h2>En ligne</h2><p class="muted">${i.publishedAt ? `Publié le ${day(i.publishedAt)}, il y a ${Math.floor((x.now - i.publishedAt) / C.DAY)} jours.` : ''} ${i.statsAt ? `Chiffres notés le ${day(i.statsAt)}` : ''}</p><div class="fields">${field('Vues', 'views', i.views, { num: 1 })}${field('Favoris', 'favs', i.favs, { num: 1 })}</div><button class="btn small" data-act="answer">Répondre à un acheteur</button></section>${salesBlock(i)}`}
      <section><div class="row between"><h2>Marge</h2>${m && m.multiple !== null ? chip(i.origin === 'perso' || m.multiple >= S.settings.minMultiple ? 'vert' : 'orange', '×' + m.multiple.toFixed(1).replace('.', ',')) : ''}</div>
        ${m ? `<dl><dt>Vente</dt><dd>${eur(C.num(i.targetPrice))}</dd><dt>Coût réel</dt><dd>${eur(m.cost ? -m.cost : 0)}</dd><dt>Commission</dt><dd>${a && a.feePct == null ? 'à renseigner' : eur(m.commission ? -m.commission : 0)}</dd><dt>Urssaf</dt><dd>${eur(m.charges ? -m.charges : 0)}</dd><dt class="sum">Net</dt><dd class="sum ${m.net < 0 ? 'neg' : ''}">${eur(m.net)}</dd></dl>` : '<p class="muted">Renseigne achat et prix visé.</p>'}</section>
      <section><div class="row between"><h2>Potentiel</h2>${chip(p.advice.level, p.confidence < 60 ? 'incomplet' : p.score + ' sur 100')}</div><p>${esc(p.advice.text)}</p>
        <ul class="bars">${p.parts.map(z => `<li><span>${z.label}</span><i><b style="width:${z.value === null ? 0 : Math.round(z.value * 100)}%"></b></i><em>${z.value === null ? '?' : Math.round(z.value * 100)}</em></li>`).join('')}</ul></section>
      <section><div class="row between"><h2>Risque</h2>${chip(k.level, k.level + ' ' + k.score)}</div>${k.why.length ? list(k.why.map(w => `${w.message}, +${w.points}`), '') : '<p class="muted">Aucun signal.</p>'}</section>
      <section class="row wrap">${more}<button class="btn small" data-act="copy-item">Dupliquer</button><button class="btn small" data-act="archive">Archiver</button><button class="btn small danger" data-act="delete">Supprimer</button></section>`;
  }
  const setHead = v => { const h = $('#h-title'); if (h) h.textContent = v || 'Nouvel article'; };
  // On ne réécrit un bloc que s'il a changé : sinon le bouton est remplacé sous le doigt et l'appui se perd.
  const put = (e, html) => { if (e && e._html !== html) { e._html = html; const t = document.createElement('template'); t.innerHTML = html; if (t.innerHTML !== e.innerHTML) e.innerHTML = html; } };
  const refreshLive = () => {
    const i = cur(); if (!i) return;
    if (ui.tab === 'vendre') { put($('#bar'), flowBar(i)); put($('#gain'), gainBox(i)); return; }
    const l = $('#live'); if (l && !l.contains(document.activeElement)) put(l, livePanel(i));
    put($('#bar'), bar(i));
  };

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
      <div class="row wrap"><button class="btn primary" data-act="tab" data-v="compta">Ouvrir la compta</button><button class="btn" data-act="csv-items">Exporter les articles</button></div>`;
  }

  /* ---------- Compta ---------- */
  function viewBooks() {
    const r = C.accounting(live(S.items), S.settings, ui.year, ui.step), t = k => r.reduce((a, x) => a + x[k], 0), name = x => ui.step === 'trimestre' ? `Trimestre ${x.from / 3 + 1}` : MONTHS[x.from];
    const used = r.filter(x => x.revenue || x.purchases || x.refunds || x.fees);
    return `${sub2('Compta', 'argent', 'Argent')}
      <div class="row between year"><button class="round" data-act="year" data-v="-1" aria-label="Année précédente">‹</button><h2>${ui.year}</h2><button class="round" data-act="year" data-v="1" aria-label="Année suivante">›</button></div>
      <div class="seg" role="group" aria-label="Découpage">${[['mois', 'Par mois'], ['trimestre', 'Par trimestre']].map(([k, v]) => `<button data-act="step" data-v="${k}" aria-pressed="${ui.step === k}">${v}</button>`).join('')}</div>
      <section><h2>À déclarer sur l'année</h2><p class="net">${eur(C.round2(t('revenue')))}</p><p class="muted">Ventes encaissées, sans tes affaires personnelles. Urssaf estimée : ${eur(C.round2(t('charges')))}.</p></section>
      ${used.length ? used.map(x => `<section><h2>${name(x)}</h2><dl><dt>${x.sales} vente${x.sales > 1 ? 's' : ''}</dt><dd>${eur(x.revenue)}</dd><dt>Achats</dt><dd>${eur(x.purchases ? -x.purchases : 0)}</dd>${x.fees ? `<dt>Frais</dt><dd>${eur(-x.fees)}</dd>` : ''}<dt>Urssaf estimée</dt><dd>${eur(x.charges ? -x.charges : 0)}</dd>${x.refunds ? `<dt>Remboursé, non compté</dt><dd>${eur(x.refunds)}</dd>` : ''}<dt class="sum">Reste</dt><dd class="sum ${x.left < 0 ? 'neg' : ''}">${eur(x.left)}</dd></dl></section>`).join('') : '<p class="muted">Rien cette année.</p>'}
      <div class="row wrap"><button class="btn primary" data-act="csv-sales">Livre des recettes</button><button class="btn" data-act="csv-buys">Registre des achats</button></div>
      <p class="muted small">Aide au suivi, pas un conseil fiscal. Compare avec tes relevés avant de déclarer.</p>`;
  }
  const sub2 = (title, back, label) => `<header class="item"><button class="round" data-act="tab" data-v="${back}" aria-label="Retour à ${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg></button><div><h1>${title}</h1></div></header>`;

  /* ---------- Colis ---------- */
  const wareText = () => C.warehouseList(live(S.items), Date.now(), i => realPhotos(i) > 0);
  function viewParcels() {
    const all = C.shipments(live(S.items), Date.now()), l = all.filter(p => p.state === ui.parcel), n = k => all.filter(p => p.state === k).length;
    return `${sub2('Colis', 'jour', 'l\'accueil')}${wareText() ? `<button class="plug" data-act="warehouse"><span class="ico">${I.box}</span><span><strong>Envoyer la liste à l'entrepôt</strong><small>Colis à sortir et photos à faire</small></span></button>` : ''}
      <div class="seg" role="group" aria-label="État des colis">${Object.entries(C.SHIP).map(([k, v]) => `<button data-act="parcel" data-v="${k}" aria-pressed="${ui.parcel === k}">${v}${n(k) ? ` ${n(k)}` : ''}</button>`).join('')}</div>
      ${l.length ? `<ul class="parcels">${l.map(p => { const i = p.item, s = p.sale, d = `data-id="${i.id}" data-sale="${s.id}"`, proof = live(S.photos).filter(x => x.itemId === i.id && x.kind === 'preuve' && x.saleId === s.id).length;
        return `<li><button class="go" data-act="open" data-id="${i.id}">${pic(i.id, 'mini-pic')}<span>${esc(i.title || 'Sans titre')}<small>${[i.sku, i.location].filter(Boolean).map(esc).join(', ') || 'Emplacement non noté'}</small></span></button>
          <p class="row between">${p.state === 'a_envoyer' ? chip(p.level, p.label) : `<span class="muted">${p.state === 'envoye' ? 'Envoyé' : 'Terminé'}${s.ship.sentAt ? ' le ' + day(s.ship.sentAt) : ''}${s.ship.track ? ', suivi ' + esc(s.ship.track) : ''}</span>`}<span class="muted">${eur(C.num(s.price))}${s.buyer ? `, ${esc(s.buyer)}` : ''}</span></p>
          <div class="row wrap">${p.state === 'a_envoyer' ? `<button class="btn small primary" data-act="sent" ${d}>Envoyé</button>` : p.state === 'envoye' ? `<button class="btn small primary" data-act="done" ${d}>Terminé</button>` : ''}
          ${p.state !== 'termine' ? `<label class="btn small file">Photo du colis${proof ? ` ${proof}` : ''}<input type="file" accept="image/*" multiple data-upload="preuve" data-item="${i.id}" data-for="${s.id}"></label><button class="btn small" data-act="parcel-msg" ${d}>Copier message</button>` : ''}</div></li>`; }).join('')}</ul>` : `<p class="muted void">${ui.parcel === 'a_envoyer' ? 'Aucun colis en attente. Ils arrivent ici quand tu marques une vente.' : 'Rien ici.'}</p>`}`;
  }

  /* ---------- Messages ---------- */
  const texts = kind => live(S.texts).filter(t => t.kind === kind).sort((a, b) => (b.uses || 0) - (a.uses || 0) || rankText(a) - rankText(b));
  const rankText = t => { const k = C.DEFAULT_TEXTS.findIndex(x => x.id === t.id); return k < 0 ? 99 : k; };
  const itemOpts = sel => opts(Object.fromEntries(live(S.items).filter(i => ACTIVE.includes(i.status) || i.id === sel).sort((a, b) => (b.status === 'publie') - (a.status === 'publie')).map(i => [i.id, i.title || 'Sans titre'])), sel, 'Choisir un article');
  function offerBox() {
    const i = itemOf(ui.msgItem); if (!i) return '<p class="muted">Choisis un article pour répondre à une offre.</p>';
    const r = C.offerReply(i, ui.offer, accOf(i.accountId), S.settings, ui.last), min = C.minPrice(i, accOf(i.accountId), S.settings);
    if (!r) return `<p class="muted">${C.num(i.targetPrice) === null ? 'Cet article n\'a pas de prix.' : `Prix ${price(C.num(i.targetPrice))}, minimum ${price(min)}${C.num(i.minPrice) === null ? ' conseillé' : ''}. Écris l'offre reçue.`}</p>`;
    const lab = { accepte: ['vert', 'Accepte'], contre: ['orange', 'Propose ' + price(r.price)], refuse: ['rouge', 'Garde ton prix'] }[r.action];
    return `<div class="reply"><div class="row between">${chip(lab[0], lab[1])}<span class="muted">${r.net === null ? 'marge ?' : `net ${eur(r.net)}`}</span></div><p>${esc(r.text)}</p><button class="btn primary block" data-act="copy-offer">Copier la réponse</button></div>`;
  }
  function viewMessages() {
    const i = itemOf(ui.msgItem), lot = ui.lot.map(itemOf).filter(x => x && !x.deleted), b = C.bundle(lot, live(S.accounts), S.settings, S.settings.lotPct);
    return `${sub2('Messages', 'plus', 'Plus')}
      <section><label class="f"><span>Article</span><select data-pick="msgItem">${itemOpts(ui.msgItem)}</select></label></section>
      <section class="card"><h2>Répondre à un acheteur</h2><label class="f"><span>Son message</span><textarea id="buyer" rows="3" placeholder="Bonjour, vous le faites à 10 € ?">${esc(ui.buyer)}</textarea></label><button class="btn primary block gap" data-act="ai-reply"${ui.busy === 'reply' ? ' disabled' : ''}>${ui.busy === 'reply' ? 'L\'IA écrit' : AI.on() ? 'Écrire la réponse' : 'Brancher l\'IA pour répondre'}</button>${ui.reply ? `<div class="reply gap"><p>${esc(ui.reply).replace(/\n/g, '<br>')}</p>${ui.replyNet ? `<p class="muted">À ce prix tu gagnes ${eur(ui.replyNet.net)}. Ton minimum est ${price(ui.replyNet.min)}, il n'est pas dit à l'acheteur.</p>` : ''}<button class="btn block" data-act="copy-reply">Copier</button></div>` : ''}</section>
      <section><h2>Réponse à une offre</h2><div class="fields"><label class="f"><span>Offre reçue, en €</span><input id="offer" inputmode="decimal" value="${esc(ui.offer)}" placeholder="10"></label><label class="check"><input type="checkbox" data-last${ui.last ? ' checked' : ''}><span>Dernier prix</span></label></div><div id="offer-box">${offerBox()}</div></section>
      <section><div class="row between"><h2>Lot de plusieurs articles</h2><button class="link" data-act="lot">Choisir</button></div>${b ? `<div class="reply"><p>${lot.map(x => esc(x.title)).join(', ')}</p><dl><dt>Prix séparés</dt><dd>${eur(b.total)}</dd><dt>Minimum du lot</dt><dd>${eur(b.min)}</dd><dt class="sum">Prix du lot</dt><dd class="sum">${eur(b.price)}</dd></dl><p class="muted">Net ${eur(b.net)}, remise réglée à ${S.settings.lotPct} %.</p><button class="btn primary block" data-act="copy-lot">Copier la proposition</button></div>` : '<p class="muted">Choisis au moins deux articles.</p>'}</section>
      <section><div class="row between"><h2>Réponses rapides</h2><button class="link" data-act="text-edit" data-kind="reponse">Ajouter</button></div>
      <ul class="replies">${texts('reponse').map(t => { const f = C.fillText(t.text, i); return `<li><button data-act="copy-text" data-id="${t.id}"><strong>${esc(t.name)}</strong><span>${esc(f.text)}</span>${f.missing.length ? `<em>${i ? 'Manque sur la fiche' : 'Choisis un article pour remplir'} : ${f.missing.map(esc).join(', ')}</em>` : ''}</button><button class="link" data-act="text-edit" data-id="${t.id}">Modifier</button></li>`; }).join('')}</ul></section>`;
  }

  /* ---------- Modèles ---------- */
  function viewTemplates() {
    const l = texts('modele');
    return `${sub2('Modèles', 'plus', 'Plus')}<p class="muted">Un modèle garde catégorie, état, matière, prix et texte. Écris {taille} ou {couleur} : l'appli met la valeur de chaque article.</p>
      ${l.length ? `<ul class="replies">${l.map(t => `<li><button data-act="from-tpl" data-id="${t.id}"><strong>${esc(t.name)}</strong><span>${esc(t.title || '')}</span><em>Créer un article avec</em></button><button class="link" data-act="text-edit" data-id="${t.id}">Modifier</button></li>`).join('')}</ul>` : '<p class="muted void">Aucun modèle. Ouvre un article, onglet Annonce, puis « Garder comme modèle ».</p>'}`;
  }
  async function editText(id, kind) {
    const t = S.texts.find(x => x.id === id) || { id: uid(), kind, name: '', text: '', uses: 0 }, tpl = t.kind === 'modele'; let out = null, del = false;
    const p = dialog(`<h2>${id ? 'Modifier' : 'Nouvelle réponse'}</h2><div class="fields"><label class="f wide"><span>Nom</span><input name="name" required value="${esc(t.name)}"></label>${tpl ? `<label class="f wide"><span>Titre de l'annonce</span><input name="title" value="${esc(t.title)}"></label>` : ''}<label class="f wide"><span>Texte</span><textarea name="text" rows="6" required>${esc(t.text)}</textarea></label></div><p class="muted">Mots remplis seuls : ${Object.keys(C.VARS).map(v => `{${v}}`).join(' ')}</p><div class="row end">${id ? '<button value="del" class="btn danger">Supprimer</button>' : ''}<button value="cancel" class="btn" formnovalidate>Retour</button><button value="ok" class="btn primary">Enregistrer</button></div>`, fd => { out = { ...t, name: fd.get('name').trim(), text: fd.get('text').trim(), ...(tpl ? { title: fd.get('title').trim() } : {}) }; });
    const ok = await p; del = $('#dialog').returnValue === 'del';
    if (ok && out) { await save('texts', out); keepScroll(render); toast('Enregistré'); }
    else if (del) { await save('texts', { ...t, deleted: true }); keepScroll(render); toast('Supprimé', async () => { await save('texts', { ...t, deleted: false }); keepScroll(render); }); }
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
  const EVENTS = { cree: 'Créé', statut: 'Étape', publie: 'Publié', retire: 'Retiré', vendu: 'Vendu', rembourse: 'Remboursé', litige: 'Litige', archive: 'Archivé', supprime: 'Supprimé', prix: 'Prix changé', envoye: 'Colis envoyé' };
  const journal = () => live(S.events).filter(e => !ui.jAccount || e.accountId === ui.jAccount).sort((a, b) => b.at - a.at);
  const demoOn = () => S.items.some(i => i.demo && !i.deleted);
  function viewMore() {
    const s = S.settings, n = C.shipments(live(S.items), Date.now()).filter(p => p.state === 'a_envoyer').length;
    const row = (v, label, sub) => `<li><button data-act="tab" data-v="${v}"><span><strong>${label}</strong><small>${sub}</small></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 5.5L16 12l-6.5 6.5"/></svg></button></li>`;
    return `<header class="page"><h1>Plus</h1></header>
      <ul class="menu">${row('tournee', 'Ma tournée', 'Tout ce qu\'il y a à faire aujourd\'hui')}${row('relance', 'Relancer', 'Réveiller les annonces sans les supprimer')}${row('ia', 'IA', AI.on() ? 'Branchée' : 'À brancher, gratuit')}${row('colis', 'Colis', n ? `${n} à envoyer` : 'Rien à envoyer')}${row('messages', 'Messages', 'Offres, lots, réponses rapides')}${row('modeles', 'Modèles', 'Annonces à réutiliser')}${row('compta', 'Compta', 'Par mois et par trimestre')}${row('boutiques', 'Boutiques', 'Rythme et planning')}${row('journal', 'Journal', 'Tout ce que tu as fait')}${row('reglages', 'Réglages', 'Taux, délais, apparence')}</ul>
      <section><h2>Sauvegarde et iPhone</h2><p>Chaque appareil garde ses propres données. Pour passer du PC à l'iPhone, enregistre le fichier ici puis ouvre-le là-bas. La version la plus récente de chaque fiche gagne.</p>
        <p class="muted">${s.lastBackupAt ? `Dernière sauvegarde le ${day(s.lastBackupAt)} à ${hour(s.lastBackupAt)}.` : 'Aucune sauvegarde pour l\'instant.'}</p>
        <div class="row wrap"><button class="btn primary" data-act="backup">Sauvegarder</button><label class="btn file">Ouvrir une sauvegarde<input type="file" accept=".json,application/json" data-import></label></div></section>
      ${demoOn() ? '<button class="btn danger" data-act="demo-del">Effacer l\'exemple</button>' : ''}<p class="muted small">Version ${VERSION}. L'appli ne se connecte jamais à ton compte Vinted.</p>`;
  }
  function viewAi() {
    const head = sub2('IA', 'plus', 'Plus');
    if (AI.on()) return `${head}<section class="card"><p class="okline"><b>L'IA est branchée sur cet appareil.</b></p><p>Elle écrit les annonces, lit tes captures Vinted et prépare tes réponses.</p><button class="btn danger" data-act="ai-off">Débrancher</button></section><p class="muted">Gratuit dans une limite par jour fixée par Google, qui peut changer. Si elle est atteinte, ça repart le lendemain.</p>`;
    return `${head}<p>Google donne une clé d'IA gratuite, sans carte bancaire. Tu la colles ici une fois.</p>
      <ol class="how"><li><b>Ouvre Google AI Studio</b><span>Connecte-toi avec ton compte Google.</span></li><li><b>Crée une clé</b><span>Touche « Create API key ». N'active pas la facturation : sans elle, Google ne peut rien te compter.</span></li><li><b>Copie-la et reviens ici</b><span>Colle-la en dessous.</span></li></ol>
      <a class="btn block" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Ouvrir Google AI Studio</a>
      <section class="card gap"><label class="f"><span>Ta clé</span><input id="ai-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Colle la clé ici"></label><button class="btn primary block gap" data-act="ai-key">Tester et enregistrer</button></section>
      <ul class="notes"><li>La clé reste sur cet appareil. Elle n'est pas dans la sauvegarde. Ne l'envoie à personne.</li><li>Les photos et captures que tu donnes à l'IA partent chez Google. Cache les noms et adresses des acheteurs.</li><li>Déjà abonné à Gemini Pro ? L'abonnement ne compte pas pour cette clé, mais la clé gratuite suffit. Ton abonnement sert pour les photos IA, dans l'appli Gemini.</li><li>Google demande d'avoir 18 ans pour créer une clé. Elle est pour ton usage à toi.</li></ul>`;
  }
  function viewSettings() {
    const s = S.settings, n = (l, k, h) => `<label class="f"><span>${l}</span><input data-set="${k}" inputmode="decimal" value="${esc((s[k] ?? '').toString().replace('.', ','))}">${h ? `<small>${h}</small>` : ''}</label>`;
    return `${sub2('Réglages', 'plus', 'Plus')}
      <section><h2>Apparence</h2><div class="seg" role="group" aria-label="Apparence">${[['clair', 'Clair'], ['sombre', 'Sombre'], ['auto', 'Auto']].map(([k, v]) => `<button data-act="theme" data-v="${k}" aria-pressed="${(s.theme || 'clair') === k}">${v}</button>`).join('')}</div></section>
      <section><h2>Argent</h2><div class="fields three">${n('Urssaf, en %', 'urssaf', '12,3 % pour la vente en 2026')}${n('Formation, en %', 'cfp')}${n('Emballage par envoi, en €', 'packaging')}${n('Marge minimum, ×', 'minMultiple')}${n('Remise sur un lot, en %', 'lotPct')}</div>
        <label class="check"><input type="checkbox" data-set="liberatoire"${s.liberatoire ? ' checked' : ''}><span>Versement libératoire de l'impôt, 1 % en plus</span></label></section>
      <section><h2>Délais</h2><div class="fields three">${n('Jours pour envoyer', 'shipDays', 'Compare avec la date de la plateforme')}${n('Annonce morte après, en jours', 'deadDays')}${n('Rappel de sauvegarde, en jours', 'backupEveryDays')}</div></section>`;
  }
  function viewLog() {
    const j = journal();
    return `${sub2('Journal', 'plus', 'Plus')}<div class="filters"><select data-filter="jAccount" aria-label="Boutique">${accOpts(ui.jAccount, 'Toutes les boutiques')}</select><button class="btn" data-act="csv-log">Exporter en CSV</button></div>
        ${j.length ? `<ul class="log">${j.slice(0, 100).map(e => `<li><time>${day(e.at)} ${hour(e.at)}</time><span><b>${EVENTS[e.type] || esc(e.type)}</b> ${esc(e.title || 'Sans titre')}<small>${esc([e.before && e.after && e.before !== e.after ? `${e.before}, puis ${e.after}` : '', e.reason].filter(Boolean).join('. '))}</small></span></li>`).join('')}</ul>${j.length > 100 ? `<p class="muted">Les 100 dernières sur ${j.length}. Le CSV contient tout.</p>` : ''}` : '<p class="muted">Vide pour l\'instant.</p>'}`;
  }

  /* ---------- Fichiers ---------- */
  async function deliver(files, title, text) {
    try { if (navigator.canShare && navigator.canShare({ files }) && /iPhone|iPad|Android/.test(navigator.userAgent + (navigator.maxTouchPoints > 1 && navigator.platform === 'MacIntel' ? 'iPad' : ''))) { await navigator.share(text ? { files, title, text } : { files, title }); return true; } }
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
    const data = JSON.stringify({ app: 'qg-revente', version: 1, exportedAt: Date.now(), items: S.items, accounts: S.accounts, events: S.events, photos: S.photos, texts: S.texts, settings: S.settings, blobs });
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
    for (const s of ['accounts', 'items', 'events', 'photos', 'texts']) { const r = C.mergeRecords(S[s], Array.isArray(d[s]) ? d[s] : []); S[s] = r.all; await DB.putMany(s, r.changed); if (s === 'items') n = r.changed.length; }
    const have = new Set((await DB.all('blobs')).map(b => b.id));
    for (const b of d.blobs || []) if (!have.has(b.id)) await DB.put('blobs', { id: b.id, type: /^image\/(jpeg|png|webp|gif|heic|heif)$/.test(b.type) ? b.type : 'image/jpeg', data: unb64(b.b64) });
    if (!S.settings.lastBackupAt && d.settings) { for (const k of Object.keys(C.DEFAULT_SETTINGS)) if (typeof d.settings[k] === typeof C.DEFAULT_SETTINGS[k]) S.settings[k] = d.settings[k]; await saveSettings(); }
    render(); toast(`${n} article${n > 1 ? 's' : ''} mis à jour`);
  }
  async function addPhotos(i, files, kind, saleId) {
    let ok = 0;
    for (const f of files) {
      try {
        const id = uid(), used = live(S.photos).filter(p => p.itemId === i.id && p.kind === 'annonce' && !!p.ia === (kind === 'ia')).map(p => p.slot);
        const r = kind === 'reelle' ? await Photo.clean(f) : kind === 'ia' ? await Photo.keep(f) : { data: await f.arrayBuffer(), type: f.type || 'image/jpeg' };
        await DB.put('blobs', { id, data: r.data, type: r.type });
        await save('photos', { id, itemId: i.id, kind: kind === 'preuve' ? 'preuve' : 'annonce', ia: kind === 'ia', slot: kind !== 'preuve' ? (['face', 'trois_quarts', 'detail'].find(s => !used.includes(s)) || 'autre') : null, hash: r.hash || null, name: kind === 'preuve' ? (saleId ? 'Colis' : f.name) : '', ...(saleId ? { saleId } : {}), createdAt: Date.now() });
        ok++;
      } catch (e) { toast(e.message, null, true); }
    }
    if (ok && kind !== 'preuve' && i.ownPhotos) { i.ownPhotos = false; await save('items', i); }
    return ok;
  }
  async function upload(files, kind, itemId, saleId) {
    const i = itemOf(itemId || ui.itemId), ok = i ? await addPhotos(i, files, kind, saleId) : 0;
    keepScroll(render); if (ok) toast(kind === 'reelle' ? `${ok} photo${ok > 1 ? 's' : ''} nettoyée${ok > 1 ? 's' : ''}` : kind === 'ia' ? 'Photo IA ajoutée, compare-la avec l\'article' : 'Preuve ajoutée');
  }
  function claudePrompt(i) {
    const facts = [['Article', i.title], ['Catégorie', i.category], ['État', i.condition], ['Marque', i.brand], ['Taille', i.size], ['Dimensions', i.dimensions], ['Matière', i.material], ['Couleur', i.color], ['Défaut', i.defects]].filter(f => f[1]).map(f => `${f[0]} : ${f[1]}`).join('\n');
    return `Écris un titre de 20 à 70 caractères, une description courte et 5 hashtags pour cette annonce de vente.\nUtilise seulement ces faits. S'il manque une information utile, demande-la moi au lieu de l'inventer.\n\n${facts}\n\nRègles : aucune promesse de délai d'envoi, aucune parenthèse, aucun tiret long, aucun crochet, pas de « bonjour » ni « je vends », pas de formule publicitaire, défauts cités clairement, aucune marque non citée ci-dessus.`;
  }

  /* ---------- Actions ---------- */
  const blank = () => { const a = live(S.accounts).find(x => x.status === 'actif') || live(S.accounts)[0]; return { id: uid(), status: 'brouillon', origin: 'occasion', accountId: a ? a.id : '', halal: 'doute', qty: 1, sales: [], checks: {}, season: [], createdAt: Date.now(), title: '', sku: C.nextSku(live(S.items)) }; };
  const cur = () => itemOf(ui.itemId);
  const step = (status, msg, patch) => change(cur(), { status, ...patch }, 'statut', '', msg);
  const A = {
    tab(b) { dropEmpty(); if (b.dataset.v !== 'tournee') ui.touring = false; swap(() => { ui.tab = b.dataset.v; ui.itemId = null; ui.sel = null; }); },
    sec(b) { ui.sec = b.dataset.v; render(); scrollTo(0, 0); },
    see() { ui.sec = 'controle'; render(); scrollTo(0, 0); $('#live .notes') && $('#live .notes').scrollIntoView({ block: 'nearest' }); },
    async theme(b) { S.settings.theme = b.dataset.v; applyTheme(); await saveSettings(); keepScroll(render); },
    paste: pasteStats, market: pasteMarket,
    'ia-face': () => iaPrompt('face'), 'ia-tq': () => iaPrompt('trois_quarts'),
    async decor() { const i = cur(); i.decor = C.nextDecor(i, S.items); i.decorAt = Date.now(); await save('items', i); keepScroll(render); },
    status(b) { ui.status = b.dataset.v; render(); }, period(b) { ui.period = b.dataset.v; render(); },
    open(b) { const i = itemOf(b.dataset.id); if (i && !b.dataset.full && ['brouillon', 'controle', 'pret'].includes(i.status)) return A.resume(b); ui.back = scrollY; swap(() => { ui.tab = 'articles'; ui.itemId = b.dataset.id; ui.sec = i && ['publie', 'pret', 'litige', 'vendu'].includes(i.status) ? 'controle' : 'fiche'; }); },
    back() { ui.itemId = null; render(); scrollTo(0, ui.back || 0); ui.back = 0; },
    async start() { dropEmpty(); const i = blank(); await save('items', i); await log('cree', i); swap(() => { ui.tab = 'vendre'; ui.itemId = i.id; ui.flow = 1; ui.manual = false; ui.check = []; ui.ticks = new Set(); ui.sel = null; }); },
    resume(b) { const i = itemOf(b.dataset.id); ui.touring = ui.touring || ui.tab === 'tournee'; swap(() => { ui.tab = 'vendre'; ui.itemId = i.id; ui.flow = i.status === 'pret' ? 4 : flowStep(i); ui.manual = false; ui.check = []; ui.ticks = new Set(); }); },
    'flow-next'() { const i = cur(); swap(() => { ui.flow = Math.min(4, ui.flow + 1); if (ui.flow === 2 && written(i)) ui.manual = false; if (ui.flow === 2 && AI.on() && !written(i) && !ui.busy) setTimeout(() => A['ai-write']()); }); },
    async 'ai-write'() {
      const i = cur(), old = structuredClone(i), again = written(i); if (ui.busy) return toast('L\'IA finit une autre annonce');
      ui.busy = i.id; keepScroll(render);
      try { const r = await writeWithAi(i); ui.busy = ''; if (ui.itemId === i.id) ui.check = r.check; keepScroll(render); toast('Annonce écrite, relis-la', again ? async () => { await save('items', old); ui.check = []; keepScroll(render); } : null); }
      catch (e) { ui.busy = ''; keepScroll(render); aiError(e); }
    },
    async 'ai-key'() {
      const k = $('#ai-key').value.trim(), b = $('[data-act=ai-key]'); if (k.length < 20) return toast('Colle la clé entière.', null, true);
      b.disabled = true; b.textContent = 'Je teste la clé';
      try { await AI.set(k); render(); scrollTo(0, 0); toast('IA branchée'); } catch (e) { b.disabled = false; b.textContent = 'Tester et enregistrer'; toast(e.message, null, true); }
    },
    async 'ai-off'() { if (!await ask('Débrancher l\'IA ?', '<p>La clé est effacée de cet appareil. Supprime-la aussi dans Google AI Studio si tu ne t\'en sers plus.</p>', 'Débrancher', true)) return; await AI.clear(); render(); toast('IA débranchée'); },
    async 'ai-reply'() {
      const m = $('#buyer').value.trim(); if (!m) return toast('Colle d\'abord le message de l\'acheteur.', null, true);
      ui.buyer = m; if (!AI.on()) return A.tab({ dataset: { v: 'ia' } }); if (ui.busy) return toast('L\'IA finit une autre annonce');
      const i = itemOf(ui.msgItem), o = i ? C.offerIn(m) : null, r = o ? C.offerReply(i, o, accOf(i.accountId), S.settings, false) : null;
      ui.busy = 'reply'; keepScroll(render);
      try { const t = C.tidyText(await AI.ask(C.buyerPrompt(i, m, o, r && r.text), [], { temperature: 0.5 })); ui.reply = r && C.strayPrice(t, [r.price, o]) !== undefined ? r.text : t; ui.replyNet = r ? r : null; ui.busy = ''; keepScroll(render); }
      catch (e) { ui.busy = ''; keepScroll(render); aiError(e); }
    },
    'copy-reply': () => copy(ui.reply, 'Message'),
    async 'ai-lot'() { const l = [...ui.sel].map(itemOf).filter(i => i && realPhotos(i) && !written(i)); if (!l.length) return ask('Rien à écrire', '<p>Choisis des brouillons avec photos et sans texte.</p>', 'Compris'); if (!AI.on()) return A.tab({ dataset: { v: 'ia' } }); ui.sel = null; writeBatch(l); },
    many: addMany,
    'tour-skip'(b) { ui.skip.add(b.dataset.v); render(); scrollTo(0, 0); },
    'tour-write'() { writeBatch(unwritten()); },
    async 'tour-got'(b) { const i = itemOf(b.dataset.id); ui.touring = true; await change(i, { status: 'brouillon', receivedAt: Date.now() }, 'statut', 'Reçu', 'Reçu, passé en brouillon'); A.resume({ dataset: { id: i.id } }); },
    async warehouse() {
      const t = wareText(); if (!t) return;
      if (navigator.share && /iPhone|iPad|Android/.test(navigator.userAgent)) { try { await navigator.share({ text: t }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      copy(t, 'Liste');
    },
    async reminder() {
      let h = null; await dialog('<h2>Rappel quotidien</h2><label class="f"><span>À quelle heure ?</span><input type="time" name="h" value="18:30" required></label><p class="muted">Un évènement s\'ouvre : ajoute-le à ton calendrier.</p><div class="row end"><button value="cancel" class="btn" formnovalidate>Retour</button><button value="ok" class="btn primary">Créer</button></div>', fd => { h = fd.get('h'); });
      const m = /^(\d{2}):(\d{2})/.exec(h || ''); if (m) deliver([new File([C.dailyReminder(+m[1], +m[2], location.origin + location.pathname, Date.now())], 'ma-tournee.ics', { type: 'text/calendar' })], 'Ma tournée');
    },
    async 'photo-tips'() {
      const i = cur(); if (!AI.on()) return A.tab({ dataset: { v: 'ia' } }); if (ui.busy) return; ui.busy = 'tips'; keepScroll(render);
      try { const imgs = []; for (const f of await photoFiles(i, 8)) imgs.push(await Photo.small(f, 800)); const t = C.parsePhotoTips(await AI.ask(C.PHOTO_PROMPT, imgs, { json: true, temperature: 0.2 })); if (!t) throw new Error('L\'IA n\'a pas pu juger ces photos.'); ui.tips = { id: i.id, ...t }; ui.busy = ''; keepScroll(render); }
      catch (e) { ui.busy = ''; keepScroll(render); aiError(e); }
    },
    async 'boost-cut'(b) { const i = itemOf(b.dataset.id), v = +b.dataset.v, old = structuredClone(i), n = { ...i, targetPrice: v, boostedAt: Date.now() }; copy(v.toString().replace('.', ','), 'Prix'); await save('items', n); const e = await log('prix', n, 'Relance', eur(C.num(old.targetPrice)), eur(v)); keepScroll(render); toast(`${price(v)} copié : change le prix sur Vinted`, async () => { await save('items', old); e.deleted = true; await save('events', e); keepScroll(render); }); },
    async 'boost-text'(b) {
      const i = itemOf(b.dataset.id); if (!AI.on()) return A.tab({ dataset: { v: 'ia' } }); if (ui.busy) return; ui.busy = i.id; keepScroll(render);
      try { await writeWithAi(i); ui.fresh = i.id; ui.busy = ''; keepScroll(render); toast('Texte écrit : relis, puis copie'); } catch (e) { ui.busy = ''; keepScroll(render); aiError(e); }
    },
    'boost-copy'(b) { const i = itemOf(b.dataset.id); copy(b.dataset.v === 'title' ? i.title : C.listingText(i, S.photos), b.dataset.v === 'title' ? 'Titre' : 'Texte'); },
    'boost-msg'(b) { copy(C.favMessage(itemOf(b.dataset.id), +b.dataset.v || null), 'Message'); },
    async 'boost-ok'(b) { const i = itemOf(b.dataset.id), old = structuredClone(i); await save('items', { ...i, boostedAt: Date.now() }); keepScroll(render); toast('Relancée, prochaine fois dans 7 jours', async () => { await save('items', old); keepScroll(render); }); },
    async shots() { if (!AI.on()) return pasteStats(); const v = dialog(`<h2>Lire mon Vinted</h2><p>Ouvre ton dressing dans l'appli Vinted, fais défiler et prends des captures d'écran. Choisis-les ici, l'IA relève prix, vues, favoris et articles vendus.</p><div class="stack"><label class="btn primary file">Choisir mes captures${shotsInput('shop')}</label><button value="paste" class="btn">J'ai copié la page sur mon ordinateur</button><button value="cancel" class="btn quiet">Retour</button></div>`); await v; if ($('#dialog').returnValue === 'paste') pasteStats(); },
    'to-status'(b) { swap(() => { ui.tab = 'articles'; ui.itemId = null; ui.status = b.dataset.v; }); },
    rank(b) { swap(() => { ui.tab = 'articles'; ui.itemId = null; ui.status = 'publie'; ui.sort = b.dataset.v; ui.table = true; }); },
    table() { ui.table = !ui.table; keepScroll(render); },
    'flow-back'() { if (ui.flow === 1) return A.tab({ dataset: { v: ui.touring ? 'tournee' : 'jour' } }); swap(() => { ui.flow--; }); },
    manual() { ui.manual = true; render(); $('[data-k=title]').focus(); },
    'all-acts'() { ui.allActs = !ui.allActs; keepScroll(render); },
    async cond(b) { const i = cur(); i.condition = b.dataset.v; await save('items', i); keepScroll(render); },
    async 'ai-send'() {
      const i = cur(), files = await photoFiles(i, 4); copy(C.listingPrompt(i), 'Demande');
      if (await deliver(files, 'Photos', C.listingPrompt(i))) toast('Demande copiée : colle-la avec les photos si elle n\'apparaît pas.');
    },
    async 'ai-paste'() {
      const i = cur(), t = await readClipboard('Réponse de l\'IA', 'Colle ici toute la réponse.'); if (t === null) return;
      const r = C.parseListing(t); if (!r) return toast('Je ne trouve ni titre ni description. Copie toute la réponse de l\'IA.', null, true);
      const old = structuredClone(i); await save('items', { ...i, ...r.fields }); ui.check = r.check; keepScroll(render);
      toast('Annonce remplie, relis-la', async () => { await save('items', old); ui.check = []; keepScroll(render); });
    },
    async 'price-paste'() {
      const i = cur(), t = await readClipboard('Prix sur Vinted', 'Colle ici la page de recherche copiée.'); if (t === null) return;
      const r = C.parsePaste(t); if (!r.length) return toast('Aucun prix dans ce texte. Copie toute la page de recherche.', null, true);
      i.marketPrice = C.median(r.map(x => x.price)); await save('items', i); keepScroll(render); toast(`${r.length} prix lus, demandés par les vendeurs`);
    },
    async give(b) {
      const i = cur(), k = b.dataset.v;
      if (k === 'photos') { if (!await deliver(await photoFiles(i), i.title)) return; }
      else await copy(k === 'titre' ? i.title : k === 'texte' ? C.listingText(i, S.photos) : C.num(i.targetPrice).toString().replace('.', ','), { titre: 'Titre', texte: 'Texte', prix: 'Prix' }[k]);
      ui.ticks.add(k); keepScroll(render);
    },
    async 'flow-publish'() {
      const i = cur(), x = ctx(), r = C.readiness(i, x), a = accOf(i.accountId), t = a ? C.timing(a, x.events, x.now) : { blocks: [], warnings: [] };
      if (r.blocks.length) return ask('Il manque quelque chose', list(r.blocks, 'rouge'), 'Compris');
      if (t.blocks.length && !await ask('Tu publies vite', `${list(t.blocks, 'orange')}<p class="muted">C'est ton propre rythme, tu peux passer outre.</p>`, 'Publier quand même')) return;
      await change(i, { status: 'publie', publishedAt: Date.now(), views: null, favs: null, statsAt: null, relist: false }, 'publie', eur(C.num(i.targetPrice)), 'Annonce suivie'); ui.flow = 5; render(); scrollTo(0, 0);
    },
    async add() {
      const p = dialog('<h2>Importer</h2><div class="stack"><button value="many" class="btn primary">Plusieurs, depuis mes photos</button><button value="paste" class="btn">Lire mon dressing Vinted</button><button value="one" class="btn">Une fiche vide</button><button value="cancel" class="btn quiet">Retour</button></div>');
      await p; const v = $('#dialog').returnValue;
      if (v === 'one') A.new(); else if (v === 'many') addMany(); else if (v === 'paste') A.shots();
    },
    async new() { const i = blank(); await save('items', i); await log('cree', i); ui.tab = 'articles'; ui.itemId = i.id; ui.sec = 'fiche'; ui.back = 0; render(); scrollTo(0, 0); $('[data-k=title]').focus(); },
    async month(b) { const i = cur(), v = b.dataset.v; let s = new Set(i.season || []); if (v === 'all') s = s.size === 12 ? new Set() : new Set(MONTHS.map((_, k) => k + 1)); else s.has(+v) ? s.delete(+v) : s.add(+v); i.season = [...s].sort((x, y) => x - y); await save('items', i); keepScroll(render); },
    'to-sourcing': () => step('sourcing', 'Passé en sourcing'), 'to-draft': () => step('brouillon', 'Passé en brouillon'),
    ordered: () => step('commande', 'Commande notée', { orderedAt: cur().orderedAt || Date.now() }),
    received: () => step('brouillon', 'Reçu, passé en brouillon', { receivedAt: Date.now() }),
    'to-ready'() { if (!C.readiness(cur(), ctx()).blocks.length) step('pret', 'Prêt à publier'); },
    async publish() {
      const i = cur(), x = ctx(), r = C.readiness(i, x), a = accOf(i.accountId), t = a ? C.timing(a, x.events, x.now) : { blocks: [], warnings: [] }, b = r.blocks, w = [...t.blocks, ...r.warnings, ...t.warnings];
      if (b.length) return ask('Pas encore', list(b, 'rouge'), 'Compris');
      if (!await ask('Annonce mise en ligne ?', `<p>Confirme seulement si elle est déjà publiée sur ${esc(a.name)}.</p>${list(w, 'orange')}`, 'Oui, publiée')) return;
      change(i, { status: 'publie', publishedAt: Date.now(), views: null, favs: null, statsAt: null, relist: false }, 'publie', eur(C.num(i.targetPrice)), 'Publié, le minuteur démarre');
    },
    async sell() {
      const i = cur(); let sale;
      await dialog(`<h2>Vente</h2><div class="fields"><label class="f"><span>Prix encaissé</span><input name="price" inputmode="decimal" required value="${esc((i.targetPrice ?? '').toString().replace('.', ','))}"></label><label class="f"><span>Frais à ta charge</span><input name="fees" inputmode="decimal" value="0"></label><label class="f"><span>Date</span><input type="date" name="date" value="${iso(Date.now())}"></label><label class="f"><span>À envoyer avant le</span><input type="date" name="limit" value="${iso(Date.now() + S.settings.shipDays * C.DAY)}"></label><label class="f wide"><span>Acheteur, facultatif</span><input name="buyer" autocomplete="off"></label></div><label class="check"><input type="checkbox" name="hand"><span>Remis en main propre ou déjà envoyé</span></label><p class="muted">Vérifie la date limite sur la plateforme.</p><p class="err" hidden>Écris un prix, par exemple 14,50.</p><div class="row end"><button value="cancel" class="btn" formnovalidate>Retour</button><button value="ok" class="btn primary">Enregistrer</button></div>`, fd => {
        const p = C.num(fd.get('price')); if (p === null || p < 0) { $('#dialog .err').hidden = false; return false; }
        sale = { id: uid(), price: p, fees: C.num(fd.get('fees')) || 0, date: fd.get('date') === iso(Date.now()) ? Date.now() : fromIso(fd.get('date')) || Date.now(), listedAt: i.publishedAt || null, accountId: i.accountId, buyer: (fd.get('buyer') || '').trim(), ship: { state: fd.get('hand') ? 'termine' : 'a_envoyer', deadline: fromIso(fd.get('limit')) } };
      });
      if (!sale) return;
      const n = { ...i, sales: [...(i.sales || []), sale] }, left = C.remaining(n), again = left && C.closesAfterSale(accOf(i.accountId));
      change(i, { sales: n.sales, status: again ? 'pret' : left ? 'publie' : 'vendu', relist: !!again, ...(again ? { publishedAt: null } : {}) }, 'vendu', eur(sale.price), again ? `Vendu, remets l'annonce : il en reste ${left}` : left ? `Vendu, il en reste ${left}` : 'Vendu');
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
    async 'copy-item'() { const o = cur(), i = { ...structuredClone(o), id: uid(), status: 'brouillon', sales: [], publishedAt: null, statsAt: null, views: null, favs: null, previous: null, redone: 0, relist: false, ownPhotos: false, createdAt: Date.now(), title: (o.title || '') + ' copie', sku: C.nextSku(live(S.items)) }; delete i.demo; await save('items', i); await log('cree', i, 'Copie de ' + o.title); ui.itemId = i.id; render(); scrollTo(0, 0); toast('Copie créée, sans les photos'); },
    archive: () => change(cur(), { status: 'archive' }, 'archive', '', 'Archivé'),
    async delete() { const i = cur(); if (!await ask('Supprimer cet article ?', '<p>Il disparaît des listes et des calculs. Pour garder l\'historique des ventes, archive-le plutôt.</p>', 'Supprimer', true)) return; ui.itemId = null; change(i, { deleted: true }, 'supprime', '', 'Article supprimé'); },
    async describe() { const i = cur(); if ((i.description || '').trim() && !await ask('Remplacer la description ?', '<p>Le texte actuel sera remplacé.</p>', 'Remplacer')) return; i.description = C.buildDescription(i, S.photos); await save('items', i); keepScroll(render); },
    prompt: () => copy(claudePrompt(cur()), 'Texte pour Claude'),
    'copy-title': () => copy(cur().title || '', 'Titre'), 'copy-desc': () => copy([cur().description, cur().hashtags].filter(Boolean).join('\n\n'), 'Description'),
    async 'share-photos'() { const f = await photoFiles(cur()); if (!f.length) return toast('Aucune photo sur cette fiche.', null, true); deliver(f, cur().title); },
    async 'photo-del'(b) { const p = S.photos.find(x => x.id === b.dataset.id); p.deleted = true; await save('photos', p); keepScroll(render); toast('Photo retirée', async () => { p.deleted = false; await save('photos', p); keepScroll(render); }); },
    shop: b => shopDialog(b.dataset.id), 'shop-new': () => shopDialog(), backup,
    'csv-log': () => csv('journal.csv', [['Date', 'Boutique', 'Action', 'Article', 'Motif', 'Avant', 'Après'], ...journal().map(e => [new Date(e.at).toLocaleString('fr-FR'), (accOf(e.accountId) || {}).name, EVENTS[e.type] || e.type, e.title, e.reason, e.before, e.after])]),
    'csv-items': () => csv('articles.csv', [['Titre', 'Boutique', 'Statut', 'Origine', 'Catégorie', 'Quantité', 'Reste', 'Coût unitaire', 'Prix visé', 'Marge nette', 'Ventes', 'Net réel'], ...live(S.items).map(i => { const a = accOf(i.accountId), m = C.margin(i, i.targetPrice, a, S.settings), z = v => v === null || v === undefined ? '' : C.round2(v).toString().replace('.', ','); const f = C.finance([i], live(S.accounts), S.settings); return [i.title, a && a.name, C.STATUSES[i.status], C.ORIGINS[i.origin], i.category, C.quantity(i), C.remaining(i), z(C.unitCost(i)), z(C.num(i.targetPrice)), z(m && m.net), z(f.revenue), z(f.net)]; })]),
    select() { ui.sel = ui.sel ? null : new Set(); keepScroll(render); },
    pick(b) { const id = b.dataset.id; ui.sel.has(id) ? ui.sel.delete(id) : ui.sel.add(id); keepScroll(render); },
    'sel-all'() { const l = filtered().map(i => i.id); ui.sel = new Set(ui.sel.size === l.length ? [] : l); keepScroll(render); },
    bulk: bulkEdit,
    async 'use-price'(b) { const i = cur(), v = +b.dataset.v; if (i.status === 'publie') await log('prix', i, 'Prix conseillé', eur(C.num(i.targetPrice)), eur(v)); i.targetPrice = v; await save('items', i); keepScroll(render); toast('Prix changé'); },
    answer() { ui.msgItem = ui.itemId; ui.offer = ''; ui.last = false; A.tab({ dataset: { v: 'messages' } }); },
    'copy-offer'() { const i = itemOf(ui.msgItem), r = C.offerReply(i, ui.offer, accOf(i.accountId), S.settings, ui.last); if (r) copy(r.text, 'Message'); },
    'copy-lot'() { const b = C.bundle(ui.lot.map(itemOf).filter(Boolean), live(S.accounts), S.settings, S.settings.lotPct); if (b) copy(b.text, 'Message'); },
    async lot() { const l = live(S.items).filter(i => ['publie', 'pret'].includes(i.status) && C.num(i.targetPrice) !== null); if (l.length < 2) return ask('Pas assez d\'articles', '<p>Il faut au moins deux articles prêts ou publiés avec un prix.</p>', 'Compris'); await dialog(`<h2>Articles du lot</h2>${l.map(i => `<label class="check"><input type="checkbox" name="l" value="${i.id}"${ui.lot.includes(i.id) ? ' checked' : ''}><span>${esc(i.title)}, ${price(C.num(i.targetPrice))}</span></label>`).join('')}<div class="row end"><button value="cancel" class="btn">Retour</button><button value="ok" class="btn primary">Calculer</button></div>`, fd => { ui.lot = fd.getAll('l'); }); keepScroll(render); },
    async 'copy-text'(b) { const t = S.texts.find(x => x.id === b.dataset.id), f = C.fillText(t.text, itemOf(ui.msgItem)); await copy(f.text, f.missing.length ? 'Texte à compléter' : 'Message'); t.uses = (t.uses || 0) + 1; save('texts', t); },
    'text-edit': b => editText(b.dataset.id, b.dataset.kind),
    async 'save-tpl'() { const i = cur(); let name = null; await dialog(`<h2>Garder comme modèle</h2><label class="f"><span>Nom du modèle</span><input name="name" required value="${esc(i.subcategory || i.category || i.title)}"></label><p class="muted">Garde la catégorie, l'état, la matière, les prix et le texte. Pas les photos.</p><div class="row end"><button value="cancel" class="btn" formnovalidate>Retour</button><button value="ok" class="btn primary">Garder</button></div>`, fd => { name = fd.get('name').trim(); }); if (!name) return;
      // La taille et la couleur changent d'un article à l'autre : elles deviennent des mots à remplir.
      const v = t => ['size', 'color'].reduce((a, k) => (i[k] || '').trim().length > 1 ? a.split(i[k].trim()).join(`{${k === 'size' ? 'taille' : 'couleur'}}`) : a, t || '').replace(i.size && i.size.trim().length === 1 ? new RegExp(`(taille\\s*:?\\s*)${i.size.trim().replace(/[^a-z0-9]/gi, '')}\\b`, 'gi') : /$^/, '$1{taille}');
      const f = {}; C.TEMPLATE_FIELDS.forEach(k => { if (!['size', 'color'].includes(k) && i[k] !== undefined && i[k] !== null && i[k] !== '') f[k] = i[k]; });
      await save('texts', { id: uid(), kind: 'modele', name, title: v(i.title), text: v(i.description), hashtags: i.hashtags || '', fields: f, uses: 0 }); toast('Modèle gardé'); },
    async 'use-tpl'() { const l = texts('modele'), i = cur(); if (!l.length) return ask('Aucun modèle', '<p>Remplis un article, puis touche « Garder comme modèle ».</p>', 'Compris'); let id = null; await dialog(`<h2>Appliquer un modèle</h2><label class="f"><span>Modèle</span><select name="t">${opts(Object.fromEntries(l.map(t => [t.id, t.name])))}</select></label>${(i.description || '').trim() ? '<p class="muted">La description actuelle sera remplacée.</p>' : ''}<div class="row end"><button value="cancel" class="btn">Retour</button><button value="ok" class="btn primary">Appliquer</button></div>`, fd => { id = fd.get('t'); }); if (!id) return; const old = structuredClone(i), t = l.find(x => x.id === id); await save('items', C.applyTemplate(i, t)); t.uses++; await save('texts', t); keepScroll(render); toast('Modèle appliqué', async () => { await save('items', old); keepScroll(render); }); },
    async 'from-tpl'(b) { const t = S.texts.find(x => x.id === b.dataset.id), i = C.applyTemplate({ ...blank(), accountId: '', condition: '' }, t); await save('items', i); await log('cree', i, 'Modèle ' + t.name); ui.tab = 'articles'; ui.itemId = i.id; ui.sec = 'fiche'; render(); scrollTo(0, 0); },
    parcel(b) { ui.parcel = b.dataset.v; render(); }, step(b) { ui.step = b.dataset.v; keepScroll(render); }, year(b) { ui.year += +b.dataset.v; keepScroll(render); },
    async sent(b) { const i = itemOf(b.dataset.id); let t = null; await dialog('<h2>Colis envoyé</h2><label class="f"><span>Numéro de suivi, facultatif</span><input name="t" autocomplete="off"></label><p class="muted">Pense à la photo du colis fermé avec son étiquette : elle te protège en cas de litige.</p><div class="row end"><button value="cancel" class="btn">Retour</button><button value="ok" class="btn primary">Envoyé</button></div>', fd => { t = fd.get('t').trim(); }); if (t === null) return; shipTo(i, b.dataset.sale, { state: 'envoye', track: t, sentAt: Date.now() }, 'Colis envoyé', t); },
    done: b => shipTo(itemOf(b.dataset.id), b.dataset.sale, { state: 'termine' }, 'Vente terminée', ''),
    'parcel-msg'(b) { const i = itemOf(b.dataset.id), s = i.sales.find(x => x.id === b.dataset.sale), t = S.texts.find(x => x.id === (s.ship.state === 'envoye' ? 'rep-envoye' : 'rep-merci') && !x.deleted); if (!t) return toast('Cette réponse a été supprimée dans Messages.', null, true); copy(C.fillText(t.text, i).text, 'Message'); },
    'csv-sales'() { const r = []; live(S.items).filter(i => i.origin !== 'perso').forEach(i => (i.sales || []).forEach(s => { if (new Date(s.date).getFullYear() === ui.year) r.push([s, i]); })); r.sort((a, b) => a[0].date - b[0].date); const z = v => C.round2(C.num(v) || 0).toString().replace('.', ','); csv(`recettes-${ui.year}.csv`, [['Date', 'Numéro', 'Article', 'Acheteur', 'Boutique', 'Montant encaissé', 'Frais', 'Remboursé'], ...r.map(([s, i]) => [new Date(s.date).toLocaleDateString('fr-FR'), i.sku, i.title, s.buyer, (accOf(s.accountId || i.accountId) || {}).name, z(s.price), z(s.fees), s.refund ? 'oui' : 'non'])]); },
    'csv-buys'() { const r = live(S.items).filter(i => i.origin !== 'perso' && !['idee', 'sourcing'].includes(i.status) && C.unitCost(i) !== null).map(i => [i.orderedAt || i.receivedAt || i.createdAt, i]).filter(([t]) => new Date(t).getFullYear() === ui.year).sort((a, b) => a[0] - b[0]); const z = v => C.round2(v).toString().replace('.', ','); csv(`achats-${ui.year}.csv`, [['Date', 'Numéro', 'Article', 'Fournisseur', 'Quantité', 'Prix unitaire', 'Frais', 'Total'], ...r.map(([t, i]) => [new Date(t).toLocaleDateString('fr-FR'), i.sku, i.title, i.source, C.quantity(i), z(C.num(i.buyPrice)), z(C.num(i.buyFees) || 0), z(C.unitCost(i) * C.quantity(i))])]); },
    demo: loadDemo,
    async 'demo-del'() { if (!await ask('Effacer l\'exemple ?', '<p>Seuls les articles de démonstration partent.</p>', 'Effacer', true)) return; const ids = new Set(S.items.filter(i => i.demo).map(i => i.id)); for (const i of S.items.filter(i => i.demo)) await save('items', { ...i, deleted: true }); for (const e of S.events.filter(e => ids.has(e.itemId))) await save('events', { ...e, deleted: true }); render(); toast('Exemple effacé'); }
  };
  function shipTo(i, saleId, patch, msg, reason) { return change(i, { sales: i.sales.map(s => s.id === saleId ? { ...s, ship: { ...s.ship, ...patch } } : s) }, patch.state === 'envoye' ? 'envoye' : 'statut', reason || msg, msg); }
  async function addMany() {
    const l = texts('modele'); let o = null;
    await dialog(`<h2>Plusieurs articles d'un coup</h2><p class="muted">Prends tes photos dans l'ordre, article par article. ${AI.on() ? 'L\'appli les découpe et l\'IA écrit chaque annonce.' : 'L\'appli les découpe et crée les brouillons.'}</p><div class="fields"><label class="f"><span>Photos par article</span><input name="n" inputmode="numeric" value="4"></label><label class="f"><span>Boutique</span><select name="a">${accOpts(blank().accountId)}</select></label><label class="f"><span>Emplacement</span><input name="loc" placeholder="Étagère B2"></label><label class="f"><span>Modèle</span><select name="t">${opts(Object.fromEntries(l.map(t => [t.id, t.name])), '', 'Aucun')}</select></label><label class="f wide"><span>Photos</span><input type="file" name="f" accept="image/*" multiple required></label></div><p class="err" hidden></p><div class="row end"><button value="cancel" class="btn" formnovalidate>Retour</button><button value="ok" class="btn primary">Créer</button></div>`, fd => {
      const files = fd.getAll('f').filter(f => f.size), n = Math.round(C.num(fd.get('n')) || 0), e = $('#dialog .err');
      if (n < 1 || !files.length || files.length % n) { e.hidden = false; e.textContent = n < 1 ? 'Écris le nombre de photos par article.' : !files.length ? 'Choisis tes photos.' : `${files.length} photos ne se divisent pas par ${n}. Il en manque ou il y en a trop.`; return false; }
      o = { files, n, a: fd.get('a'), loc: fd.get('loc').trim(), t: l.find(t => t.id === fd.get('t')) };
    });
    if (!o) return; const total = o.files.length / o.n, made = []; let bad = 0;
    for (let k = 0; k < total; k++) {
      toast(`Article ${k + 1} sur ${total}`);
      let i = { ...blank(), accountId: o.a, location: o.loc }; if (o.t) i = { ...C.applyTemplate({ ...i, condition: '' }, o.t), accountId: o.a };
      await save('items', i); await log('cree', i, 'Ajout en lot'); made.push(i.id);
      if (await addPhotos(i, o.files.slice(k * o.n, (k + 1) * o.n), 'reelle') < o.n) bad++;
    }
    ui.tab = 'articles'; ui.itemId = null; ui.status = 'brouillon'; render(); scrollTo(0, 0); toast(`${total} brouillon${total > 1 ? 's' : ''} créé${total > 1 ? 's' : ''}${bad ? `, ${bad} avec une photo illisible` : ''}`, null, !!bad);
    if (AI.on()) writeBatch(made.map(itemOf).filter(i => i && realPhotos(i) && !written(i)));
  }
  async function bulkEdit() {
    const l = [...ui.sel].map(itemOf).filter(Boolean); let o = null;
    await dialog(`<h2>Modifier ${l.length} article${l.length > 1 ? 's' : ''}</h2><p class="muted">Remplis seulement ce qui change.</p><div class="fields"><label class="f"><span>Prix, en %</span><input name="pct" placeholder="-10"></label><label class="f"><span>Emplacement</span><input name="loc"></label><label class="f"><span>Boutique</span><select name="acc">${accOpts('', 'Ne pas changer')}</select></label><label class="f"><span>État</span><select name="cond">${opts({ 'Très bon état': 'Très bon état', 'Bon état': 'Bon état', Satisfaisant: 'Satisfaisant' }, '', 'Ne pas changer')}</select></label></div><label class="check"><input type="checkbox" name="arch"><span>Archiver ces articles</span></label><p class="err" hidden>Écris un pourcentage entre -90 et 200.</p><div class="row end"><button value="cancel" class="btn" formnovalidate>Retour</button><button value="ok" class="btn primary">Continuer</button></div>`, fd => {
      const raw = fd.get('pct').replace(/[%\s]/g, '').replace(/[\u2212\u2013]/g, '-'), pct = raw ? C.num(raw) : null; if (raw && (pct === null || pct < -90 || pct > 200)) { $('#dialog .err').hidden = false; return false; }
      o = { pct, loc: fd.get('loc').trim(), acc: fd.get('acc'), cond: fd.get('cond'), arch: !!fd.get('arch') };
    });
    if (!o) return; const prices = o.pct ? C.bulkPrice(l, o.pct) : [];
    if (o.pct && !await ask('Nouveaux prix', `<ul class="notes">${prices.map(p => `<li>${esc(p.title || 'Sans titre')} : ${p.old === null ? 'pas de prix, inchangé' : `${price(p.old)} devient ${price(p.price)}${p.held ? ', ton minimum' : ''}`}</li>`).join('')}</ul><p class="muted">Change aussi les prix sur la plateforme.</p>`, 'Appliquer')) return;
    const before = l.map(i => structuredClone(i)), logs = [];
    for (const i of l) {
      const p = prices.find(x => x.id === i.id), n = { ...i }; if (p && p.price !== null) n.targetPrice = p.price; if (o.loc) n.location = o.loc; if (o.acc) n.accountId = o.acc; if (o.cond) n.condition = o.cond; if (o.arch) n.status = 'archive';
      await save('items', n); if (p && p.price !== null && p.price !== p.old) logs.push(await log('prix', n, 'Modification en lot', eur(p.old), eur(p.price))); if (o.arch) logs.push(await log('archive', n, 'Modification en lot'));
    }
    ui.sel = null; keepScroll(render);
    toast(`${l.length} article${l.length > 1 ? 's' : ''} modifié${l.length > 1 ? 's' : ''}`, async () => { for (const b of before) await save('items', b); for (const e of logs) { e.deleted = true; await save('events', e); } keepScroll(render); toast('Annulé'); });
  }
  async function iaPrompt(slot) {
    const i = cur();
    if (!i.decor) { i.decor = C.nextDecor(i, S.items); i.decorAt = Date.now(); await save('items', i); keepScroll(render); }
    const text = C.photoPrompt(i, i.decor, slot); copy(text, 'Demande photo');
    // Sur téléphone : les photos partent directement vers l'appli Gemini ou ChatGPT.
    if (/iPhone|iPad|Android/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) await deliver(await photoFiles(i, 4), 'Photos', text);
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
  /* ---------- IA branchée ---------- */
  function aiError(e) { if (e.code === 'cle' && !AI.on()) return A.tab({ dataset: { v: 'ia' } }); toast(e.message || 'L\'IA n\'a pas répondu.', null, true); }
  async function writeWithAi(i, patience) {
    const imgs = []; for (const f of await photoFiles(i, 4)) imgs.push(await Photo.small(f, 1024));
    const r = C.parseListing(await AI.ask(C.listingPrompt(i), imgs, { patience })); if (!r) throw new Error('L\'IA n\'a pas reconnu l\'article. Ajoute une photo plus nette.');
    // Ce que la personne a déjà écrit elle-même passe avant l'IA.
    const now = itemOf(i.id), keep = {}; for (const k of ['size', 'brand', 'defects', 'dimensions', 'condition']) if ((now[k] || '').toString().trim()) keep[k] = now[k];
    const f = { ...r.fields, ...keep }; if (f.aiPrice && C.num(now.targetPrice) === null) f.targetPrice = f.aiPrice;
    await save('items', { ...now, ...f }); return { check: r.check.filter(k => !keep[k]) };
  }
  async function writeBatch(l) {
    if (ui.batch) return toast('Un lot est déjà en cours'); if (!l.length) return;
    ui.batch = { done: 0, total: l.length }; let ko = 0, stop = null; keepScroll(render);
    for (const i of l) {
      try { await writeWithAi(i, 3); } catch (e) { ko++; if (['cle', 'quota', 'reseau'].includes(e.code)) { stop = e; break; } }
      ui.batch.done++; if (['jour', 'articles', 'tournee'].includes(ui.tab) && !ui.itemId && !$('#dialog').open) keepScroll(render);
    }
    const ok = l.filter(i => written(itemOf(i.id))).length; ui.batch = null; if (['jour', 'articles', 'tournee'].includes(ui.tab) && !ui.itemId && !$('#dialog').open) keepScroll(render);
    toast(stop ? `${plural(ok, 'annonce')} sur ${l.length}. ${stop.message}` : ko ? `${ok} sur ${l.length} écrites, ${ko} à refaire` : `${plural(ok, 'annonce')} écrite${ok > 1 ? 's' : ''}, relis-les`, null, !!(stop || ko));
  }
  async function readShots(files, kind) {
    if ($('#dialog').open) $('#dialog').close('cancel');
    if (!files.length) return; if (!AI.on()) { toast('Branche d\'abord l\'IA gratuite'); return A.tab({ dataset: { v: 'ia' } }); }
    toast(`L'IA lit ${files.length > 1 ? 'tes captures' : 'ta capture'}`); const id = ui.itemId;
    try {
      let r = []; for (let k = 0; k < files.length; k += 4) { const imgs = []; for (const f of files.slice(k, k + 4)) imgs.push(await Photo.small(f, 1600)); r.push(...C.parseShots(await AI.ask(C.SHOTS_PROMPT, imgs, { json: true, temperature: 0, patience: 1 }))); }
      if (!r.length) return toast('Aucun prix lisible sur ces captures.', null, true);
      if (kind === 'shop') return matchRows(r);
      const i = itemOf(id), l = r.filter(x => !x.sold); if (!i || !l.length) return; i.marketPrice = C.median(l.map(x => x.price)); await save('items', i); keepScroll(render); toast(`${l.length} prix lus, demandés par les vendeurs`);
    } catch (e) { aiError(e); }
  }
  async function pasteStats() {
    const r = await askPaste('Coller depuis Vinted', 'Ouvre ton dressing sur Vinted, sélectionne tout, copie, puis colle ici. L\'app lit prix, vues et favoris.', 'Veste en jean, 18,00 €, 120 vues, 6 favoris');
    if (r) matchRows(r);
  }
  // Chaque ligne lue va sur un article connu, en crée un, ou est ignorée. Une vente déjà notée n'est jamais comptée deux fois.
  async function matchRows(r) {
    const pub = live(S.items).filter(i => ['publie', 'pret', 'brouillon'].includes(i.status) && (i.title || '').trim()), gone = live(S.items).filter(i => i.status === 'vendu'), used = new Set();
    const guess = x => { const c = pub.filter(i => !used.has(i.id)).map(i => ({ i, s: C.similarity(i.title, x.title) + (C.num(i.targetPrice) === x.price ? 0.3 : 0) })).sort((a, b) => b.s - a.s)[0]; if (c && c.s >= 0.6) { used.add(c.i.id); return c.i.id; } return ''; };
    const l = r.slice(0, 60).map(x => { const known = x.sold && gone.some(i => C.similarity(i.title, x.title) >= 0.6); return { ...x, known, to: known ? '' : guess(x) }; }); let pick = null;
    await dialog(`<h2>${l.length} annonce${l.length > 1 ? 's' : ''} lue${l.length > 1 ? 's' : ''}</h2><p class="muted">Vérifie à quel article va chaque ligne.${l.some(x => x.sold && !x.known) ? ' Une ligne vendue crée la vente et le colis : ignore celles déjà envoyées.' : ''}</p><ul class="match">${l.map((x, k) => `<li><span><strong>${esc(x.title || 'Sans titre')}</strong><small>${price(x.price)}${x.views !== null ? `, ${x.views} vues` : ''}${x.favs !== null ? `, ${plural(x.favs, 'favori')}` : ''}${x.known ? ', vente déjà notée' : x.sold ? ', vendu' : ''}</small></span><select name="m${k}" aria-label="Article"><option value="">Ignorer</option><option value="+"${x.to || x.known || !x.title ? '' : ' selected'}>Nouvel article</option>${pub.map(i => `<option value="${i.id}"${i.id === x.to ? ' selected' : ''}>${esc(i.title || 'Sans titre')}</option>`).join('')}</select></li>`).join('')}</ul><div class="row end"><button value="cancel" class="btn" formnovalidate>Retour</button><button value="ok" class="btn primary">Enregistrer</button></div>`, fd => { pick = l.map((x, k) => ({ ...x, to: fd.get('m' + k) })); });
    if (!pick) return;
    let up = 0, add = 0, sold = 0; const v = live(S.accounts).find(a => a.platform === 'vinted' && a.status === 'actif');
    const sale = (i, x) => ({ id: uid(), price: x.price, fees: 0, date: Date.now(), listedAt: i.publishedAt || null, accountId: i.accountId, buyer: '', ship: { state: 'a_envoyer', deadline: Date.now() + S.settings.shipDays * C.DAY } });
    for (const x of pick) {
      if (!x.to) continue;
      let i = x.to === '+' ? { ...blank(), title: x.title, targetPrice: x.price, status: 'publie', publishedAt: null, views: null, favs: null, statsAt: null, ...(v ? { accountId: v.id } : {}) } : structuredClone(itemOf(x.to));
      if (x.to === '+') add++; else { up++; if (!x.sold && i.status !== 'publie') { i.status = 'publie'; i.publishedAt = i.publishedAt || Date.now(); } if (!x.sold) i.targetPrice = x.price; }
      if (x.views !== null) i.views = x.views; if (x.favs !== null) i.favs = x.favs; if (x.views !== null || x.favs !== null) i.statsAt = Date.now();
      if (x.sold) { sold++; i.sales = [...(i.sales || []), sale(i, x)]; i.status = C.remaining(i) ? 'publie' : 'vendu'; }
      await save('items', i); if (x.to === '+') await log('cree', i, 'Lu sur Vinted'); if (x.sold) await log('vendu', i, eur(x.price));
    }
    render(); toast(`${up} mis à jour, ${plural(add, 'ajouté')}${sold ? `, ${plural(sold, 'vendu')}` : ''}`);
  }
  async function loadDemo() {
    const n = Date.now(), d = C.DAY, base = { ...blank(), demo: true, halal: 'ok', condition: 'Neuf', source: 'AliExpress', supplierDays: 14, safetyDays: 4, checks: { stock: true, reviews: true, quality: true } };
    const mk = o => ({ ...structuredClone(base), id: uid(), createdAt: n, ...o }), L = 'acc-leboncoin', V = 'acc-vinted', B = 'acc-boutique', src = { origin: 'neuf_stock' };
    const sale = (p, ago, pub) => ({ id: uid(), price: p, fees: 0, date: n - ago * d, listedAt: n - pub * d });
    const items = [
      mk({ ...src, title: 'Brûle-encens en métal doré', category: 'Maison et décoration', accountId: L, status: 'publie', qty: 10, buyPrice: 4, buyFees: 2, targetPrice: 15, minPrice: 12, sku: 'P001', location: 'Étagère B2', dimensions: '12 x 9 cm', marketPrice: 16, demand: 'forte', season: [1, 2, 3], receivedAt: n - 40 * d, publishedAt: n - 22 * d, statsAt: n, views: 140, favs: 6, sales: [{ ...sale(15, 2, 22), buyer: 'Exemple', ship: { state: 'a_envoyer', deadline: n + d } }, sale(14, 12, 22), sale(15, 34, 45)], description: 'État : Neuf\nMatière : Métal\nDéfaut : aucun repéré' }),
      mk({ ...src, title: 'Plateau rond en rotin 30 cm', sku: 'P002', category: 'Cuisine et table', accountId: B, status: 'commande', qty: 6, buyPrice: 5.5, buyFees: 9, targetPrice: 22, marketPrice: 24, demand: 'moyenne', orderedAt: n - 20 * d }),
      mk({ title: 'Veste en jean bleu brut taille M', sku: 'P003', category: 'Vêtements', accountId: V, origin: 'perso', status: 'brouillon', condition: 'Très bon état', buyPrice: 0, targetPrice: 18, marketPrice: 20, demand: 'moyenne', season: [3, 4, 5, 9, 10], size: 'M', description: 'État : Très bon état\nTaille : M\nDéfaut : aucun repéré' }),
      mk({ title: 'Sac banane en toile noire', sku: 'P004', category: 'Sacs et accessoires', accountId: V, status: 'brouillon', condition: 'Bon état', buyPrice: 3, buyFees: 0.5, targetPrice: 12, marketPrice: 13, demand: 'moyenne', season: [4, 5, 6, 7, 8], color: 'Noir', defects: 'petite marque au dos', description: 'État : Bon état\nCouleur : Noir\nDéfaut : petite marque au dos' })
    ];
    for (const i of items) await save('items', i);
    for (const [i, ago] of [[items[0], 22]]) await save('events', { id: uid(), type: 'publie', at: n - ago * d, accountId: i.accountId, itemId: i.id, title: i.title, reason: '15,00 €', before: 'Prêt à publier', after: 'Publié' });
    render(); toast('Exemple chargé, efface-le dans Plus');
  }

  const day2 = matchMedia('(prefers-color-scheme:light)');
  function applyTheme() {
    const t = S.settings.theme || 'clair', v = t === 'auto' ? (day2.matches ? 'clair' : 'sombre') : t;
    document.documentElement.dataset.theme = v;
    $('meta[name=theme-color]').content = v === 'clair' ? '#f4f6fb' : '#0b0d12';
  }
  day2.addEventListener('change', () => ui.ready && applyTheme());

  /* ---------- Rendu et évènements ---------- */
  function swap(fn) {
    const go = () => { fn(); render(); scrollTo(0, 0); };
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion:reduce)').matches) document.startViewTransition(go); else go();
  }
  function keepScroll(fn) { const y = scrollY; fn(); scrollTo(0, y); }
  const wide = matchMedia('(min-width:960px)');
  const VIEWS = { jour: viewDay, vendre: viewFlow, articles: () => ui.itemId ? viewItem() : viewItems(), argent: viewMoney, boutiques: viewShops, plus: viewMore, colis: viewParcels, messages: viewMessages, modeles: viewTemplates, compta: viewBooks, reglages: viewSettings, journal: viewLog, ia: viewAi, relance: viewBoost, tournee: viewTour };
  const PARENT = { vendre: 'jour', colis: 'jour', compta: 'argent', messages: 'plus', modeles: 'plus', boutiques: 'plus', reglages: 'plus', journal: 'plus', ia: 'plus', relance: 'jour', tournee: 'jour' };
  function render() {
    view().innerHTML = VIEWS[ui.tab](); hydrate(view()); view().className = PARENT[ui.tab] && ui.tab !== 'boutiques' ? 'narrow' : '';
    document.body.classList.toggle('in-item', !!$('#bar'));
    document.querySelectorAll('nav [data-act=tab]').forEach(b => b.setAttribute('aria-current', b.dataset.v === ui.tab || (b.dataset.v === PARENT[ui.tab] && (!wide.matches || ui.tab === 'vendre')) ? 'page' : 'false'));
  }
  const NUMERIC = new Set(['qty', 'minPrice', 'buyPrice', 'buyFees', 'targetPrice', 'marketPrice', 'supplierDays', 'safetyDays', 'views', 'favs']);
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
    // Un modèle laisse {taille} ou {couleur} : dès que la valeur est saisie, le titre et le texte se complètent.
    if (done && k !== 'title' && Object.values(C.VARS).includes(k) && v) for (const f of ['title', 'description']) if ((i[f] || '').includes('{')) {
      i[f] = C.fillText(i[f], { ...i, title: '' }).text; const e = $(`[data-k=${f}]`); if (e && e !== el) e.value = i[f]; if (f === 'title') setHead(i.title);
    }
    if (k === 'title') setHead(v);
    clearTimeout(timers.get(i.id)); timers.set(i.id, setTimeout(() => save('items', i), done ? 0 : 400));
    if (done && (['origin', 'halal'].includes(k) || (ui.tab === 'vendre' && k === 'accountId'))) keepScroll(render); else refreshLive();
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (ui.ready && b && !b.disabled && A[b.dataset.act]) { e.preventDefault(); A[b.dataset.act](b); } });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'buyer') ui.buyer = t.value;
    else if (t.id === 'offer') { ui.offer = t.value; $('#offer-box').innerHTML = offerBox(); }
    else if (t.id === 'q') { ui.q = t.value; $('#rows').innerHTML = rows(); hydrate($('#rows')); }
    else if (t.dataset.k && t.tagName !== 'SELECT' && t.type !== 'checkbox') onField(t, false);
  });
  document.addEventListener('focusin', e => { const i = cur(); if (i && e.target.dataset.k === 'targetPrice') i.loggedPrice = C.num(i.targetPrice); });
  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.k) onField(t, true);
    else if (t.dataset.pick) { ui[t.dataset.pick] = t.value; keepScroll(render); }
    else if ('last' in t.dataset) { ui.last = t.checked; $('#offer-box').innerHTML = offerBox(); }
    else if (t.dataset.filter) { ui[t.dataset.filter] = t.value; render(); }
    else if (t.dataset.slot) { const p = S.photos.find(x => x.id === t.dataset.slot); p.slot = t.value; await save('photos', p); refreshLive(); }
    else if (t.dataset.upload) { const f = [...t.files]; t.value = ''; await upload(f, t.dataset.upload, t.dataset.item, t.dataset.for); }
    else if (t.dataset.shot) { const f = [...t.files], k = t.dataset.shot; t.value = ''; await readShots(f, k); }
    else if ('import' in t.dataset) { const f = t.files[0]; t.value = ''; if (f) restore(f); }
    else if (t.dataset.set) { const k = t.dataset.set; S.settings[k] = t.type === 'checkbox' ? t.checked : Math.max(0, C.num(t.value) ?? C.DEFAULT_SETTINGS[k]); await saveSettings(); toast('Réglage enregistré'); }
  });
  // Vues et favoris sont dans le panneau : on le rafraîchit quand on en sort.
  document.addEventListener('focusout', e => { if ($('#live') && $('#live').contains(e.target)) setTimeout(refreshLive, 50); });
  setInterval(() => { document.querySelectorAll('[data-until]').forEach(b => { const r = b.dataset.until - Date.now(); if (r <= 0) render(); else b.textContent = C.duration(r); }); }, 20e3);
  document.addEventListener('visibilitychange', () => { if (ui.ready && !document.hidden && ['jour', 'tournee'].includes(ui.tab)) render(); });

  async function start() {
    ui.persistent = await DB.open(() => { view().innerHTML = '<header class="page"><h1>Un instant</h1></header><p>La base est occupée. Si ça dure, ferme les autres onglets de l\'appli : tes données s\'affichent ici juste après.</p><p class="muted">Rien n\'est perdu.</p>'; });
    for (const s of ['items', 'accounts', 'events', 'photos', 'texts']) S[s] = await DB.all(s);
    if (!S.texts.length) { S.texts = structuredClone(C.DEFAULT_TEXTS); await DB.putMany('texts', S.texts); }
    const st = await DB.get('kv', 'settings'); if (st) { Object.assign(S.settings, st); delete S.settings.id; }
    // Nouveau look clair et bleu en version 5 : appliqué une fois, puis le choix de la personne est gardé.
    if (S.settings.look !== 5) { S.settings.look = 5; S.settings.theme = 'clair'; await saveSettings(); }
    await AI.load();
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
    ui.ready = true; applyTheme(); render();
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
  }
  start();
})();
