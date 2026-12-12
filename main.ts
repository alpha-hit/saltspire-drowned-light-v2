// Saltspire — Keeper of the Drowned Light: hand-in program for the
// make.fun roguelike deckbuilder bounty (round 2 polish).
//
// Draft storm-cards. Charge the beam. Kill the thing wearing the light.
// Signature mechanic — BEAM CHARGE: every card played charges the
// lighthouse beam by 1; at 5 Charge it fires itself for 8 damage to
// every foe. Charge cards, the Dawn Chorus power and the Prism Heart
// relic build whole decks around firing it every turn.
//
// The entry is a static browser game under game/ (no build step, no
// network, no external assets: the keeper, every enemy, the lighthouse
// and the rotating beam are drawn with CSS/SVG in the page itself).
// Running this file copies game/ and screenshots/ into the output
// directory and writes dossier.json describing the entry, so the
// grader can serve the game exactly as it ships.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it:      node serve.ts   (then open the printed URL)

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const title = 'Saltspire — Keeper of the Drowned Light';

function listFiles(dir: string, prefix = ''): { path: string; bytes: number }[] {
  const found: { path: string; bytes: number }[] = [];
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith('.')) continue;
    const full = join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    if (statSync(full).isDirectory()) found.push(...listFiles(full, rel));
    else found.push({ path: rel, bytes: statSync(full).size });
  }
  return found;
}

console.log(`${title}: preparing hand-in in ${out}`);

const problems: string[] = [];
for (const needed of ['game/index.html', 'game/src/data.js', 'game/src/game.js', 'game/src/audio.js']) {
  if (!existsSync(join(here, needed))) problems.push(`${needed} is missing.`);
}

const shotsDir = join(here, 'screenshots');
const shots = existsSync(shotsDir)
  ? readdirSync(shotsDir).filter((n) => /\.(png|jpe?g)$/i.test(n)).sort()
  : [];
if (shots.length < 3) problems.push(`Judging needs at least 3 screenshots, found ${shots.length}.`);
if (shots.length > 4) problems.push(`Judging accepts at most 4 screenshots, found ${shots.length}.`);
for (const wanted of ['1-title', '2-map', '3-combat', '4-reward']) {
  if (!shots.some((n) => n.startsWith(wanted))) problems.push(`Missing the ${wanted} screenshot scene.`);
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`Saltspire hand-in refused: ${problem}`);
  process.exitCode = 1;
} else {
  mkdirSync(out, { recursive: true });
  cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });

  const dossier = {
    title,
    tagline: 'Draft storm-cards. Charge the beam. Kill the thing wearing the light.',
    kind: 'browser-game',
    entry: 'game/index.html',
    screenshots: shots.map((n) => `screenshots/${n}`),
    controls: 'Mouse: click a card, then click its target. Keys 1-9 select a card, E end turn, D deck, M mute, Esc close.',
    howToPlay: [
      'BEAM CHARGE: every card you play charges the lighthouse beam by 1; at 5 Charge it fires itself for 8 damage to EVERY foe.',
      'Pick a glowing node on the branching tower map: fights, elites, rests, shops, events, treasure and a boss per act.',
      'In combat you have 3 energy and draw 5 cards a turn. Red intents telegraph each foe; the combat bar totals incoming damage vs your Block.',
      'Win fights to draft 1 of 3 cards, earn gold, find relics that bend the rules, and thin your deck at shops and rests.',
      'Two acts, escalating foes, seeded runs: clear the Hollow Light at the top of Act II to relight the coast.',
    ],
    acts: 2,
    floorsPerAct: 12,
    cards: 46,
    draftPool: 44,
    relics: 13,
    enemies: 11,
    events: 6,
    potions: 3,
    playtest: 'Built-in ?autotest=1 bot plays 8 seeded full runs headlessly; ' +
      'no soft-locks (every run ends in victory or death), greedy bot wins occasionally, ' +
      'so a human reading intents has a real but fair climb.',
    deterministic: true,
    network: false,
    files: listFiles(join(out, 'game'), 'game'),
  };
  writeFileSync(join(out, 'dossier.json'), JSON.stringify(dossier, null, 2) + '\n');
  console.log(`${title}: wrote ${dossier.files.length} game files and ${shots.length} screenshots to ${out}`);
  console.log(`${title}: open game/index.html in a desktop browser to play.`);
}
