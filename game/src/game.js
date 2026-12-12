// Saltspire — Keeper of the Drowned Light
// A roguelike deckbuilder: climb a flooded lighthouse across two acts,
// draft storm-cards, bend the rules with relics, and relight the coast.
// Signature mechanic — BEAM CHARGE: every card you play charges the
// lighthouse beam by 1; at 5 Charge the beam fires on its own, dealing
// 8 damage to ALL foes (12 with the Prism Heart relic). Charge cards and
// the Dawn Chorus power let a deck build around firing it every turn.
// Everything is deterministic from the run seed (mulberry32), mouse-first
// with keyboard shortcuts, and fully self-contained (no network, no assets).
'use strict';
const D = window.SALT_DATA;
const CARD = Object.fromEntries(D.CARDS.map((c) => [c.id, c]));
const RELIC = Object.fromEntries(D.RELICS.map((r) => [r.id, r]));
const POTION = Object.fromEntries(D.POTIONS.map((p) => [p.id, p]));
const ENEMY = Object.fromEntries(D.ENEMIES.map((e) => [e.id, e]));
const params = new URLSearchParams(location.search);
const INSTANT = params.has('autotest');
const sleep = (ms) => new Promise((r) => setTimeout(r, INSTANT ? 0 : ms));
const sfx = (name) => { if (!INSTANT && window.SaltAudio) SaltAudio.sfx[name](); };
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let S = null;      // run state
let C = null;      // combat state
let R = null;      // reward state
let SHOP = null;   // shop state
let screen = 'title';
let uidSeq = 1;
let modalPick = null; // callback when a card is picked in the modal

