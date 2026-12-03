/*
 * Pingu au musée — mini-jeu qui transforme la page HTML en terrain de jeu.
 *
 * Intégration dans n'importe quelle page :
 *   <link rel="stylesheet" href="pingu.css">
 *   <script src="pingu.js" defer></script>
 * Un bouton « Jouer avec Pingu » apparaît en bas à droite.
 *
 * Chaque balise devient un élément de gameplay :
 *   <p>, <li>, <h1-3>, <label>, <blockquote>  → plateformes (on peut sauter à travers par-dessous)
 *   <img>, <figure>, <h1>, .pingu-solid        → murs pleins (bloquent de tous les côtés)
 *   <button>                                   → trampoline ; <button type=submit> = canon
 *   <ul>, <ol>                                 → échelles (↑ / ↓ pour grimper)
 *   <hr>                                       → banquise glissante (vitesse ×1,8)
 *   <a href="#…">                              → portail : ↓ dessus pour s'y téléporter
 *   <details>                                  → coffre : coup de tête par-dessous pour l'ouvrir
 *   <input>, <textarea>                        → neige collante (saut réduit)
 *   mots du texte                              → poissons cachés à ramasser
 *   <footer>                                   → l'igloo de Pingu (arrivée)
 *   boules de neige                            → gèlent puis font tomber les éléments
 */
