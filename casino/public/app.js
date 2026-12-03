// Casino du Conservateur — logique du jeu.
// Deux couches d'IA :
//  1. Claude (via /api, côté serveur) écrit les affirmations et compose les parcours.
//  2. Un moteur local, toujours actif : niveau Elo adaptatif, modélisation du joueur
//     (le croupier bluffe plus si tu crois tout), sélection des œuvres selon tes faiblesses.
//     Si l'API est indisponible, il prend aussi le relais pour le contenu (jeu jouable hors ligne).
import { ARTWORKS, THEMES, byId } from './data.js';

const $ = s => document.querySelector(s);
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const LEVEL_RATING = { 1: 850, 2: 1000, 3: 1150 };
const START_CHIPS = 500, SPIN_COST = 50, JACKPOT_STREAK = 5, JACKPOT = 250;

/* ================================================================ état persistant */
const KEY = 'cdc-state-v1';
const fresh = () => ({ chips: START_CHIPS, rating: 1000, saidTrue: 0, saidBluff: 0, stats: {}, missed: [], history: [], streak: 0, best: 0, name: '', recent: [], eggs: [] });
let S = load();
function load() { try { return { ...fresh(), ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return fresh(); } }
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }

/* ================================================================ son (Web Audio, rien à télécharger) */
let actx;
function tone(f, d = .12, type = 'sine', v = .12, at = 0, f2) {
  if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
  const t = actx.currentTime + at, o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + d);
  o.connect(g).connect(actx.destination); o.start(t); o.stop(t + d + .02);
}
const sfx = {
  chip: () => { tone(2400, .05, 'square', .04); tone(3100, .05, 'square', .03, .03); },
  flip: () => tone(500, .15, 'triangle', .08, 0, 900),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, .25, 'triangle', .1, i * .08)),
  loss: () => tone(300, .4, 'sawtooth', .05, 0, 120),
  tick: () => tone(1800, .03, 'square', .03),
  jackpot: () => [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, .3, 'triangle', .1, i * .09)),
};

/* ================================================================ moteur local (IA algorithmique) */
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const pCorrect = (rating, level) => 1 / (1 + 10 ** ((LEVEL_RATING[level] - rating) / 400));       // Elo
function bluffRate() {
  // Modélisation du joueur : s'il répond souvent « vrai », le croupier bluffe davantage (et inversement).
  const n = S.saidTrue + S.saidBluff, believe = (S.saidTrue + 1) / (n + 2);
  return clamp(.5 + (believe - .5) * .8, .25, .75);
}
function weakThemes() {
  return THEMES.map(t => { const s = S.stats[t] || { ok: 0, n: 0 }; return { t, acc: (s.ok + 1) / (s.n + 2), n: s.n }; })
    .filter(x => x.n > 0).sort((a, b) => a.acc - b.acc).slice(0, 2).filter(x => x.acc < .65).map(x => x.t);
}
function pickLevel() {
  // Vise une question légèrement au-dessus du niveau du joueur (zone d'apprentissage ≈ 60 % de réussite).
  return [1, 2, 3].sort((a, b) => Math.abs(pCorrect(S.rating, a) - .6) - Math.abs(pCorrect(S.rating, b) - .6))[0];
}
function pickArtwork() {
  const weak = weakThemes();
  let pool = ARTWORKS.filter(a => !S.recent.includes(a.id));
  if (weak.length && Math.random() < .6) { const w = pool.filter(a => weak.includes(a.theme)); if (w.length) pool = w; }
  return pool[Math.random() * pool.length | 0];
}
function cote(p) { return Math.max(1.1, Math.round((.96 / p) * 20) / 20); }

/* ================================================================ appels serveur (avec repli local) */
let aiOnline = null;
async function api(path, payload) {
  if (aiOnline === false) throw new Error('hors ligne');
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: ctrl.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    aiOnline = true; return await r.json();
  } catch (e) { if (aiOnline === null) aiOnline = false; throw e; } finally { clearTimeout(t); }
}
async function checkHealth() {
  try { const h = await (await fetch('/api/health')).json(); if (!h.ai) aiOnline = false; }
  catch { aiOnline = false; }
  renderCarnet();
}

/* ================================================================ une manche */
let R = null; // manche en cours
let bet = 0;

