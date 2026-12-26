const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('./core.js');
const NOW = new Date(2026, 11, 24, 14, 0).getTime();
const S = { ...C.DEFAULT_SETTINGS };
const vinted = { id: 'v', name: 'V', platform: 'vinted', type: 'perso', status: 'actif', quotaDay: 3, alertDay: 5, spacingHours: 3, maxDeletesDay: 2 };
const vpro = { ...vinted, id: 'vp', type: 'pro' };
const lbc = { ...vinted, id: 'l', platform: 'leboncoin', type: 'pro' };
const accounts = [vinted, vpro, lbc];
const post = (h, a = 'v', itemId = 'x') => ({ id: 'e' + h + a, type: 'publie', accountId: a, itemId, at: NOW - h * C.HOUR });
const good = o => ({ id: 'i1', title: 'Brûle-encens arabe en métal doré', description: 'État : neuf', targetPrice: 15, buyPrice: 4, buyFees: 2, qty: 10, condition: 'Neuf', origin: 'neuf_stock', source: 'AliExpress', accountId: 'l', status: 'controle', halal: 'ok', ownPhotos: true, receivedAt: 1, supplierDays: 12, checks: { stock: true, reviews: true, quality: true }, sales: [], ...o });
const pics = id => [{ id: 'p1' + id, itemId: id, kind: 'annonce', slot: 'face', hash: '0'.repeat(16) }, { id: 'p2' + id, itemId: id, kind: 'annonce', slot: 'trois_quarts', hash: 'f'.repeat(16) }];
const ctx = o => ({ items: [], accounts, events: [], photos: [], settings: S, now: NOW, ...o });

