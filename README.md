# QG Revente

Je prends mon article en photo, l'appli prépare l'annonce, montre le bénéfice, puis suit la vente. Marche sur iPhone, iPad et PC, même sans connexion.

1. Photos : recadrées, sans position GPS.
2. Annonce : les photos et une demande partent dans mon appli d'IA, je colle la réponse.
3. Prix : bénéfice affiché après achat et Urssaf.
4. Publication : je copie chaque ligne dans l'annonce et je publie moi-même.

Ensuite : offres, colis, stock, compta et conseils sur les annonces qui dorment.

Ce dépôt contient seulement l'application vide. Les articles, les photos et les comptes restent dans l'appareil. Aucune clé, aucun mot de passe, aucun robot.

## Installer sur l'iPhone

1. Ouvre https://atelier-s24.github.io/qg-revente/ dans Safari.
2. Bouton Partager, puis « Sur l'écran d'accueil ».
3. Ouvre l'app par son icône avant de saisir quoi que ce soit : Safari et l'icône ne partagent pas les mêmes données.

## Passer du PC à l'iPhone

Plus, puis Sauvegarder. Mets le fichier dans iCloud Drive. Sur l'autre appareil : Plus, puis Ouvrir une sauvegarde. La version la plus récente de chaque fiche gagne. Le fichier n'est pas chiffré, garde-le dans un dossier privé. Ne l'ajoute jamais à ce dépôt, qui est public.

## Fichiers

| Fichier | Rôle |
|---|---|
| `core.js` | Règles : marges, quotas, scores, doublons, texte, décors IA, copier-coller |
| `core.test.js` | Tests des règles : `npm test` |
| `db.js` | Base locale |
| `photo.js` | Recadrage et nettoyage des photos réelles |
| `app.js`, `style.css`, `index.html` | Interface |
| `sw.js`, `manifest.webmanifest` | Installation et mode hors ligne |
| `serve.js` | Essai sur le PC : `npm start` |

## Limites

- L'appli ne publie rien à ma place et n'est pas reliée à Vinted.
- L'IA peut se tromper : relire la marque, la taille et l'état.
- Les prix du marché viennent d'un texte que tu colles. Ce sont des prix demandés, pas des ventes.
- Les scores sont une aide au tri, pas une prévision.
- Taux Urssaf réglé à 12,3 % plus 0,1 % de formation, à revoir chaque année dans Plus.