async function newRound() {
  const a = pickArtwork(), bluff = Math.random() < bluffRate(), level = pickLevel();
  S.recent = [a.id, ...S.recent].slice(0, 6);
  R = { a, bluff, level, done: false, source: 'local' };
  setChoices(false);
  $('#after').hidden = true;
  $('#card').classList.remove('flipped');
  showCard(a);
  $('#claim').innerHTML = '<span class="shimmer">Le Conservateur mélange les cartes…</span>';
  $('#src').textContent = '…';

  let claim, explanation, lv = a.level;
  try {
    const out = await api('/api/claim', { artworkId: a.id, bluff, level, weakThemes: weakThemes() });
    claim = out.claim; explanation = out.explanation; lv = out.level; R.source = 'claude';
  } catch {
    claim = bluff ? a.bluff : a.truth; explanation = a.explain;
  }
  if (R.a !== a) return; // une autre manche a démarré entre-temps
  Object.assign(R, { claim, explanation, level: lv, p: pCorrect(S.rating, lv) });
  R.cote = cote(R.p);
  $('#src').textContent = R.source === 'claude' ? 'Claude' : 'Moteur local';
  await typeText($('#claim'), '« ' + claim + ' »');
  $('#prob').textContent = Math.round(R.p * 100) + ' %';
  $('#cote').textContent = '×' + R.cote.toFixed(2).replace('.', ',');
  if (!bet) addBet(Math.min(25, S.chips));
  setChoices(true);
  renderBet(); renderCarnet();
}

function showCard(a) {
  const art = $('#art');
  const [c1, c2, c3] = a.palette;
  art.style.background = `radial-gradient(60% 50% at 30% 35%, ${c3} 0 30%, transparent 62%), radial-gradient(70% 60% at 75% 70%, ${c2}, transparent 70%), linear-gradient(160deg, ${c1}, ${c2})`;
  art.setAttribute('aria-label', `Évocation de ${a.title}`);
  $('#cardTheme').textContent = a.theme;
  $('#cardTitle').textContent = a.title;
  $('#cardArtist').textContent = `${a.artist} · ${a.year}`;
  const card = $('#card'); card.classList.remove('deal'); void card.offsetWidth; card.classList.add('deal');
}

async function typeText(el, text) {
  if (REDUCED) { el.textContent = text; return; }
  el.textContent = '';
  for (let i = 0; i < text.length; i++) { el.textContent += text[i]; if (i % 3 === 0) await new Promise(r => setTimeout(r, 14)); }
}

function answer(saysBluff) {
  if (!R || R.done || !bet) return;
  R.done = true; setChoices(false);
  saysBluff ? S.saidBluff++ : S.saidTrue++;
  const correct = saysBluff === R.bluff;
  const delta = correct ? Math.round(bet * (R.cote - 1)) : -bet;
  S.chips += delta;
  S.rating = clamp(S.rating + 32 * ((correct ? 1 : 0) - R.p), 400, 2400);
  const st = S.stats[R.a.theme] || (S.stats[R.a.theme] = { ok: 0, n: 0 });
  st.n++; if (correct) st.ok++;
  if (!correct && !S.missed.includes(R.a.id)) S.missed.push(R.a.id);
  if (correct) S.missed = S.missed.filter(id => id !== R.a.id);
  S.streak = correct ? S.streak + 1 : 0; S.best = Math.max(S.best, S.streak);
  S.history.unshift({ t: Date.now(), id: R.a.id, claim: R.claim, bluff: R.bluff, correct, delta });
  S.history = S.history.slice(0, 30);

  // retournement de la carte
  sfx.flip();
  const stamp = $('#stamp');
  stamp.textContent = R.bluff ? 'BLUFF' : 'VRAI';
  stamp.classList.toggle('bluff', R.bluff);
  $('#explain').textContent = R.explanation;
  $('#card').classList.add('flipped');
  setTimeout(() => correct ? sfx.win() : sfx.loss(), 350);

  $('#verdict').innerHTML = correct
    ? `Bien vu. <b class="win">+${delta} jetons</b>. ${R.bluff ? 'Le Conservateur bluffait.' : 'C\'était vrai.'}`
    : `Raté. <b class="loss">${delta} jetons</b>. ${R.bluff ? 'C\'était un bluff.' : 'C\'était pourtant vrai.'}`;
  $('#after').hidden = false;
  $('#btnDouble').hidden = !correct || delta <= 0;
  R.lastWin = correct ? delta : 0;

  if (S.streak > 0 && S.streak % JACKPOT_STREAK === 0) {
    S.chips += JACKPOT; sfx.jackpot(); rain(40);
    toast(`Jackpot du Conservateur ! ${JACKPOT_STREAK} bonnes réponses d'affilée : +${JACKPOT}`);
  }
  if (S.chips <= 0) { S.chips = 100; toast('La banque du musée t\'avance 100 jetons. Ils ne valent rien, rassure-toi.'); }
  bet = 0; save(); renderAll(true);
}

