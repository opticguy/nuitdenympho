# Pingu au musée — défi « Et si votre page HTML n'était qu'un grand terrain de jeu ? »

Pingu, le pingouin de KPS, s'est échappé de l'exposition « Pôles ». Il a faim. Aide-le à retrouver les **8 poissons cachés dans les textes** de la page, puis à rentrer dans son **igloo** (le `<footer>`).

Le jeu ne dessine aucun décor : **le décor, c'est la page HTML elle-même**.

## Intégration dans le site principal

Copie `pingu.js` et `pingu.css` à côté de la page, puis ajoute dans le `<head>` :

```html
<link rel="stylesheet" href="pingu.css">
<script src="pingu.js" defer></script>
```

C'est tout : un bouton **Jouer avec Pingu** apparaît en bas à droite. Tu peux aussi lancer le jeu depuis ton propre bouton avec `Pingu.start()`, et l'arrêter avec `Pingu.stop()`.

- Pas de dépendance, pas de build.
- Le jeu fonctionne sur n'importe quelle page qui contient des balises classiques.
- **Il remet la page dans son état d'origine en quittant** : poissons retirés, éléments tombés reposés, `<details>` refermés.
- Les poissons sont cherchés dans `main p`, `main li` et `main blockquote`. Mets donc ton contenu dans un `<main>`.

`index.html` est une page de démonstration (Musée de la Nuit). Pour l'essayer, lance un serveur dans ce dossier :

```bash
python3 -m http.server
```

## Commandes

| Action | Clavier |
|---|---|
| Se déplacer | `←` `→` (ou `Q` `D` / `A` `D`) |
| Sauter | `Espace` ou `↑` |
| Grimper | `↑` / `↓` sur une liste |
| Boule de neige | `X` |
| Prendre un portail | `↓` sur un lien interne |
| Quitter | `Échap` |

Sur mobile, des boutons tactiles apparaissent à l'écran.

## Les balises HTML détournées

| Élément HTML | Rôle dans le jeu |
|---|---|
| `<p>`, `<li>`, `<h2>`, `<h3>`, `<label>`, `<blockquote>` | Plateformes : on traverse par-dessous et on atterrit dessus |
| `<h1>`, `<img>`, `<figure>`, `.pingu-solid` | Murs pleins, impossibles à traverser. On s'y cogne la tête. |
| `<button>` | Trampoline : gros rebond, et le bouton s'écrase sous les pattes |
| `<button type="submit">` | Canon : propulse Pingu en diagonale |
| `<ul>`, `<ol>` | Échelles. Chaque puce est un barreau. |
| `<hr>` | Banquise : ça glisse, vitesse ×1,8 et freinage difficile |
| `<a href="#…">` | Portail : `↓` dessus téléporte Pingu vers la cible de l'ancre |
| `<details>` / `<summary>` | Coffre : un coup de tête par-dessous l'ouvre et révèle son contenu (et parfois un poisson) |
| `<input>`, `<textarea>` | Neige collante : saut réduit de 40 % |
| Mots du texte (`<span>` injectés) | Poissons à ramasser |
| `<progress>` | Jauge des poissons dans le HUD |
| `<footer>` | L'igloo de Pingu : il s'illumine une fois les 8 poissons trouvés |

**Boules de neige.** Une première boule **gèle** l'élément touché (il devient bleu). Une seconde le **fait tomber** de la page. Il disparaît alors du décor, et Pingu peut s'en servir pour ouvrir un passage ou faire tomber un poisson.

**Les glitchs.** Des bugs rouges patrouillent sur les paragraphes. Leur sauter dessus ou leur lancer une boule de neige les élimine. Les toucher coûte un cœur. Tomber hors de la page coûte aussi un cœur.

## La mascotte

Pingu est dessiné en SVG directement dans `pingu.js` (constante `PINGU_SVG`) : pingouin noir et blanc, bec orange, écharpe bleue. Si KPS fournit un visuel officiel, remplace cette constante par son SVG, ou par une balise `<img>`.

## Détails techniques

- **Physique** : gravité, saut avec tolérance après la chute (*coyote time*), plateformes traversables par-dessous et collisions latérales sur les murs pleins. La boucle tourne avec `requestAnimationFrame`.
- **Décor** : les positions des éléments sont lues avec `getBoundingClientRect()`, en coordonnées du document, et relues toutes les 700 ms ou à chaque changement de mise en page. Les éléments fixes ou collants (barre de navigation, par exemple) sont ignorés, puisqu'ils bougent avec le défilement.
- **Caméra** : la page défile en douceur pour suivre Pingu.
- **Préfixe** : toutes les classes commencent par `pingu-` pour ne rien casser sur la page hôte.
- **Mouvements réduits** : le jeu respecte `prefers-reduced-motion`.
- **Débogage** : `Pingu.state` donne la position et les compteurs de Pingu dans la console.
