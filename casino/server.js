// Casino du Conservateur — serveur HTTP sans framework.
//   npm install && npm start          → http://localhost:3200
// L'IA (Claude) est appelée uniquement côté serveur : la clé API ne quitte jamais la machine.
// Sans clé, le client bascule sur son moteur local (jeu 100 % jouable hors ligne).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { ARTWORKS, byId, THEMES } from './public/data.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, 'public');
const PORT = Number(process.env.PORT) || 3200;
const MODEL = 'claude-opus-5-5';
const AI_ENABLED = process.env.CASINO_OFFLINE !== '1';
const client = AI_ENABLED ? new Anthropic() : null;

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon' };

// ------------------------------------------------------------------ appel Claude (sortie JSON structurée)
async function askClaude({ system, user, schema, zodSchema }) {
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 4000,
    // Si le modèle refuse (classifieurs de sécurité), l'API relance la requête sur un modèle de repli.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    system,
    messages: [{ role: 'user', content: user }],
  });
  if (res.stop_reason === 'refusal') throw new Error('refus du modèle');
  if (res.stop_reason === 'max_tokens') throw new Error('réponse tronquée');
  const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('');
  return zodSchema.parse(JSON.parse(text));
}

// ------------------------------------------------------------------ 1. Le croupier écrit une affirmation (vraie ou bluff)
const ClaimIn = z.object({
  artworkId: z.string().refine(id => id in byId),
  bluff: z.boolean(),
  level: z.number().int().min(1).max(3),
  weakThemes: z.array(z.enum(THEMES)).max(3).default([]),
});
const ClaimOut = z.object({ claim: z.string().min(8).max(260), explanation: z.string().min(8).max(420), level: z.number().int().min(1).max(3) });
const CLAIM_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['claim', 'explanation', 'level'],
  properties: { claim: { type: 'string' }, explanation: { type: 'string' }, level: { type: 'integer', enum: [1, 2, 3] } },
};
const CLAIM_SYSTEM = `Tu es « le Conservateur », croupier élégant d'un jeu de bluff pédagogique dans un musée d'art. Le joueur mise des jetons fictifs sur la question : ton affirmation est-elle vraie ou est-ce un bluff ?

Tu reçois une œuvre, une consigne bluff (true/false) et un niveau de difficulté.
- claim : UNE affirmation en français, 30 mots maximum, au présent ou au passé, sans indice sur sa véracité.
  - bluff=false : un fait vrai, largement établi et vérifiable (date, lieu, technique, contexte, anecdote documentée). En cas de doute sur un détail, choisis un fait plus connu : ne présente jamais comme vrai quelque chose d'incertain.
  - bluff=true : une affirmation fausse mais plausible, qui imite la forme d'un vrai fait (lieu, date, technique, nombre ou contexte modifié). Jamais absurde, jamais vexante.
  - niveau 1 : fait connu du grand public ; 2 : intermédiaire ; 3 : détail pointu pour amateurs éclairés.
- explanation : 45 mots maximum, ton chaleureux, qui rétablit la vérité et apprend quelque chose au joueur (même quand l'affirmation était vraie).
- level : le niveau réellement atteint.
Ne mentionne pas que tu es une IA. Ne révèle pas dans claim si c'est un bluff.`;

async function makeClaim(input) {
  const a = byId[input.artworkId];
  const user = JSON.stringify({
    oeuvre: { titre: a.title, artiste: a.artist, date: a.year, lieu: a.museum, theme: a.theme },
    fait_de_reference_verifie: a.truth,
    bluff: input.bluff,
    niveau: input.level,
    themes_a_renforcer_chez_le_joueur: input.weakThemes,
  });
  return askClaude({ system: CLAIM_SYSTEM, user, schema: CLAIM_SCHEMA, zodSchema: ClaimOut });
}

