# QG Revente

Mon tableau de bord de revente : stock, marges, rythme de publication, photos, contrôle des annonces et preuves. Marche sur iPhone, iPad et PC, même sans connexion.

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

- Les prix du marché viennent d'un texte que tu colles. Ce sont des prix demandés, pas des ventes.
- Les scores sont une aide au tri, pas une prévision.
- Taux Urssaf réglé à 12,3 % plus 0,1 % de formation, à revoir chaque année dans Plus.

Police Gabarito, licence OFL, voir `gabarito-OFL.txt`.