(() => {
  'use strict';
  const doc = document;
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const PW = 34, PH = 42;                      // taille de Pingu
  const GRAV = 2300, RUN = 270, JUMP = 760, MAXFALL = 1400;
  const FISH_TOTAL = 8, LIVES = 3;

  const PINGU_SVG = `<svg viewBox="0 0 68 84" aria-hidden="true">
    <ellipse cx="34" cy="80" rx="20" ry="3.5" fill="rgba(0,0,0,.12)"/>
    <path d="M34 4C18 4 9 19 9 38c0 22 9 38 25 38s25-16 25-38C59 19 50 4 34 4Z" fill="#1d1d1f"/>
    <path d="M34 22c-11 0-17 10-17 24 0 15 7 26 17 26s17-11 17-26c0-14-6-24-17-24Z" fill="#fff"/>
    <circle class="eye" cx="27" cy="26" r="3.2" fill="#1d1d1f"/><circle class="eye" cx="41" cy="26" r="3.2" fill="#1d1d1f"/>
    <circle cx="28" cy="25" r="1" fill="#fff"/><circle cx="42" cy="25" r="1" fill="#fff"/>
    <path d="M28 32l6 6 6-6Z" fill="#ff9500"/>
    <path class="wing-l" d="M10 36c-6 6-8 16-5 24 4-3 7-10 8-18Z" fill="#1d1d1f"/>
    <path class="wing-r" d="M58 36c6 6 8 16 5 24-4-3-7-10-8-18Z" fill="#1d1d1f"/>
    <path d="M22 75c-5 0-9 2-9 4h14Z M46 75c5 0 9 2 9 4H41Z" fill="#ff9500"/>
    <path class="scarf" d="M18 44c10 5 22 5 32 0v6c-10 5-22 5-32 0Z" fill="#0071e3"/>
  </svg>`;

  // ------------------------------------------------------------------ état
  let on = false, raf = 0, last = 0;
  let P, plats = [], dirty = true, lastScan = 0;
  let keys = new Set(), fish = [], enemies = [], balls = [], removed = [], frozen = new Map(), opened = [];
  let ui = {}, story = [], storyT = 0, goal = null, wonOnce = false;

  // ------------------------------------------------------------------ UI
  function buildUI() {
    const launch = el('button', 'pingu-launch pingu-ui', `<span class="pingu-mini">${PINGU_SVG}</span><span>Jouer avec Pingu</span>`);
    launch.type = 'button';
    launch.onclick = () => on ? stop() : start();
    doc.body.append(launch);
    ui.launch = launch;
  }
  function el(tag, cls, html) { const e = doc.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; }

  function buildGameUI() {
    ui.hud = el('div', 'pingu-hud pingu-ui', `
      <div class="pingu-hud-row"><b>Pingu</b><span class="pingu-hearts"></span></div>
      <label class="pingu-hud-row">Poissons <progress max="${FISH_TOTAL}" value="0"></progress><span class="pingu-count">0/${FISH_TOTAL}</span></label>
      <div class="pingu-keys">← → bouger · ↑/Espace sauter · X boule de neige · ↓ portail · Échap quitter</div>`);
    ui.pingu = el('div', 'pingu-player pingu-ui', PINGU_SVG);
    ui.bubble = el('div', 'pingu-bubble pingu-ui');
    ui.layer = el('div', 'pingu-layer pingu-ui');
    ui.touch = el('div', 'pingu-touch pingu-ui', `<button data-k="ArrowLeft" aria-label="Gauche">◀</button><button data-k="ArrowRight" aria-label="Droite">▶</button><span></span><button data-k="ArrowDown" aria-label="Portail">▼</button><button data-k="KeyX" aria-label="Boule de neige">❄</button><button data-k="Space" aria-label="Sauter">▲</button>`);
    ui.touch.querySelectorAll('button').forEach(b => {
      const k = b.dataset.k;
      b.addEventListener('pointerdown', e => { e.preventDefault(); press(k); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => b.addEventListener(t, () => keys.delete(k)));
    });
    doc.body.append(ui.layer, ui.pingu, ui.bubble, ui.hud, ui.touch);
  }

  function say(text, ms = 3200) { story.push([text, ms]); }
  function updateBubble(dt) {
    if (storyT > 0) storyT -= dt * 1000;
    if (storyT <= 0) {
      if (story.length) { const [t, ms] = story.shift(); ui.bubble.textContent = t; ui.bubble.classList.add('show'); storyT = ms; }
      else ui.bubble.classList.remove('show');
    }
    const bx = Math.max(scrollX + 140, Math.min(scrollX + innerWidth - 140, P.x + PW / 2));
    ui.bubble.style.transform = `translate(${bx}px, ${P.y - 12}px) translate(-50%, -100%)`;
  }

  // ------------------------------------------------------------------ scan du DOM
  const SEL = 'h1,h2,h3,h4,p,li,label,blockquote,button,img,figure,hr,a[href^="#"],input,textarea,select,summary,details,ul,ol,footer,.pingu-solid,.pingu-platform';
  function kindOf(e) {
    const t = e.tagName;
    if (e.matches('footer')) return 'goal';
    if (t === 'UL' || t === 'OL') return 'ladder';
    if (t === 'BUTTON') return e.type === 'submit' ? 'cannon' : 'spring';
    if (t === 'HR') return 'ice';
    if (t === 'A') return 'portal';
    if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return 'sticky';
    if (t === 'SUMMARY') return 'chest';
    if (t === 'DETAILS') return 'none';
    if (t === 'IMG' || t === 'FIGURE' || t === 'H1' || e.matches('.pingu-solid')) return 'solid';
    return 'oneway';
  }
  // les éléments fixes ou collants bougent avec le défilement : on ne s'en sert pas comme plateformes
  function pinned(e) {
    for (let n = e; n && n !== doc.body; n = n.parentElement) { const pos = getComputedStyle(n).position; if (pos === 'fixed' || pos === 'sticky') return true; }
    return false;
  }
  function scan() {
    plats = [];
    const sy = scrollY, sx = scrollX;
    for (const e of doc.querySelectorAll(SEL)) {
      if (e.closest('.pingu-ui') || e.classList.contains('pingu-gone')) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 8 || r.height < 2) continue;
      const cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      if (pinned(e)) continue;
      const k = kindOf(e);
      if (k === 'none') continue;
      plats.push({ e, k, l: r.left + sx, t: r.top + sy, r: r.right + sx, b: r.bottom + sy });
    }
    dirty = false; lastScan = performance.now();
  }

  // ------------------------------------------------------------------ poissons & ennemis
  function hideFish() {
    const paras = [...doc.querySelectorAll('main p, main li, main blockquote, main summary ~ *')].filter(p => !p.closest('.pingu-ui') && p.textContent.trim().length > 30);
    shuffle(paras);
    let n = 0;
    for (const p of paras) {
      if (n >= FISH_TOTAL) break;
      const walker = doc.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      const texts = []; let t; while ((t = walker.nextNode())) if (/\S{4,}/.test(t.data)) texts.push(t);
      if (!texts.length) continue;
      const node = texts[Math.random() * texts.length | 0];
      const words = [...node.data.matchAll(/[A-Za-zÀ-ÿ]{5,}/g)];
      if (!words.length) continue;
      const w = words[Math.random() * words.length | 0];
      const after = node.splitText(w.index); after.splitText(w[0].length);
      const span = el('span', 'pingu-fish'); span.textContent = after.data; after.replaceWith(span);
      fish.push(span); n++;
    }
  }
  function unhideFish() {
    for (const s of doc.querySelectorAll('.pingu-fish')) { const t = doc.createTextNode(s.textContent); s.replaceWith(t); t.parentNode && t.parentNode.normalize(); }
    fish = [];
  }
  function spawnEnemies() {
    const spots = plats.filter(p => p.k === 'oneway' && p.r - p.l > 220 && p.t > P.y + 200);
    shuffle(spots).slice(0, 4).forEach(p => {
      const d = el('div', 'pingu-glitch pingu-ui', '<i></i><i></i>');
      ui.layer.append(d);
      enemies.push({ d, p, x: p.l + 20 + Math.random() * (p.r - p.l - 60), dir: Math.random() < .5 ? -1 : 1, dead: false, sp: 60 + Math.random() * 50 });
    });
  }

  // ------------------------------------------------------------------ cycle de vie
  function start() {
    if (on) return;
    on = true;
    doc.documentElement.classList.add('pingu-on');
    ui.launch.querySelector('span:last-child').textContent = 'Quitter le jeu';
    buildGameUI();
    scan();
    const first = plats.filter(p => p.k !== 'ladder' && p.k !== 'goal' && p.t > scrollY + 40 && p.t < scrollY + innerHeight).sort((a, b) => a.t - b.t)[0] || plats[0];
    P = { x: first ? first.l + 10 : 40, y: first ? first.t - PH - 80 : scrollY + 40, vx: 0, vy: 0, ground: null, face: 1, lives: LIVES, got: 0, climb: false, inv: 0, safe: null, cool: 0, t: 0 };
    hideFish(); dirty = true; scan(); spawnEnemies();
    goal = plats.find(p => p.k === 'goal');
    hud();
    say('Brrr… le musée est fermé et j\'ai faim !', 2800);
    say(`Aide-moi à trouver les ${FISH_TOTAL} poissons cachés dans les textes.`, 3600);
    say('Attention aux glitchs rouges : une boule de neige (X) et hop !', 3400);
    addEventListener('keydown', onKey, true); addEventListener('keyup', onKeyUp, true);
    addEventListener('resize', markDirty); addEventListener('blur', clearKeys);
    last = performance.now(); raf = requestAnimationFrame(loop);
  }
  function stop() {
    on = false; cancelAnimationFrame(raf);
    removeEventListener('keydown', onKey, true); removeEventListener('keyup', onKeyUp, true);
    removeEventListener('resize', markDirty); removeEventListener('blur', clearKeys);
    for (const k of ['hud', 'pingu', 'bubble', 'layer', 'touch']) ui[k] && ui[k].remove();
    // la page retrouve son état d'origine
    for (const e of removed) { e.classList.remove('pingu-gone', 'pingu-falling'); e.style.removeProperty('--fall-x'); }
    for (const [e] of frozen) e.classList.remove('pingu-frozen');
    for (const d of opened) d.open = false;
    doc.querySelectorAll('.pingu-pressed,.pingu-goal').forEach(e => e.classList.remove('pingu-pressed', 'pingu-goal'));
    removed = []; frozen.clear(); opened = []; enemies = []; balls = []; story = []; storyT = 0;
    unhideFish();
    doc.documentElement.classList.remove('pingu-on');
    ui.launch.querySelector('span:last-child').textContent = 'Jouer avec Pingu';
  }
  const markDirty = () => { dirty = true; };
  const clearKeys = () => keys.clear();

  // ------------------------------------------------------------------ clavier
  const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyX', 'KeyK', 'Escape']);
  function onKey(e) {
    if (!GAME_KEYS.has(e.code)) return;
    if (e.target.matches && e.target.matches('input,textarea,select') && !e.target.closest('.pingu-ui')) return; // on peut toujours écrire dans les champs
    e.preventDefault(); e.stopPropagation();
    if (e.code === 'Escape') return stop();
    if (!e.repeat) press(e.code);
  }
  function onKeyUp(e) { keys.delete(e.code); }
  function press(k) {
    keys.add(k);
    if (k === 'KeyX' || k === 'KeyK') throwBall();
    if ((k === 'Space' || k === 'ArrowUp' || k === 'KeyW') && !P.climb) jump();
    if (k === 'ArrowDown' || k === 'KeyS') usePortal();
  }
  const held = (...ks) => ks.some(k => keys.has(k));

  // ------------------------------------------------------------------ actions
  function jump() {
    if (!P.ground && !P.coyote) return;
    const sticky = P.ground && P.ground.k === 'sticky';
    P.vy = -(sticky ? JUMP * .6 : JUMP);
    P.ground = null; P.coyote = 0;
    if (sticky) say('Cette neige colle aux pattes !', 1600);
  }
  function throwBall() {
    if (P.cool > 0) return;
    P.cool = .28;
    const d = el('div', 'pingu-ball pingu-ui');
    ui.layer.append(d);
    balls.push({ d, x: P.x + PW / 2 + P.face * 14, y: P.y + PH * .45, vx: P.face * 620 + P.vx * .4, vy: -180, life: 1.4 });
  }
  function usePortal() {
    const pt = plats.find(p => p.k === 'portal' && overlap(P, p, 6));
    if (!pt) return;
    const id = decodeURIComponent(pt.e.getAttribute('href').slice(1));
    const target = id && doc.getElementById(id);
    if (!target) return;
    const r = target.getBoundingClientRect();
    P.x = r.left + scrollX + 12; P.y = r.top + scrollY - PH - 30; P.vx = 0; P.vy = 0;
    poof(P.x + PW / 2, P.y + PH / 2);
    say('Whoosh ! Portail « ' + pt.e.textContent.trim().slice(0, 24) + ' »', 1800);
  }

  // ------------------------------------------------------------------ physique
  const overlap = (a, p, pad = 0) => a.x + PW > p.l - pad && a.x < p.r + pad && a.y + PH > p.t - pad && a.y < p.b + pad;
  function step(dt) {
    P.t += dt; P.cool -= dt; P.inv -= dt;
    if (dirty || performance.now() - lastScan > 700) scan();

    const onIce = P.ground && P.ground.k === 'ice';
    const want = (held('ArrowRight', 'KeyD') ? 1 : 0) - (held('ArrowLeft', 'KeyA') ? 1 : 0);
    if (want) P.face = want;
    const top = RUN * (onIce ? 1.8 : 1);
    const accel = P.ground ? (onIce ? 900 : 3200) : 1800;
    P.vx += Math.sign(want * top - P.vx) * Math.min(Math.abs(want * top - P.vx), accel * dt);

    // échelles : ul / ol
    const lad = plats.find(p => p.k === 'ladder' && P.x + PW / 2 > p.l && P.x + PW / 2 < p.r && P.y + PH > p.t && P.y < p.b);
    if (lad && held('ArrowUp', 'KeyW', 'ArrowDown', 'KeyS')) P.climb = true;
    if (!lad) P.climb = false;
    if (P.climb) {
      P.vy = (held('ArrowDown', 'KeyS') ? 220 : 0) - (held('ArrowUp', 'KeyW') ? 220 : 0);
      if (held('Space')) { P.climb = false; P.vy = -JUMP * .8; }
    } else P.vy = Math.min(MAXFALL, P.vy + GRAV * dt);

    const px = P.x, py = P.y;
    P.x += P.vx * dt;
    // murs pleins : collision horizontale
    for (const p of plats) {
      if (p.k !== 'solid') continue;
      if (P.y + PH > p.t + 4 && P.y < p.b - 2 && P.x + PW > p.l && P.x < p.r) {
        if (px + PW <= p.l + 1) P.x = p.l - PW; else if (px >= p.r - 1) P.x = p.r;
        P.vx = 0;
      }
    }
    P.y += P.vy * dt;
    const wasGround = P.ground; P.ground = null;
    for (const p of plats) {
      if (p.k === 'ladder') continue;
      const hx = P.x + PW - 6 > p.l && P.x + 6 < p.r;
      if (!hx) continue;
      // atterrissage par le dessus
      if (P.vy >= 0 && py + PH <= p.t + 2 && P.y + PH >= p.t && !(P.climb)) {
        P.y = p.t - PH; P.ground = p; landOn(p, P.vy); P.vy = 0;
      }
      // coup de tête par-dessous (murs pleins et coffres)
      else if (P.vy < 0 && py >= p.b - 2 && P.y < p.b && (p.k === 'solid' || p.k === 'chest' || p.k === 'spring' || p.k === 'cannon')) {
        P.y = p.b; P.vy = 0; headbutt(p);
      }
    }
    if (P.ground && !P.ground.k.match(/spring|cannon/)) P.safe = { x: P.x, y: P.y };
    if (wasGround && !P.ground && P.vy >= 0) P.coyote = .09; else P.coyote = Math.max(0, (P.coyote || 0) - dt);
    if (P.ground) P.coyote = 0;

    // limites de la page
    const W = doc.documentElement.scrollWidth, H = doc.documentElement.scrollHeight;
    P.x = Math.max(0, Math.min(W - PW, P.x));
    if (P.y > H + 200) hurt('Plouf ! Pingu est tombé hors de la page.');

    // poissons
    for (const f of fish) {
      if (f.classList.contains('got')) continue;
      const r = f.getBoundingClientRect();
      const fp = { l: r.left + scrollX, t: r.top + scrollY, r: r.right + scrollX, b: r.bottom + scrollY };
      if (overlap(P, fp, 2)) collect(f);
    }
    // ennemis
    for (const n of enemies) {
      if (n.dead) continue;
      n.x += n.dir * n.sp * dt;
      if (n.x < n.p.l + 2 || n.x > n.p.r - 26) n.dir *= -1;
      n.y = n.p.t - 20;
      if (n.p.e.classList.contains('pingu-gone')) { n.dead = true; n.d.remove(); continue; }
      if (P.inv <= 0 && P.x + PW - 6 > n.x && P.x + 6 < n.x + 24 && P.y + PH > n.y + 4 && P.y < n.y + 20) {
        if (P.vy > 120 && py + PH <= n.y + 10) { squash(n); P.vy = -JUMP * .55; }
        else hurt('Aïe ! Un glitch !');
      }
      n.d.style.transform = `translate(${n.x}px, ${n.y}px) scaleX(${n.dir})`;
    }
    // boules de neige
    for (const b of balls) {
      b.vy += 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      for (const n of enemies) if (!n.dead && b.x > n.x - 4 && b.x < n.x + 28 && b.y > n.y - 4 && b.y < n.y + 24) { squash(n); b.life = 0; }
      if (b.life > 0) for (const p of plats) {
        if (p.k === 'ladder' || p.k === 'goal') continue;
        if (b.x > p.l && b.x < p.r && b.y > p.t && b.y < p.b) { hitElement(p, b); b.life = 0; break; }
      }
      if (b.life <= 0) { poof(b.x, b.y, true); b.d.remove(); }
      else b.d.style.transform = `translate(${b.x - 6}px, ${b.y - 6}px)`;
    }
    balls = balls.filter(b => b.life > 0);

    // arrivée : l'igloo
    if (goal && goalOpen() && P.ground === goal) win();
  }

  function landOn(p, v) {
    if (p.k === 'spring') { P.vy = 0; bounce(p, -JUMP * 1.45, 0); return; }
    if (p.k === 'cannon') { bounce(p, -JUMP * 1.25, P.face * 900); say('Envoyé ! Le bouton « ' + p.e.textContent.trim() + ' » fait canon.', 1800); return; }
    if (p.k === 'ice' && v > 300 && Math.random() < .3) say('Ça glisse sur la banquise <hr> !', 1500);
  }
  function bounce(p, vy, vx) {
    setTimeout(() => { P.vy = vy; P.vx += vx; P.ground = null; }, 0);
    p.e.classList.remove('pingu-pressed'); void p.e.offsetWidth; p.e.classList.add('pingu-pressed');
  }
  function headbutt(p) {
    p.e.classList.remove('pingu-bump'); void p.e.offsetWidth; p.e.classList.add('pingu-bump');
    if (p.k === 'chest') {
      const d = p.e.closest('details');
      if (d && !d.open) { d.open = true; opened.push(d); dirty = true; say('Coup de tête ! Le <details> s\'ouvre…', 1800); }
    }
  }
  function hitElement(p, b) {
    const e = p.e;
    if (e.matches('footer, main, body, html, section')) return;
    const n = (frozen.get(e) || 0) + 1;
    frozen.set(e, n);
    if (n === 1) { e.classList.add('pingu-frozen'); return; }
    // second impact : l'élément tombe
    e.classList.add('pingu-falling');
    e.style.setProperty('--fall-x', (b.vx > 0 ? 1 : -1) * (40 + Math.random() * 80) + 'px');
    removed.push(e);
    setTimeout(() => { if (on) { e.classList.add('pingu-gone'); dirty = true; } }, REDUCED ? 0 : 520);
    if (e.querySelector('.pingu-fish:not(.got)')) say('Un poisson est tombé avec !', 1400);
  }
  function collect(f) {
    f.classList.add('got');
    P.got++;
    poof(P.x + PW / 2, P.y);
    hud();
    const lines = { 1: 'Miam, un poisson ! Encore ' + (FISH_TOTAL - 1) + '.', 4: 'À mi-chemin. Les textes cachent bien leurs secrets…', [FISH_TOTAL - 1]: 'Plus qu\'un seul !', [FISH_TOTAL]: 'Le ventre plein ! Vite, rentre à l\'igloo en bas de la page.' };
    if (lines[P.got]) say(lines[P.got], 2600);
    if (P.got === FISH_TOTAL && goal) { goal.e.classList.add('pingu-goal'); dirty = true; }
  }
  const goalOpen = () => P.got >= FISH_TOTAL;
  function squash(n) { n.dead = true; n.d.classList.add('dead'); poof(n.x + 12, n.y + 10, true); setTimeout(() => n.d.remove(), 400); }
  function hurt(msg) {
    if (P.inv > 0) return;
    P.lives--; P.inv = 1.6; hud();
    if (P.lives <= 0) {
      say('Pingu est épuisé… On recommence depuis le haut !', 3000);
      P.lives = LIVES; P.x = 40; P.y = scrollY + 40; hud();
    } else {
      say(msg, 1800);
      if (P.safe) { P.x = P.safe.x; P.y = P.safe.y - 20; }
    }
    P.vx = 0; P.vy = 0;
  }
  function win() {
    if (wonOnce) return;
    wonOnce = true;
    say('Merci ! Pingu est rentré au chaud. Fin de la nuit au musée. 🐧', 5000);
    say('Rejoue pour trouver d\'autres poissons — ils changent de place à chaque partie.', 4000);
    confetti();
  }

  // ------------------------------------------------------------------ effets
  function poof(x, y, snow) {
    if (REDUCED) return;
    for (let i = 0; i < 8; i++) {
      const s = el('i', 'pingu-spark' + (snow ? ' snow' : ''));
      const a = i / 8 * Math.PI * 2;
      s.style.cssText = `left:${x}px;top:${y}px;--dx:${Math.cos(a) * 28}px;--dy:${Math.sin(a) * 28}px`;
      ui.layer.append(s); setTimeout(() => s.remove(), 600);
    }
  }
  function confetti() {
    for (let i = 0; i < (REDUCED ? 0 : 40); i++) setTimeout(() => poof(scrollX + Math.random() * innerWidth, scrollY + Math.random() * innerHeight * .6, i % 2), i * 40);
  }
  function hud() {
    ui.hud.querySelector('.pingu-hearts').textContent = '♥'.repeat(Math.max(0, P.lives)) + '♡'.repeat(LIVES - Math.max(0, P.lives));
    ui.hud.querySelector('progress').value = P.got;
    ui.hud.querySelector('.pingu-count').textContent = `${P.got}/${FISH_TOTAL}`;
  }
  function render() {
    const s = ui.pingu.style;
    const walk = P.ground && Math.abs(P.vx) > 20 ? Math.sin(P.t * 22) * 5 : 0;
    s.transform = `translate(${P.x}px, ${P.y}px) scaleX(${P.face}) rotate(${walk}deg)`;
    ui.pingu.classList.toggle('air', !P.ground && !P.climb);
    ui.pingu.classList.toggle('blink', P.inv > 0);
    // caméra : la page défile pour suivre Pingu
    const cy = P.y + PH / 2 - innerHeight * .45, cx = P.x + PW / 2 - innerWidth * .5;
    const ny = scrollY + (cy - scrollY) * .12, nx = scrollX + (cx - scrollX) * .12;
    if (Math.abs(ny - scrollY) > .5 || Math.abs(nx - scrollX) > .5) scrollTo(nx, ny);
  }

  function loop(now) {
    if (!on) return;
    const dt = Math.min(.033, (now - last) / 1000); last = now;
    step(dt); render(); updateBubble(dt);
    raf = requestAnimationFrame(loop);
  }

  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', buildUI); else buildUI();
  window.Pingu = { start, stop, get state() { return P; } }; // state : pratique pour déboguer depuis la console
})();