test('marge : 15 € vendu, coût 4,20 €, charges 12,4 %', () => {
  const m = C.margin(good(), 15, lbc, S);
  assert.equal(m.cost, 4.2); assert.equal(m.charges, 1.86); assert.equal(m.net, 8.94);
});
test('marge : pas de charges sur un article personnel, commission déduite', () => {
  assert.equal(C.margin(good({ origin: 'perso', buyFees: 0 }), 15, lbc, S).net, 11);
  assert.equal(C.margin(good(), 15, { ...lbc, feePct: 10, feeFixed: 0.5 }, S).net, 6.94);
});
test('marge inconnue si le prix d\'achat manque, virgule acceptée', () => {
  assert.equal(C.margin(good({ buyPrice: '' }), 15, lbc, S), null);
  assert.equal(C.num('4,20'), 4.2);
});
test('finance : vente, retour, perte, capital', () => {
  const it = good({ status: 'publie', sales: [{ price: 15, date: NOW, listedAt: NOW - 4 * C.DAY }, { price: 15, date: NOW, refund: 'retour' }, { price: 15, date: NOW, refund: 'perdu' }] });
  const f = C.finance([it], accounts, S);
  assert.equal(f.revenue, 15); assert.equal(C.round2(f.net), 4.74); assert.equal(C.remaining(it), 8);
  assert.equal(C.round2(f.capital), 33.6); assert.equal(f.avgDays, 4); assert.equal(f.sold, 1);
});
test('quota et espacement', () => {
  const c = C.counters(vinted, [post(1), post(5), post(30), post(1, 'l')], NOW);
  assert.equal(c.today, 2); assert.equal(c.left, 1); assert.equal(c.total, 3); assert.equal(c.nextAt - NOW, 2 * C.HOUR);
  assert.equal(C.timing(vinted, [post(1)], NOW).blocks.length, 1);
  assert.equal(C.timing(vinted, [post(4)], NOW).blocks.length, 0);
  assert.equal(C.timing(vinted, [4, 5, 6, 7, 8].map(h => post(h)), NOW).blocks.length, 1);
});
test('retrait : bloqué avant 7 jours et après 2 par jour', () => {
  assert.equal(C.canRemove({ publishedAt: NOW - 3 * C.DAY }, vinted, [], NOW).blocks.length, 1);
  assert.equal(C.canRemove({ publishedAt: NOW - 10 * C.DAY }, vinted, [], NOW).warnings.length, 1);
  const d = [1, 2].map(h => ({ ...post(h), type: 'retire' }));
  assert.equal(C.canRemove({ publishedAt: NOW - 20 * C.DAY }, vinted, d, NOW).blocks.length, 1);
});
test('règles Vinted : signalées, jamais bloquantes', () => {
  const w = (o, a) => C.platformRules({ origin: o }, a);
  assert.equal(w('neuf_stock', vpro).warnings.length, 1); assert.equal(w('occasion', vinted).warnings.length, 1);
  assert.equal(w('occasion', vpro).warnings.length, 0); assert.equal(w('perso', vinted).warnings.length, 0); assert.equal(w('neuf_stock', lbc).warnings.length, 0);
  assert.equal(w('neuf_stock', vinted).blocks.length, 0); assert.equal(w('perso', null).blocks.length, 1);
  assert.equal(C.accountsAlert([...accounts, { ...vinted, id: 'v2' }]).length, 1);
});
test('texte : chaque interdit est repéré, un texte simple passe', () => {
  const ids = t => C.checkText({ description: t }).map(x => x.id);
  assert.deepEqual(ids('Envoi très rapide'), ['envoi']); assert.deepEqual(ids('Expédition sous 24h'), ['envoi']);
  assert.deepEqual(ids('Robe (bleue)'), ['paren']); assert.deepEqual(ids('Robe \u2014 bleue'), ['tiret']); assert.deepEqual(ids('Robe \u2013 bleue'), ['tiret']);
  assert.deepEqual(ids('Bonjour, robe bleue'), ['intro']); assert.deepEqual(ids('Une pièce intemporelle'), ['blabla']);
  assert.deepEqual(ids('État : bon\nTaille : 38\nTrace de vis à droite, invite de table'), []);
});
test('halal et marques : mots entiers seulement', () => {
  assert.deepEqual(C.findHalal({ title: 'Vinyle décoratif' }), []);
  assert.deepEqual(C.findHalal({ title: 'Verres à vin' }), ['vin']);
  assert.deepEqual(C.findBrands({ title: 'Pull Ralph Lauren' }), ['ralph lauren']);
});
test('doublons : titre, lien, photo, et boutique différente ignorée', () => {
  const a = good(), b = good({ id: 'i2', title: 'Brûle encens arabes doré métal' });
  assert.equal(C.duplicates(a, [a, b], [])[0].block, true);
  assert.equal(C.duplicates(a, [a, { ...b, accountId: 'vp' }], []).length, 0);
  assert.equal(C.duplicates(a, [a, { ...b, status: 'vendu' }], []).length, 0);
  const u = good({ id: 'i3', title: 'Plateau rond', supplierUrl: 'https://www.x.com/p/1?ref=a' });
  assert.equal(C.duplicates({ ...a, supplierUrl: 'http://x.com/p/1/' }, [u], [])[0].block, true);
  const c = good({ id: 'i4', title: 'Tout autre chose' });
  assert.equal(C.duplicates(a, [a, c], [...pics('i1'), ...pics('i4')])[0].reasons[0], 'même photo');
  assert.equal(C.hamming('0f', '00'), 4);
});
test('contrôle : article complet accepté, chaque manque bloque', () => {
  const it = good();
  assert.deepEqual(C.readiness(it, ctx({ items: [it], photos: pics('i1') })).blocks, []);
  const n = o => C.readiness(good(o), ctx({ photos: pics('i1') })).blocks.length;
  assert.equal(n({ ownPhotos: false }), 1); assert.equal(n({ receivedAt: null }), 1); assert.equal(n({ checks: {} }), 3);
  assert.equal(n({ halal: 'non' }), 1); assert.equal(n({ targetPrice: 4 }), 1); assert.equal(n({ accountId: 'vp' }), 0);
  assert.equal(C.readiness(it, ctx()).blocks.length, 3);
  const ia = pics('i1').map(p => ({ ...p, ia: true }));
  assert.deepEqual(C.readiness(it, ctx({ photos: ia })).blocks, ['Ajoute au moins 2 photos réelles.']);
  assert.deepEqual(C.readiness(it, ctx({ photos: [...ia, ...pics('i1').map(p => ({ ...p, slot: 'autre' }))] })).blocks, []);
});
test('risque et potentiel', () => {
  const it = good({ marketPrice: 16, demand: 'forte', season: [1, 2] }), x = ctx({ items: [it], photos: pics('i1') });
  assert.equal(C.risk(it, x).level, 'vert');
  assert.equal(C.risk({ ...it, accountId: 'v' }, x).level, 'orange');
  assert.equal(C.potential(it, x).advice.level, 'vert');
  assert.equal(C.potential({ ...it, halal: 'non' }, x).advice.level, 'rouge');
  assert.equal(C.potential(good({ demand: null }), ctx()).advice.level, 'gris');
});
test('audit : conseils selon les chiffres saisis, jamais sans chiffres', () => {
  const mk = o => good({ status: 'publie', publishedAt: NOW - 20 * C.DAY, statsAt: NOW, ...o });
  const kinds = it => C.audit(ctx({ items: [it], photos: pics('i1'), settings: { ...S, lastBackupAt: NOW } })).actions.map(a => a.kind);
  assert.deepEqual(kinds(mk({ statsAt: null })), ['Chiffres']);
  assert.deepEqual(kinds(mk({ favs: 0, views: 12 })), ['À relancer']);
  assert.deepEqual(kinds(mk({ favs: 6 })), ['Baisser le prix']);
  assert.deepEqual(kinds(mk({ favs: 6, targetPrice: 5 })), ['Garder le prix']);
  assert.deepEqual(kinds(good({ status: 'commande', orderedAt: NOW - 15 * C.DAY })), ['Retard']);
});
test('planning : respecte le quota par jour et l\'écart', () => {
  const names = ['Plateau rotin', 'Lampe laiton', 'Vase verre', 'Panier osier', 'Miroir ovale'];
  const items = names.map((t, n) => good({ id: 'r' + n, title: t, status: 'pret' }));
  const photos = items.flatMap(i => [{ itemId: i.id, kind: 'annonce', slot: 'face' }, { itemId: i.id, kind: 'annonce', slot: 'trois_quarts' }]);
  const s = C.schedule(lbc, ctx({ items, photos }), 7), days = {};
  assert.equal(C.schedule(lbc, ctx({ items: items.map(i => ({ ...i, halal: 'non' })), photos }), 7).length, 0);
  assert.equal(s.length, 5);
  s.forEach((x, i) => { const d = C.startOfDay(x.at); days[d] = (days[d] || 0) + 1; if (i) assert.ok(x.at - s[i - 1].at >= 3 * C.HOUR); });
  Object.values(days).forEach(n => assert.ok(n <= 3));
});
test('JPEG : EXIF, IPTC et commentaires retirés, image intacte', () => {
  const seg = (m, b) => [0xFF, m, 0, b.length + 2, ...b];
  const scan = [0xFF, 0xDA, 0, 2, 9, 9, 0xFF, 0xD9];
  const src = Uint8Array.from([0xFF, 0xD8, ...seg(0xE0, [1]), ...seg(0xE1, [69, 120]), ...seg(0xED, [3]), ...seg(0xFE, [4]), ...seg(0xDB, [5]), ...scan]);
  assert.equal(C.hasMetadata(src), true);
  const out = C.stripMetadata(src);
  assert.equal(C.hasMetadata(out), false);
  assert.deepEqual([...out], [0xFF, 0xD8, ...seg(0xE0, [1]), ...seg(0xDB, [5]), ...scan]);
  assert.throws(() => C.stripMetadata(Uint8Array.from([1, 2, 3])));
});
test('fusion : la version la plus récente gagne', () => {
  const r = C.mergeRecords([{ id: 'a', updatedAt: 5, v: 1 }, { id: 'b', updatedAt: 5, v: 1 }], [{ id: 'a', updatedAt: 9, v: 2 }, { id: 'b', updatedAt: 1, v: 2 }, { id: 'c', updatedAt: 1 }, { bad: 1 }]);
  assert.deepEqual(r.all.map(x => x.v), [2, 1, undefined]); assert.equal(r.changed.length, 2);
});
test('collage : une page de recherche, prix avec protection ignorés', () => {
  const r = C.parsePaste('52\nBébé ancien\n\nTrès bon état\n\n45,00 €\n47,95 €\nincl.\n7\nPlateau laiton\nBon état\n1 200,00 €\n1 260,70 € incl.');
  assert.deepEqual(r, [{ title: 'Bébé ancien', price: 45, views: null, favs: 52 }, { title: 'Plateau laiton', price: 1200, views: null, favs: 7 }]);
  assert.equal(C.median(r.map(x => x.price)), 622.5); assert.equal(C.median([]), null); assert.deepEqual(C.parsePaste('rien'), []);
});
test('collage : vues et favoris avant ou après le prix', () => {
  const a = C.parsePaste('Veste jean\n18,00 €\n120 vues\n6 favoris\nSac toile\n12,00 €\n30 vues\n1 favori');
  assert.deepEqual(a.map(x => [x.title, x.views, x.favs]), [['Veste jean', 120, 6], ['Sac toile', 30, 1]]);
  const b = C.parsePaste('Veste jean\n120 vues · 6 favoris\n18,00 €\nSac toile\n30 vues · 1 favori\n12,00 €');
  assert.deepEqual(b.map(x => [x.title, x.views, x.favs]), [['Veste jean', 120, 6], ['Sac toile', 30, 1]]);
});
test('décor : aucun élément repris des 2 dernières annonces de la boutique', () => {
  const items = [];
  for (let n = 0; n < 60; n++) {
    const it = { id: 'd' + n, accountId: 'v' }, d = C.nextDecor(it, items);
    items.slice(-2).forEach(p => ['mur', 'support', 'lumiere'].forEach(k => assert.notEqual(p.decor[k], d[k])));
    assert.ok(d.mur && d.support && d.lumiere); items.push({ ...it, decor: d, decorAt: n });
  }
  const p = C.photoPrompt({ title: 'Vase', defects: 'éclat au col' }, items[0].decor, 'trois_quarts');
  assert.match(p, /éclat au col/); assert.match(p, /38 à 48/);
});
test('offre : accepte, négocie, dernier prix, refuse', () => {
  const it = good({ minPrice: 12 }), f = (o, last) => { const r = C.offerReply(it, o, lbc, S, last); return [r.action, r.price]; };
  assert.deepEqual(f(10), ['contre', 13]); assert.deepEqual(f(12), ['accepte', 12]); assert.deepEqual(f('20'), ['accepte', 15]);
  assert.deepEqual(f(10, true), ['contre', 12]); assert.deepEqual(f(2), ['contre', 12]);
  assert.equal(C.offerReply({ ...it, minPrice: 15 }, 14, lbc, S).action, 'refuse');
  assert.equal(C.offerReply(it, '', lbc, S), null); assert.equal(C.offerReply(it, 10, lbc, S).net, 7.19);
});
test('prix minimum proposé : jamais sous le coût', () => {
  assert.equal(C.minPrice(good(), lbc, S), 12);
  const cher = good({ buyPrice: 13 }), m = C.minPrice(cher, lbc, S);
  assert.ok(m <= 15 && C.margin(cher, m, lbc, S).net < 1); assert.equal(C.minPrice(good({ minPrice: '9,5' }), lbc, S), 9.5);
});
test('prix conseillé : marché, minimum et perte', () => {
  assert.deepEqual([C.suggestPrice(good({ marketPrice: 20 }), lbc, S).price, C.suggestPrice(good({ marketPrice: 20 }), lbc, S).level], [19, 'vert']);
  assert.equal(C.suggestPrice(good({ marketPrice: 10 }), lbc, S).level, 'orange'); assert.equal(C.suggestPrice(good({ marketPrice: 4 }), lbc, S).level, 'rouge');
  assert.equal(C.suggestPrice(good(), lbc, S).price, 13); assert.equal(C.suggestPrice(good({ buyPrice: null }), lbc, S), null);
});
test('lot : remise, jamais sous la somme des minimums', () => {
  const l = [good({ minPrice: 12 }), good({ id: 'i2', minPrice: 14 })];
  assert.equal(C.bundle(l, accounts, S, 10).price, 27); assert.equal(C.bundle(l, accounts, S, 40).price, 26); assert.equal(C.bundle([l[0]], accounts, S, 10), null);
});
test('modification en lot : respecte le prix minimum', () => {
  const r = C.bulkPrice([good(), good({ minPrice: 14 }), good({ targetPrice: 5 }), good({ targetPrice: null })], -10);
  assert.deepEqual(r.map(x => x.price), [14, 14, 4.5, null]); assert.equal(C.bulkPrice([good({ minPrice: 15 })], -20)[0].held, true);
});
test('textes : variables remplies ou laissées visibles', () => {
  const r = C.fillText('{titre}, taille {Taille}, {prix}, {autre}', { title: 'Veste', targetPrice: 15 });
  assert.equal(r.text, 'Veste, taille {Taille}, 15 €, {autre}'); assert.deepEqual(r.missing, ['taille']);
  const n = C.applyTemplate({ title: '', size: 'M', category: '' }, { title: 'Veste taille {taille}', text: 'Taille : {taille}', fields: { category: 'Vêtements', size: 'L', color: 'Bleu' } });
  assert.deepEqual([n.title, n.description, n.category, n.size, n.color], ['Veste taille M', 'Taille : M', 'Vêtements', 'M', 'Bleu']);
  assert.ok(C.checkText({ description: 'Taille : {taille}' }).length); C.DEFAULT_TEXTS.forEach(x => assert.ok(!/24 ?h|rapide/i.test(x.text)));
});
test('colis : ordre, retard et rappel', () => {
  const mk = (id, d) => good({ id, status: 'vendu', sales: [{ id: 's' + id, price: 15, date: NOW, ship: { state: 'a_envoyer', deadline: d === null ? null : NOW + d * C.DAY } }] });
  const items = [mk('a', 3), mk('b', null), mk('c', -2), mk('d', 0)], l = C.shipments(items, NOW);
  assert.deepEqual(l.map(x => x.item.id), ['c', 'd', 'a', 'b']); assert.equal(l[0].label, 'En retard de 2 jours'); assert.equal(l[0].level, 'rouge');
  assert.deepEqual(C.audit(ctx({ items, settings: { ...S, lastBackupAt: NOW } })).actions.map(a => a.kind), ['Colis', 'Colis']);
  assert.equal(C.shipments([good({ sales: [{ price: 1, date: NOW }] })], NOW).length, 0);
});
test('rangement : numéro suivant', () => { assert.equal(C.nextSku([]), 'P001'); assert.equal(C.nextSku([{ sku: 'P009' }, { sku: 'boite' }, { sku: 'p12' }]), 'P013'); });
test('compta : par trimestre, sans les ventes personnelles', () => {
  const jan = new Date(2026, 0, 10).getTime(), mai = new Date(2026, 4, 2).getTime();
  const it = good({ orderedAt: jan, sales: [{ price: 15, date: jan }, { price: 20, date: mai, fees: 2 }, { price: 15, date: mai, refund: 'retour' }] });
  const r = C.accounting([it, good({ id: 'p', origin: 'perso', sales: [{ price: 99, date: jan }] })], S, 2026, 'trimestre');
  assert.equal(r.length, 4); assert.deepEqual([r[0].revenue, r[0].purchases, r[0].charges], [15, 42, 1.86]);
  assert.deepEqual([r[1].revenue, r[1].refunds, r[1].left], [20, 15, 15.52]); assert.equal(C.accounting([it], S, 2025, 'mois').every(x => !x.revenue), true);
});
test('réponse de l\'IA : lue, nettoyée, doutes signalés', () => {
  const r = C.parseListing('Bien sûr !\n**Titre :** Veste en jean bleu brut (coupe droite)\n- Catégorie : Vêtements\nMarque : à vérifier\nTaille : M\nCouleur : Bleu\nMatière : Coton\nDéfauts : aucun\nDescription : Veste en jean épais \u2014 deux poches.\nBoutons en métal.\n\nPorte bien.\nHashtags : #veste #jean');
  assert.equal(r.fields.title, 'Veste en jean bleu brut, coupe droite'); assert.equal(r.fields.category, 'Vêtements'); assert.equal(r.fields.size, 'M');
  assert.equal(r.fields.description, 'Veste en jean épais, deux poches.\nBoutons en métal.\n\nPorte bien.'); assert.equal(r.fields.hashtags, '#veste #jean');
  assert.deepEqual(r.check, ['brand']); assert.equal('defects' in r.fields, false); assert.equal(C.checkText(r.fields).length, 0);
  assert.equal(C.parseListing('Je ne vois pas de photo.'), null);
  assert.equal(C.parseListing('Titre :\nVase bleu en verre\nDescription :\nVase haut.').fields.title, 'Vase bleu en verre');
});
test('texte final : ajoute seulement ce qui manque', () => {
  const t = C.listingText({ id: 'a', description: 'Veste en bon état.', condition: 'Bon état', size: 'M', hashtags: '#veste' }, []);
  assert.equal(t, 'Veste en bon état.\n\nTaille : M\n\n#veste');
  assert.match(C.listingText({ id: 'a', description: 'Vase', defects: 'éclat au col' }, [{ itemId: 'a', kind: 'annonce', ia: true }]), /Défaut : éclat au col\nPhotos : décor retouché/);
  assert.ok(C.searchLink({ title: 'Veste & jean' }).endsWith('Veste%20%26%20jean')); assert.match(C.listingPrompt({ size: 'L' }), /Taille : L/);
});

