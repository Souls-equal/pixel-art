# Pixel Studio

Éditeur de pixel art dans le navigateur (React + Vite + TypeScript + Tailwind).
Tout est compilé dans un unique fichier `index.html` grâce à `vite-plugin-singlefile`.

## Développement

```bash
npm install
npm run dev
```

## Build

```bash
npm run build     # génère dist/index.html
npm run preview   # prévisualise le build
```

## Deux modes

**Pixel art** (2D) : dessin, calques de couleur, import d'image, export PNG.

**Modèle 3D** : à partir du dessin, on extrude des pixels pour obtenir un item
en volume (pack de textures, items Minecraft, props…).

1. Choisir une **épaisseur** dans le panneau de droite.
2. Cliquer / glisser sur la grille : chaque pixel prend cette épaisseur.
   Les volumes sont **centrés** sur le plan de l'image — 3 px d'épaisseur donnent
   un bloc de −1,5 à +1,5, 1 px donne un bloc de −0,5 à +0,5. On peut donc donner
   des épaisseurs différentes à différents pixels.
3. **Exporter** en `.glb` (glTF binaire) : un bloc par pixel extrudé, une couleur
   par matériau, 1 px = 1 unité, centré sur l'origine.

L'aperçu 3D se tourne à la souris (glisser), se zoome à la molette et se recentre
au double-clic. L'épaisseur est enregistrée avec le dessin et suit l'historique
(Annuler / Rétablir).

## GitHub Pages

Le site est publié automatiquement à chaque push sur `main` par le workflow
[`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml).

➡️ URL du site : <https://souls-equal.github.io/pixel-art/>

### Mise en place (déjà configurée)

1. Dans **Settings → Pages**, la source (*Build and deployment → Source*) doit être
   réglée sur **GitHub Actions**.
2. Pousser sur `main` déclenche le job *build* puis le job *deploy*.
3. Le déploiement peut aussi être lancé à la main depuis l'onglet **Actions**
   (bouton *Run workflow*, grâce au déclencheur `workflow_dispatch`).

Aucun secret ni token supplémentaire n'est nécessaire : le workflow utilise le
`GITHUB_TOKEN` fourni automatiquement.

`base: "./"` est défini dans `vite.config.ts`, donc le site fonctionne aussi bien
à la racine d'un domaine que dans un sous-dossier (`/pixel-art/`).