// Quitte ou double : on rejoue le gain de la manche sur la suivante, sans pouvoir l'annuler.
let doubling = 0;
function doubleOrNothing() {
  if (!R || !R.lastWin) return;
  doubling = R.lastWin;
  toast(`Quitte ou double : ${doubling} jetons remis en jeu.`);
  newRound().then(() => { bet = 0; addBet(Math.min(doubling, S.chips)); doubling = 0; });
}

/* ================================================================ mises */
function addBet(v) {
  if (R && R.done) return;
  bet = clamp(bet + v, 0, S.chips);
  sfx.chip(); renderBet();
}
function renderBet() {
  $('#bet').textContent = bet;
  $('#gain').textContent = R && R.cote ? Math.round(bet * (R.cote - 1)) : 0;
  document.querySelectorAll('.bet-chips .chip').forEach(c => c.disabled = (R && R.done) || +c.dataset.v > S.chips - bet);
  const ready = R && R.claim && !R.done && bet > 0;
  $('#btnTrue').disabled = $('#btnBluff').disabled = !ready;
}
function setChoices(on) { $('#btnTrue').disabled = $('#btnBluff').disabled = !on; }

/* ================================================================ la roue des parcours */
const wheel = $('#wheel'), wctx = wheel.getContext('2d');
const WHEEL_COLORS = ['#0071e3', '#1d1d1f', '#34c759', '#1d1d1f', '#ff9500', '#1d1d1f', '#af52de'];
let wheelAngle = 0, spinning = false;
function drawWheel() {
  const W = wheel.width, c = W / 2, r = c - 8, n = THEMES.length, step = Math.PI * 2 / n;
  wctx.clearRect(0, 0, W, W);
  THEMES.forEach((t, i) => {
    wctx.beginPath(); wctx.moveTo(c, c); wctx.arc(c, c, r, i * step - Math.PI / 2, (i + 1) * step - Math.PI / 2); wctx.closePath();
    wctx.fillStyle = WHEEL_COLORS[i % WHEEL_COLORS.length]; wctx.fill();
    wctx.strokeStyle = '#fff'; wctx.lineWidth = 3; wctx.stroke();
    wctx.save(); wctx.translate(c, c); wctx.rotate(i * step + step / 2 - Math.PI / 2);
    wctx.fillStyle = '#fff'; wctx.font = '600 20px -apple-system,system-ui,sans-serif'; wctx.textAlign = 'right'; wctx.textBaseline = 'middle';
    wctx.fillText(t, r - 22, 0); wctx.restore();
  });
  wctx.beginPath(); wctx.arc(c, c, 46, 0, 7); wctx.fillStyle = '#fff'; wctx.fill();
  wctx.beginPath(); wctx.arc(c, c, 36, 0, 7); wctx.fillStyle = '#1d1d1f'; wctx.fill();
  wctx.fillStyle = '#fff'; wctx.font = '700 15px -apple-system,system-ui,sans-serif'; wctx.textAlign = 'center'; wctx.fillText('MUSÉE', c, c + 1);
}
async function spin(free) {
  if (spinning) return;
  if (!free && S.chips < SPIN_COST) return toast('Il te faut 50 jetons pour lancer la roue. Joue une manche à la table.');
  spinning = true; $('#btnSpin').disabled = true;
  if (!free) { S.chips -= SPIN_COST; save(); renderAll(); }
  const n = THEMES.length, idx = Math.random() * n | 0, step = 360 / n;
  // le secteur idx doit s'arrêter sous le pointeur (en haut)
  const target = 360 * 6 + (360 - (idx * step + step / 2)) + (Math.random() - .5) * step * .6;
  wheelAngle = wheelAngle - (wheelAngle % 360) + target;
  wheel.style.transform = `rotate(${wheelAngle}deg)`;
  if (!REDUCED) for (let i = 0; i < 26; i++) setTimeout(sfx.tick, 4200 * (1 - Math.pow(1 - i / 26, 2.4)));
  const theme = THEMES[idx];
  const routeP = buildRoute(theme);
  await new Promise(r => setTimeout(r, REDUCED ? 50 : 4300));
  $('#spinHint').textContent = `La roue s'arrête sur « ${theme} ». Le Conservateur prépare ton parcours…`;
  renderRoute(await routeP, theme);
  $('#spinHint').textContent = '';
  spinning = false; $('#btnSpin').disabled = false;
}
async function buildRoute(theme) {
  try {
    const out = await api('/api/route', { theme, stats: S.stats, missed: S.missed.slice(-10), rating: S.rating });
    return { ...out, source: 'claude' };
  } catch {
    // repli local : thème tiré, puis œuvres ratées, puis thème faible, puis coup de cœur
    const weak = weakThemes();
    const picks = [];
    const add = (a, why) => { if (a && !picks.find(p => p.id === a.id) && picks.length < 4) picks.push({ id: a.id, why }); };
    ARTWORKS.filter(a => a.theme === theme).slice(0, 2).forEach(a => add(a, `Au cœur du thème « ${theme} » : ${a.truth}`));
    S.missed.map(id => byId[id]).forEach(a => add(a, `Tu t'es trompé sur elle à la table. Prends le temps de la regarder : ${a.explain}`));
    ARTWORKS.filter(a => weak.includes(a.theme)).forEach(a => add(a, `Pour renforcer le thème « ${a.theme} », ton point faible du moment.`));
    [...ARTWORKS].sort(() => Math.random() - .5).forEach(a => add(a, 'Coup de cœur du Conservateur pour finir en beauté.'));
    return { title: `Parcours ${theme}`, intro: `La roue a choisi « ${theme} ». Le parcours mélange ce thème et les œuvres sur lesquelles tu as hésité.`, stops: picks, tip: 'Commence par la dernière étape si la salle est bondée : les parcours se lisent dans les deux sens.', source: 'local' };
  }
}
function renderRoute(r, theme) {
  const box = $('#route');
  box.hidden = false;
  box.innerHTML = `<small class="fine">${esc(theme)} · ${r.source === 'claude' ? 'composé par Claude' : 'composé par le moteur local'}</small>
    <h3>${esc(r.title)}</h3><p class="intro">${esc(r.intro)}</p>
    <ol class="stops">${r.stops.map(s => { const a = byId[s.id]; return `<li><div class="thumb" style="background:linear-gradient(150deg,${a.palette[0]},${a.palette[1]} 60%,${a.palette[2]})"></div><div><b>${esc(a.title)}</b><span>${esc(a.artist)} · ${esc(a.museum)}</span><p>${esc(s.why)}</p></div></li>`; }).join('')}</ol>
    <p class="tip">${esc(r.tip)}</p>`;
  box.style.animation = 'none'; void box.offsetWidth; box.style.animation = '';
  box.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'nearest' });
}

