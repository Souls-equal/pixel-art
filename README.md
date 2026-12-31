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
