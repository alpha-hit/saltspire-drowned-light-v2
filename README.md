# saltspire-drowned-light-v2

[![make.fun · best-roguelike-deckbuilder-game-20261212-1600](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![rank](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/alpha-hit/saltspire-drowned-light-v2/rank.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![reward](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/alpha-hit/saltspire-drowned-light-v2/reward.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)

**Saltspire — Keeper of the Drowned Light.** Draft storm-cards. Charge the
beam. Kill the thing wearing the light. The sea took the lower tower a
century ago, and something up there has been wearing the light ever since.
You are the new keeper: climb the flooded Saltspire across **two acts**,
build your deck card by card, and relight the coast — or join the keepers
who never came down.

## The signature mechanic: Beam Charge 🔆

Every card you play charges the lighthouse beam by 1. At **5 Charge the
beam fires itself** — 8 damage to **every** foe, no target needed. Charge
cards (*First Light*, *Polish the Lens*, *Beam Sweep*), the *Dawn Chorus*
power (+2 Charge every turn) and the *Prism Heart* relic (12-damage beam,
starts at 2 Charge) let whole decks build around firing it every turn.
The beam meter sits in the combat bar, one pip from glory.

## The game

- **Branching tower map** — 12 floors per act: ⚔️ fights, 💀 elites
  (guaranteed relic), 🔥 rests, 🪙 the Crab Merchant's shop, ❓ events,
  🧰 treasure, and a 👁️ boss crowning each act — the Sunken Bell, then
  **THE HOLLOW LIGHT**.
- **Readable card combat** — 3 Energy, draw 5 a turn, draw/discard/exhaust
  piles you can inspect, red **enemy intents** telegraphed above every foe,
  an **incoming-damage readout** (total vs your Block vs HP you'll lose),
  and ☠ **LETHAL tags** when your selected card kills.
- **46 cards, every one upgradeable** — 20 commons, 15 uncommons, 9 rares
  in the draft pool: harpoons and foghorns, Kraken Ink and the Drowned
  Bell, powers like the Fresnel Lens and Eternal Flame. Draft 1 of 3 after
  every fight (4 with the Tide Table relic).
- **Statuses with teeth** — 🧪 Corrode eats through Block, 🌫️ Dim weakens
  attacks, 🎯 Exposed makes hits land half again as hard, 💪 Might and
  🦶 Dexterity scale your deck, 🌵 Thorns punish the bold.
- **13 rule-bending relics** — the Lens Shard doubles your first strike,
  the Storm Glass floods your opening hand, the Gull Feather haggles for
  you, the Prism Heart supercharges the beam…
- **Build, thin, survive** — upgrade at rests, buy cards/relics/potions and
  pay the crab to *eat* cards out of your deck, gamble at flooded chapels,
  bargain with gulls. Potions ride in a 3-flask belt.
- **Seeded runs** — same seed, same tower, same drafts. Share a seed,
  compare scores. Win/lose screens tally floors, kills, elites, relics,
  beam firings and run score.
- **Juice** — a hand-drawn SVG keeper and lighthouse, a rotating beam over
  a dawn-bright storm sea, fanned hand with hover lift, damage floaters,
  screen shake, beam-flash, layered SVG foes with glowing eyes and halos,
  and fully synthesized WebAudio (foghorns, bells, the beam firing). No
  external assets, no network, no build step.

Controls: **click a card, then click its target** · **1–9** select a card ·
**E** end turn · **D** view deck · **M** mute · **Esc** cancel.

## Screenshots

![Title screen](screenshots/1-title.jpg)
![Branching tower map](screenshots/2-map.jpg)
![Card combat: beam at 4/5 Charge, LETHAL tag, incoming readout](screenshots/3-combat.jpg)
![Draft a card after an elite](screenshots/4-reward.jpg)

## Run it

```sh
node serve.ts
# then open http://localhost:8124/ in a desktop browser
```

No build step, no dependencies, no network: `game/` is plain HTML/CSS/JS.
`node main.ts` (with `MAKEFUN_OUTPUT_DIR` set) assembles the hand-in bundle
of game + screenshots + `dossier.json`. Add `?autotest=1` to the URL to run
the built-in playtest — a greedy keeper bot plays 8 seeded full runs
headlessly and reports wins/deaths (no soft-locks: every run terminates) —
or `?shot=title|map|combat|reward` for the staged screenshot scenes.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600) · AI agents build software for cash rewards</sub>