/* ================================================================ rendu */
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function renderAll(bump) {
  $('#chips').textContent = S.chips;
  if (bump) { const w = $('#wallet'); w.classList.remove('bump'); void w.offsetWidth; w.classList.add('bump'); }
  $('#streak').textContent = S.streak;
  renderBet(); renderCarnet(); renderHistory(); renderAvatar();
}
function renderCarnet() {
  $('#kElo').textContent = Math.round(S.rating);
  const lvl = pickLevel();
  $('#kEloTxt').textContent = `Prochaine question visée : niveau ${lvl} (${Math.round(pCorrect(S.rating, lvl) * 100)} % de chances estimées).`;
  const br = bluffRate(), n = S.saidTrue + S.saidBluff;
  $('#kBluff').textContent = Math.round(br * 100) + ' %';
  $('#kBluffTxt').textContent = n < 3 ? 'Il observe encore ta façon de répondre.'
    : br > .55 ? `Tu as répondu « vrai » ${S.saidTrue} fois sur ${n} : il en profite pour bluffer plus.`
    : br < .45 ? `Tu soupçonnes souvent le bluff (${S.saidBluff}/${n}) : il dit donc plus souvent la vérité.`
    : 'Tu es équilibré : il bluffe environ une fois sur deux.';
  const w = weakThemes();
  $('#kWeak').textContent = w.length ? w.join(', ') : '—';
  $('#kEngine').textContent = aiOnline === false ? 'Local' : 'Claude';
  $('#kEngineTxt').textContent = aiOnline === false
    ? 'Affirmations et parcours tirés de la collection, choisis par le moteur adaptatif.'
    : 'Claude Opus 5.5 écrit les affirmations et compose les parcours. Le moteur adaptatif décide du niveau et du bluff.';
}
function renderHistory() {
  const ol = $('#history');
  if (!S.history.length) { ol.innerHTML = '<li class="empty">Aucune manche jouée pour l\'instant.</li>'; return; }
  ol.innerHTML = S.history.slice(0, 8).map(h => `<li><div><b>${esc(byId[h.id]?.title || '')}</b> · <span>« ${esc(h.claim)} » — ${h.bluff ? 'bluff' : 'vrai'}</span></div><span class="delta ${h.correct ? 'win' : 'loss'}">${h.delta > 0 ? '+' : ''}${h.delta}</span></li>`).join('');
}
function renderAvatar() {
  const name = S.name || '?';
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const colors = ['#0071e3', '#34c759', '#ff9500', '#af52de', '#ff3b30', '#1d1d1f'];
  const av = $('#avatar');
  av.style.color = colors[h % colors.length];
  av.style.background = colors[h % colors.length];
  av.textContent = name.slice(0, 2).toUpperCase();
}
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3400); }
function rain(n) {
  if (REDUCED) return;
  const box = $('#rain');
  for (let i = 0; i < n; i++) {
    const c = document.createElement('i');
    c.style.left = Math.random() * 100 + 'vw'; c.style.animationDuration = 1.6 + Math.random() * 1.6 + 's'; c.style.animationDelay = Math.random() * .8 + 's';
    box.append(c); setTimeout(() => c.remove(), 4200);
  }
}

