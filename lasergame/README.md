# Laser Musée — Lasergame Evolution

Notre jeu pour le défi **Lasergame Evolution** (Nuit de l'Info, proposé par le Lycée Louise Michel – BTS SIO).

La nuit tombe sur le musée. Tu traverses un labyrinthe de galeries en 2D, tu franchis des portes qui peuvent tout changer, tu tires au laser dans les murs fissurés pour créer des raccourcis, et tu dois trouver la sortie avant la fin du chrono.

- **Lien du jeu :** `<à remplir : URL de la page>`
- **Dépôt Git :** `<à remplir : URL du dépôt>`

---

## Lancer une partie

**Option 1 : sans rien installer.** Ouvre `index.html` dans un navigateur récent. Le classement est alors enregistré dans ce navigateur uniquement.

**Option 2 : avec le serveur (classement partagé et vue visiteur en ligne).** Il faut Node.js 18 ou plus récent, sans aucune dépendance :

```bash
node server.js
```

Puis ouvre <http://localhost:3000>.

**Dans le jeu :**

1. Saisis ton pseudo.
2. Choisis un mode : **Solo**, **Gardiens** (avec des bots) ou **Duo local** (deux joueurs sur le même clavier).
3. Choisis une taille : **Galerie** (2 min), **Aile** (3 min) ou **Palais** (4 min).
4. Clique sur **Jouer**. Le bouton **?** affiche l'aide à tout moment (touche `H`).

### Commandes

| | Se déplacer | Tirer |
|---|---|---|
| Solo | `Z Q S D` (ou `W A S D`) ou les flèches | `Espace` ou `Entrée` |
| Duo, joueur 1 | `Z Q S D` | `Espace` |
| Duo, joueur 2 | Flèches | `Entrée` |

`Échap` ou `P` : pause. `M` : musique. `H` : aide.

### Vue visiteur

Le lien **Ouvrir la vue visiteur ↗** (ou `index.html?spectate`) affiche la partie en cours en direct, en lecture seule :

- **sur la même machine**, ça passe par `BroadcastChannel`, sans serveur ;
- **sur d'autres machines**, il faut le serveur : il diffuse la partie en Server-Sent Events (`/api/live`). Tes potes ouvrent simplement `http://<ton-ip>:3000/?spectate`.

---

## Règles

- **But :** atteindre le cadre noir **→** avant la fin du chrono. Bonus de sortie : **1000 + 10 × secondes restantes**.
- **+2 points** pour chaque case visitée pour la première fois.
- **Murs :** tirer sur un mur fissuré le détruit et rapporte **+20**. Tirer sur un mur porteur fait perdre **2 secondes**. Le contour du musée est indestructible.
- **Gardiens :** ils te poursuivent et te tirent dessus quand ils t'ont en ligne de mire (**−60** et un court étourdissement). Les toucher les neutralise pendant 6 s (**+75**).
- **Duo :** le premier joueur sorti gagne. Toucher l'autre joueur l'étourdit (**+50** pour le tireur, **−40** pour la cible).

### Les portes

Chaque porte a **2 ou 3 effets** qui tournent :

- **toutes les 25 secondes**, toutes les portes changent d'effet (une notification l'annonce) ;
- **après ton passage**, une porte a **45 %** de chances de passer à son effet suivant ;
- environ **28 % des portes sont grises « ? »** : elles cachent leur couleur *et* leur effet.

Le symbole d'une porte visible indique son effet **actuel**.

| Symbole | Effet | Type |
|---|---|---|
| `+` | +150 points | bonus |
| `−` | −100 points | piège |
| `⇄` | Commandes inversées (8 s) | piège |
| `±` | Points inversés (12 s) : les gains deviennent des pertes, et inversement | piège |
| `♪` | Son surprise : coin-coin, boing, coucou, wah-wah… (+30) | bonus |
| `✦` | Nouveau tir (15 s) : croix, ricochet, perforant, rafale… ou tir à l'envers | bonus |
| `◎` | Téléportation aléatoire | bonus |
| `★` | Accessoire : bouclier, bottes de sept lieues, couronne ×2 ou lanterne | bonus |
| `≋` | Perte des commandes : le personnage erre seul pendant 3 s | piège |
| `☁` | Brouillard (12 s) : vision réduite | piège |
| `◐` | Galerie des glaces (8 s) : le plateau s'affiche en miroir, mais les commandes ne changent pas | piège |
| `⏱` | +10 secondes | bonus |
| `⌛` | −10 secondes | piège |
| `⇆` | Échange de place avec l'autre joueur ou avec un gardien (modes Duo et Gardiens) | piège |
| `◌` | Semelles de plomb (8 s) : déplacement ralenti | piège |

