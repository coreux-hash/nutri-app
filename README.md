# NutriApp

NutriApp range vos ingrédients, vos recettes et vos menus, et calcule leurs valeurs nutritionnelles. Elle permet aussi d'échanger des cartes entre utilisateurs, par fichier.

C'est une application web en HTML, CSS et JavaScript, sans framework, sans compte et sans serveur de données.

**Ce n'est ni une application médicale, ni un suivi calorique.** Elle ne remplace pas l'avis d'un professionnel de santé.

Version : 19.6.3.

## Ouvrir l'application

- **En ligne** : <https://coreux-hash.github.io/nutri-app/>. Après une première ouverture complète, elle s'ouvre aussi sans connexion.
- **Sur un ordinateur** : téléchargez le dépôt, puis, dans son dossier, lancez `python -m http.server 8000` et ouvrez <http://localhost:8000/>.

Quand une nouvelle version est publiée, fermez tous les onglets NutriApp, puis rouvrez l'application.

## Où sont vos données

Vos ingrédients, recettes, menus et photos restent dans votre navigateur, sur votre appareil. Ils ne sont pas dans ce dépôt.

- Chaque appareil, chaque navigateur et chaque adresse garde ses propres données : rien ne se synchronise.
- Effacer les données du site dans le navigateur efface aussi votre bibliothèque.

**Une exception demande Internet** : le scan de texte charge son outil (Tesseract.js) depuis jsDelivr ou unpkg. Le reste fonctionne sans connexion.

## Sauvegarder et restaurer

Page **Échanges**, bouton **Sauvegarde complète** :

- **Télécharger** crée un fichier JSON de votre bibliothèque. Gardez-le hors du navigateur, et ne l'ajoutez pas à ce dépôt public.
- **Charger fichier**, **Valider**, puis **Appliquer** le réimporte :
  - **Remplacer**, choisi par défaut, écrase la bibliothèque de l'appareil par celle du fichier ;
  - **Fusionner** ajoute le contenu du fichier et met à jour les éléments de même nom.

Faites une sauvegarde avant toute restauration.

## Lancer les tests

Avec Node.js 22, dans le dossier du dépôt :

```
node --test
```

Aucune dépendance à installer. Les scripts Python du dossier `qa/` pilotent un navigateur et demandent Playwright.

## Droits

Aucune licence n'est accordée : tous droits réservés. La police Manrope, dans `assets/fonts/`, garde sa propre licence (`assets/fonts/OFL.txt`).
