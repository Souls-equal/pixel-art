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

## Français / anglais

L'interface est **bilingue** : un bouton dans l'en-tête (icône de langues,
interrupteur et code `FR` / `EN`) bascule tout le site d'une langue à l'autre.
Le français reste la langue par défaut ; le choix est mémorisé dans
`localStorage` (`pixel-studio:lang`) et l'attribut `lang` du document suit.

Techniquement, la clé de traduction est **le texte français** : le code écrit
`t("Mes créations")`, et une chaîne absente du dictionnaire anglais s'affiche
simplement en français plutôt que de casser l'écran — on peut donc traduire
incrémentalement. Les variables s'interpolent avec des accolades
(`t("Zone de {w} × {h} px", { w, h })`), et un `#` dans la clé lève une
ambiguïté (`"Annuler#undo"` s'affiche « Annuler » en français, « Undo » en
anglais, alors que `"Annuler"` seul donne « Cancel »).

- `src/lib/i18n.tsx` : `LanguageProvider`, `useI18n()`, `translate()`,
  persistance et bascule.
- `src/lib/i18nEn.ts` : le dictionnaire anglais (une entrée par texte).

## Deux modes

**Pixel art** (2D) : dessin, calques de couleur, import d'image — les
téléchargements (PNG, `.glb`, pack `.zip`) se font depuis **Mes créations**.

### Outils 2D

Crayon (B), Gomme (E), Pot (G), Pipette (I), **Remplacer (C)**, **Contour (T)**,
Ligne (L), Rectangle (R), Ellipse (O), **Déplacer (H)**. Clic droit = gomme,
Alt = pipette.

**Déplacer** : glissez sur la toile pour **sélectionner une zone** (cases
teintées en vert), puis glissez l'intérieur de la sélection pour **déplacer son
contenu**. La zone d'origine est vidée, ce qui sort de la toile est perdu, et le
relief suit les pixels pour que le modèle 3D reste aligné. Une seule étape
d'historique par déplacement (Ctrl+Z), flèches du clavier pour ajuster
(Maj + flèches : 8 cases), Échap pour lâcher la sélection. **Ctrl + clic**
sélectionne directement une couleur. Le clic du milieu fait glisser la vue,
quel que soit l'outil.

**Par couleur (K)** : un clic sélectionne **toutes les cases de la même
couleur**, même celles qui ne se touchent pas — pratique pour recolorer une
arme, isoler un contour ou déplacer tous les reflets d'un coup.

La **barre de sélection** apparaît au-dessus de la toile :