// ---------------- seeded RNG ----------------
function rnd() {
  S.rng = (S.rng + 0x6D2B79F5) >>> 0;
  let t = S.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
const hasRelic = (id) => S.relics.includes(id);
const inst = (defId, up) => ({ uid: uidSeq++, defId, up: !!up });
const defOf = (cardInst) => CARD[cardInst.defId];
const costOf = (cardInst) => {
  const d = defOf(cardInst);
  return cardInst.up && d.upCost !== undefined ? d.upCost : d.cost;
};
const fxOf = (cardInst) => (cardInst.up ? defOf(cardInst).upFx : defOf(cardInst).fx);
const needsTarget = (cardInst) =>
  fxOf(cardInst).some(([k]) => ['dmg', 'corrode', 'weak', 'exposed', 'dmgFromBlock'].includes(k));

// ---------------- run + map ----------------
function newRun(seed) {
  uidSeq = 1;
  S = {
    seed, rng: (seed * 2654435761) >>> 0,
    act: 1, hp: 80, maxHp: 80, gold: 70,
    deck: [], relics: [], potions: [null, null, null],
    map: null, pos: null, removals: 0,
    stats: { kills: 0, elites: 0, goldEarned: 0, drafted: 0, floors: 0 },
    headless: false, over: false, won: false,
  };
  for (let i = 0; i < 5; i++) S.deck.push(inst('harpoon'));
  for (let i = 0; i < 4; i++) S.deck.push(inst('oilskin'));
  S.deck.push(inst('lamp-swing'));
  S.deck.push(inst('keeper-step'));
  S.map = genMap(1);
  C = null; R = null; SHOP = null;
  return S;
}

const NODE_META = {
  fight: { glyph: '⚔️', label: 'Fight' },
  elite: { glyph: '💀', label: 'Elite' },
  rest: { glyph: '🔥', label: 'Rest' },
  shop: { glyph: '🪙', label: 'Shop' },
  event: { glyph: '❓', label: 'Event' },
  treasure: { glyph: '🧰', label: 'Treasure' },
  boss: { glyph: '👁️', label: 'Boss' },
};

function nodeType(row, col, cols) {
  if (row === 0) return 'fight';
  if (row === 10) return ['rest', 'shop', 'rest'][col % 3];
  if (row === 5 && col === Math.floor(cols / 2)) return 'treasure';
  const roll = rnd();
  if (row >= 3 && roll < 0.16) return 'elite';
  if (roll < 0.58) return 'fight';
  if (roll < 0.72) return 'event';
  if (roll < 0.84) return 'shop';
  if (roll < 0.94) return 'rest';
  return 'fight';
}

function genMap(act) {
  const rows = 12;
  const nodes = [];
  const byRow = [];
  for (let row = 0; row < rows; row++) {
    const cols = row === 11 ? 1 : row === 0 || row === 10 ? 3 : ri(3, 4);
    byRow[row] = [];
    for (let col = 0; col < cols; col++) {
      const spread = cols === 1 ? 0.5 : 0.14 + (0.72 * col) / (cols - 1);
      const node = {
        id: `a${act}r${row}c${col}`, row, col,
        x: Math.min(0.93, Math.max(0.07, spread + (row % 2 ? 0.035 : -0.035) + (row === 11 ? 0 : (rnd() - 0.5) * 0.07))),
        y: 0.94 - (row * 0.86) / 11,
        type: row === 11 ? 'boss' : nodeType(row, col, cols),
        next: [], done: false,
      };
      nodes.push(node);
      byRow[row].push(node);
    }
  }
  const frac = (n) => (byRow[n.row].length === 1 ? 0.5 : n.col / (byRow[n.row].length - 1));
  for (let row = 0; row < rows - 1; row++) {
    for (const n of byRow[row]) {
      const sorted = [...byRow[row + 1]].sort((a, b) => Math.abs(frac(a) - frac(n)) - Math.abs(frac(b) - frac(n)));
      n.next.push(sorted[0].id);
      if (sorted[1] && rnd() < 0.55) n.next.push(sorted[1].id);
    }
    // guarantee every node above is reachable from somewhere below
    for (const up of byRow[row + 1]) {
      if (!byRow[row].some((n) => n.next.includes(up.id))) {
        const nearest = [...byRow[row]].sort((a, b) => Math.abs(frac(a) - frac(up)) - Math.abs(frac(b) - frac(up)))[0];
        nearest.next.push(up.id);
      }
    }
  }
  return { nodes, byId: Object.fromEntries(nodes.map((n) => [n.id, n])) };
}

function availableNodes() {
  if (!S.pos) return S.map.nodes.filter((n) => n.row === 0);
  return S.map.byId[S.pos].next.map((id) => S.map.byId[id]);
}
const floorLabel = () => {
  const row = S.pos ? S.map.byId[S.pos].row + 1 : 0;
  return `Act ${S.act === 1 ? 'I' : 'II'} · Floor ${row}/12`;
};

// ---------------- combat setup ----------------
function spawnEnemy(defId, row) {
  const d = ENEMY[defId];
  const hpScale = 1 + (S.act - 1) * 0.25 + row * 0.008;
  const hp = Math.round(ri(d.hp[0], d.hp[1]) * hpScale);
  return {
    uid: uidSeq++, defId, name: d.name, kind: d.kind, hue: d.hue, tier: d.tier,
    hp, maxHp: hp, block: 0, strength: 0, weak: 0, exposed: 0, corrode: 0,
    dmgBonus: (S.act - 1) * 2 + Math.floor(row / 6),
    intent: null, dead: false, moves: d.moves,
  };
}

function chooseIntent(e) {
  const total = e.moves.reduce((s, m) => s + m[3], 0);
  let roll = rnd() * total;
  let move = e.moves[0];
  for (const m of e.moves) { roll -= m[3]; if (roll <= 0) { move = m; break; } }
  const [kind, amt, extra] = move;
  e.intent = { kind, amt: kind === 'atk' ? amt + e.dmgBonus : amt, extra: extra || 0 };
}

function combatEnemies(kind, row) {
  if (kind === 'boss') return [spawnEnemy(S.act === 1 ? 'sunken-bell' : 'hollow-light', row)];
  if (kind === 'elite') {
    const foes = [spawnEnemy(pick(['drowned-keeper', 'brine-witch', 'gull-queen']), row)];
    if (S.act === 2 && rnd() < 0.5) foes.push(spawnEnemy(pick(['fog-gull', 'lantern-moth']), row));
    return foes;
  }
  const early = ['fog-gull', 'lantern-moth', 'barnacle-husk'];
  const mid = [...early, 'tide-revenant', 'storm-eel'];
  const late = [...mid, 'reef-horror', 'tide-revenant'];
  const pool = row < 2 ? early : row < 6 ? mid : late;
  let count = 1;
  if (row >= 2 && rnd() < 0.42) count = 2;
  if (row >= 6 && rnd() < 0.18) count = 3;
  if (S.act === 2 && rnd() < 0.25) count = Math.min(3, count + 1);
  return Array.from({ length: count }, () => spawnEnemy(pick(pool), row));
}

function startCombat(kind, node) {
  C = {
    kind, nodeId: node.id, row: node.row,
    enemies: combatEnemies(kind, node.row),
    hand: [], drawPile: shuffle([...S.deck]), discard: [], exhaust: [],
    energy: 3, block: 0, strength: 0, dexterity: 0, thorns: 0,
    weak: 0, exposed: 0, corrode: 0, beam: 0,
    powers: { regen: 0, block: 0, strength: 0, draw: 0, energy: 0, charge: 0 },
    turn: 0, selected: null, busy: false, firstAttackUsed: false,
    log: kind === 'boss' ? 'The tower itself seems to hold its breath…' :
         kind === 'elite' ? 'Something old and furious blocks the stair.' :
         'Shapes move in the flooded dark.',
  };
  if (hasRelic('brass-key')) C.block += 6;
  if (hasRelic('anchor-charm')) C.strength += 1;
  if (hasRelic('prism-heart')) C.beam += 2;
  if (hasRelic('fog-pearl')) C.enemies.forEach((e) => { e.weak += 1; });
  C.enemies.forEach(chooseIntent);
  screen = 'combat';
  startTurn(true);
  sfx(kind === 'boss' ? 'bell' : 'horn');
}

function drawCards(n) {
  for (let i = 0; i < n; i++) {
    if (C.drawPile.length === 0) {
      if (C.discard.length === 0) return;
      C.drawPile = shuffle(C.discard);
      C.discard = [];
      C.log = 'The discard pile is shuffled back into your deck.';
    }
    if (C.hand.length >= 10) { C.discard.push(C.drawPile.pop()); continue; }
    C.hand.push(C.drawPile.pop());
  }
}

function startTurn(first) {
  C.turn++;
  C.enemies = C.enemies.filter((e) => !e.dead);
  // player corrode ticks through block
  if (C.corrode > 0) {
    hurtPlayer(C.corrode, null, true);
    C.corrode = Math.max(0, C.corrode - 1);
    if (S.hp <= 0) return;
  }
  if (!first) C.block = 0;
  if (hasRelic('iron-lantern')) C.block += 3;
  C.block += C.powers.block;
  if (C.powers.regen) healPlayer(C.powers.regen);
  C.strength += C.powers.strength;
  if (!first && C.powers.charge) gainCharge(C.powers.charge);
  C.energy = 3 + C.powers.energy + (first && hasRelic('gilded-wick') ? 1 : 0);
  const draw = 5 + C.powers.draw + (first && hasRelic('storm-glass') ? 2 : 0);
  drawCards(draw);
  C.selected = null;
  render();
  // a Dawn Chorus beam can end the fight before the hand is even played
  if (C.enemies.every((e) => e.dead)) checkCombatEnd();
}

// Total telegraphed attack damage heading for the keeper this turn,
// after Dim/Exposed/Might — the number the End Turn decision turns on.
function incomingDamage() {
  if (!C) return 0;
  return C.enemies.filter((e) => !e.dead && e.intent && e.intent.kind === 'atk')
    .reduce((sum, e) => {
      let amt = e.intent.amt + e.strength;
      if (e.weak > 0) amt = Math.floor(amt * 0.75);
      if (C.exposed > 0) amt = Math.floor(amt * 1.5);
      return sum + amt * (e.intent.extra || 1);
    }, 0);
}

// Would the selected card kill this foe outright? (drives the LETHAL tag)
function selectedIsLethal(e) {
  if (!C || !C.selected || e.dead) return false;
  const cardInst = C.hand.find((c) => c.uid === C.selected);
  if (!cardInst) return false;
  let total = 0;
  for (const [kind, amt, extra] of fxOf(cardInst)) {
    if (kind === 'dmg') {
      let per = amt + C.strength;
      if (C.weak > 0) per = Math.floor(per * 0.75);
      if (e.exposed > 0) per = Math.floor(per * 1.5);
      total += per * (extra || 1);
    } else if (kind === 'dmgFromBlock') {
      total += e.exposed > 0 ? Math.floor(C.block * 1.5) : C.block;
    }
  }
  return total >= e.hp + e.block;
}

// ---------------- damage ----------------
let floaters = [];
function addFloater(target, text, cls) { floaters.push({ target, text, cls: cls || '' }); }

function damageEnemy(e, raw, isAttack) {
  if (e.dead) return 0;
  let amt = raw;
  if (isAttack) {
    amt += C.strength;
    if (C.weak > 0) amt = Math.floor(amt * 0.75);
    if (hasRelic('lens-shard') && !C.firstAttackUsed) { amt *= 2; C.firstAttackUsed = true; C.log = 'The Lens Shard focuses your first strike!'; }
  }
  if (e.exposed > 0) amt = Math.floor(amt * 1.5);
  amt = Math.max(0, amt);
  const blocked = Math.min(e.block, amt);
  e.block -= blocked;
  const dealt = amt - blocked;
  e.hp -= dealt;
  addFloater('foe-' + e.uid, dealt > 0 ? `-${dealt}` : 'Blocked', dealt > 0 ? '' : 'block');
  if (e.hp <= 0 && !e.dead) {
    e.dead = true; e.hp = 0;
    S.stats.kills++;
    addFloater('foe-' + e.uid, '💀', 'hurt');
    sfx('death');
  } else if (dealt > 0) sfx('hit'); else sfx('block');
  return dealt;
}

function hurtPlayer(raw, source, ignoreBlock) {
  let amt = Math.max(0, raw);
  if (!ignoreBlock) {
    const blocked = Math.min(C ? C.block : 0, amt);
    if (C) C.block -= blocked;
    amt -= blocked;
    if (blocked > 0 && amt === 0) addFloater('keeper', 'Blocked', 'block');
  }
  if (amt > 0) {
    S.hp -= amt;
    addFloater('keeper', `-${amt}`, 'hurt');
    sfx('hurt');
    const arena = $('#arena');
    if (arena && !INSTANT) { arena.classList.remove('shake'); void arena.offsetWidth; arena.classList.add('shake'); }
  }
  if (source && C && C.thorns > 0 && !source.dead) {
    source.hp -= C.thorns;
    addFloater('foe-' + source.uid, `🌵-${C.thorns}`, '');
    if (source.hp <= 0) { source.dead = true; source.hp = 0; S.stats.kills++; }
  }
  if (S.hp <= 0) { S.hp = 0; gameOver(false); }
  return amt;
}

function healPlayer(n) {
  const before = S.hp;
  S.hp = Math.min(S.maxHp, S.hp + n);
  if (S.hp > before) { addFloater('keeper', `+${S.hp - before}`, 'heal'); sfx('heal'); }
}

function gainBlock(n) {
  C.block += n + C.dexterity;
  addFloater('keeper', `🛡 ${C.block}`, 'block');
  sfx('block');
}

// ---------------- Beam Charge (the signature mechanic) ----------------
// Every card played adds 1 Charge. At 5 the beam fires by itself:
// 8 damage to ALL foes (12 with the Prism Heart), then Charge resets.
// Overflow Charge carries over, so charge cards can chain two firings.
const BEAM_MAX = 5;
function beamDamage() { return hasRelic('prism-heart') ? 12 : 8; }
function gainCharge(n) {
  if (!C || S.over) return;
  C.beam += n;
  while (C.beam >= BEAM_MAX && C.enemies.some((e) => !e.dead)) {
    C.beam -= BEAM_MAX;
    fireBeam();
  }
  if (C.beam >= BEAM_MAX) C.beam = BEAM_MAX - 1; // no foes left to burn
}
function fireBeam() {
  const dmg = beamDamage();
  C.log = `🔆 THE BEAM FIRES — ${dmg} damage to every foe!`;
  sfx('beam');
  const arena = $('#arena');
  if (arena && !INSTANT) {
    arena.classList.remove('beamflash'); void arena.offsetWidth;
    arena.classList.add('beamflash');
  }
  for (const e of C.enemies.filter((x) => !x.dead)) {
    addFloater('foe-' + e.uid, '🔆 BEAM', 'heal');
    damageEnemy(e, dmg, false);
  }
  S.stats.beams = (S.stats.beams || 0) + 1;
}

// ---------------- playing cards ----------------
function playCard(cardInst, target) {
  if (!C || C.busy || S.over) return false;
  const cost = costOf(cardInst);
  if (cost > C.energy) { C.log = 'Not enough Energy for that card.'; render(); return false; }
  if (needsTarget(cardInst) && (!target || target.dead)) return false;
  C.energy -= cost;
  C.hand = C.hand.filter((c) => c.uid !== cardInst.uid);
  const d = defOf(cardInst);
  const isAttack = d.type === 'Attack';
  C.log = `You play ${d.name}${cardInst.up ? '+' : ''}.`;
  sfx('play');
  for (const [kind, amt, extra] of fxOf(cardInst)) {
    const alive = () => C.enemies.filter((e) => !e.dead);
    switch (kind) {
      case 'dmg': for (let h = 0; h < (extra || 1); h++) damageEnemy(target, amt, true); break;
      case 'dmgAll': for (let h = 0; h < (extra || 1); h++) alive().forEach((e) => damageEnemy(e, amt, true)); break;
      case 'dmgRandom':
        for (let h = 0; h < (extra || 1); h++) { const a = alive(); if (a.length) damageEnemy(pick(a), amt, true); }
        break;
      case 'dmgFromBlock': damageEnemy(target, C.block, false); break;
      case 'block': gainBlock(amt); break;
      case 'draw': drawCards(amt); sfx('draw'); break;
      case 'energy': C.energy += amt; break;
      case 'heal': healPlayer(amt); break;
      case 'gold': S.gold += amt; S.stats.goldEarned += amt; addFloater('keeper', `+${amt}g`, 'heal'); sfx('gold'); break;
      case 'selfDmg': hurtPlayer(amt, null, true); break;
      case 'corrode': target.corrode += amt; addFloater('foe-' + target.uid, `🧪${target.corrode}`, 'hurt'); break;
      case 'corrodeAll': alive().forEach((e) => { e.corrode += amt; }); break;
      case 'weak': target.weak += amt; break;
      case 'weakAll': alive().forEach((e) => { e.weak += amt; }); break;
      case 'exposed': target.exposed += amt; break;
      case 'exposedAll': alive().forEach((e) => { e.exposed += amt; }); break;
      case 'strength': C.strength += amt; break;
      case 'dexterity': C.dexterity += amt; break;
      case 'thorns': C.thorns += amt; break;
      case 'powerRegen': C.powers.regen += amt; break;
      case 'powerBlock': C.powers.block += amt; break;
      case 'powerStrength': C.powers.strength += amt; break;
      case 'powerDraw': C.powers.draw += amt; break;
      case 'powerEnergy': C.powers.energy += amt; C.energy += amt; break;
      case 'charge': gainCharge(amt); break;
      case 'powerCharge': C.powers.charge += amt; break;
      default: break;
    }
    if (S.over) return true;
  }
  // every card played feeds the beam by 1 Charge
  gainCharge(1);
  if (d.exhaust || d.type === 'Power') C.exhaust.push(cardInst);
  else C.discard.push(cardInst);
  C.selected = null;
  render();
  checkCombatEnd();
  return true;
}

async function checkCombatEnd() {
  if (!C || S.over) return;
  if (C.enemies.every((e) => e.dead)) {
    C.busy = true;
    render();
    await sleep(750);
    combatWon();
  }
}

async function endTurn() {
  if (!C || C.busy || S.over) return;
  C.busy = true;
  C.selected = null;
  C.discard.push(...C.hand);
  C.hand = [];
  // durations that tick at the end of the player's turn
  C.enemies.forEach((e) => { e.exposed = Math.max(0, e.exposed - 1); });
  C.weak = Math.max(0, C.weak - 1);
  render();
  await sleep(320);

  // enemy phase: corrode first, then each foe acts on its intent
  for (const e of C.enemies) {
    if (e.dead || S.over) continue;
    if (e.corrode > 0) {
      e.hp -= e.corrode;
      addFloater('foe-' + e.uid, `🧪-${e.corrode}`, 'hurt');
      e.corrode = Math.max(0, e.corrode - 1);
      if (e.hp <= 0) { e.dead = true; e.hp = 0; S.stats.kills++; render(); await sleep(300); continue; }
      render(); await sleep(280);
    }
    const it = e.intent;
    e.block = 0;
    if (it.kind === 'atk') {
      for (let h = 0; h < (it.extra || 1); h++) {
        let amt = it.amt + e.strength;
        if (e.weak > 0) amt = Math.floor(amt * 0.75);
        if (C.exposed > 0) amt = Math.floor(amt * 1.5);
        C.log = `${e.name} attacks for ${amt}!`;
        hurtPlayer(amt, e, false);
        render();
        await sleep(380);
        if (S.over || e.dead) break;
      }
    } else if (it.kind === 'block') {
      e.block += it.amt; C.log = `${e.name} braces behind the floodwater.`;
      render(); await sleep(320);
    } else if (it.kind === 'buff') {
      e.strength += it.amt; C.log = `${e.name} grows stronger (+${it.amt} Might).`;
      render(); await sleep(320);
    } else if (it.kind === 'heal') {
      e.hp = Math.min(e.maxHp, e.hp + it.amt);
      addFloater('foe-' + e.uid, `+${it.amt}`, 'heal');
      C.log = `${e.name} drinks the brine and mends.`;
      render(); await sleep(320);
    } else if (it.kind === 'debuffDim') {
      C.weak += it.amt; C.log = `${e.name} dims your lantern (Dim ${it.amt}).`;
      render(); await sleep(320);
    } else if (it.kind === 'debuffExposed') {
      C.exposed += it.amt; C.log = `${e.name} leaves you Exposed (${it.amt}).`;
      render(); await sleep(320);
    } else if (it.kind === 'corrode') {
      C.corrode += it.amt; C.log = `${e.name} splashes you with brine (Corrode ${it.amt}).`;
      render(); await sleep(320);
    }
    if (S.over) return;
  }
  // durations that tick after the enemy phase
  C.enemies.forEach((e) => { e.weak = Math.max(0, e.weak - 1); });
  C.exposed = Math.max(0, C.exposed - 1);
  C.enemies.forEach((e) => { if (!e.dead) chooseIntent(e); });
  C.busy = false;
  if (C.enemies.every((e) => e.dead)) { await checkCombatEnd(); return; }
  C.log = `Turn ${C.turn + 1} — the light holds.`;
  startTurn(false);
}

// ---------------- rewards & progression ----------------
function rollCardDef(rareBoost) {
  const roll = rnd();
  const rareAt = rareBoost ? 0.2 : 0.08;
  const rarity = roll < rareAt ? 'rare' : roll < rareAt + 0.3 ? 'uncommon' : 'common';
  return pick(D.CARDS.filter((c) => c.rarity === rarity)).id;
}
function draftChoices(n, rareBoost, guaranteeRare) {
  const out = [];
  if (guaranteeRare) out.push(pick(D.CARDS.filter((c) => c.rarity === 'rare')).id);
  while (out.length < n) {
    const id = rollCardDef(rareBoost);
    if (!out.includes(id)) out.push(id);
  }
  return out;
}
function randomRelicId() {
  const pool = D.RELICS.filter((r) => !S.relics.includes(r.id));
  return pool.length ? pick(pool).id : null;
}
function gainRelic(id) {
  if (!id || S.relics.includes(id)) return null;
  S.relics.push(id);
  if (id === 'salt-heart') { S.maxHp += 12; S.hp = Math.min(S.maxHp, S.hp + 12); }
  sfx('relic');
  return RELIC[id];
}
function gainPotion(id) {
  const slot = S.potions.indexOf(null);
  if (slot === -1) return false;
  S.potions[slot] = id || pick(D.POTIONS).id;
  return true;
}

function combatWon() {
  const kind = C.kind;
  if (kind === 'elite') S.stats.elites++;
  let gold = kind === 'boss' ? 60 : kind === 'elite' ? ri(28, 42) : ri(12, 24);
  if (hasRelic('drowned-coin')) gold = Math.round(gold * 1.3);
  S.gold += gold;
  S.stats.goldEarned += gold;
  if (hasRelic('keepers-mug')) healPlayer(4);
  const relicId = kind === 'elite' || kind === 'boss' ? randomRelicId() : null;
  const relic = relicId ? gainRelic(relicId) : null;
  const potionId = rnd() < 0.35 ? pick(D.POTIONS).id : null;
  R = {
    kind, gold, relic,
    cards: draftChoices(hasRelic('tide-table') ? 4 : 3, kind !== 'fight', kind === 'boss'),
    potion: potionId, potionTaken: false, cardTaken: false,
  };
  C = null;
  screen = 'reward';
  sfx('win');
  render();
}

function finishNode() {
  // called when leaving reward/shop/rest/event/treasure back to the map,
  // or advancing an act after a boss.
  R = null; SHOP = null;
  const node = S.map.byId[S.pos];
  if (node && node.type === 'boss') {
    if (S.act === 1) {
      S.act = 2;
      S.map = genMap(2);
      S.pos = null;
      healPlayer(Math.round(S.maxHp * 0.35));
      screen = 'map';
      toast('Act II — the upper tower. The light is closer, and hungrier.');
      render();
      return;
    }
    gameOver(true);
    return;
  }
  screen = 'map';
  render();
}

function enterNode(node) {
  if (!availableNodes().some((n) => n.id === node.id)) return;
  node.done = true;
  S.pos = node.id;
  S.stats.floors++;
  sfx('click');
  if (node.type === 'fight' || node.type === 'elite' || node.type === 'boss') {
    startCombat(node.type === 'fight' ? 'fight' : node.type, node);
  } else if (node.type === 'shop') {
    openShop();
  } else if (node.type === 'rest') {
    screen = 'rest'; render();
  } else if (node.type === 'event') {
    S.event = pick(D.EVENTS);
    S.eventResult = null;
    screen = 'event'; render();
  } else if (node.type === 'treasure') {
    const relic = gainRelic(randomRelicId());
    const gold = ri(25, 45);
    S.gold += gold; S.stats.goldEarned += gold;
    S.treasure = { relic, gold };
    screen = 'treasure'; sfx('gold'); render();
  }
}

function openShop() {
  const discount = hasRelic('gull-feather') ? 0.75 : 1;
  const price = (base) => Math.round(base * discount);
  const cardIds = draftChoices(4, true, false);
  SHOP = {
    cards: cardIds.map((id) => ({
      id, sold: false,
      price: price({ common: ri(42, 55), uncommon: ri(68, 86), rare: ri(125, 150) }[CARD[id].rarity] || 60),
    })),
    relic: (() => { const id = randomRelicId(); return id ? { id, price: price(150), sold: false } : null; })(),
    potion: { id: pick(D.POTIONS).id, price: price(42), sold: false },
    removalPrice: price(75 + S.removals * 25),
  };
  screen = 'shop';
  render();
}

function usePotion(slot) {
  const id = S.potions[slot];
  if (!id || S.over) return;
  if (id === 'draught') {
    S.potions[slot] = null;
    healPlayer(12);
    render();
    return;
  }
  if (!C || C.busy) { toast('That flask is only useful in combat.'); return; }
  S.potions[slot] = null;
  if (id === 'lamp-oil') {
    const alive = C.enemies.filter((e) => !e.dead);
    if (alive.length) damageEnemy(pick(alive), 14, false);
    C.log = 'The lamp-oil flask bursts in a sheet of flame!';
  } else if (id === 'squall') {
    C.energy += 2;
    drawCards(2);
    C.log = 'The bottled squall tears through the room — energy and cards!';
  }
  sfx('play');
  render();
  checkCombatEnd();
}

function applyEventChoice(choice) {
  const done = (text) => { S.eventResult = text; render(); };
  switch (choice.fx) {
    case 'nothing': return done('You walk on. The tower keeps its secret, for now.');
    case 'gold55': S.gold += 55; S.stats.goldEarned += 55; sfx('gold'); return done('The tide pays well for good oil. +55 Gold.');
    case 'rareHurt': {
      const id = pick(D.CARDS.filter((c) => c.rarity === 'rare')).id;
      S.deck.push(inst(id)); S.stats.drafted++;
      S.hp = Math.max(1, S.hp - 6);
      return done(`It burns like a small sun. You gain ${CARD[id].name} and singe yourself for 6 HP.`);
    }
    case 'cardForRelic': {
      const idx = Math.floor(rnd() * S.deck.length);
      const [gone] = S.deck.splice(idx, 1);
      const relic = gainRelic(randomRelicId());
      return done(relic
        ? `The gull takes your ${CARD[gone.defId].name} and leaves the ${relic.name}. A fair trade, by gull law.`
        : `The gull takes your ${CARD[gone.defId].name} and leaves only a feather. (No relics left to find.)`);
    }
    case 'payHeal':
      if (S.gold < 30) return done('You cannot afford the gull\'s price. It laughs, somehow.');
      S.gold -= 30; healPlayer(14);
      return done('The gull approves of your coin. You feel strangely mended. +14 HP.');
    case 'heal16': healPlayer(16); return done('The candles lean toward you. The water stills. +16 HP.');
    case 'gambleRelic':
      if (rnd() < 0.5) {
        const relic = gainRelic(randomRelicId());
        return done(relic ? `Your fingers close on the ${relic.name}. The breathing stops.` : 'Your fingers close on smooth, empty water.');
      }
      S.hp = Math.max(1, S.hp - 10);
      return done('Teeth. Definitely teeth. You lose 10 HP and learn nothing.');
    case 'upgradeRandom': {
      const candidates = S.deck.filter((c) => !c.up);
      if (!candidates.length) return done('Every card you own is already honed. The log approves.');
      const c = pick(candidates);
      c.up = true;
      return done(`The log's margin notes sharpen your ${CARD[c.defId].name} into ${CARD[c.defId].name}+.`);
    }
    case 'goldMaxHp':
      S.gold += 40; S.stats.goldEarned += 40;
      S.maxHp = Math.max(10, S.maxHp - 4); S.hp = Math.min(S.hp, S.maxHp);
      return done('The page is worth 40 Gold to someone. Something in you is worth 4 max HP less.');
    case 'removeCard':
      openDeckPicker('Untie a knot — remove a card', (cardInst) => {
        S.deck = S.deck.filter((c) => c.uid !== cardInst.uid);
        S.eventResult = `The knot loosens. ${CARD[cardInst.defId].name} drifts out of your deck and into the dark.`;
        render();
      });
      return;
    case 'potionGold': {
      const got = gainPotion();
      S.gold += 25; S.stats.goldEarned += 25;
      return done(`The shrine hums a pleased note. +25 Gold${got ? ' and a potion' : ' (your potion belt is full)'}.`);
    }
    case 'maxHp6':
      S.maxHp += 6; S.hp += 6;
      return done('It tastes of rain and resolve. +6 max HP.');
    case 'uncommonCard': {
      const id = pick(D.CARDS.filter((c) => c.rarity === 'uncommon')).id;
      S.deck.push(inst(id)); S.stats.drafted++;
      return done(`The shards arrange themselves into ${CARD[id].name}. You add it to your deck.`);
    }
    default: return done('Nothing happens. Suspiciously.');
  }
}

function runScore(won) {
  const s = S.stats;
  return s.floors * 100 + s.kills * 25 + s.elites * 150 + s.goldEarned +
    S.deck.length * 10 + S.relics.length * 100 + (won ? 1000 + S.hp * 5 : 0);
}

function gameOver(won) {
  if (S.over) return;
  S.over = true;
  S.won = won;
  screen = 'end';
  sfx(won ? 'win' : 'bell');
  render();
}

// ---------------- rendering ----------------
function toast(text) {
  if (INSTANT || (S && S.headless)) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

function flushFloaters() {
  const pending = floaters;
  floaters = [];
  if (INSTANT || (S && S.headless)) return;
  for (const f of pending) {
    const host = f.target === 'keeper' ? $('#keeper') : document.getElementById(f.target);
    const arena = $('#arena');
    if (!arena) continue;
    const el = document.createElement('div');
    el.className = 'floater ' + f.cls;
    el.textContent = f.text;
    if (host) {
      const a = arena.getBoundingClientRect();
      const h = host.getBoundingClientRect();
      el.style.left = (h.left - a.left + h.width / 2 + (Math.random() * 36 - 18)) + 'px';
      el.style.top = (h.top - a.top + 26) + 'px';
    } else {
      el.style.left = '50%';
      el.style.top = '70px';
    }
    arena.appendChild(el);
    setTimeout(() => el.remove(), 1200);
  }
}

function renderHud() {
  const hud = $('#hud');
  if (!S || screen === 'title') { hud.style.display = 'none'; return; }
  hud.style.display = 'flex';
  const hpPct = Math.max(0, Math.round((S.hp / S.maxHp) * 100));
  hud.innerHTML = `
    <div class="brand">🗼 Saltspire</div>
    <div class="stats">
      <span title="Health">❤️ ${S.hp}/${S.maxHp} <span class="hpbar"><i style="width:${hpPct}%"></i></span></span>
      <span title="Gold">🪙 ${S.gold}</span>
      <span title="Progress">🌊 ${floorLabel()}</span>
      <span class="relicbar">${S.relics.map((id) => `<span class="relic" data-tip="${esc(RELIC[id].name)} — ${esc(RELIC[id].text)}">${RELIC[id].glyph}</span>`).join('')}</span>
      <span class="relicbar">${S.potions.map((id, i) => id
        ? `<span class="potion" data-tip="${esc(POTION[id].name)} — ${esc(POTION[id].text)} (click to use)" onclick="Salt.usePotion(${i})">${POTION[id].glyph}</span>`
        : '<span class="potion empty">·</span>').join('')}</span>
      <button class="btn small" onclick="Salt.viewDeck()">🃏 Deck (${S.deck.length})</button>
      <button class="btn small" onclick="Salt.toggleMute()">${window.SaltAudio && SaltAudio.muted ? '🔇' : '🔊'}</button>
    </div>`;
}

function cardHTML(cardInst, opts) {
  opts = opts || {};
  const d = defOf(cardInst);
  const cost = costOf(cardInst);
  const text = cardInst.up ? d.upText : d.text;
  const playable = !C || cost <= C.energy;
  const classes = ['card', d.rarity];
  if (opts.inHand && !playable) classes.push('unplayable');
  if (opts.selected) classes.push('selected');
  if (opts.pickable) classes.push('pickable');
  const style = opts.style ? ` style="${opts.style}"` : '';
  const click = opts.onclick ? ` onclick="${opts.onclick}"` : '';
  return `<div class="${classes.join(' ')}" data-uid="${cardInst.uid}"${style}${click}>
    <div class="cost">${cost}</div>
    ${opts.key ? `<div class="key">${opts.key}</div>` : ''}
    <div class="cname">${esc(d.name)}${cardInst.up ? '+' : ''}</div>
    <div class="cart" style="background:radial-gradient(circle at 50% 30%, hsl(${d.hue} 88% 72%), hsl(${d.hue} 72% 40%) 78%)"><span>${d.glyph}</span></div>
    <div class="ctype">${d.type}${d.exhaust ? ' · Exhaust' : ''}</div>
    <div class="ctext">${esc(text)}</div>
    <div class="rarity">${d.rarity}</div>
  </div>`;
}

function foeArt(e) {
  const h = e.hue;
  const body = `hsl(${h} 52% 40%)`;
  const dark = `hsl(${h} 58% 25%)`;
  const glow = `hsl(${h} 100% 78%)`;
  const halo = `<circle cx="85" cy="78" r="66" fill="hsl(${h} 80% 62%)" opacity="0.20"/>
    <ellipse cx="85" cy="144" rx="58" ry="9" fill="rgba(0,0,0,0.35)"/>`;
  const eyes = (x1, x2, y) =>
    `<circle cx="${x1}" cy="${y}" r="5" fill="${glow}"/><circle cx="${x2}" cy="${y}" r="5" fill="${glow}"/>
     <circle cx="${x1}" cy="${y}" r="11" fill="${glow}" opacity="0.25"/><circle cx="${x2}" cy="${y}" r="11" fill="${glow}" opacity="0.25"/>`;
  const shapes = {
    gull: `<path d="M85 78 Q30 30 6 62 Q44 74 66 92 Z" fill="${body}"/><path d="M85 78 Q140 30 164 62 Q126 74 104 92 Z" fill="${body}"/>
      <ellipse cx="85" cy="96" rx="30" ry="34" fill="${dark}"/><circle cx="85" cy="60" r="19" fill="${body}"/>
      <path d="M98 62 L126 70 L98 76 Z" fill="#e8a83e"/>${eyes(78, 92, 56)}`,
    husk: `<path d="M30 140 L38 74 L64 44 L104 40 L134 70 L140 140 Z" fill="${dark}"/>
      <circle cx="58" cy="86" r="13" fill="${body}"/><circle cx="112" cy="102" r="16" fill="${body}"/><circle cx="86" cy="66" r="10" fill="${body}"/>
      ${eyes(72, 98, 96)}<path d="M66 122 Q85 112 104 122" stroke="${glow}" stroke-width="3" fill="none"/>`,
    moth: `<ellipse cx="42" cy="76" rx="40" ry="24" fill="${body}" transform="rotate(-24 42 76)"/>
      <ellipse cx="128" cy="76" rx="40" ry="24" fill="${body}" transform="rotate(24 128 76)"/>
      <ellipse cx="85" cy="96" rx="17" ry="40" fill="${dark}"/>
      <path d="M78 58 Q58 26 40 30 M92 58 Q112 26 130 30" stroke="${glow}" stroke-width="3" fill="none"/>${eyes(78, 92, 66)}`,
    wraith: `<path d="M85 22 Q126 40 122 96 L132 142 L104 126 L86 144 L66 126 L40 142 L50 96 Q44 40 85 22Z" fill="${dark}"/>
      <path d="M85 34 Q112 48 108 92 L62 92 Q58 48 85 34Z" fill="${body}"/>${eyes(74, 96, 66)}
      <ellipse cx="85" cy="88" rx="7" ry="11" fill="#04141f"/>`,
    eel: `<path d="M20 128 Q60 128 62 92 Q64 56 104 52 Q140 48 142 26" stroke="${dark}" stroke-width="27" fill="none" stroke-linecap="round"/>
      <path d="M20 128 Q60 128 62 92 Q64 56 104 52" stroke="${body}" stroke-width="13" fill="none" stroke-linecap="round"/>
      <circle cx="142" cy="26" r="17" fill="${body}"/>${eyes(136, 150, 22)}
      <path d="M150 36 L166 44 L148 46Z" fill="#fff"/>`,
    horror: `<ellipse cx="85" cy="66" rx="42" ry="40" fill="${dark}"/>
      <path d="M48 96 Q34 128 20 136 M70 102 Q64 134 50 144 M100 102 Q106 134 120 144 M122 96 Q136 128 150 136"
        stroke="${body}" stroke-width="11" fill="none" stroke-linecap="round"/>
      ${eyes(68, 102, 58)}<path d="M62 86 Q85 100 108 86 L100 98 L92 88 L84 99 L76 88 L68 98Z" fill="#fff"/>`,
    keeper: `<path d="M58 142 L66 74 L104 74 L112 142Z" fill="${dark}"/>
      <circle cx="85" cy="56" r="20" fill="${body}"/>
      <path d="M62 46 Q85 26 108 46 L104 36 Q85 22 66 36Z" fill="#e8a83e"/>${eyes(77, 93, 54)}
      <line x1="112" y1="88" x2="136" y2="104" stroke="${body}" stroke-width="9" stroke-linecap="round"/>
      <rect x="126" y="100" width="22" height="28" rx="4" fill="#2a1f08" stroke="#e8a83e" stroke-width="3"/>
      <circle cx="137" cy="114" r="7" fill="#ffd75e"/>`,
    witch: `<path d="M56 142 L72 78 L98 78 L114 142Z" fill="${dark}"/>
      <circle cx="85" cy="64" r="17" fill="${body}"/>
      <path d="M48 56 L122 56 L92 12 Q88 34 96 48Z" fill="${dark}"/>${eyes(78, 92, 62)}
      <path d="M104 92 Q132 108 128 140" stroke="${glow}" stroke-width="4" fill="none"/>`,
    bell: `<path d="M85 14 L96 34 L118 44 Q126 92 138 112 L32 112 Q44 92 52 44 L74 34Z" fill="${dark}"/>
      <path d="M60 50 Q56 88 48 106 L122 106 Q114 88 110 50Z" fill="${body}"/>
      <circle cx="85" cy="126" r="13" fill="#e8a83e"/>${eyes(70, 100, 74)}
      <path d="M40 112 L130 112" stroke="#e8a83e" stroke-width="5"/>`,
    hollow: `<path d="M64 146 L72 52 L98 52 L106 146Z" fill="${dark}"/>
      <path d="M66 108 L104 108 L102 92 L68 92Z" fill="#e8e2d0" opacity="0.75"/>
      <path d="M68 74 L102 74 L100 60 L70 60Z" fill="#e8e2d0" opacity="0.55"/>
      <rect x="68" y="26" width="34" height="28" rx="4" fill="#12060a" stroke="#e8a83e" stroke-width="3"/>
      <circle cx="85" cy="40" r="10" fill="#ffdf8a"/><circle cx="85" cy="40" r="5" fill="#12060a"/>
      <path d="M60 26 L110 26 L85 6Z" fill="${dark}"/>
      <path d="M64 120 Q30 104 16 128 M106 120 Q140 104 154 128" stroke="${body}" stroke-width="10" fill="none" stroke-linecap="round"/>`,
  };
  return `<svg viewBox="0 0 170 150" aria-label="${esc(e.name)}">${halo}${shapes[e.kind] || shapes.wraith}</svg>`;
}

function intentText(e) {
  const it = e.intent;
  if (!it) return '';
  switch (it.kind) {
    case 'atk': {
      let amt = it.amt + e.strength;
      if (e.weak > 0) amt = Math.floor(amt * 0.75);
      if (C && C.exposed > 0) amt = Math.floor(amt * 1.5);
      return { text: `⚔️ ${amt}${it.extra > 1 ? ' × ' + it.extra : ''}`, cls: 'atk', tip: 'Intends to attack' };
    }
    case 'block': return { text: `🛡️ Block ${it.amt}`, cls: '', tip: 'Intends to gain Block' };
    case 'buff': return { text: `💪 +${it.amt} Might`, cls: '', tip: 'Intends to grow stronger' };
    case 'heal': return { text: `💚 Heal ${it.amt}`, cls: '', tip: 'Intends to heal' };
    case 'debuffDim': return { text: `🌫️ Dim ${it.amt}`, cls: '', tip: 'Intends to dim your lantern (your attacks deal 25% less)' };
    case 'debuffExposed': return { text: `🎯 Exposed ${it.amt}`, cls: '', tip: 'Intends to expose you (you take 50% more damage)' };
    case 'corrode': return { text: `🧪 Corrode ${it.amt}`, cls: '', tip: 'Intends to corrode you (damage each turn, ignores Block)' };
    default: return { text: '…', cls: '', tip: '' };
  }
}

function statusChips(o, isPlayer) {
  const chips = [];
  if (o.block > 0) chips.push(`<span class="chip good">🛡️ ${o.block}</span>`);
  if (o.strength) chips.push(`<span class="chip ${o.strength > 0 ? 'good' : 'bad'}">💪 ${o.strength > 0 ? '+' : ''}${o.strength} Might</span>`);
  if (isPlayer && o.dexterity) chips.push(`<span class="chip good">🦶 +${o.dexterity} Dexterity</span>`);
  if (isPlayer && o.thorns) chips.push(`<span class="chip good">🌵 ${o.thorns} Thorns</span>`);
  if (o.weak > 0) chips.push(`<span class="chip bad">🌫️ Dim ${o.weak}</span>`);
  if (o.exposed > 0) chips.push(`<span class="chip bad">🎯 Exposed ${o.exposed}</span>`);
  if (o.corrode > 0) chips.push(`<span class="chip bad">🧪 Corrode ${o.corrode}</span>`);
  if (isPlayer) {
    const p = o.powers;
    if (p.regen) chips.push(`<span class="chip good">💚 Regen ${p.regen}</span>`);
    if (p.block) chips.push(`<span class="chip good">🗼 Ward ${p.block}</span>`);
    if (p.strength) chips.push(`<span class="chip good">🔥 Flame ${p.strength}</span>`);
    if (p.draw) chips.push(`<span class="chip good">🔭 Lens +${p.draw} draw</span>`);
    if (p.energy) chips.push(`<span class="chip good">🕯️ +${p.energy} Energy</span>`);
    if (p.charge) chips.push(`<span class="chip good">🔆 Chorus +${p.charge} Charge/turn</span>`);
  }
  return chips.join('');
}

// The keeper, drawn as layered SVG (oilskin coat, sou'wester hat, lit
// lantern) instead of an emoji — she is the face of every combat shot.
function keeperArt() {
  return `<svg viewBox="0 0 170 170" aria-label="The Keeper">
    <circle cx="85" cy="86" r="72" fill="rgba(255,205,90,0.20)"/>
    <ellipse cx="85" cy="160" rx="52" ry="8" fill="rgba(0,0,0,0.35)"/>
    <path d="M52 158 L60 92 Q85 80 110 92 L118 158Z" fill="#175263"/>
    <path d="M60 92 Q85 80 110 92 L106 158 L64 158Z" fill="#1d6a7d"/>
    <path d="M85 88 L85 158" stroke="#f4c95d" stroke-width="3"/>
    <circle cx="85" cy="62" r="24" fill="#f2c894"/>
    <path d="M52 58 Q85 34 118 58 L112 66 Q85 50 58 66Z" fill="#e8a83e"/>
    <path d="M64 52 Q68 30 85 28 Q102 30 106 52 Q85 42 64 52Z" fill="#b96f16"/>
    <circle cx="76" cy="62" r="3.4" fill="#241300"/><circle cx="94" cy="62" r="3.4" fill="#241300"/>
    <path d="M76 76 Q85 82 94 76" stroke="#8a5410" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M108 104 Q128 100 132 86" stroke="#1d6a7d" stroke-width="13" fill="none" stroke-linecap="round"/>
    <line x1="132" y1="86" x2="132" y2="98" stroke="#8a6d2f" stroke-width="4"/>
    <rect x="118" y="98" width="28" height="36" rx="5" fill="#2a1f08" stroke="#f4c95d" stroke-width="3.5"/>
    <circle cx="132" cy="116" r="9" fill="#ffd75e"/>
    <circle cx="132" cy="116" r="17" fill="rgba(255,215,94,0.35)"/>
    <path d="M62 104 Q46 118 44 136" stroke="#175263" stroke-width="13" fill="none" stroke-linecap="round"/>
  </svg>`;
}

// Title lighthouse: striped tower on rocks, beam sweeping both ways.
function lighthouseArt() {
  return `<svg viewBox="0 0 340 190" aria-label="The Saltspire lighthouse">
    <path d="M170 34 L6 84 L20 104 L170 52Z" fill="rgba(255,225,150,0.38)"/>
    <path d="M170 34 L334 84 L320 104 L170 52Z" fill="rgba(255,225,150,0.38)"/>
    <path d="M96 186 L128 148 L212 148 L248 186Z" fill="#12455c"/>
    <path d="M112 186 L140 156 L204 156 L232 186Z" fill="#1d6a7d"/>
    <path d="M148 150 L156 58 L184 58 L192 150Z" fill="#f4ead2"/>
    <path d="M151 122 L189 122 L191 142 L149 142Z" fill="#c0392b"/>
    <path d="M154 86 L186 86 L187 104 L153 104Z" fill="#c0392b"/>
    <rect x="152" y="34" width="36" height="26" rx="4" fill="#2a1f08" stroke="#f4c95d" stroke-width="3.5"/>
    <circle cx="170" cy="47" r="10" fill="#ffd75e"/>
    <circle cx="170" cy="47" r="20" fill="rgba(255,215,94,0.40)"/>
    <path d="M146 34 L194 34 L170 12Z" fill="#8c2418"/>
    <rect x="163" y="128" width="14" height="22" rx="6" fill="#2a1f08"/>
    <path d="M20 186 Q50 176 82 186 T144 186 T206 186 T268 186 T330 186" stroke="#8fe3f5"
      stroke-width="4" fill="none" opacity="0.8"/>
  </svg>`;
}

function renderTitle() {
  const seed = params.get('seed') || String(Math.floor(Math.random() * 900000 + 100000));
  $('#screen').innerHTML = `
  <div class="titlewrap">
    <div class="lighthouse">${lighthouseArt()}</div>
    <h1 class="game">Saltspire</h1>
    <div class="subtitle">Keeper of the Drowned Light</div>
    <p class="hook">Draft storm-cards. Charge the beam. Kill the thing <em>wearing the light</em>.</p>
    <p class="flavor">The sea took the lower tower a century ago. You are the new keeper:
      climb the flooded Saltspire across two acts, build your deck card by card, and
      relight the coast — or join the keepers who never came down.</p>
    <div class="seedrow">
      <button class="btn primary" style="font-size:22px;padding:15px 40px" onclick="Salt.startRun()">🏮 Begin the Climb</button>
      <label style="color:var(--dim)">Seed <input id="seedin" value="${esc(seed)}" inputmode="numeric"></label>
    </div>
    <div class="chips-row">
      <span class="feature">🃏 46 cards</span>
      <span class="feature">🔆 Beam Charge combat</span>
      <span class="feature">💎 13 relics</span>
      <span class="feature">🗺️ Branching map · 2 acts</span>
      <span class="feature">👁️ 2 bosses</span>
      <span class="feature">🎲 Seeded runs</span>
    </div>
    <div class="howto">
      <h3>How to keep the light</h3>
      <ul>
        <li><b>🔆 Beam Charge:</b> every card you play charges the lighthouse beam by 1.
            At <b>5 Charge the beam fires itself</b> — 8 damage to <b>every</b> foe.
            Charge cards and relics let you fire it again and again.</li>
        <li><b>Choose your path</b> up a branching tower map — ⚔️ fights, 💀 elites (relic!),
            🔥 rests, 🪙 shops, ❓ events, 🧰 treasure, and a 👁️ boss crowning each act.</li>
        <li><b>Card combat:</b> 3 Energy, draw 5 each turn. Click a card, then click its target.
            Red <b>intents</b> above each foe show exactly what is coming — the combat bar
            totals the incoming damage so every Block is a decision, not a guess.</li>
        <li><b>Build your deck:</b> draft 1 of 3 cards after every fight, upgrade at rests,
            buy and <i>remove</i> cards at the Crab Merchant, collect rule-bending relics.</li>
        <li><b>Keys:</b> 1–9 select a card · E end turn · D view deck · M mute · Esc cancel.
            Every run is seeded — same seed, same tower.</li>
      </ul>
    </div>
  </div>`;
}

function renderMap() {
  const avail = new Set(availableNodes().map((n) => n.id));
  const W = 1100, H = 760;
  let edges = '';
  for (const n of S.map.nodes) {
    for (const nextId of n.next) {
      const m = S.map.byId[nextId];
      const hot = S.pos === n.id && avail.has(m.id);
      edges += `<line x1="${n.x * W}" y1="${n.y * H}" x2="${m.x * W}" y2="${m.y * H}"
        stroke="${hot ? '#f4c95d' : 'rgba(159,195,189,0.35)'}" stroke-width="${hot ? 3.5 : 2}"
        ${hot ? '' : 'stroke-dasharray="5 6"'} />`;
    }
  }
  const nodes = S.map.nodes.map((n) => {
    const meta = NODE_META[n.type];
    const cls = ['node'];
    if (n.type === 'boss') cls.push('boss');
    if (n.done && S.pos !== n.id) cls.push('done');
    if (S.pos === n.id) cls.push('here');
    if (avail.has(n.id)) cls.push('avail');
    const click = avail.has(n.id) ? ` onclick="Salt.enterNode('${n.id}')"` : '';
    return `<div class="${cls.join(' ')}" style="left:${n.x * 100}%;top:${n.y * 100}%" title="${meta.label}"${click}>
      ${n.done && S.pos !== n.id ? '✓' : meta.glyph}<small>${meta.label}</small></div>`;
  }).join('');
  $('#screen').innerHTML = `
    <div class="maphead">
      <h2>${S.act === 1 ? 'Act I — The Flooded Stair' : 'Act II — The Hollow Crown'}</h2>
      <div class="legend">⚔️ Fight · 💀 Elite (relic!) · 🔥 Rest · 🪙 Shop · ❓ Event · 🧰 Treasure · 👁️ Boss &nbsp;·&nbsp; seed ${S.seed}</div>
    </div>
    <p style="color:var(--dim);margin-bottom:10px">${S.pos
      ? 'The stair forks ahead. Choose the next landing — gold paths are open to you.'
      : 'Three flooded doorways. Pick one, keeper. The light is waiting at the top.'}</p>
    <div id="mapwrap"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${edges}</svg>${nodes}</div>`;
}

function renderCombat() {
  const foes = C.enemies.map((e) => {
    const intent = e.dead ? null : intentText(e);
    const targetable = C.selected && !e.dead && !C.busy;
    return `<div class="foe ${e.dead ? 'dead' : ''} ${targetable ? 'targetable' : ''}" id="foe-${e.uid}"
        ${targetable ? `onclick="Salt.clickFoe(${e.uid})"` : ''}>
      ${selectedIsLethal(e) ? '<div class="lethal">☠ LETHAL</div>' : ''}
      ${intent ? `<div class="intent ${intent.cls}" title="${esc(intent.tip)}">${intent.text}</div>` : '<div class="intent">💀</div>'}
      <div class="art">${foeArt(e)}</div>
      <div class="fname">${esc(e.name)}</div>
      <div class="fhp"><i style="width:${Math.max(0, (e.hp / e.maxHp) * 100)}%"></i><span>${e.hp} / ${e.maxHp}</span></div>
      <div class="chips">${statusChips(e, false)}</div>
    </div>`;
  }).join('');
  const n = C.hand.length;
  const hand = C.hand.map((c, i) => {
    const mid = (n - 1) / 2;
    const rot = (i - mid) * 4.5;
    const lift = Math.abs(i - mid) * 7;
    return cardHTML(c, {
      inHand: true, key: i + 1, selected: C.selected === c.uid,
      style: `transform:rotate(${rot}deg) translateY(${lift}px);z-index:${i + 1}`,
      onclick: `Salt.clickCard(${c.uid})`,
    });
  }).join('');
  const incoming = incomingDamage();
  const through = Math.max(0, incoming - C.block);
  const firstFight = S.stats.floors <= 1 && C.turn === 1 && S.act === 1;
  const pips = Array.from({ length: BEAM_MAX }, (_, i) =>
    `<span class="pip ${i < C.beam ? 'on' : ''}"></span>`).join('');
  $('#screen').innerHTML = `
    ${firstFight ? `<div id="tutorial">👉 <b>Click a card, then click a foe.</b>
      Red intent = damage coming at you. Every card played charges the beam —
      at <b>5 Charge it fires for ${beamDamage()} to every foe!</b></div>` : ''}
    <div id="arena">
      <div id="keeper">
        <div class="art">${keeperArt()}</div>
        <div class="fname">The Keeper</div>
        <div class="chips">${statusChips(C, true)}</div>
      </div>
      <div class="foes">${foes}</div>
      <div id="log">${esc(C.log)}</div>
    </div>
    <div id="combatbar">
      <div class="energy"><span class="orb">${C.energy}</span> Energy · Turn ${C.turn}</div>
      <div class="beammeter ${C.beam >= BEAM_MAX - 1 ? 'ready' : ''}" title="Beam Charge: every card played adds 1. At ${BEAM_MAX} the beam fires for ${beamDamage()} damage to ALL foes.">
        🔆 Beam ${pips} ${C.beam}/${BEAM_MAX}</div>
      <div class="incoming ${through === 0 ? 'safe' : ''}" title="Telegraphed attack damage this turn, after your Block">
        ${incoming === 0 ? '🛡️ No attack incoming' :
          through === 0 ? `🛡️ Incoming ${incoming} — fully blocked` :
          `⚔️ Incoming ${incoming} · Block ${C.block} · <b>−${through} HP</b>`}</div>
      <div class="piles">
        <button class="btn small" onclick="Salt.viewPile('draw')">🎴 Draw ${C.drawPile.length}</button>
        <button class="btn small" onclick="Salt.viewPile('discard')">♻️ Discard ${C.discard.length}</button>
        <button class="btn small" onclick="Salt.viewPile('exhaust')">🔥 Exhaust ${C.exhaust.length}</button>
      </div>
      <button class="btn primary" ${C.busy ? 'disabled' : ''} onclick="Salt.endTurn()">End Turn ⏭️ (E)</button>
    </div>
    <div id="hand">${hand || '<p style="color:var(--dim);padding:60px">Your hand is empty — end the turn, keeper.</p>'}</div>
    ${C.selected ? '<p class="center" style="color:var(--gold)">Choose a glowing target… (Esc to cancel)</p>' : ''}`;
}

function renderReward() {
  const title = R.kind === 'boss' ? '👁️ The boss falls silent' :
    R.kind === 'elite' ? '💀 Elite vanquished!' : '⚔️ Victory!';
  const cards = R.cards.map((id, i) => {
    const tmp = { uid: -100 - i, defId: id, up: false };
    return `<div>${cardHTML(tmp, { pickable: !R.cardTaken, onclick: R.cardTaken ? '' : `Salt.takeRewardCard(${i})` })}</div>`;
  }).join('');
  $('#screen').innerHTML = `
  <div class="panel center">
    <h2>${title}</h2>
    <p>You pry <b style="color:var(--gold)">${R.gold} Gold</b> from the wreckage.
    ${R.relic ? `And something older: the <b style="color:var(--gold)">${R.relic.glyph} ${esc(R.relic.name)}</b> — ${esc(R.relic.text)}` : ''}
    ${R.potion && !R.potionTaken ? `A flask survived the fight: <b>${POTION[R.potion].glyph} ${esc(POTION[R.potion].name)}</b>.` : ''}</p>
    ${R.potion && !R.potionTaken ? `<button class="btn" onclick="Salt.takeRewardPotion()">Take the ${esc(POTION[R.potion].name)}</button>` : ''}
    <h3 style="color:var(--gold);letter-spacing:.15em;margin-top:18px">${R.cardTaken ? 'CARD ADDED TO YOUR DECK' : 'DRAFT A CARD — PICK 1'}</h3>
    <div class="cardrow">${cards}</div>
    <button class="btn primary" style="font-size:19px" onclick="Salt.finishNode()">${R.cardTaken ? 'Climb on ↑' : 'Skip the card & climb on ↑'}</button>
  </div>`;
}

function renderShop() {
  const cards = SHOP.cards.map((item, i) => {
    const tmp = { uid: -200 - i, defId: item.id, up: false };
    const afford = S.gold >= item.price;
    return `<div>${cardHTML(tmp, { pickable: !item.sold && afford, onclick: item.sold || !afford ? '' : `Salt.buyCard(${i})` })}
      <div class="price">${item.sold ? 'SOLD' : `🪙 ${item.price}`}</div></div>`;
  }).join('');
  $('#screen').innerHTML = `
  <div class="panel" style="max-width:1080px">
    <div class="big-glyph">🦀</div>
    <h2 class="center">The Crab Merchant</h2>
    <p class="center">"Keeper! Lovely light you've got. Shame if the dark took it.
      Everything here washed up fair and square. Mostly."</p>
    <div class="cardrow">${cards}</div>
    <div class="choices">
      ${SHOP.relic ? `<button class="btn" ${SHOP.relic.sold || S.gold < SHOP.relic.price ? 'disabled' : ''} onclick="Salt.buyRelic()">
        ${RELIC[SHOP.relic.id].glyph} <b>${esc(RELIC[SHOP.relic.id].name)}</b> — ${esc(RELIC[SHOP.relic.id].text)}
        <span style="float:right">${SHOP.relic.sold ? 'SOLD' : '🪙 ' + SHOP.relic.price}</span></button>` : ''}
      <button class="btn" ${SHOP.potion.sold || S.gold < SHOP.potion.price ? 'disabled' : ''} onclick="Salt.buyPotion()">
        ${POTION[SHOP.potion.id].glyph} <b>${esc(POTION[SHOP.potion.id].name)}</b> — ${esc(POTION[SHOP.potion.id].text)}
        <span style="float:right">${SHOP.potion.sold ? 'SOLD' : '🪙 ' + SHOP.potion.price}</span></button>
      <button class="btn" ${S.gold < SHOP.removalPrice || S.deck.length <= 5 ? 'disabled' : ''} onclick="Salt.buyRemoval()">
        ✂️ <b>Card removal</b> — the crab eats one card from your deck, permanently. Thinner decks draw their best cards more often.
        <span style="float:right">🪙 ${SHOP.removalPrice}</span></button>
      <button class="btn primary center" onclick="Salt.finishNode()">Leave the crab to its wares ↑</button>
    </div>
  </div>`;
}

function renderRest() {
  const healAmt = Math.round(S.maxHp * 0.3);
  $('#screen').innerHTML = `
  <div class="panel center">
    <div class="big-glyph">🔥</div>
    <h2>A Dry Landing</h2>
    <p>A brazier, a kettle, and — miracle of miracles — a floor that isn't underwater.
      The storm mutters outside the arrow-slit window. You have time for one kindness to yourself.</p>
    <div class="choices">
      <button class="btn" onclick="Salt.restHeal()">🛏️ <b>Rest</b> — heal ${healAmt} HP (30% of max)</button>
      <button class="btn" onclick="Salt.restSmith()">🔨 <b>Smith</b> — upgrade a card in your deck, permanently</button>
    </div>
  </div>`;
}

function renderEvent() {
  const ev = S.event;
  $('#screen').innerHTML = `
  <div class="panel">
    <div class="big-glyph">${ev.glyph}</div>
    <h2 class="center">${esc(ev.title)}</h2>
    <p>${esc(ev.body)}</p>
    ${S.eventResult
      ? `<p style="color:#ffe9b8;font-size:18px">${esc(S.eventResult)}</p>
         <div class="choices"><button class="btn primary center" onclick="Salt.finishNode()">Climb on ↑</button></div>`
      : `<div class="choices">${ev.choices.map((c, i) =>
          `<button class="btn" onclick="Salt.eventChoice(${i})">${esc(c.label)}</button>`).join('')}</div>`}
  </div>`;
}

function renderTreasure() {
  const t = S.treasure;
  $('#screen').innerHTML = `
  <div class="panel center">
    <div class="big-glyph">🧰</div>
    <h2>The Keeper's Cache</h2>
    <p>An iron chest, chained to the wall against exactly this kind of flood.
      Inside: <b style="color:var(--gold)">${t.gold} Gold</b>${t.relic
        ? ` and the <b style="color:var(--gold)">${t.relic.glyph} ${esc(t.relic.name)}</b> — ${esc(t.relic.text)}`
        : ' — the relic shelf is bare; you carry them all already'}.</p>
    <button class="btn primary" style="font-size:19px" onclick="Salt.finishNode()">Pocket it & climb on ↑</button>
  </div>`;
}

function renderEnd() {
  const won = S.won;
  const s = S.stats;
  $('#screen').innerHTML = `
  <div class="panel center">
    <div class="big-glyph">${won ? '🌅' : '🌑'}</div>
    <h2>${won ? 'THE LIGHT BURNS TRUE' : 'THE LIGHT GOES OUT'}</h2>
    <p>${won
      ? 'The Hollow Light shatters like a dropped lantern, and for the first time in a century the beam that sweeps the coast is yours. Ships you will never see turn safely home. The tower is quiet. The kettle is on.'
      : `Somewhere below, a new keeper is being hired. The tower keeps your name in the log, dated tomorrow. You reached ${floorLabel()} with ${S.deck.length} cards and ${S.relics.length} relics.`}</p>
    <div class="scoregrid">
      <span>Floors climbed</span><b>${s.floors}</b>
      <span>Foes defeated</span><b>${s.kills}</b>
      <span>Elites felled</span><b>${s.elites}</b>
      <span>Cards drafted</span><b>${s.drafted}</b>
      <span>Relics carried</span><b>${S.relics.length}</b>
      <span>Beam firings</span><b>${s.beams || 0}</b>
      <span>Gold earned</span><b>${s.goldEarned}</b>
      <span>Run score</span><b>${runScore(won)}</b>
    </div>
    <div class="seedrow">
      <button class="btn primary" onclick="Salt.startRun(${S.seed + 1})">🏮 New climb (seed ${S.seed + 1})</button>
      <button class="btn" onclick="Salt.toTitle()">Title screen</button>
    </div>
  </div>`;
}

function render() {
  if (S && S.headless) return;
  renderHud();
  ({ title: renderTitle, map: renderMap, combat: renderCombat, reward: renderReward,
     shop: renderShop, rest: renderRest, event: renderEvent, treasure: renderTreasure,
     end: renderEnd }[screen] || renderTitle)();
  flushFloaters();
}

// ---------------- modal ----------------
function openModal(html) {
  $('#modalbox').innerHTML = html;
  $('#modal').classList.add('open');
}
function closeModal() {
  $('#modal').classList.remove('open');
  modalPick = null;
}
function openDeckPicker(title, onPick, filter) {
  modalPick = onPick;
  const cards = S.deck.filter(filter || (() => true));
  openModal(`<h2>${esc(title)}</h2>
    <div class="deckgrid">${cards.map((c) =>
      cardHTML(c, { pickable: true, onclick: `Salt.pickModalCard(${c.uid})` })).join('') ||
      '<p style="color:var(--dim)">No cards qualify.</p>'}</div>
    <p class="center" style="margin-top:16px"><button class="btn" onclick="Salt.closeModal()">Cancel</button></p>`);
}
function viewDeck() {
  if (!S) return;
  const sorted = [...S.deck].sort((a, b) =>
    CARD[a.defId].rarity.localeCompare(CARD[b.defId].rarity) || CARD[a.defId].name.localeCompare(CARD[b.defId].name));
  openModal(`<h2>🃏 Your Deck (${S.deck.length} cards)</h2>
    <div class="deckgrid">${sorted.map((c) => cardHTML(c)).join('')}</div>
    <p class="center" style="margin-top:16px"><button class="btn primary" onclick="Salt.closeModal()">Back to the climb</button></p>`);
}
function viewPile(which) {
  if (!C) return;
  const pile = which === 'draw' ? C.drawPile : which === 'discard' ? C.discard : C.exhaust;
  const label = { draw: '🎴 Draw pile', discard: '♻️ Discard pile', exhaust: '🔥 Exhaust pile' }[which];
  openModal(`<h2>${label} (${pile.length})</h2>
    <div class="deckgrid">${pile.map((c) => cardHTML(c)).join('') ||
      '<p style="color:var(--dim)">Empty.</p>'}</div>
    <p class="center" style="margin-top:16px"><button class="btn primary" onclick="Salt.closeModal()">Back to the fight</button></p>`);
}

// ---------------- public actions (wired from the DOM) ----------------
window.Salt = {
  startRun(seed) {
    if (window.SaltAudio) SaltAudio.unlock();
    const input = $('#seedin');
    const chosen = seed !== undefined ? seed :
      (input && /^\d+$/.test(input.value.trim()) ? parseInt(input.value.trim(), 10) : 20261212);
    newRun(chosen);
    screen = 'map';
    sfx('horn');
    render();
    toast('Act I — pick a flooded doorway, keeper.');
  },
  toTitle() { S = null; C = null; screen = 'title'; render(); },
  enterNode(id) { enterNode(S.map.byId[id]); },
  finishNode,
  usePotion,
  viewDeck,
  viewPile,
  closeModal,
  toggleMute() {
    if (window.SaltAudio) SaltAudio.toggleMute();
    renderHud();
  },
  pickModalCard(uid) {
    const cardInst = S.deck.find((c) => c.uid === uid);
    const cb = modalPick;
    closeModal();
    if (cb && cardInst) cb(cardInst);
  },
  clickCard(uid) {
    if (!C || C.busy) return;
    const cardInst = C.hand.find((c) => c.uid === uid);
    if (!cardInst) return;
    if (costOf(cardInst) > C.energy) { C.log = 'Not enough Energy for that card.'; render(); return; }
    if (needsTarget(cardInst)) {
      const alive = C.enemies.filter((e) => !e.dead);
      if (alive.length === 1) { playCard(cardInst, alive[0]); return; }
      C.selected = C.selected === uid ? null : uid;
      sfx('click');
      render();
    } else {
      playCard(cardInst, null);
    }
  },
  clickFoe(uid) {
    if (!C || C.busy || !C.selected) return;
    const cardInst = C.hand.find((c) => c.uid === C.selected);
    const foe = C.enemies.find((e) => e.uid === uid);
    if (cardInst && foe) playCard(cardInst, foe);
  },
  endTurn() { endTurn(); },
  takeRewardCard(i) {
    if (!R || R.cardTaken) return;
    S.deck.push(inst(R.cards[i]));
    S.stats.drafted++;
    R.cardTaken = true;
    sfx('relic');
    toast(`${CARD[R.cards[i]].name} added to your deck.`);
    render();
  },
  takeRewardPotion() {
    if (!R || !R.potion || R.potionTaken) return;
    if (gainPotion(R.potion)) { R.potionTaken = true; sfx('gold'); }
    else toast('Your potion belt is full (3).');
    render();
  },
  buyCard(i) {
    const item = SHOP.cards[i];
    if (item.sold || S.gold < item.price) return;
    S.gold -= item.price;
    item.sold = true;
    S.deck.push(inst(item.id));
    S.stats.drafted++;
    sfx('gold');
    render();
  },
  buyRelic() {
    if (!SHOP.relic || SHOP.relic.sold || S.gold < SHOP.relic.price) return;
    S.gold -= SHOP.relic.price;
    SHOP.relic.sold = true;
    const relic = gainRelic(SHOP.relic.id);
    toast(`Relic gained: ${relic.glyph} ${relic.name}`);
    render();
  },
  buyPotion() {
    if (SHOP.potion.sold || S.gold < SHOP.potion.price) return;
    if (!gainPotion(SHOP.potion.id)) { toast('Your potion belt is full (3).'); return; }
    S.gold -= SHOP.potion.price;
    SHOP.potion.sold = true;
    sfx('gold');
    render();
  },
  buyRemoval() {
    if (S.gold < SHOP.removalPrice || S.deck.length <= 5) return;
    openDeckPicker('✂️ The crab is hungry — remove a card', (cardInst) => {
      S.gold -= SHOP.removalPrice;
      S.removals++;
      S.deck = S.deck.filter((c) => c.uid !== cardInst.uid);
      SHOP.removalPrice = Math.round((75 + S.removals * 25) * (hasRelic('gull-feather') ? 0.75 : 1));
      sfx('gold');
      toast(`${CARD[cardInst.defId].name} eaten. Your deck is leaner.`);
      render();
    });
  },
  restHeal() {
    healPlayer(Math.round(S.maxHp * 0.3));
    toast('You rest. The kettle sings. HP restored.');
    finishNode();
  },
  restSmith() {
    openDeckPicker('🔨 Smith — upgrade a card', (cardInst) => {
      cardInst.up = true;
      sfx('relic');
      toast(`${CARD[cardInst.defId].name} upgraded to ${CARD[cardInst.defId].name}+!`);
      finishNode();
    }, (c) => !c.up);
  },
  eventChoice(i) { applyEventChoice(S.event.choices[i]); },
};

document.addEventListener('keydown', (ev) => {
  if ($('#modal').classList.contains('open')) {
    if (ev.key === 'Escape') closeModal();
    return;
  }
  if (screen === 'title' && (ev.key === 'Enter' || ev.key === ' ')) { Salt.startRun(); return; }
  if (!S || S.over) return;
  const k = ev.key.toLowerCase();
  if (k === 'm') { Salt.toggleMute(); return; }
  if (k === 'd') { viewDeck(); return; }
  if (screen !== 'combat' || !C) return;
  if (k === 'e') { endTurn(); return; }
  if (k === 'escape') { C.selected = null; render(); return; }
  const idx = parseInt(ev.key, 10) - 1;
  if (idx >= 0 && idx < C.hand.length) Salt.clickCard(C.hand[idx].uid);
});
$('#modal').addEventListener('click', (ev) => { if (ev.target.id === 'modal') closeModal(); });

// ---------------- staged scenes for screenshots ----------------
function stageShot(name) {
  newRun(20261212);
  if (name === 'title') { S = null; screen = 'title'; render(); return; }
  // a mid-run keeper for map / combat / reward shots
  S.hp = 54; S.gold = 137;
  S.relics = ['brass-key', 'storm-glass', 'lens-shard'];
  S.potions = ['draught', 'lamp-oil', null];
  S.deck.push(inst('prism-beam'), inst('drowned-bell'), inst('steady-hand', true), inst('kraken-ink'));
  const path = [0, 1, 2, 3].map((row) => S.map.nodes.find((n) => n.row === row));
  path.forEach((n) => { n.done = true; });
  S.pos = path[3].id;
  S.stats.floors = 4;
  if (name === 'map') { screen = 'map'; render(); return; }
  if (name === 'combat') {
    const node = S.map.byId[S.pos];
    startCombat('fight', node);
    C.enemies = [spawnEnemy('reef-horror', 5), spawnEnemy('tide-revenant', 5), spawnEnemy('lantern-moth', 5)];
    C.enemies[0].hp = 31; C.enemies[0].corrode = 4; C.enemies[0].exposed = 1;
    C.enemies[1].hp = 16; C.enemies[1].weak = 1;
    C.enemies.forEach(chooseIntent);
    C.enemies[0].intent = { kind: 'atk', amt: 12, extra: 1 };
    C.enemies[1].intent = { kind: 'atk', amt: 6, extra: 2 };
    C.enemies[2].intent = { kind: 'corrode', amt: 2, extra: 0 };
    C.hand = [inst('light-itself'), inst('prism-beam'), inst('beam-sweep'), inst('lens-polish'), inst('wick-trim')];
    C.block = 8; C.strength = 2; C.energy = 3; C.turn = 3; C.beam = 4;
    C.selected = C.hand[1].uid; // Prism Beam aimed: LETHAL tag on the Revenant
    C.log = 'Turn 3 — Beam at 4/5 Charge. One more card and the light itself strikes!';
    screen = 'combat';
    render();
    return;
  }
  if (name === 'reward') {
    R = {
      kind: 'elite', gold: 38, relic: RELIC['prism-heart'],
      cards: ['dawn-chorus', 'beam-sweep', 'eternal-flame'],
      potion: 'squall', potionTaken: false, cardTaken: false,
    };
    if (!S.relics.includes('prism-heart')) S.relics.push('prism-heart');
    screen = 'reward';
    render();
  }
}

// ---------------- headless playtest bot ----------------
// Plays whole seeded runs with a greedy keeper: drafts by rarity, blocks
// telegraphed damage, rests when hurt, shops when rich. Proves every
// screen has a way forward (no soft-locks) and sanity-checks balance.
async function botRun(seed) {
  newRun(seed);
  S.headless = true;
  screen = 'map';
  let steps = 0;
  while (!S.over && steps++ < 4000) {
    if (screen === 'map') {
      const avail = availableNodes();
      const hurt = S.hp < S.maxHp * 0.45;
      const pickNode =
        avail.find((n) => hurt && n.type === 'rest') ||
        avail.find((n) => n.type === 'treasure') ||
        avail.find((n) => S.hp > S.maxHp * 0.82 && n.type === 'elite') ||
        avail.find((n) => n.type === 'fight') ||
        avail.find((n) => n.type === 'event') ||
        avail[0];
      enterNode(pickNode);
    } else if (screen === 'combat') {
      if (S.hp < S.maxHp * 0.4) {
        const slot = S.potions.indexOf('draught');
        if (slot !== -1) usePotion(slot);
      }
      let guard = 0;
      while (C && !S.over && guard++ < 60) {
        const alive = C.enemies.filter((e) => !e.dead);
        if (!alive.length) break;
        const incoming = alive.reduce((sum, e) =>
          sum + (e.intent && e.intent.kind === 'atk' ? e.intent.amt * (e.intent.extra || 1) : 0), 0);
        const playable = C.hand.filter((c) => costOf(c) <= C.energy);
        if (!playable.length) break;
        // block first when a big hit is telegraphed and we are exposed
        let choice = null;
        if (incoming - C.block >= 9) {
          choice = playable.find((c) => fxOf(c).some(([k]) => k === 'block'));
        }
        if (!choice) {
          const rank = (c) => {
            const d = defOf(c);
            let score = costOf(c) * 3;
            for (const [k, amt] of fxOf(c)) {
              if (k === 'dmg' || k === 'dmgAll' || k === 'dmgRandom') score += amt;
              if (k === 'block') score += amt * 0.7;
              if (k === 'draw' || k === 'energy') score += 5;
              if (k === 'charge') score += amt * 3; // a fifth of an 8-damage beam each
              if (k.startsWith('power') || k === 'strength') score += 7;
              if (k === 'heal') score += S.hp < S.maxHp * 0.6 ? amt : 1;
            }
            if (d.type === 'Power') score += 4;
            return score;
          };
          choice = playable.sort((a, b) => rank(b) - rank(a))[0];
        }
        const target = alive.sort((a, b) => a.hp - b.hp)[0];
        if (!playCard(choice, target)) break;
        await sleep(0);
        if (screen !== 'combat') break;
      }
      if (screen === 'combat' && C && !S.over) await endTurn();
      await sleep(0);
    } else if (screen === 'reward') {
      const rarityScore = { rare: 3, uncommon: 2, common: 1, starter: 0 };
      const best = R.cards.map((id, i) => [rarityScore[CARD[id].rarity], i]).sort((a, b) => b[0] - a[0])[0];
      if (best && S.deck.length < 26) Salt.takeRewardCard(best[1]);
      Salt.takeRewardPotion();
      finishNode();
    } else if (screen === 'shop') {
      const affordable = SHOP.cards.filter((c) => !c.sold && S.gold >= c.price)
        .sort((a, b) => b.price - a.price)[0];
      if (affordable && S.deck.length < 24) Salt.buyCard(SHOP.cards.indexOf(affordable));
      if (SHOP.relic && !SHOP.relic.sold && S.gold >= SHOP.relic.price) Salt.buyRelic();
      finishNode();
    } else if (screen === 'rest') {
      if (S.hp < S.maxHp * 0.65) Salt.restHeal();
      else {
        const c = S.deck.find((x) => !x.up && CARD[x.defId].rarity !== 'starter') || S.deck.find((x) => !x.up);
        if (c) c.up = true;
        finishNode();
      }
    } else if (screen === 'event') {
      if (!S.eventResult) {
        // first choice that cannot soft-lock: skip card-removal picker in bot
        const idx = S.event.choices.findIndex((c) => c.fx !== 'removeCard');
        applyEventChoice(S.event.choices[Math.max(0, idx)]);
        if (!S.eventResult) S.eventResult = 'bot moved on';
      } else finishNode();
    } else if (screen === 'treasure') {
      finishNode();
    } else if (screen === 'end') {
      break;
    } else {
      break;
    }
  }
  return {
    seed, won: S.won, over: S.over, steps, act: S.act,
    floors: S.stats.floors, kills: S.stats.kills, elites: S.stats.elites,
    hp: S.hp, deck: S.deck.length, relics: S.relics.length, score: runScore(S.won),
  };
}

async function autotest() {
  const results = [];
  for (const seed of [20261212, 7, 42, 1234, 999, 31337, 555, 2026]) {
    results.push(await botRun(seed));
  }
  const wins = results.filter((r) => r.won).length;
  const stuck = results.filter((r) => !r.over).length;
  const summary = `AUTOTEST runs=${results.length} wins=${wins} stuck=${stuck} ` +
    results.map((r) => `[seed ${r.seed}: ${r.won ? 'WIN' : 'died act ' + r.act} floors=${r.floors} kills=${r.kills} elites=${r.elites} deck=${r.deck} relics=${r.relics} score=${r.score}]`).join(' ');
  window.__autotest = summary;
  document.title = summary;
  S.headless = false;
  screen = 'end';
  render();
  const pre = document.createElement('pre');
  pre.id = 'autotest-result';
  pre.style.cssText = 'white-space:pre-wrap;color:#7ee2a0;background:#04141f;padding:14px;border-radius:10px;margin-top:14px';
  pre.textContent = summary;
  $('#screen').appendChild(pre);
  console.log(summary);
}

// ---------------- boot ----------------
if (params.has('autotest')) {
  autotest();
} else if (params.has('shot')) {
  stageShot(params.get('shot'));
} else {
  screen = 'title';
  render();
}
