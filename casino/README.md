# Casino du Conservateur — guide pour le jury (défi CGI)

> Vérité ou bluff ? Le Conservateur du Musée de la Nuit fait une affirmation sur une œuvre. Tu mises des jetons fictifs : c'est vrai, ou il bluffe ? Chaque manche t'apprend la vraie histoire de l'œuvre. Tes jetons se dépensent ensuite à la **roue des parcours**, qui compose ta visite personnalisée.

## 1. Où se trouve la fonctionnalité, et comment l'utiliser

La fonctionnalité est une page du site du musée, `/` quand on lance `casino/` seul. Dans le site principal, on y accède par une entrée **Casino du Conservateur** dans la navigation. La page compte trois parties :

1. **La table du bluff** (`#table`)
   1. Choisis un pseudo (ton avatar-jeton est généré à partir de ton pseudo).
   2. Lis l'affirmation du Conservateur.
   3. Ajoute des jetons à la mise (10, 25, 50, 100, ou **Tapis**).
   4. Clique sur **C'est vrai** ou **C'est du bluff**. La carte se retourne : verdict et explication.
2. **La roue des parcours** (`#roue`). Pour 50 jetons, la roue tire un thème. Le Conservateur compose alors un parcours de visite de 4 œuvres, adapté à tes erreurs et à tes thèmes faibles.
3. **Le carnet du croupier** (`#carnet`). C'est la transparence de l'IA : ton niveau Elo, le taux de bluff du croupier et pourquoi il a ce niveau, les thèmes à renforcer, le moteur utilisé, et l'historique.

Le bouton **Comment ça marche** ouvre l'aide.

## 2. Mécanique casino retenue, et ce qu'elle apporte

| Mécanique | Version détournée | Valeur pour l'utilisateur |
|---|---|---|
| **Bluff** (poker) | Le croupier ment parfois, de façon plausible | On apprend à **douter** et à vérifier une information sur l'art |
| **Jetons et mises** | La mise mesure ta confiance | Tu réfléchis à ce que tu sais vraiment (métacognition) |
| **Cotes** | Calculées à partir de tes chances estimées | Une question difficile *pour toi* rapporte plus : le défi est équitable |
| **Quitte ou double**, **Tapis** | Remettre son gain en jeu | Tension et envie de rejouer |
| **Jackpot** | 5 bonnes réponses d'affilée = +250 | Récompense la régularité |
| **Roue de la fortune** | Tire le thème d'un parcours de visite | Transforme les jetons gagnés en **vraie recommandation de visite** |
| **Retournement de carte** | Révèle « VRAI » ou « BLUFF » avec l'explication | Chaque manche se termine par un apprentissage |

**Aucun argent réel.** Les jetons sont offerts, ne s'achètent pas et ne s'échangent pas. Si le joueur tombe à zéro, la « banque du musée » lui avance 100 jetons.

## 3. Comment l'IA intervient

L'IA a deux couches complémentaires.

### a) Un modèle de langage : Claude Opus 5.5 (`claude-opus-5-5`), via l'API Anthropic

L'appel se fait côté serveur, dans `server.js`, avec le SDK officiel `@anthropic-ai/sdk`. La clé ne quitte jamais le serveur.

- **`POST /api/claim`** : Claude écrit l'affirmation du croupier sur l'œuvre tirée. Il reçoit :
  - la consigne vrai ou bluff ;
  - le niveau de difficulté visé ;
  - un fait de référence vérifié, pour ancrer la vérité ;
  - les thèmes faibles du joueur.

  Il renvoie l'affirmation, une explication pédagogique et le niveau atteint. La consigne lui demande des bluffs **plausibles** (lieu, date ou technique modifiés), jamais absurdes, et de ne présenter comme vrais que des faits établis.
- **`POST /api/route`** : Claude compose le parcours de visite. Il part du thème tiré par la roue, des œuvres ratées, de la réussite par thème et du niveau Elo du joueur. Il ne choisit que parmi les œuvres de la collection : les identifiants sont contraints par une énumération dans le schéma.

Pour la robustesse :