- **Copier** (Ctrl+C), **Couper** (Ctrl+X), **Dupliquer** (Ctrl+D, donne une
  copie flottante une case plus loin, l'original reste en place), **Suppr.**
  (Suppr ou Retour arrière) ;
- **Miroir H** (Maj+H), **Miroir V** (Maj+V) et **Pivoter** (Maj+R) retournent
  ou font pivoter **le contenu de la zone sélectionnée**, sur place : le reste du
  dessin ne bouge pas, et la sélection se replace sur le résultat. Le relief suit
  toujours les pixels ;
- **Coller** (Ctrl+V) se fait **devant** (l'objet recouvre le dessin) ou
  **derrière** (il ne remplit que les cases transparentes) : le bouton bascule
  entre les deux, et la barre reste affichée même sans sélection tant qu'il y a
  quelque chose dans le presse-papiers.

### Coller sans rien écraser : l'objet flottant

Un collage ne modifie **pas** le dessin : il pose un **objet flottant** au-dessus,
grisé par la barre « Objet collé ». On le déplace librement — glisser dessus avec
n'importe quel outil, ou flèches du clavier (Maj + flèches : 8 cases) —, on le
retourne et on le pivote (Maj+H / Maj+V / Maj+R), puis on choisit :

- **Valider** (Entrée) : l'objet rejoint le dessin, en une seule étape
  d'historique (Ctrl+Z annule le collage) ;
- **Retirer** (Échap) : l'objet disparaît et le dessin est **exactement** comme
  avant — rien n'a été écrasé sous l'objet.

Peindre, remplir, tracer, changer de taille ou de dessin valide l'objet au
passage : le trait ne passe jamais sous un objet flottant. Deux sélections
peuvent donc vivre ensemble : l'objet flottant d'un côté, le contenu du dessin de
l'autre (sélection au rectangle et déplacement), chacune déplaçable à son tour —
de quoi animer une flèche posée sur un arc, image par image, sans perdre le fond.

Le presse-papiers **survit au changement de dessin** : copiez une zone dans une
création, ouvrez-en une autre (galerie, import, nouvelle taille de zone) et
collez-la — devant pour l'incruster, derrière pour la glisser sous le dessin
existant.

### Variantes de matériau

Le panneau **Variantes de matériau** (modes 2D et 3D) décline une zone dans les
six matériaux du pack : **Bois**, **Pierre**, **Fer**, **Or**, **Diamant** et
**Pierre de lune** (blanc / rose). Chaque matériau est un dégradé de cinq tons,
de l'ombre la plus profonde à la lumière.

1. Sélectionnez une zone (rectangle ou « Par couleur ») — le panneau s'active ;
2. cliquez un matériau : une **copie** de la sélection apparaît à côté de
   l'original, posée à droite (ou en dessous s'il n'y a pas la place) ;
3. déplacez-la, retournez-la, puis **validez** (Entrée) — c'est l'objet flottant
   habituel.

Deux exceptions évitent de tout recolorer — elles ne concernent que les
variantes, jamais le dessin :

- **Couleurs conservées** : choisissez une couleur (pipette ou code hexadécimal),
  puis « Conserver la couleur active ». Ces teintes gardent leur valeur dans
  toutes les variantes — un contour noir, une gemme, un reflet — et ne prennent
  pas de ton du matériau : les autres couleurs se répartissent sur les cinq tons
  comme si elles n'étaient pas là. Chaque pastille se retire d'un clic, « Tout »
  vide la liste.
- **Zone non affectée** : sélectionnez une zone puis « Protéger la sélection ».
  Les cases protégées (teintées en **ambre** sur la toile) gardent leurs couleurs
  et ne comptent pas dans le classement des ombres ; on peut protéger plusieurs
  zones à la suite (elles s'ajoutent) et « Tout déprotéger » les efface. La zone
  est propre au dessin courant : ouvrir une création remet la protection à zéro.

Un décompte s'affiche dans les deux cas (« n cases gardent leurs couleurs »),
pour savoir ce qui a été laissé de côté.

**Repasser éclaircit** : appliquez une deuxième fois le même matériau sur une
zone déjà peinte à ses tons — la copie est **plus claire d'un cran** (les tons
montent d'un rang, jusqu'au ton le plus clair du matériau). Les cases qui ont
déjà un ton du matériau gardent leur rang, donc les ombres se décalent sans se
redistribuer : deux passages donnent l'ombre moyenne, trois la lumière. Quand
toute la zone est au ton le plus clair, un nouveau clic ne crée plus de copie et
l'app le signale. Le panneau montre l'info : les matériaux déjà présents dans la
sélection passent en **ambre** avec une icône soleil et un rappel sous la grille.
Changer de matériau repart de la conversion normale (pas d'éclaircissement).

**Couleurs classiques** : sous les six matériaux, un bloc dépliable **Couleurs
classiques (16)** propose les teintures du pack, chacune en cinq tons du sombre
au clair — `Blanc`, `Orange`, `Magenta`, `Bleu clair`, `Jaune`, `Lime`, `Rose`,
`Gris`, `Gris clair`, `Cyan`, `Violet`, `Bleu`, `Marron`, `Vert`, `Rouge`,
`Noir`. Elles se déclinent, se repassent (et s'éclaircissent) exactement comme
les matériaux, et se mélangent à eux : un dessin en bois vire au rouge, puis au
rouge plus clair, sans changer d'outil. Un clic sur le titre replie la grille.
Les noms suivent la langue de l'interface (`Rouge` → `Red`, `Gris clair` →
`Light grey`, `Marron` → `Brown`…).

**Palettes modifiables** : les vingt-deux listes de tons appartiennent au joueur.
Le crayon à droite d'une palette ouvre un éditeur — nom libre (24 caractères) et
cinq teintes (pipette, code hexadécimal ou roue) — puis « Enregistrer » : les
variantes suivantes, y compris celles déjà en cours de placement, utilisent la
nouvelle palette. « Nouveau matériau » ajoute une liste de plus (nom et teintes
libres, pastille avec une étoile) ; « Supprimer » s'applique aux listes créées et
aux couleurs classiques, tandis que « Rétablir » rend à une palette livrée ses
tons d'origine. « Rétablir tout » réinstalle les vingt-deux listes par défaut.
Tout est gardé d'une session à l'autre dans le navigateur
(`pixel-studio-materials`), sans toucher aux dessins ; une palette supprimée ne
revient pas au rechargement, et un enregistrement d'avant les couleurs
classiques les reçoit une fois. Le **Fer** est proposé très clair — acier bleuté
du `#55617a` au `#f0f5fc`, plus lumineux que la pierre ton par ton — pour rester
lisible sur les manches et les lames claires du pack.

Les couleurs sont réécrites **par niveau d'ombre** : le ton le plus sombre de la
sélection prend l'ombre du matériau, le plus clair prend sa lumière, et les tons
intermédiaires se répartissent entre les deux. Un dégradé de bois devient donc un
dégradé de fer ou d'or avec les mêmes volumes, sans intervention à la main ; une
zone d'une seule couleur prend le ton médian du matériau. Les cases transparentes
le restent, le **relief est conservé** (le modèle 3D de la copie est identique).
L'original n'est jamais modifié : on garde les deux versions côte à côte, de quoi
préparer une planche « même arme, six matériaux » pour un pack de textures.

**Remplacer** : cliquez une case — **toutes** les cases de la même couleur
prennent la couleur du pinceau, en une seule étape d'historique (Annuler). Clic
droit : elles deviennent transparentes, de quoi retirer une couleur du dessin
entier. En mode 3D, le même outil remplace une épaisseur par l'épaisseur
courante.

Les couleurs presque identiques (dégradés, anti-aliasing, bruit JPEG) sont
attrapées par la **tolérance** : molette de la souris sur la toile pour
l'augmenter ou la diminuer (Shift pour aller plus vite, 0 → 128 d'écart maximal
par canal). Les cases concernées s'allument en vert au survol, avant le clic, et
la valeur courante s'affiche sur le bouton de l'outil.

**Peindre sans être bloqué par le bord** : un geste peut commencer sur le fond
sombre autour de la toile et la traverser — indispensable avec un gros pinceau
(on clique à côté du bord, le débordement peint les cases du bord), pour finir un
trait en sortant du dessin, ou pour dessiner une ligne d'un bord à l'autre. Le
curseur carré du pinceau reste visible même quand il dépasse de la toile. Au
doigt, le fond continue de faire défiler la vue.

**Miroir et rotation** (barre d'outils, groupe « Miroir H / Miroir V / Tourner ») :
retourne **tout** le dessin gauche ↔ droite ou haut ↔ bas, ou le fait pivoter d'un
quart de tour dans un sens ou dans l'autre. La **carte d'épaisseur suit la même
transformation**, le modèle 3D reste donc aligné sur le pixel art ; une rotation
échange largeur et hauteur de la zone. Une seule étape d'historique (Ctrl+Z). Le
bouton **Symétrie** reste à part : il ne concerne que le tracé en cours. Pour ne
retourner qu'une **zone**, utilisez **Miroir H / Miroir V / Pivoter** de la barre
de sélection. Pour un **objet collé**, ce sont les mêmes boutons qui s'appliquent.

**Contour** : cliquez sur la toile — tout le dessin reçoit un contour de 1 px
dans la couleur du pinceau. La **molette** règle l'épaisseur (1 → 8 px, une
bague par passe) et le bouton **Dedans** place le contour à l'intérieur du
dessin (il mange alors le bord) plutôt qu'autour. Une seule étape d'historique.

**Rajouter x px partout** (positif ou négatif) : gonfle ou amincit **tout** le
relief d'un coup — chaque pixel coloré gagne (ou perd) le même nombre de pixels
d'épaisseur, sans toucher au dessin. Le décalage reste affiché, donc un second
clic en rajoute encore ; les valeurs restent bornées entre **0 px** (aucun
volume) et 16 px, et un message précise combien de cases ont buté sur la limite. Une
seule étape d'historique (Ctrl+Z).

**Copier / coller le relief** : dans le panneau 3D, « Copier » prend le volume
du modèle courant (recadré sur la forme, les marges vides ne sont pas copiées),
« Coller » l'applique au dessin ouvert. On garde ainsi le relief d'une épée pour
une variante, ou d'un objet à un autre. À taille de zone identique, le collage
retombe exactement sur les mêmes cases ; si les tailles diffèrent, le relief est
centré sur le dessin et seules les cases qui tombent dans la toile sont
reprises — le reste garde son volume. Une seule étape d'historique (Ctrl+Z).
Raccourcis : **Shift+C** / **Shift+V** en mode 3D. Le presse-papiers survit au
changement de dessin (galerie, import, nouvelle taille de zone).

**Modèle 3D** : à partir du dessin, on extrude des pixels pour obtenir un item
en volume (pack de textures, items Minecraft, props…).

1. Choisir une **épaisseur** dans le panneau de droite.
2. Cliquer / glisser sur la grille : chaque pixel prend cette épaisseur. Un
   dessin neuf part à **1 px** partout, mais l'épaisseur descend jusqu'à **0 px** :
   le curseur accepte 0, la gomme d'épaisseur (clic droit) met la case à plat et
   « Tout aplatir (0 px) » vide tout le volume. À 0 px, le pixel reste coloré
   mais n'a plus de volume, et un modèle **entièrement à 0 n'est pas exporté**
   (ni dans le pack, ni en `.glb` seul) : la texture suffit, Bloxd garde son
   modèle. Une carte d'épaisseur enregistrée est respectée telle quelle au
   chargement, même si elle est toute à zéro.
   Les volumes sont **centrés** sur le plan de l'image — 3 px d'épaisseur donnent
   un bloc de −1,5 à +1,5, 1 px donne un bloc de −0,5 à +0,5. On peut donc donner
   des épaisseurs différentes à différents pixels.
3. **Relief automatique** (bouton « Bomber selon la forme et les couleurs ») :
   le corps prend du volume là où la forme est large, le contour sombre reste
   mince, les reflets et les accents saturés (gemmes, dorures) ressortent d'un
   cran. Le pommeau et la garde, plus larges que la poignée, deviennent donc plus
   épais d'eux-mêmes. Le réglage « relief maximum » borne la hauteur, et le
   crayon d'épaisseur reste là pour corriger à la main.
4. **Télécharger** : plus rien ne s'exporte depuis l'éditeur — le `.glb`
   (glTF binaire, un bloc par pixel extrudé, **un seul matériau**, 1 px = 1
   unité, centré sur l'origine), le PNG et le **pack de textures `.zip`**
   partent de **Mes créations**, une fois le dessin enregistré.

### Un seul matériau (limite de 8)

Beaucoup de moteurs refusent les modèles à plus de 8 matériaux — un export
« une couleur par matériau » en compte un par teinte (200 et plus sur un pixel
art détaillé). L'export n'en produit donc plus qu'un : une **palette PNG est
intégrée dans le `.glb`** (filtrage au plus proche) et chaque face pointe une
case — aucune couleur interpolée, aucun fichier annexe. Le modèle tient en
1 matériau, 1 maillage, 1 primitive. Un dessin sans volume
est bombé automatiquement à l'export pour ne jamais produire un modèle vide.

![Relief automatique des neuf épées](docs/relief-3d.png)

*Les neuf épées du pack, bombées automatiquement puis exportées en `.glb`.*

L'aperçu 3D se tourne à la souris (glisser), se zoome à la molette et se recentre
au double-clic. L'épaisseur est enregistrée avec le dessin et suit l'historique
(Annuler / Rétablir).

### Pack de textures et de modèles (.zip)

L'export d'un pack se fait depuis **« Mes créations »** : chaque carte porte deux
noms de fichiers (voir la [galerie](#noms-de-fichiers-du-pack)), on coche les
créations voulues, puis **« Télécharger le .zip »** produit une archive à la
structure attendue par un pack de textures (dossier `default` de
[`Bloxdy/texture-packs`](https://github.com/Bloxdy/texture-packs)) :

```
<pack>/
  textures/<nom de texture>.png   ← le pixel art à plat, 1 case = 1 pixel
  models/<nom de modèle>.glb      ← le modèle extrudé, 1 seul matériau
```

**Sans les modèles** : la case **« Modèles .glb »** de la barre du pack décoche
l'écriture des `.glb` — l'archive ne contient alors que `textures/…`, et Bloxd
garde **ses propres modèles**, souvent plus jolis pour les blocs (`Stone`,
`Smooth Stone`, `Stone Bricks`, `Messy Stone`…). Le choix est mémorisé dans le
navigateur (`pixel-studio-pack-models`). Pratique aussi quand un modèle dépasse
la **limite de 4 Mio** de Bloxd : au-delà, le jeu refuse le fichier et affiche
« 4 models were not loaded … the limit is 4 MiB ». L'export applique donc la
limite de lui-même : un modèle trop lourd n'est pas écrit, sa texture si, et le
message final indique combien de modèles ont été laissés à Bloxd.

**Ce qui n'est pas exporté** : les modèles **entièrement à 0 px** d'épaisseur
(aucun volume : la texture part seule) et les créations **sans nom** (ni nom de
texture ni nom de modèle : rien à nommer, l'archive les ignore). Le message
final compte séparément ces créations, celles laissées à Bloxd pour leur poids
et celles sans volume ou trop denses.

## Galerie des créations

Bouton **Mes créations** dans l'en-tête : chaque dessin enregistré apparaît avec
deux aperçus (pixel art et volume 3D), son nom (modifiable sur place), sa taille
et sa date.

- **Modifier** ouvre la création **et la garde liée** : chaque changement est
  réenregistré dedans au fur et à mesure (700 ms après le dernier geste), la
  galerie et ses aperçus suivent, et la carte porte un badge « en modification ».
  La pastille dans l'en-tête (« Modification : … ») termine la session en
  enregistrant une dernière fois. On récupère ainsi une création qu'on retouche,
  plutôt que d'en créer une nouvelle à chaque fois.
- **Ouvrir** (ou un clic sur un aperçu) recharge le pixel art **et** ses
  épaisseurs dans l'éditeur, **en copie** : la création de la galerie reste
  intacte ; Ctrl+Z revient au dessin précédent.
- Le bouton d'enregistrement du dialogue devient « Enregistrer comme nouvelle
  création » pendant une modification : il crée une entrée séparée **sans
  interrompre la modification**. La création éditée reste liée et continue d'être
  mise à jour : on peut donc enregistrer autant de fois que voulu, et empiler
  plusieurs copies sous des noms différents dans la même session.
- **Ctrl+S** (⌘S sur Mac) enregistre immédiatement dans la création en cours de
  modification. Hors modification, il ouvre la galerie avec le champ du nom déjà
  rempli et sélectionné : il ne reste qu'à choisir un nom puis « Enregistrer » —
  la page n'est jamais enregistrée par le navigateur.
- **PNG** et **.glb** téléchargent depuis la galerie — **seul endroit d'où
  l'on télécharge** —, sous le nom de fichier de la création (voir ci-dessous) ;
  le PNG est toujours **à fond transparent**, et un dessin sans volume est bombé
  automatiquement pour l'export `.glb`.
- **Suppr.** efface définitivement (avec confirmation).

### Noms de fichiers du pack

Chaque carte porte **deux champs**, juste sous l'aperçu :

- **Texture .png** → le nom du `.png` dans le pack ;
- **Modèle .glb** → le nom du `.glb` dans le pack.

Les deux champs portent une petite flèche **↔** à droite, qui bascule **son**
nom entre les deux écritures du pack : `Golden Sword` ↔ `golden_sword`
(minuscules, espaces en tirets bas ; `AK-47` ↔ `ak-47`). Chaque flèche ne touche
que son propre champ, la bulle annonce le nom visé (`golden_sword.png`), et un
champ vide part du nom de la création.

Ils sont enregistrés avec la création et servent aussi aux boutons **PNG** et
**.glb** de la carte. Laissés vides, ils reprennent le nom de la création ; ils
sont indépendants du nom de la création et l'un de l'autre. `fileSafeName`
nettoie les caractères interdits mais garde les espaces (`Air Walk.png`), et
deux créations qui tomberaient sur le même fichier reçoivent un suffixe `-2`,
`-3`… dans l'archive.

**Recherche d'item Bloxd.** Sous les deux champs, un champ de recherche
(`Item ou bloc (AK-47…)`) propose tous les noms de Bloxd :

- les **1 329 items** officiels ([Item Names](https://bloxd.io/docs/item-names)) ;
- les **1 641 blocs** officiels ([Block Names](https://bloxd.io/docs/block-names)) ;
- les fichiers du pack par défaut de
  [`Bloxdy/texture-packs`](https://github.com/Bloxdy/texture-packs) qui n'ont
  pas de nom officiel (1 541 noms : effets, atlas, variantes…).

Soit **4 327 entrées**, donc les items récents absents du pack par défaut —
`Nova Blade`, `Nova Multitool`, `Nova Chestplate`… — sont bien là.

**Un item, ses états.** Les fichiers d'animation d'un même item sont réunis :
`wood_bow_charging_2.png` et `Wood Bowmetacharging2.glb` ne font plus deux
entrées bancales, mais l'**état 2** de `Wood Bow`. Chercher `Wood Bow` ne
renvoie qu'une ligne, avec un badge ambre donnant le nombre d'états (4 pour un
arc : repos, puis charge 2, 3 et 4) et une flèche qui déplie les frames :

| Ligne choisie | Texture `.png` | Modèle `.glb` |
|---|---|---|
| `Wood Bow` (état 1) | `wood_bow` | `Wood Bow` |
| `2 · charging 2` | `wood_bow_charging_2` | `Wood Bowmetacharging2` |
| `3 · charging 3` | `wood_bow_charging_3` | `Wood Bowmetacharging3` |
| `4 · charging 4` | `wood_bow_charging_4` | `Wood Bowmetacharging4` |

Chaque frame porte **les deux** noms : un arc se nomme donc d'un seul clic par
image, sans chercher la texture d'un côté et le modèle de l'autre. Les mêmes
états existent pour les arbalètes (`Wood Crossbow`…), les arcs de peinture, la
`Compass` (12 directions) et la `Timed Spike Bomb` : **28 items, 92 états**, tous
complets (`png` + `glb`). Une recherche par nom de fichier
(`wood bowmetacharging4`, `compass_dir_10`) retombe sur l'item et déplie ses
états d'office.

La recherche ignore la casse, les espaces et les tirets (`ak47` trouve `AK-47`)
et accepte aussi bien le nom de la texture que celui du modèle
(`wooden_sword` comme `Wood Sword`), ainsi que le nom des états
(`charging 4`). Les items et blocs officiels passent avant les simples fichiers
du pack. Les flèches et Entrée parcourent la liste, chaque suggestion porte un
badge `bloc` pour les blocs, `png` / `glb` selon les fichiers réellement présents
dans le pack, et le nombre d'états quand l'item en a.

Choisir un nom **remplace** les deux valeurs :

| Nom choisi | Texture `.png` | Modèle `.glb` |
|---|---|---|
| `AK-47` | `AK-47` | `AK-47` |
| `Wood Sword` | `wooden_sword` | `Wood Sword` |
| `Gold Sword` | `golden_sword` | `Gold Sword` |
| `Dirt` (bloc) | `dirt` | `dirt` |
| `Nova Blade` (hors pack) | `Nova Blade` | `Nova Blade` |

L'appariement entre les listes se fait sur le nom normalisé, avec les
variantes d'usage (`gold`/`golden`, `wood`/`wooden`) et les pluriels ; quand un
nom n'a pas de `.glb`, **le modèle reprend le nom de la texture** (et
inversement). Les deux champs restent modifiables à la main après coup, et une
nouvelle recherche les remplace à nouveau.

Les noms officiels viennent des fichiers `ITEM_NAMES.txt` et `BLOCK_NAMES.txt`
du dépôt [`Bloxdy/code-api`](https://github.com/Bloxdy/code-api) (versions sans
les variantes `|meta|…` et `[R]`, `[FG]`… et sans les `INTERNAL_MESH_…`) ; les
listes de fichiers ont été relevées le 2025-12-31 via l'API GitHub sur
`default/textures/` et `default/models/`. Tout est embarqué dans
`src/lib/bloxdItems.ts` : aucun appel réseau.

### Dossiers et sélection de groupe

La galerie se range en **dossiers** (colonne de gauche) : « Toutes », « Sans
dossier », puis les dossiers créés. Un dossier s'ajoute avec **Nouveau
dossier**, se renomme par double-clic (ou le crayon) et se supprime sans perdre
son contenu — ses créations repassent simplement en « Sans dossier ». Les
compteurs suivent, et un dessin enregistré depuis un dossier y est rangé
directement.

Chaque carte a une **case à cocher** : on sélectionne autant de créations qu'on
veut, puis la barre de sélection propose **Déplacer vers** un dossier (ou « Sans
dossier »), **Dossier avec la sélection** (créé et nommé aussitôt) et
**Supprimer** la sélection. « Tout sélectionner » prend toutes les créations
affichées dans le filtre courant.

Au premier lancement, les créations livrées avec l'app sont rangées une fois
dans « Épées » et « Textures ».

Tout est stocké dans IndexedDB (`pixel-studio` → `artworks`) : les tableaux de
pixels et d'épaisseurs y sont gardés tels quels, sans encodage, et une toile de
512 × 512 tient sans problème. Le dessin en cours continue d'être sauvegardé
automatiquement en parallèle.

![Aperçus 3D de la galerie](docs/galerie-apercus.png)

## Douze textures de matériaux (512 × 512)

La galerie est livrée avec douze textures de matériaux (bois, pierre, briques,
sable, terre, neige…) en **512 × 512**, ajoutées au premier lancement comme les
épées. Elles servent de base : ouvrez-en une, retouchez-la, exportez le PNG ou
le `.glb`. La planche d'origine est embarquée dans le bundle et chaque case est
agrandie à 512 × 512 à l'enregistrement ; le modèle démarre à 1 px partout,
comme n'importe quel dessin neuf.

## Import : réduire sans dégradé

L'import d'image garde des pixels **nets** : en mode « Bloc », chaque pixel du
résultat prend la couleur dominante de son carré source (les teintes proches sont
regroupées pour absorber le bruit d'un JPEG), donc jamais de couleur interpolée.
Les modes « Voisin » (1 px source = 1 px) et « Douce » (photos) restent
disponibles.

Pour isoler un élément d'une planche (une épée d'un pack 32 × 32, par exemple) :

1. **Sélectionner** la zone au rectangle.
2. **Deviner la taille native** : l'app mesure la grille des frontières de couleur
   et cale le rendu sur la résolution d'origine (ex. 208 px → 32 × 32), en
   repassant la netteté sur « Bloc ».
3. Ajuster au besoin : facteur entier (« Réduction entière » — la sélection
   s'aligne alors sur la grille) ou largeur / hauteur libres.

![Réduction : original, mode Bloc, moyenne](docs/reduction-blocs.png)

De gauche à droite : la sélection d'origine (JPEG de 208 px), le rendu « Bloc »
en 32 × 32 (net, sans dégradé) et une réduction par moyenne classique (floue).

## Modèle de référence (.glb)

Un modèle `.glb` peut être importé comme **calque de fond** : il s'affiche en
**gris translucide** derrière le dessin, ce qui permet de peindre par-dessus —
utile pour reprendre un modèle existant d'un pack de textures.

- Panneau **Modèle en arrière-plan** (modes 2D et 3D) : bouton d'import, nom du
  fichier et nombre de triangles, curseur d'**opacité** (10 à 100 %),
  **Masquer / Afficher** le calque et **Retirer le modèle**.
- Le calque est **non destructif** : il ne modifie aucun pixel, n'entre pas dans
  l'historique (Ctrl+Z ne le concerne pas) et n'est **jamais exporté** — ni dans
  le PNG, ni dans le `.glb`, ni dans le pack `.zip`.
- Seule la géométrie est lue (nœuds, primitives triangulaires) ; les matériaux et
  textures du fichier sont ignorés. La vue est une projection de face à la taille
  de la toile, plus claire là où la surface est proche.
- Un `.glb` **glissé-déposé** ou **collé** (Ctrl+V) dans l'éditeur devient aussi
  un calque de référence ; les images continuent, elles, de passer par l'import
  d'image.

## Modèles 3D des neuf épées

Prêts à l'emploi, générés par l'outil 3D de ce dépôt (relief automatique,
1 matériau, 32 × 32) :

| Dossier | Contenu |
| --- | --- |
| [`swords-glb/texture/`](swords-glb/texture) | 1 matériau + palette PNG intégrée — **à essayer en premier** |
| [`swords-glb/vertex/`](swords-glb/vertex) | 1 matériau + couleurs par sommet — repli si la texture ne s'affiche pas |
| [`swords-glb.zip`](swords-glb.zip) | les 18 fichiers d'un coup (372 ko) |

Fichiers : `amethite_sword.glb`, `astral_sword.glb`, `geo_sword.glb`,
`magmasteel_sword.glb`, `moonstone_sword.glb`, `rubellite_sword.glb`,
`sanguine_sword.glb`, `serpentite_sword.glb`, `spectral_sword.glb` — un par
texture du pack, à renommer si le manifeste attend autre chose. Aucun fichier
annexe : la texture est dans le `.glb`. Les 18 fichiers passent le validateur
Khronos glTF sans erreur ni avertissement.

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
