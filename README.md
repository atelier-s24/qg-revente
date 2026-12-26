# QG Revente

Je prends mon article en photo, l'IA écrit l'annonce, l'appli montre le bénéfice et suit la vente. Marche sur iPhone, iPad et PC.

- Ma tournée : colis, commandes reçues, annonces à publier et relances, dans l'ordre. L'appli prépare, je valide sur le site.
- Avis sur les photos avant de publier.
- Annonce : titre, description, état et prix estimé écrits à partir des photos.
- Lot : 20 photos deviennent 5 annonces, écrites à la suite.
- Lire Vinted : l'IA relève prix, vues, favoris et ventes sur mes captures d'écran. Aucun robot ne visite le site.
- Réponses aux acheteurs : l'IA écrit, l'appli tient mon prix minimum.
- Entrepôt : la liste des colis à sortir et des photos à faire, à envoyer en un geste.
- Relancer : baisse de prix et nouveau texte sur l'annonce existante, jamais de suppression en boucle.
- Tableau de bord, tri, colis, stock, compta.

L'IA est Google Gemini, avec ma propre clé gratuite, collée dans Plus > IA. Elle reste dans l'appareil : ni dans ce dépôt, ni dans les sauvegardes. Les photos et captures données à l'IA partent chez Google.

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
| `ai.js` | Appel à l'IA avec la clé de l'utilisateur |
| `app.js`, `style.css`, `index.html` | Interface |
| `sw.js`, `manifest.webmanifest` | Installation et mode hors ligne |
| `serve.js` | Essai sur le PC : `npm start` |

## Limites

- L'appli ne publie rien à ma place et n'est pas reliée à Vinted.
- L'IA peut se tromper : relire la marque, la taille et l'état.
- Les prix du marché viennent d'un texte que tu colles. Ce sont des prix demandés, pas des ventes.
- Les scores sont une aide au tri, pas une prévision.
- Taux Urssaf réglé à 12,3 % plus 0,1 % de formation, à revoir chaque année dans Plus.