### Les accessoires

- **Bouclier :** bloque le prochain piège ou le prochain tir reçu.
- **Bottes de sept lieues :** déplacement rapide pendant 12 s.
- **Couronne :** points ×2 pendant 15 s.
- **Lanterne :** immunité définitive au brouillard.

---

## Actions et séquences cachées (pour le jury)

Les séquences utilisent la **vraie couleur** des portes traversées, y compris celle des portes grises « ? ». Les couleurs sont R = rouge, B = bleu, G = vert, Y = jaune et P = violet.

| Secret | Comment le déclencher | Effet |
|---|---|---|
| **Synthèse RVB** | Portes rouge → verte → bleue | +300 et laser arc-en-ciel |
| **Jackpot doré** | Trois portes jaunes d'affilée | +500 |
| **Passage dérobé** | Violette → rouge → violette → rouge | Téléportation près de la sortie |
| **Double bleu** | Deux portes bleues d'affilée | Bouclier offert |
| **Coucher de soleil** | Rouge → jaune → verte | +20 secondes |
| **Palette apaisée** | Verte → bleue → violette | Annule tous les malus en cours |
| **Déjà-vu** | Traverser **la même porte** 3 fois de suite (aller-retour) | +250, la porte devient dorée et visible, puis +100 à chaque nouveau passage |
| **Collectionneur** | Traverser au moins une porte de chacune des 5 couleurs | Points ×2 jusqu'à la fin de la partie |
| **Mur secret** | Environ 1 mur fragile sur 5 n’a **aucune fissure** : tire au hasard sur les murs intérieurs | Raccourci caché |
| **Démolisseur** | Détruire 5 murs fissurés d'affilée sans toucher de mur porteur | Tir perforant pendant 20 s |
| **Statue vivante** | Rester immobile 8 s | +150 une fois par partie, et les gardiens t'ignorent tant que tu ne bouges pas |
| **Nuit disco** | Code Konami en jeu : ↑ ↑ ↓ ↓ ← → ← → B A | Couleurs qui tournent, musique accélérée, gardiens plus rapides, +100 |

L'écran de fin liste les secrets découverts pendant la partie (par exemple : « 3 / 12 »).

---

## Classements

Quatre classements :

- **Score**
- **Temps :** sortie la plus rapide
- **Portes :** le plus de portes franchies
- **Économie :** sortie avec le moins d'actions clavier

Chaque partie enregistre aussi le mode, la taille, les tirs, les murs détruits et le nombre de secrets. Avec `server.js`, le classement est partagé et enregistré dans `scores.json`. Sans serveur, il reste dans le navigateur (`localStorage`).

---

## Technique

- **Un seul fichier** `index.html` en HTML, CSS et JavaScript, sans framework ni dépendance. Le rendu utilise Canvas 2D.
- **Labyrinthe** généré à chaque partie (backtracking récursif, plus environ 7 % de boucles pour multiplier les chemins).
- **Gardiens :** poursuite par recherche en largeur (BFS) dans un rayon de 16 cases, tir en ligne de mire.
- **Sons et musique** synthétisés en direct avec la Web Audio API : aucun fichier audio, donc **100 % libre de droits**.
- **Design :** fond clair façon galerie de musée, une couleur d'accent, typographie système, animations à ressort. Le jeu respecte `prefers-reduced-motion`.
- **`server.js`** (Node, sans dépendance) : sert les fichiers, `GET`/`POST /api/scores` (entrées validées et bornées), et `/api/live` en Server-Sent Events pour la vue visiteur.