test('annonce IA : état et prix estimé, état toujours à vérifier', () => {
  const r = C.parseListing('Titre : Veste bleue\nÉtat : Très bon état\nPrix : environ 18,50 €\nDescription : Veste.');
  assert.equal(r.fields.condition, 'Très bon état'); assert.equal(r.fields.aiPrice, 18.5); assert.deepEqual(r.check, ['condition']);
  assert.equal('aiPrice' in C.parseListing('Titre : Veste\nPrix : à vérifier').fields, false);
});
test('captures : JSON propre, doublons retirés, réponse abîmée', () => {
  const r = C.parseShots('```json\n{"annonces":[{"titre":"Veste  en jean","prix":"18,00 €","vues":120,"favoris":"6","statut":"en ligne"},{"titre":"Veste en jean","prix":18,"vues":120,"favoris":6,"statut":"en ligne"},{"titre":"Sac","prix":12,"vues":null,"favoris":null,"statut":"Vendu"},{"titre":"Sans prix","prix":null}]}\n```');
  assert.deepEqual(r, [{ title: 'Veste en jean', price: 18, views: 120, favs: 6, sold: false }, { title: 'Sac', price: 12, views: null, favs: null, sold: true }]);
  assert.deepEqual(C.parseShots('désolé'), []); assert.deepEqual(C.parseShots(''), []); assert.equal(C.parseShots('Voici : [{"titre":"A","prix":3}] fin').length, 1);
});
test('réponse acheteur : le prix vient des règles, un prix inventé est repéré', () => {
  assert.equal(C.offerIn('Bonjour vous le faites à 10 € ?'), 10); assert.equal(C.offerIn('dispo en taille 38 ?'), null); assert.equal(C.offerIn('10,50e possible'), 10.5);
  assert.equal(C.strayPrice('Je peux descendre à 13 €.', [13, 10]), undefined); assert.equal(C.strayPrice('Allez, 8 euros et c\'est bon.', [13, 10]), 8);
  assert.match(C.buyerPrompt({ title: 'Veste', targetPrice: 15 }, 'dispo ?', null, null), /Ne propose aucune baisse/);
});