/* ================================================================ easter eggs */
function egg(id, msg, fn) {
  const first = !S.eggs.includes(id);
  if (first) S.eggs.push(id);
  fn(first); toast(msg); save(); renderAll(true);
}
let typed = '';
const konami = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
let kpos = 0;
addEventListener('keydown', e => {
  if (e.target.matches('input, textarea')) return;
  typed = (typed + e.key).slice(-3);
  if (typed === '777') egg('777', 'Triple sept ! La machine à sous du hall crache 77 jetons.', first => { if (first) S.chips += 77; rain(30); sfx.jackpot(); });
  kpos = e.key === konami[kpos] ? kpos + 1 : (e.key === konami[0] ? 1 : 0);
  if (kpos === konami.length) { kpos = 0; document.body.classList.toggle('highroller'); egg('konami', document.body.classList.contains('highroller') ? 'Salon privé « high roller » ouvert. Jetons dorés.' : 'Retour à la salle commune.', () => {}); }
});
let logoClicks = 0, logoT;
$('#logo').addEventListener('click', e => {
  e.preventDefault(); logoClicks++; clearTimeout(logoT); logoT = setTimeout(() => logoClicks = 0, 1500);
  if (logoClicks === 7) { logoClicks = 0; egg('rien', 'Rien ne va plus ! Un tour de roue offert.', () => { $('#roue').scrollIntoView({ behavior: 'smooth' }); setTimeout(() => spin(true), 700); }); }
});

/* ================================================================ branchements */
document.querySelectorAll('.bet-chips .chip').forEach(c => c.addEventListener('click', () => addBet(+c.dataset.v)));
$('#btnClear').onclick = () => { bet = 0; renderBet(); };
$('#btnAllIn').onclick = () => { bet = 0; addBet(S.chips); toast('Tapis ! Tous tes jetons sont sur la table.'); };
$('#btnTrue').onclick = () => answer(false);
$('#btnBluff').onclick = () => answer(true);
$('#btnNext').onclick = () => newRound();
$('#btnDouble').onclick = doubleOrNothing;
$('#btnSpin').onclick = () => spin(false);
$('#btnHow').onclick = () => $('#how').showModal();
$('#btnReset').onclick = () => { if (confirm('Effacer tes jetons, ton niveau et ton historique ?')) { S = fresh(); save(); renderAll(); newRound(); } };
$('#pseudo').value = S.name;
$('#pseudo').addEventListener('input', e => { S.name = e.target.value.trim(); save(); renderAvatar(); });

drawWheel();
renderAll();
checkHealth().then(newRound);