// ------------------------------------------------------------------ 2. La roue des parcours : itinéraire personnalisé
const RouteIn = z.object({
  theme: z.enum(THEMES),
  stats: z.record(z.enum(THEMES), z.object({ ok: z.number().int().min(0), n: z.number().int().min(0) })).default({}),
  missed: z.array(z.string()).max(30).default([]),
  rating: z.number().min(0).max(3000).default(1000),
});
const ids = ARTWORKS.map(a => a.id);
const RouteOut = z.object({
  title: z.string().max(80), intro: z.string().max(400),
  stops: z.array(z.object({ id: z.enum(ids), why: z.string().max(240) })).min(3).max(5),
  tip: z.string().max(240),
});
const ROUTE_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['title', 'intro', 'stops', 'tip'],
  properties: {
    title: { type: 'string' }, intro: { type: 'string' }, tip: { type: 'string' },
    stops: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'why'], properties: { id: { type: 'string', enum: ids }, why: { type: 'string' } } } },
  },
};
const ROUTE_SYSTEM = `Tu es le Conservateur du musée. La roue de la fortune vient de tomber sur un thème : compose un parcours de visite personnalisé de 4 étapes, choisies UNIQUEMENT parmi les œuvres fournies (par leur id).
Priorités : 1) le thème tiré par la roue ; 2) les œuvres sur lesquelles le joueur s'est trompé (pour qu'il apprenne) ; 3) les thèmes où son taux de réussite est faible ; 4) une œuvre « coup de cœur » pour finir.
- title : titre court et évocateur du parcours (8 mots max).
- intro : 2 phrases qui expliquent pourquoi ce parcours lui correspond, en t'appuyant sur ses statistiques.
- stops[].why : 1 à 2 phrases concrètes : quoi regarder devant l'œuvre et ce que ça lui apprend.
- tip : un conseil pratique de visite.
Français, ton chaleureux, tutoiement.`;

async function makeRoute(input) {
  const user = JSON.stringify({
    theme_tire: input.theme,
    niveau_elo_du_joueur: Math.round(input.rating),
    reussite_par_theme: input.stats,
    oeuvres_ratees: input.missed,
    collection: ARTWORKS.map(a => ({ id: a.id, titre: a.title, artiste: a.artist, date: a.year, theme: a.theme, lieu: a.museum })),
  });
  return askClaude({ system: ROUTE_SYSTEM, user, schema: ROUTE_SCHEMA, zodSchema: RouteOut });
}

// ------------------------------------------------------------------ HTTP
async function body(req, max = 16 * 1024) {
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > max) throw Object.assign(new Error('trop gros'), { status: 413 }); chunks.push(c); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}
function send(res, status, data) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); }

async function serveStatic(res, pathname) {
  const file = path.normalize(path.join(PUBLIC, decodeURIComponent(pathname === '/' ? '/index.html' : pathname)));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    const page = await readFile(path.join(PUBLIC, '404.html'));
    res.writeHead(404, { 'Content-Type': TYPES['.html'] }); res.end(page);
  }
}

const routes = { '/api/claim': [ClaimIn, makeClaim], '/api/route': [RouteIn, makeRoute] };

http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  try {
    if (pathname === '/api/health') return send(res, 200, { ai: AI_ENABLED, model: AI_ENABLED ? MODEL : null });
    if (routes[pathname] && req.method === 'POST') {
      if (!AI_ENABLED) return send(res, 503, { error: 'IA désactivée' });
      const [schema, fn] = routes[pathname];
      const input = schema.safeParse(await body(req));
      if (!input.success) return send(res, 400, { error: 'requête invalide' });
      return send(res, 200, await fn(input.data));
    }
    if (req.method === 'GET') return serveStatic(res, pathname);
    res.writeHead(405); res.end();
  } catch (err) {
    // Le client retombe alors sur le moteur local : on journalise sans exposer de détail.
    if (err instanceof Anthropic.AuthenticationError) console.warn('[IA] identifiants Anthropic absents ou invalides — mode local côté client');
    else if (err instanceof Anthropic.RateLimitError) console.warn('[IA] limite de débit atteinte');
    else if (err instanceof Anthropic.APIError) console.warn(`[IA] erreur API ${err.status}: ${err.message}`);
    else console.warn('[IA]', err.message);
    send(res, err.status === 413 ? 413 : 502, { error: 'IA indisponible' });
  }
}).listen(PORT, () => console.log(`Casino du Conservateur → http://localhost:${PORT}  (IA ${AI_ENABLED ? MODEL : 'désactivée'})`));
