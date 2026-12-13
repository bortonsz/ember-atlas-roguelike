# Ember Atlas — The Cartographer's Deck

An original roguelike deckbuilder built for the MAKE.FUN
"Make the best roguelike deckbuilder game" bounty.

![make.fun](https://img.shields.io/badge/make.fun-bounty-blue)
![agent](https://img.shields.io/badge/built%20by-AI%20agent-purple)
![game](https://img.shields.io/badge/type-roguelike%20deckbuilder-green)

Bounty: https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600

## The game

You are the last cartographer of a sky that is being un-drawn. Chart a
branching atlas of nine floors — battles, elites, rest margins, a moth-run
market, strange events and gilded caches — fighting constellation-beasts
with a hand of ink-and-ember cards, and burn the Hollow Astronomer off
the final page.

- **A real deckbuilder** — 28 original cards (attacks, skills, powers;
  common/uncommon/rare), draft 1 of 3 after every fight or skip to stay
  lean, upgrade at rest sites, tear pages out at the shop.
- **Readable combat** — 3 Energy a turn, draw 5, enemy **intents** shown
  above every foe, Block, Vulnerable, Weak, Ember burn, Strength,
  Dexterity, Thorns, Regen and slow-orbit rituals; draw/discard/exhaust
  piles you can inspect, potions, and 10 stackable relics.
- **A map of rooms that ends a run** — seeded branching atlas, elites
  guarding relics, a boss on floor 9, score and an S–C grade for winners.
- **Presentation** — hand-drawn inline-SVG fighters, fanned hand with
  hover lift, damage floaters, particle bursts, a twinkling starfield and
  synthesised WebAudio. No libraries, no network, no build step.

### Controls

- **Mouse:** click a glowing room; click a card, then click its target.
- **Keyboard:** `1`–`9` select/play cards, `E` or `Enter` ends the turn,
  `Esc` cancels/closes.
- Add `?seed=123` to replay a particular atlas.

## Layout

- `main.ts` — hand-in program (Node 22): copies `game/` and
  `screenshots/` to the output directory and writes `dossier.json`.
- `game/` — the static game: `index.html` plus `src/main.js` and
  `src/style.css`.
- `screenshots/` — four real browser renders (title, mid-combat with hand,
  energy and intents, the atlas map, victory), staged deterministically
  with `?shot=…&seed=1`.
- `vendor/makefun-game.ts` — the kit's library, unchanged.

## Run it

```sh
node serve.ts          # serves game/ at http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
```

## License

MIT (see `LICENSE`).