test('relancer : baisse au-dessus du minimum, repos de 7 jours, message', () => {
  const base = { id: 'a', status: 'publie', accountId: 'v', buyPrice: 4, targetPrice: 15, minPrice: 12, favs: 6, views: 140, title: 'Veste', origin: 'occasion', publishedAt: NOW - 20 * C.DAY };
  const run = o => C.boosts({ items: [{ ...base, ...o }], accounts, settings: S, now: NOW })[0];
  assert.equal(run({}).cut, 13); assert.equal(run({}).due, true); assert.equal(run({ minPrice: 14.5 }).cut, null); assert.equal(run({ buyPrice: null }).cut, null);
  assert.equal(run({ boostedAt: NOW - 2 * C.DAY }).due, false); assert.equal(run({ boostedAt: NOW - 2 * C.DAY }).rest, 5); assert.equal(run({ favs: 0, publishedAt: NOW - 2 * C.DAY }).due, false);
  assert.match(C.favMessage(base, 13), /à 13\u00a0?.?€/); assert.match(C.favMessage(base, null), /toujours disponible/);
  assert.match(C.canRemove({ redone: 1, publishedAt: NOW - 30 * C.DAY }, vinted, [], NOW).warnings[0], /interdit/);
});

test('avis photos : note bornée, réponse abîmée refusée', () => {
  assert.equal(C.parsePhotoTips('{"note":14,"bien":"","corriger":["a"],"manque":null}').note, 10); assert.equal(C.parsePhotoTips('x'), null);
});
test('tournée : ordre, rythme de publication, passer', () => {
  const it = (id, o) => ({ id, accountId: 'v', sales: [], title: id, origin: 'occasion', ...o }), sale = { id: 's1', price: 10, date: NOW, ship: { state: 'a_envoyer', deadline: NOW } };
  const items = [it('r', { status: 'publie', buyPrice: 4, targetPrice: 15, minPrice: 12, favs: 5, views: 90, publishedAt: NOW - 20 * C.DAY }), it('d', { status: 'brouillon' }), ...[1, 2, 3, 4, 5].map(k => it('p' + k, { status: 'pret', createdAt: k })), it('c', { status: 'commande', orderedAt: NOW - 9 * C.DAY }), it('v', { status: 'vendu', sales: [sale] })];
  const x = { items, accounts, events: [], photos: [], settings: S, now: NOW }, run = skip => C.tour(x, skip, i => i.status === 'pret').map(t => t.key);
  assert.deepEqual(run(new Set()), ['colis:s1', 'recu:c', 'publier:p1', 'publier:p2', 'publier:p3', 'relance:r', 'finir:d']);
  assert.equal(run(new Set(['colis:s1']))[0], 'recu:c');
  const ics = C.dailyReminder(18, 30, 'https://a.b/', NOW); assert.match(ics, /DTSTART:20261224T183000\r\n/); assert.match(ics, /RRULE:FREQ=DAILY/); assert.match(ics, /DTSTAMP:\d{8}T\d{6}Z/);
});

test('entrepôt : colis et photos à faire, sans nom d\'acheteur', () => {
  const items = [{ id: 'a', status: 'vendu', sku: 'P001', title: 'Veste', location: 'B2', sales: [{ id: 's', price: 10, date: NOW, buyer: 'Camille', ship: { state: 'a_envoyer', deadline: NOW } }] }, { id: 'b', status: 'brouillon', sku: 'P002', title: 'Sac', sales: [] }, { id: 'c', status: 'brouillon', sku: 'P003', title: 'Pull', sales: [] }];
  const l = C.warehouseList(items, NOW, i => i.id === 'c');
  assert.match(l, /P001, Veste, rangé B2\. À envoyer aujourd'hui/); assert.match(l, /À prendre en photo \(1\) :\n- P002, Sac/); assert.doesNotMatch(l, /Camille|P003/); assert.equal(C.warehouseList([], NOW, () => true), null);
});