- **Sorties structurées.** La réponse suit un JSON Schema imposé (`output_config.format`), puis elle est revalidée avec Zod. L'effort est réglé sur `low`, pour la rapidité.
- **Repli en cas de refus.** Le paramètre `fallbacks: "default"` relance la requête sur un autre modèle si celui-ci refuse de répondre.

### b) Un moteur adaptatif local, toujours actif (`public/app.js`)

- **Niveau Elo.** Après chaque réponse, ton score est mis à jour selon l'écart entre ta réussite réelle et ta probabilité estimée. Le niveau de la question suivante vise environ **60 % de chances de réussite**, la zone où l'on apprend le mieux.
- **Modélisation du joueur.** Le croupier observe si tu crois facilement ce qu'on te dit. Plus tu réponds « vrai », plus il bluffe, et inversement (taux borné entre 25 et 75 %). C'est une IA qui **joue contre toi**, et le carnet explique sa stratégie.
- **Révision ciblée.** Six fois sur dix, l'œuvre est tirée dans tes thèmes faibles. Les œuvres ratées reviennent dans les parcours.
- **Cotes justes.** La cote vaut environ 0,96 divisé par ta probabilité de réussite : l'avantage de la maison est minime.

### Mode hors ligne

Sans clé API ou sans réseau, la page bascule automatiquement sur le moteur local, qui utilise les faits vérifiés de `public/data.js`. Le jeu reste entièrement jouable, et le badge indique « Moteur local ».

## 4. Références casino supplémentaires (bonus)

1. **Page 404 thématisée.** Une roulette tourne et la bille tombe sur le **zéro**. Elle s'affiche sur `/la-banque` ou n'importe quelle URL inconnue.
2. **Easter egg `777`.** Tape 7 7 7 n'importe où sur la page : la machine à sous du hall offre 77 jetons (une seule fois) et une pluie de jetons tombe.
3. **Code Konami** (↑ ↑ ↓ ↓ ← → ← → B A) : ouvre le **salon privé « high roller »**, avec tapis et jetons dorés.
4. **Logo cliqué 7 fois** : « Rien ne va plus ! » et un tour de roue gratuit.
5. **Avatars-jetons** générés à partir du pseudo.
6. **Sons synthétisés** (Web Audio, libres de droits) : cliquetis des jetons, carte retournée, cliquets de la roue, jingle du jackpot.
7. **Tapis** (all-in) et **Quitte ou double**.
8. **Jackpot** au bout de 5 bonnes réponses d'affilée, avec pluie de jetons.
9. **Table en feutre vert** : la seule section sombre du site, comme une vraie table de jeu.
10. **Retournement de carte** en 3D avec un tampon « BLUFF » ou « VRAI ».
11. **Banque du musée** : avance de jetons quand on est à sec, avec un message rassurant.
12. **Favicon en jeton** de casino.

## 5. Lancer le projet

Il faut Node.js 18 ou plus récent.

```bash
cd casino
npm install
export ANTHROPIC_API_KEY=sk-ant-...   # facultatif : sans clé, le moteur local prend le relais
npm start
```

Puis ouvre <http://localhost:3200>.

`CASINO_OFFLINE=1 npm start` force le mode local.

## Architecture

```
casino/
├── server.js          serveur HTTP sans framework : fichiers statiques, /api/claim, /api/route, /api/health
├── package.json       dépendances : @anthropic-ai/sdk, zod
└── public/
    ├── index.html     page (sections table, roue, carnet)
    ├── style.css      design clair, une couleur d'accent, une seule section sombre (le feutre)
    ├── app.js         jeu, moteur adaptatif, roue, easter eggs
    ├── data.js        collection : 16 œuvres, avec fait vérifié, bluff et explication (partagée client/serveur)
    └── 404.html       page d'erreur thématisée
```

- **Entrées validées** : chaque appel est vérifié par Zod côté serveur (identifiant d'œuvre connu, niveau de 1 à 3, thèmes connus) et le corps de requête est limité à 16 Ko.
- **Chemins protégés** : le serveur refuse de servir un fichier en dehors de `public/`.
- **Sauvegarde** : l'état du joueur est gardé dans `localStorage` (jetons, Elo, statistiques, historique).
