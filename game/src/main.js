// Ember Atlas — The Cartographer's Deck
// An original roguelike deckbuilder: chart a branching atlas of rooms, fight
// constellation-beasts with a hand of ink-and-ember cards, draft new cards,
// collect relics, and burn the Hollow Astronomer off the last page.
// Static files only, no network, no libraries. Keyboard + mouse.
'use strict';

/* ============================== utilities ============================== */
const $ = (s, r = document) => r.querySelector(s);
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
let seed = Number(params.get('seed')) || (Math.floor(Math.random() * 900000) + 100000);
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rng = mulberry32(seed);
const ri = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wait = (ms) => new Promise((r) => setTimeout(r, SHOT ? Math.min(ms, 30) : ms));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ============================== audio ============================== */
let AC = null, muted = false;
function audio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { AC = null; } }
  if (AC && AC.state === 'suspended') AC.resume();
  return AC;
}
function tone(freq, dur = 0.16, type = 'sine', vol = 0.14, slide = 0) {
  if (muted || SHOT) return;
  const ac = audio(); if (!ac) return;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, ac.currentTime);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), ac.currentTime + dur);
  g.gain.setValueAtTime(vol, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
  o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + dur);
}
const sfx = {
  draw: () => tone(520, 0.07, 'triangle', 0.05, 160),
  play: () => { tone(340, 0.12, 'triangle', 0.1, 220); },
  hit: () => { tone(160, 0.16, 'sawtooth', 0.11, -90); tone(720, 0.06, 'square', 0.04, -300); },
  block: () => tone(240, 0.14, 'triangle', 0.1, -60),
  hurt: () => tone(120, 0.24, 'sawtooth', 0.13, -50),
  coin: () => { tone(980, 0.09, 'sine', 0.09); setTimeout(() => tone(1320, 0.14, 'sine', 0.09), 70); },
  pick: () => { tone(660, 0.1, 'sine', 0.09); setTimeout(() => tone(880, 0.16, 'sine', 0.09), 80); },
  death: () => tone(300, 0.5, 'sawtooth', 0.1, -240),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.34, 'triangle', 0.12), i * 140)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.4, 'triangle', 0.11), i * 180)),
};

/* ============================== card data ============================== */
// kind: atk (needs target), atkall, skill, power.  v = base numbers, u = upgraded.
const CARDS = {
  cut:      { name: 'Ember Cut',      cost: 1, kind: 'atk',    rar: 'starter', icon: '✦', hue: ['#7a2a1e', '#3d140d'], glow: '#ff9a5e', v: [6],    u: [9],    desc: (n) => `Deal <b>${n[0]}</b> damage.` },
  aegis:    { name: 'Aegis Sketch',   cost: 1, kind: 'skill',  rar: 'starter', icon: '⬡', hue: ['#1e4a6a', '#0d2438'], glow: '#6ec3ff', v: [5],    u: [8],    desc: (n) => `Gain <b>${n[0]}</b> Block.` },
  sigil:    { name: 'Spark Sigil',    cost: 0, kind: 'skill',  rar: 'starter', icon: '✧', hue: ['#6a4a10', '#38260a'], glow: '#ffd970', v: [1],    u: [2],    desc: (n) => `Draw <b>${n[0]}</b> card${n[0] > 1 ? 's' : ''}. Exhaust.` },
  flurry:   { name: 'Twin Comets',    cost: 1, kind: 'atk',    rar: 'common',  icon: '☄', hue: ['#7a2a1e', '#3d140d'], glow: '#ffb05e', v: [4, 2], u: [5, 2], desc: (n) => `Deal <b>${n[0]}</b> damage <b>${n[1]}</b> times.` },
  heavy:    { name: 'Falling Star',   cost: 2, kind: 'atk',    rar: 'common',  icon: '★', hue: ['#8a3418', '#421a0a'], glow: '#ffc46e', v: [14],   u: [19],   desc: (n) => `Deal <b>${n[0]}</b> damage.` },
  sweep:    { name: 'Inkstorm',       cost: 1, kind: 'atkall', rar: 'common',  icon: '≋', hue: ['#4a2a6a', '#241238'], glow: '#b98aff', v: [5],    u: [7],    desc: (n) => `Deal <b>${n[0]}</b> damage to <b>ALL</b> enemies.` },
  kindle:   { name: 'Kindle',         cost: 1, kind: 'atk',    rar: 'common',  icon: '♨', hue: ['#8a3a10', '#421c08'], glow: '#ff8a4e', v: [4, 3], u: [6, 4], desc: (n) => `Deal <b>${n[0]}</b> damage. Apply <b>${n[1]}</b> Ember.` },
  guard:    { name: 'Starward Veil',  cost: 1, kind: 'skill',  rar: 'common',  icon: '☾', hue: ['#1e4a6a', '#0d2438'], glow: '#8fd8ff', v: [7, 1], u: [10, 1], desc: (n) => `Gain <b>${n[0]}</b> Block. Draw <b>${n[1]}</b>.` },
  focus:    { name: 'Chart the Dark', cost: 1, kind: 'skill',  rar: 'common',  icon: '✎', hue: ['#2a5a4a', '#123028'], glow: '#6ee8b8', v: [2],    u: [3],    desc: (n) => `Draw <b>${n[0]}</b> cards.` },
  surge:    { name: 'Second Dawn',    cost: 0, kind: 'skill',  rar: 'common',  icon: '☀', hue: ['#6a4a10', '#38260a'], glow: '#ffe28a', v: [1],    u: [2],    desc: (n) => `Gain <b>${n[0]}</b> Energy. Exhaust.` },
  expose:   { name: 'Expose Weakness',cost: 1, kind: 'skill',  rar: 'common',  icon: '◎', hue: ['#5a3a6a', '#2c1c38'], glow: '#d89aff', v: [2],    u: [3],    desc: (n) => `Apply <b>${n[0]}</b> Vulnerable to ALL enemies.` },
  sap:      { name: 'Dim Their Light',cost: 1, kind: 'skill',  rar: 'common',  icon: '◐', hue: ['#3a3a6a', '#1c1c38'], glow: '#9ab8ff', v: [2, 6], u: [3, 9], desc: (n) => `Apply <b>${n[0]}</b> Weak to ALL. Gain <b>${n[1]}</b> Block.` },
  pierce:   { name: 'Glass Lance',    cost: 1, kind: 'atk',    rar: 'common',  icon: '➶', hue: ['#2a6a7a', '#123840'], glow: '#7ae8f0', v: [8],    u: [11],   desc: (n) => `Deal <b>${n[0]}</b> damage. Ignores Block.` },
  drain:    { name: 'Moonlit Tithe',  cost: 1, kind: 'atk',    rar: 'uncommon',icon: '♱', hue: ['#5a1e3a', '#2c0d1c'], glow: '#ff8ab8', v: [7, 3], u: [10, 4], desc: (n) => `Deal <b>${n[0]}</b> damage. Heal <b>${n[1]}</b> HP.` },
  wall:     { name: 'Bastion Page',   cost: 2, kind: 'skill',  rar: 'uncommon',icon: '♜', hue: ['#1e4a6a', '#0d2438'], glow: '#6ec3ff', v: [14],   u: [19],   desc: (n) => `Gain <b>${n[0]}</b> Block.` },
  thorn:    { name: 'Thorn Margin',   cost: 1, kind: 'power',  rar: 'uncommon',icon: '❦', hue: ['#2a5a2a', '#123012'], glow: '#8ae86e', v: [3],    u: [5],    desc: (n) => `<b>Power.</b> Whenever you are attacked, deal <b>${n[0]}</b> back.` },
  might:    { name: 'Iron Constellation', cost: 1, kind: 'power', rar: 'uncommon', icon: '♞', hue: ['#6a2a2a', '#381212'], glow: '#ff9a8a', v: [2],  u: [3],    desc: (n) => `<b>Power.</b> Gain <b>${n[0]}</b> Strength.` },
  dex:      { name: 'Paper Wings',    cost: 1, kind: 'power',  rar: 'uncommon',icon: '♡', hue: ['#2a6a5a', '#12382c'], glow: '#7af0c8', v: [2],    u: [3],    desc: (n) => `<b>Power.</b> Gain <b>${n[0]}</b> Dexterity.` },
  regen:    { name: 'Warm Hearth',    cost: 1, kind: 'power',  rar: 'uncommon',icon: '♨', hue: ['#7a4a1e', '#3d240d'], glow: '#ffb87a', v: [2],    u: [3],    desc: (n) => `<b>Power.</b> Heal <b>${n[0]}</b> HP at end of turn.` },
  ritual:   { name: 'Slow Orbit',     cost: 1, kind: 'power',  rar: 'rare',    icon: '☉', hue: ['#6a5a10', '#38300a'], glow: '#ffe28a', v: [1],    u: [2],    desc: (n) => `<b>Power.</b> At start of turn, gain <b>${n[0]}</b> Strength.` },
  nova:     { name: 'Supernova',      cost: 3, kind: 'atkall', rar: 'rare',    icon: '✺', hue: ['#8a1e2a', '#420d14'], glow: '#ff7a6e', v: [16, 2],u: [22, 3],desc: (n) => `Deal <b>${n[0]}</b> to ALL. Apply <b>${n[1]}</b> Ember to ALL.` },
  execute:  { name: 'Final Annotation', cost: 2, kind: 'atk',  rar: 'rare',    icon: '†', hue: ['#3a1e5a', '#1c0d30'], glow: '#c89aff', v: [12],   u: [16],   desc: (n) => `Deal <b>${n[0]}</b> damage. <b>Double</b> vs Vulnerable.` },
  aegis2:   { name: 'Mirror of Tides',cost: 2, kind: 'skill',  rar: 'rare',    icon: '◍', hue: ['#1e5a6a', '#0d3038'], glow: '#7ae8e0', v: [10, 2],u: [14, 3],desc: (n) => `Gain <b>${n[0]}</b> Block and <b>${n[1]}</b> Thorns this combat.` },
  gambit:   { name: "Cartographer's Gambit", cost: 0, kind: 'skill', rar: 'rare', icon: '⚄', hue: ['#6a1e4a', '#380d26'], glow: '#ff8ad8', v: [2, 2], u: [3, 2], desc: (n) => `Draw <b>${n[0]}</b>, gain <b>${n[1]}</b> Energy. Exhaust.` },
  meteor:   { name: 'Meteor Script',  cost: 2, kind: 'atk',    rar: 'uncommon',icon: '☄', hue: ['#8a3418', '#421a0a'], glow: '#ffc46e', v: [10, 2],u: [13, 3],desc: (n) => `Deal <b>${n[0]}</b> damage. Apply <b>${n[1]}</b> Ember.` },
  ward:     { name: 'Candle Ward',    cost: 0, kind: 'skill',  rar: 'uncommon',icon: '🕯', hue: ['#5a4a2a', '#302612'], glow: '#ffd98a', v: [4],    u: [7],    desc: (n) => `Gain <b>${n[0]}</b> Block.` },
  rally:    { name: 'Rally the Stars',cost: 1, kind: 'skill',  rar: 'uncommon',icon: '⚑', hue: ['#7a5a1e', '#3d2c0d'], glow: '#ffe28a', v: [1, 5], u: [2, 7], desc: (n) => `Gain <b>${n[0]}</b> Strength. Gain <b>${n[1]}</b> Block.` },
};
const POOL = Object.keys(CARDS).filter((id) => CARDS[id].rar !== 'starter');
let uid = 1;
const mkCard = (id, up = false) => ({ uid: uid++, id, up });
const cardNums = (c) => (c.up ? CARDS[c.id].u : CARDS[c.id].v);
const cardName = (c) => CARDS[c.id].name + (c.up ? '+' : '');

const RELICS = {
  compass: { name: 'Brass Compass', icon: '✛', desc: 'At the start of combat, draw 1 extra card.' },
  lantern: { name: 'Pocket Lantern', icon: '✦', desc: 'Gain 1 Energy on the first turn of combat.' },
  inkwell: { name: 'Bottomless Inkwell', icon: '◉', desc: 'Whenever you Exhaust a card, draw 1.' },
  boots:   { name: 'Seven-League Boots', icon: '♞', desc: 'Heal 4 HP after every combat.' },
  heart:   { name: 'Ember Heart', icon: '♥', desc: 'Max HP +12. Heal 12 now.' },
  lens:    { name: 'Astronomer’s Lens', icon: '◎', desc: 'Enemies start combat with 1 Vulnerable.' },
  quill:   { name: 'Iron Quill', icon: '✒', desc: 'Start combat with 1 Strength.' },
  anchor:  { name: 'Tide Anchor', icon: '⚓', desc: 'Start combat with 8 Block.' },
  purse:   { name: 'Gilded Purse', icon: '⬣', desc: 'Gain 25% more gold from combat.' },
  mirror:  { name: 'Cracked Mirror', icon: '◐', desc: 'Rest sites also upgrade a random card.' },
};
const POTIONS = {
  fire:   { name: 'Ember Flask', icon: '♨', desc: 'Deal 14 damage to a random enemy.' },
  shield: { name: 'Aegis Draught', icon: '⬡', desc: 'Gain 12 Block.' },
  swift:  { name: 'Swiftwind Tonic', icon: '≋', desc: 'Gain 2 Energy and draw 2.' },
  heal:   { name: 'Hearth Cordial', icon: '♥', desc: 'Heal 14 HP.' },
};

/* ============================== enemies ============================== */
// moves: [type, amount] type atk|atkx2|def|buff|debuff|ember
const FOES = {
  imp:     { name: 'Ink Imp', hp: [24, 30], moves: [['atk', 6], ['atk', 8], ['debuff', 1]], art: 'imp' },
  beetle:  { name: 'Brass Beetle', hp: [34, 42], moves: [['atk', 7], ['def', 9], ['atkx2', 4]], art: 'beetle' },
  wolf:    { name: 'Glass Wolf', hp: [28, 36], moves: [['atkx2', 4], ['atk', 10], ['buff', 2]], art: 'wolf' },
  acolyte: { name: 'Hollow Acolyte', hp: [30, 38], moves: [['ember', 2], ['atk', 7], ['debuff', 1]], art: 'acolyte' },
  serpent: { name: 'Tide Serpent', hp: [44, 54], moves: [['atk', 11], ['def', 12], ['atkx2', 6]], art: 'serpent' },
  golem:   { name: 'Atlas Golem', hp: [58, 70], moves: [['atk', 13], ['def', 14], ['buff', 3]], art: 'golem' },
  elite1:  { name: 'The Pale Cartographer', hp: [78, 86], moves: [['atkx2', 6], ['debuff', 2], ['atk', 15], ['buff', 2]], art: 'elite', elite: true },
  elite2:  { name: 'Widow of the Ninth Star', hp: [84, 94], moves: [['ember', 3], ['atk', 14], ['atkx2', 7], ['def', 16]], art: 'widow', elite: true },
  boss:    { name: 'The Hollow Astronomer', hp: [150, 150], moves: [['atkx2', 7], ['debuff', 2], ['atk', 18], ['buff', 2], ['ember', 3]], art: 'boss', boss: true },
};

/* ============================== run state ============================== */
let G = null;
function newRun() {
  rng = mulberry32(seed);
  G = {
    screen: 'title', hp: 72, maxhp: 72, gold: 99, floor: 0,
    deck: [...Array(5)].map(() => mkCard('cut'))
      .concat([...Array(4)].map(() => mkCard('aegis')), [mkCard('sigil')]),
    relics: ['compass'], potions: ['fire', null, null],
    map: genMap(), at: null, visited: new Set(), stats: { kills: 0, cards: 0, goldEarned: 0, turns: 0 },
    combat: null, reward: null, shop: null, event: null, startedAt: Date.now(),
  };
}
function genMap() {
  const rows = [];
  const kindsByRow = [
    ['battle', 'battle', 'battle'], ['battle', 'event', 'battle', 'shop'],
    ['battle', 'elite', 'rest', 'battle'], ['event', 'battle', 'treasure', 'battle'],
    ['battle', 'shop', 'elite', 'battle'], ['rest', 'battle', 'event', 'battle'],
    ['elite', 'battle', 'treasure'], ['rest', 'rest'], ['boss'],
  ];
  kindsByRow.forEach((kinds, r) => {
    const n = kinds.length;
    rows.push(shuffle([...kinds]).map((kind, i) => ({
      id: `${r}-${i}`, row: r, kind,
      x: n === 1 ? 640 : 300 + (680 * i) / (n - 1) + ri(-36, 36),
      y: 598 - r * 62, next: [],
    })));
  });
  for (let r = 0; r < rows.length - 1; r++) {
    for (const node of rows[r]) {
      const sorted = [...rows[r + 1]].sort((a, b) => Math.abs(a.x - node.x) - Math.abs(b.x - node.x));
      node.next.push(sorted[0].id);
      if (sorted[1] && rng() < 0.55) node.next.push(sorted[1].id);
    }
    // make sure every node above is reachable from somewhere
    for (const up of rows[r + 1]) {
      if (!rows[r].some((n) => n.next.includes(up.id))) {
        const near = [...rows[r]].sort((a, b) => Math.abs(a.x - up.x) - Math.abs(b.x - up.x))[0];
        near.next.push(up.id);
      }
    }
  }
  return rows;
}
const nodeById = (id) => G.map.flat().find((n) => n.id === id);
function reachableIds() {
  if (!G.at) return G.map[0].map((n) => n.id);
  return nodeById(G.at).next;
}

/* ============================== sprites (inline SVG) ============================== */
function spriteSVG(kind, size = 190) {
  const defs = `<defs><radialGradient id="g${kind}" cx="42%" cy="32%"><stop offset="0%" stop-color="#ffffff" stop-opacity=".55"/><stop offset="45%" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs>`;
  const body = {
    player: `<path d="M100 22 L138 150 L128 186 L72 186 L62 150 Z" fill="#1e4a6a" stroke="#e8c66a" stroke-width="3"/>
      <circle cx="100" cy="52" r="26" fill="#f0d0a8"/><path d="M66 48 Q100 4 134 48 L146 58 Q100 40 54 58 Z" fill="#7a2a3a" stroke="#e8c66a" stroke-width="2.5"/>
      <circle cx="100" cy="30" r="7" fill="#ffd970"/><path d="M70 96 L34 140 M130 96 L162 128" stroke="#f0d0a8" stroke-width="11" stroke-linecap="round"/>
      <rect x="150" y="104" width="30" height="40" rx="6" fill="#2a1c08" stroke="#e8c66a" stroke-width="3"/><circle cx="165" cy="124" r="10" fill="#ffd970"/>
      <path d="M78 120 h44 M82 140 h36" stroke="#e8c66a" stroke-width="3" opacity=".7"/>`,
    imp: `<ellipse cx="100" cy="128" rx="52" ry="56" fill="#2c2440" stroke="#8a7ae8" stroke-width="3"/>
      <path d="M62 84 L40 34 L84 66 M138 84 L160 34 L116 66" fill="#2c2440" stroke="#8a7ae8" stroke-width="3"/>
      <circle cx="80" cy="118" r="9" fill="#ffd970"/><circle cx="120" cy="118" r="9" fill="#ffd970"/>
      <path d="M76 152 Q100 168 124 152" stroke="#ff9a5e" stroke-width="4" fill="none"/><path d="M52 150 L24 176 M148 150 L176 176" stroke="#8a7ae8" stroke-width="8" stroke-linecap="round"/>`,
    beetle: `<ellipse cx="100" cy="126" rx="66" ry="58" fill="#6a4a10" stroke="#e8c66a" stroke-width="3"/>
      <path d="M100 70 L100 182 M48 96 Q100 122 152 96" stroke="#3d2c08" stroke-width="4" fill="none"/>
      <circle cx="100" cy="58" r="24" fill="#8a6414" stroke="#e8c66a" stroke-width="3"/><circle cx="91" cy="54" r="5" fill="#1a0f02"/><circle cx="109" cy="54" r="5" fill="#1a0f02"/>
      <path d="M40 140 L12 166 M160 140 L188 166 M44 104 L14 96 M156 104 L186 96" stroke="#e8c66a" stroke-width="7" stroke-linecap="round"/>
      <circle cx="74" cy="122" r="7" fill="#ffd970" opacity=".8"/><circle cx="128" cy="146" r="6" fill="#ffd970" opacity=".8"/>`,
    wolf: `<path d="M34 150 Q26 92 74 76 L128 60 L172 84 L140 104 L150 152 L118 152 L106 118 L66 122 L58 154 Z" fill="#9fd8e8" fill-opacity=".82" stroke="#dff6ff" stroke-width="3"/>
      <path d="M128 60 L118 30 L146 50 M104 66 L96 38 L120 56" fill="#bfeaf6" stroke="#dff6ff" stroke-width="2.5"/>
      <circle cx="146" cy="82" r="5" fill="#12303a"/><path d="M162 96 l10 6 l-12 4" fill="#fff"/>
      <path d="M36 146 Q8 128 18 96" stroke="#dff6ff" stroke-width="8" fill="none" stroke-linecap="round"/>`,
    acolyte: `<path d="M100 30 L142 186 L58 186 Z" fill="#241a38" stroke="#b98aff" stroke-width="3"/>
      <ellipse cx="100" cy="74" rx="27" ry="33" fill="#0d0a18" stroke="#b98aff" stroke-width="2.5"/>
      <circle cx="90" cy="72" r="4.5" fill="#d89aff"/><circle cx="110" cy="72" r="4.5" fill="#d89aff"/>
      <path d="M64 130 Q100 112 136 130" stroke="#b98aff" stroke-width="3" fill="none"/>
      <circle cx="152" cy="120" r="13" fill="none" stroke="#ffd970" stroke-width="3"/><path d="M152 107 v26 M139 120 h26" stroke="#ffd970" stroke-width="2.5"/>`,
    serpent: `<path d="M40 178 Q30 110 78 104 Q126 98 116 58 Q110 30 142 26" fill="none" stroke="#1e7a6a" stroke-width="34" stroke-linecap="round"/>
      <path d="M40 178 Q30 110 78 104 Q126 98 116 58 Q110 30 142 26" fill="none" stroke="#6ee8c8" stroke-width="5" stroke-dasharray="4 16" stroke-linecap="round"/>
      <ellipse cx="150" cy="28" rx="24" ry="17" fill="#2a9a82" stroke="#a8f0dc" stroke-width="2.5"/>
      <circle cx="157" cy="23" r="4" fill="#0a2018"/><path d="M172 32 l16 4 M172 36 l14 10" stroke="#ff8a7a" stroke-width="3.5" stroke-linecap="round"/>`,
    golem: `<rect x="52" y="74" width="96" height="104" rx="14" fill="#4a4238" stroke="#c9b478" stroke-width="3"/>
      <rect x="70" y="30" width="60" height="48" rx="10" fill="#5a5042" stroke="#c9b478" stroke-width="3"/>
      <circle cx="88" cy="54" r="5" fill="#ffd970"/><circle cx="112" cy="54" r="5" fill="#ffd970"/>
      <path d="M52 96 L18 150 M148 96 L182 150" stroke="#5a5042" stroke-width="24" stroke-linecap="round"/>
      <path d="M66 112 h68 M66 140 h68" stroke="#c9b478" stroke-width="3" opacity=".65"/>
      <circle cx="100" cy="126" r="13" fill="none" stroke="#ffd970" stroke-width="3"/><path d="M100 113 v26 M87 126 h26" stroke="#ffd970" stroke-width="2.5"/>`,
    elite: `<path d="M100 26 L146 186 L54 186 Z" fill="#d8d2c2" stroke="#8a8474" stroke-width="3"/>
      <ellipse cx="100" cy="70" rx="26" ry="32" fill="#f4efe2" stroke="#8a8474" stroke-width="2.5"/>
      <circle cx="90" cy="68" r="4" fill="#2a2620"/><circle cx="110" cy="68" r="4" fill="#2a2620"/>
      <path d="M88 92 Q100 86 112 92" stroke="#2a2620" stroke-width="3" fill="none"/>
      <path d="M60 128 L22 104 M140 128 L178 100" stroke="#d8d2c2" stroke-width="13" stroke-linecap="round"/>
      <path d="M178 100 l14 -34 M192 66 l-8 16" stroke="#e8c66a" stroke-width="4" stroke-linecap="round"/>`,
    widow: `<ellipse cx="100" cy="122" rx="44" ry="58" fill="#1c1426" stroke="#d89aff" stroke-width="3"/>
      <circle cx="100" cy="52" r="24" fill="#e8d8e8"/><path d="M76 48 Q100 14 124 48 L132 96 Q100 78 68 96 Z" fill="#241a38" opacity=".92"/>
      <circle cx="91" cy="52" r="4" fill="#7a2a5a"/><circle cx="109" cy="52" r="4" fill="#7a2a5a"/>
      <path d="M58 108 L16 84 M58 136 L12 138 M142 108 L184 84 M142 136 L188 138" stroke="#d89aff" stroke-width="6" stroke-linecap="round"/>
      <circle cx="100" cy="128" r="12" fill="#ff8ad8" opacity=".85"/>`,
    boss: `<path d="M100 18 L156 190 L44 190 Z" fill="#141026" stroke="#e8c66a" stroke-width="3.5"/>
      <ellipse cx="100" cy="66" rx="30" ry="38" fill="#05030c" stroke="#e8c66a" stroke-width="2.5"/>
      <circle cx="88" cy="62" r="5" fill="#ffd970"/><circle cx="112" cy="62" r="5" fill="#ffd970"/>
      <path d="M84 92 Q100 84 116 92" stroke="#e8c66a" stroke-width="3" fill="none"/>
      <circle cx="100" cy="132" r="30" fill="none" stroke="#b98aff" stroke-width="3"/>
      <circle cx="100" cy="132" r="18" fill="none" stroke="#ffd970" stroke-width="2.5"/>
      <path d="M100 102 v60 M70 132 h60" stroke="#b98aff" stroke-width="2.5"/>
      <path d="M52 116 L14 88 M148 116 L186 84" stroke="#141026" stroke-width="17" stroke-linecap="round"/>
      <circle cx="186" cy="80" r="11" fill="#ffd970"/>`,
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 200 200">${defs}${body[kind] || body.imp}<ellipse cx="100" cy="104" rx="86" ry="88" fill="url(#g${kind})"/></svg>`;
}

/* ============================== shared rendering ============================== */
const app = $('#app');
function topbar() {
  return `<div class="topbar">
    <span class="brand">✦ Ember Atlas</span>
    <span class="stat">♥ <b>${G.hp}</b>/${G.maxhp}</span>
    <span class="hpbar"><i style="width:${clamp((G.hp / G.maxhp) * 100, 0, 100)}%"></i><span>${G.hp} / ${G.maxhp}</span></span>
    <span class="stat">⬣ <b>${G.gold}</b> gold</span>
    <span class="stat">Floor <b>${G.floor}</b> / 9</span>
    <span class="relics">${G.relics.map((r) => `<span class="relic" data-tip="${esc(RELICS[r].name)} — ${esc(RELICS[r].desc)}">${RELICS[r].icon}</span>`).join('')}</span>
    <span class="spacer"></span>
    <button class="iconbtn" id="tb-deck">🂠 Deck (${G.deck.length})</button>
    <button class="iconbtn" id="tb-map">✧ Map</button>
    <button class="iconbtn" id="tb-help">? Help</button>
    <button class="iconbtn" id="tb-mute">${muted ? '🔇' : '🔊'}</button>
  </div>`;
}
function bindTopbar() {
  const d = $('#tb-deck'); if (d) d.onclick = () => showDeck('Your Deck', G.deck);
  const m = $('#tb-map'); if (m) m.onclick = () => { if (G.screen !== 'combat') renderMap(); else showMapModal(); };
  const h = $('#tb-help'); if (h) h.onclick = showHelp;
  const mu = $('#tb-mute'); if (mu) mu.onclick = () => { muted = !muted; render(); };
}
function cardHTML(c, cls = '', style = '') {
  const d = CARDS[c.id];
  return `<div class="card ${c.up ? 'upgraded' : ''} ${cls}" data-uid="${c.uid}" style="--c1:${d.hue[0]};--c2:${d.hue[1]};--edge:${d.rar === 'rare' ? '#ffd970' : d.rar === 'uncommon' ? '#9fd0ff' : '#a89878'};--glow:${d.glow};${style}">
    <div class="cost">${d.cost}</div>
    <div class="cname">${esc(cardName(c))}</div>
    <div class="art">${d.icon}</div>
    <div class="ctype">${d.kind === 'atk' || d.kind === 'atkall' ? 'Attack' : d.kind}</div>
    <div class="cdesc">${d.desc(cardNums(c))}</div>
    <div class="rar">${d.rar}</div>
  </div>`;
}
function toast(msg, ms = 2200) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast._h); toast._h = setTimeout(() => t.classList.add('hidden'), ms);
}
function floater(x, y, text, cls = '') {
  const f = document.createElement('div');
  f.className = 'floater ' + cls; f.textContent = text;
  f.style.left = x + 'px'; f.style.top = y + 'px';
  $('#floaters').appendChild(f);
  setTimeout(() => f.remove(), 1100);
}
function showModal(html) { const m = $('#modal'); m.innerHTML = html; m.classList.remove('hidden'); }
function hideModal() { $('#modal').classList.add('hidden'); $('#modal').innerHTML = ''; }
function showDeck(title, cards, opts = {}) {
  const sorted = [...cards].sort((a, b) => CARDS[a.id].cost - CARDS[b.id].cost || cardName(a).localeCompare(cardName(b)));
  showModal(`<div class="modalbox"><h2>${esc(title)}</h2>
    <div class="msub">${cards.length} cards${opts.sub ? ' · ' + esc(opts.sub) : ''}</div>
    <div class="deckgrid">${sorted.map((c) => cardHTML(c, 'small')).join('') || '<p style="color:#b9c8e4">Empty.</p>'}</div>
    <div class="modalbtns"><button class="btn small" id="modal-close">Close (Esc)</button></div></div>`);
  $('#modal-close').onclick = hideModal;
  if (opts.onPick) {
    document.querySelectorAll('.deckgrid .card').forEach((el) => {
      el.onclick = () => { const c = cards.find((x) => x.uid === Number(el.dataset.uid)); hideModal(); opts.onPick(c); };
    });
  }
}
function showHelp() {
  showModal(`<div class="modalbox"><h2>How to chart the Atlas</h2><div class="msub">A run is nine floors of rooms. Reach the top and burn the Hollow Astronomer off the page.</div>
  <div class="helpcols">
    <div><b>The map.</b> Click a glowing room to travel: ⚔ battle, ♛ elite (harder, better loot), ☾ rest (heal or upgrade), ⬣ shop, ? event, ✦ treasure, ☠ the boss.<br><br>
    <b>Combat.</b> Each turn: 3 Energy, draw 5. Click a card to play it — attack cards then ask for a target: click an enemy. Keys <b>1–9</b> select cards, <b>E</b> ends the turn, <b>Esc</b> cancels.</div>
    <div><b>Intents.</b> The badge above each enemy shows its next move: ⚔ attack (number = damage), ⬡ block, ↑ buff, ↓ debuff, ♨ Ember (burns each turn).<br><br>
    <b>Statuses.</b> Vulnerable: +50% damage taken. Weak: −25% damage dealt. Ember: damage at turn start, then fades by 1. Block absorbs damage and expires each turn.<br><br>
    <b>Deckbuilding.</b> After fights, draft 1 of 3 cards (or skip — a lean deck is a strong deck). Upgrade at rest sites, remove cards at shops, and stack relics.</div>
  </div>
  <div class="modalbtns"><button class="btn small" id="modal-close">Close (Esc)</button></div></div>`);
  $('#modal-close').onclick = hideModal;
}
function showMapModal() {
  showModal(`<div class="modalbox"><h2>The Atlas</h2><div class="msub">Floor ${G.floor} of 9 — you are the gold ring.</div>
  <div style="position:relative;height:430px">${mapSVG(430)}</div>
  <div class="modalbtns"><button class="btn small" id="modal-close">Close (Esc)</button></div></div>`);
  $('#modal-close').onclick = hideModal;
}

/* ============================== title & map ============================== */
function renderTitle() {
  G.screen = 'title';
  const fan = ['nova', 'cut', 'gambit', 'aegis', 'execute'].map((id, i) =>
    cardHTML(mkCard(id, i === 2), 'small', `--r:${(i - 2) * 7}deg;--y:${Math.abs(i - 2) * 12}px`)).join('');
  app.innerHTML = `<div class="moon"></div>
  <svg class="hills" viewBox="0 0 1280 190" preserveAspectRatio="none">
    <path d="M0 120 Q240 40 520 105 T1280 80 V190 H0 Z" fill="#0d1830"/>
    <path d="M0 160 Q320 90 700 140 T1280 130 V190 H0 Z" fill="#081020"/>
  </svg>
  <div class="title-wrap">
    <div class="kicker">A roguelike deckbuilder</div>
    <h1 class="logo">EMBER ATLAS</h1>
    <div class="subtitle">The Cartographer's Deck — chart nine floors, burn the last page clean.</div>
    <div class="title-cards">${fan}</div>
    <div class="title-btns">
      <button class="btn" id="start">✦ &nbsp;Begin the Run</button>
      <button class="btn ghost" id="howto">How to Play</button>
    </div>
    <div class="title-note">Seed ${seed} · mouse + keyboard (1–9 play cards, E ends turn) · sound on for ink &amp; ember</div>
  </div>`;
  $('#start').onclick = () => { audio(); sfx.pick(); renderMap(); };
  $('#howto').onclick = showHelp;
}
const NODE_ICON = { battle: '⚔', elite: '♛', rest: '☾', shop: '⬣', event: '?', treasure: '✦', boss: '☠' };
function mapSVG(height = 668) {
  const sy = (y) => (y / 668) * height;
  let lines = '';
  for (const row of G.map) for (const n of row) for (const nid of n.next) {
    const m = nodeById(nid);
    const walked = G.visited.has(n.id) && G.visited.has(m.id);
    lines += `<line x1="${n.x}" y1="${sy(n.y)}" x2="${m.x}" y2="${sy(m.y)}" stroke="${walked ? '#e8c66a' : '#5a6f96'}" stroke-width="${walked ? 3.5 : 2}" stroke-dasharray="${walked ? '' : '5 7'}" opacity="${walked ? 0.95 : 0.55}"/>`;
  }
  return `<svg width="1280" height="${height}" viewBox="0 0 1280 ${height}">${lines}</svg>`;
}
function renderMap() {
  G.screen = 'map';
  const reach = reachableIds();
  const nodes = G.map.flat().map((n) => {
    const cls = ['node', n.kind === 'boss' ? 'boss' : '',
      G.visited.has(n.id) ? 'done' : '', G.at === n.id ? 'current' : '',
      reach.includes(n.id) && G.at !== n.id ? 'reachable' : ''].join(' ');
    return `<div class="${cls}" data-node="${n.id}" style="left:${n.x}px;top:${n.y}px" title="${n.kind}">${NODE_ICON[n.kind]}<span class="nlab">${n.kind}</span></div>`;
  }).join('');
  app.innerHTML = `${topbar()}
  <div class="mapwrap">${mapSVG(668)}
    <div class="maptitle"><h2>The Atlas</h2>
      <p>${G.at ? 'Choose your next room. Every road climbs toward the Hollow Astronomer.' : 'Your deck is inked, your lantern lit. Choose a first room — every road climbs to the boss.'}</p>
      <p style="margin-top:10px">Deck <b style="color:#ffe9a8">${G.deck.length} cards</b> · Relics <b style="color:#ffe9a8">${G.relics.length}</b></p></div>
    <div class="maplegend"><b>Rooms</b><br>⚔ battle &nbsp; ♛ elite<br>☾ rest &nbsp;&nbsp;&nbsp; ⬣ shop<br>? event &nbsp;&nbsp; ✦ treasure<br>☠ boss — floor 9</div>
    ${nodes}
  </div>`;
  bindTopbar();
  document.querySelectorAll('.node.reachable').forEach((el) => {
    el.onclick = () => enterNode(el.dataset.node);
  });
}
function enterNode(id) {
  const n = nodeById(id);
  G.at = id; G.visited.add(id); G.floor = n.row + 1;
  sfx.draw();
  if (n.kind === 'battle') startCombat(pickEncounter(n.row), 'battle');
  else if (n.kind === 'elite') startCombat([pick(['elite1', 'elite2'])], 'elite');
  else if (n.kind === 'boss') startCombat(['boss'], 'boss');
  else if (n.kind === 'rest') renderRest();
  else if (n.kind === 'shop') renderShop();
  else if (n.kind === 'treasure') renderTreasure();
  else renderEvent();
}
function pickEncounter(row) {
  const early = [['imp'], ['imp', 'imp'], ['beetle'], ['wolf'], ['acolyte']];
  const mid = [['wolf', 'imp'], ['beetle', 'acolyte'], ['serpent'], ['wolf', 'wolf'], ['acolyte', 'imp']];
  const late = [['serpent', 'acolyte'], ['golem'], ['wolf', 'beetle'], ['serpent', 'imp'], ['golem', 'imp']];
  return [...pick(row <= 1 ? early : row <= 4 ? mid : late)];
}

/* ============================== combat ============================== */
function mkFoe(id) {
  const d = FOES[id];
  const hp = ri(d.hp[0], d.hp[1]);
  return { id, name: d.name, art: d.art, hp, maxhp: hp, block: 0, moveIdx: ri(0, d.moves.length - 1),
    st: { vuln: 0, weak: 0, ember: 0, strength: 0 }, elite: !!d.elite, boss: !!d.boss, dead: false };
}
function startCombat(foeIds, kind) {
  G.screen = 'combat';
  const C = G.combat = {
    kind, foes: foeIds.map(mkFoe), turn: 0, energy: 3, maxEnergy: 3,
    draw: shuffle([...G.deck]), hand: [], discard: [], exhaust: [],
    block: 0, selected: null, busy: false, over: false, log: [],
    st: { strength: 0, dex: 0, thorns: 0, regen: 0, ritual: 0, vuln: 0, weak: 0, ember: 0 },
  };
  if (G.relics.includes('quill')) C.st.strength += 1;
  if (G.relics.includes('anchor')) C.block += 8;
  if (G.relics.includes('lens')) C.foes.forEach((f) => { f.st.vuln += 1; });
  log(`⚔ ${C.foes.map((f) => f.name).join(' & ')} ${C.foes.length > 1 ? 'block' : 'blocks'} the road.`);
  renderCombat();
  beginPlayerTurn(true);
}
function log(msg) {
  if (!G.combat) return;
  G.combat.log.unshift(msg);
  G.combat.log = G.combat.log.slice(0, 5);
  const el = $('#combatlog');
  if (el) el.innerHTML = G.combat.log.map((l) => `<div>${esc(l)}</div>`).join('');
}
function intentOf(f) {
  const [type, amt] = FOES[f.id].moves[f.moveIdx % FOES[f.id].moves.length];
  if (type === 'atk') return { type, amt: Math.max(0, amt + f.st.strength), label: `⚔ ${Math.max(0, amt + f.st.strength)}` };
  if (type === 'atkx2') return { type, amt: Math.max(0, amt + f.st.strength), label: `⚔ ${Math.max(0, amt + f.st.strength)}×2` };
  if (type === 'def') return { type, amt, label: `⬡ ${amt}` };
  if (type === 'buff') return { type, amt, label: `↑ +${amt} Str` };
  if (type === 'debuff') return { type, amt, label: `↓ Weak+Vuln` };
  return { type, amt, label: `♨ Ember ${amt}` };
}
function statusChips(st, isPlayer) {
  const chips = [];
  if (st.strength) chips.push(`<span class="chip good">♞ Str ${st.strength}</span>`);
  if (isPlayer && st.dex) chips.push(`<span class="chip good">♡ Dex ${st.dex}</span>`);
  if (isPlayer && st.thorns) chips.push(`<span class="chip good">❦ Thorns ${st.thorns}</span>`);
  if (isPlayer && st.regen) chips.push(`<span class="chip good">♨ Regen ${st.regen}</span>`);
  if (isPlayer && st.ritual) chips.push(`<span class="chip good">☉ Orbit ${st.ritual}</span>`);
  if (st.vuln) chips.push(`<span class="chip bad">◎ Vuln ${st.vuln}</span>`);
  if (st.weak) chips.push(`<span class="chip bad">◐ Weak ${st.weak}</span>`);
  if (st.ember) chips.push(`<span class="chip bad">♨ Ember ${st.ember}</span>`);
  return chips.join('');
}
function foeX(i, n) { return n === 1 ? 830 : n === 2 ? 700 + i * 270 : 610 + i * 235; }
function renderCombat() {
  const C = G.combat;
  const handN = C.hand.length;
  const handHTML = C.hand.map((c, i) => {
    const d = CARDS[c.id];
    const playable = !C.busy && !C.over && d.cost <= C.energy;
    const mid = (handN - 1) / 2;
    return cardHTML(c, `${playable ? 'playable' : 'unplayable'} ${C.selected === c.uid ? 'selected' : ''}`,
      `--r:${(i - mid) * 4.5}deg;--y:${Math.abs(i - mid) * 9}px;z-index:${i + 1}`);
  }).join('');
  const foesHTML = C.foes.map((f, i) => {
    const intent = intentOf(f);
    return `<div class="fighter enemy ${f.dead ? 'dead' : ''} ${C.selected && !f.dead ? 'targetable' : ''}" id="foe-${i}" style="left:${foeX(i, C.foes.length)}px">
      ${f.dead ? '' : `<div class="intent ${intent.type.startsWith('atk') ? 'atk' : ''}" title="Next move">${intent.label}</div>`}
      <div class="sprite bob" style="animation-delay:${i * 0.5}s">${spriteSVG(f.art, f.boss ? 215 : 185)}</div>
      <div class="fname">${esc(f.name)}</div>
      <div class="fhp"><span class="hpbar" style="display:block;width:168px"><i style="width:${clamp((f.hp / f.maxhp) * 100, 0, 100)}%"></i><span>${Math.max(0, f.hp)} / ${f.maxhp}</span></span></div>
      <div class="statuses">${f.block ? `<span class="blockbadge">⬡ ${f.block}</span>` : ''}${statusChips(f.st, false)}</div>
    </div>`;
  }).join('');
  app.innerHTML = `${topbar()}
  <div class="arena"><div class="ground"></div>
    <div class="combatlog" id="combatlog">${C.log.map((l) => `<div>${esc(l)}</div>`).join('')}</div>
    ${C.selected ? '<div class="targethint">Choose a target — click an enemy (Esc to cancel)</div>' : ''}
    <div class="turnbanner" id="banner"></div>
    <div class="fighter" id="player">
      <div class="sprite bob">${spriteSVG('player', 190)}</div>
      <div class="fname">The Cartographer</div>
      <div class="fhp"><span class="hpbar" style="display:block;width:168px"><i style="width:${clamp((G.hp / G.maxhp) * 100, 0, 100)}%"></i><span>${Math.max(0, G.hp)} / ${G.maxhp}</span></span></div>
      <div class="statuses">${C.block ? `<span class="blockbadge">⬡ ${C.block}</span>` : ''}${statusChips(C.st, true)}</div>
    </div>
    ${foesHTML}
    <div class="potions">${G.potions.map((p, i) => p
      ? `<div class="potion" data-potion="${i}" data-tip="${esc(POTIONS[p].name)} — ${esc(POTIONS[p].desc)} Click to use.">${POTIONS[p].icon}</div>`
      : '<div class="potion empty">·</div>').join('')}</div>
    <div class="hud-bottom">
      <div class="energy"><div class="enum">${C.energy}<span style="font-size:20px">/${C.maxEnergy}</span></div><div class="elab">Energy</div></div>
      <div class="pile" id="drawpile"><div class="stack">🂠</div>Draw<br><b>${C.draw.length}</b></div>
      <div id="hand">${handHTML}</div>
      <button class="btn" id="endturn" ${C.busy || C.over ? 'disabled' : ''}>End Turn ⏎</button>
      <div class="pile" id="discardpile"><div class="stack dim">🂡</div>Discard<br><b>${C.discard.length}</b></div>
      <div class="pile" id="exhaustpile"><div class="stack dim">♨</div>Exhaust<br><b>${C.exhaust.length}</b></div>
    </div>
  </div>`;
  bindTopbar();
  document.querySelectorAll('#hand .card.playable').forEach((el) => {
    el.onclick = () => clickCard(Number(el.dataset.uid));
  });
  C.foes.forEach((f, i) => {
    const el = $(`#foe-${i}`);
    if (el) el.onclick = () => { if (C.selected && !f.dead) playSelected(i); };
  });
  const et = $('#endturn'); if (et) et.onclick = endTurn;
  $('#drawpile').onclick = () => showDeck('Draw Pile', C.draw, { sub: 'shuffled — order hidden' });
  $('#discardpile').onclick = () => showDeck('Discard Pile', C.discard);
  $('#exhaustpile').onclick = () => showDeck('Exhaust Pile', C.exhaust, { sub: 'gone for this combat' });
  document.querySelectorAll('[data-potion]').forEach((el) => {
    el.onclick = () => usePotion(Number(el.dataset.potion));
  });
}
function banner(text) {
  const b = $('#banner'); if (!b) return;
  b.textContent = text; b.classList.add('show');
  setTimeout(() => b.classList.remove('show'), SHOT ? 60 : 850);
}
function shake(id, cls = 'hit') {
  const el = document.getElementById(id); if (!el) return;
  el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), 420);
}
function foePos(i) { return { x: foeX(i, G.combat.foes.length) + 80, y: 250 }; }
async function beginPlayerTurn(first = false) {
  const C = G.combat;
  C.turn++; G.stats.turns++;
  C.block = first && G.relics.includes('anchor') ? C.block : 0;
  C.energy = C.maxEnergy + (first && G.relics.includes('lantern') ? 1 : 0);
  if (C.st.ritual) { C.st.strength += C.st.ritual; log(`☉ Slow Orbit: +${C.st.ritual} Strength.`); }
  if (C.st.ember > 0) { await hurtPlayer(C.st.ember, true); C.st.ember = Math.max(0, C.st.ember - 1); if (checkEnd()) return; }
  banner(C.turn === 1 ? 'Your Turn' : `Turn ${C.turn}`);
  drawCards(5 + (first && G.relics.includes('compass') ? 1 : 0));
  renderCombat();
}
function drawCards(n) {
  const C = G.combat;
  for (let i = 0; i < n; i++) {
    if (C.hand.length >= 10) return;
    if (!C.draw.length) {
      if (!C.discard.length) return;
      C.draw = shuffle(C.discard); C.discard = [];
      log('↻ Discard shuffled into draw pile.');
    }
    C.hand.push(C.draw.pop());
    sfx.draw();
  }
}
function clickCard(uid) {
  const C = G.combat;
  if (C.busy || C.over) return;
  const c = C.hand.find((x) => x.uid === uid);
  if (!c || CARDS[c.id].cost > C.energy) return;
  if (CARDS[c.id].kind === 'atk') {
    if (C.foes.filter((f) => !f.dead).length === 1) {
      C.selected = uid; playSelected(C.foes.findIndex((f) => !f.dead));
    } else {
      C.selected = C.selected === uid ? null : uid;
      sfx.play(); renderCombat();
    }
  } else {
    C.selected = uid; playSelected(null);
  }
}

async function damageFoe(i, raw, opts = {}) {
  const C = G.combat, f = C.foes[i];
  if (!f || f.dead) return;
  let dmg = raw;
  if (!opts.flat) {
    dmg += C.st.strength;
    if (C.st.weak > 0) dmg = Math.floor(dmg * 0.75);
    if (f.st.vuln > 0) dmg = Math.floor(dmg * 1.5);
  }
  dmg = Math.max(0, dmg);
  let blocked = 0;
  if (!opts.pierce && f.block > 0) { blocked = Math.min(f.block, dmg); f.block -= blocked; dmg -= blocked; }
  f.hp -= dmg;
  const p = foePos(i);
  floater(p.x, p.y, blocked && !dmg ? `⬡ ${blocked}` : `-${dmg}`, blocked && !dmg ? 'block' : 'hurt');
  shake(`foe-${i}`); sfx.hit();
  burst(p.x + 20, p.y + 40, '#ff9a5e', 16);
  if (f.hp <= 0 && !f.dead) {
    f.dead = true; G.stats.kills++;
    log(`✦ ${f.name} dissolves into ink.`);
    sfx.death(); burst(p.x + 20, p.y + 60, '#b98aff', 34);
  }
  renderCombat();
  await wait(240);
}
async function hurtPlayer(raw, flat = false) {
  const C = G.combat;
  let dmg = raw;
  if (!flat && C.st.vuln > 0) dmg = Math.floor(dmg * 1.5);
  let blocked = 0;
  if (C.block > 0) { blocked = Math.min(C.block, dmg); C.block -= blocked; dmg -= blocked; }
  G.hp -= dmg;
  floater(150, 250, blocked && !dmg ? `⬡ ${blocked}` : `-${dmg}`, blocked && !dmg ? 'block' : 'hurt');
  shake('player'); if (dmg) sfx.hurt(); else sfx.block();
  burst(190, 300, dmg ? '#ff8a7a' : '#9fd0ff', 14);
  renderCombat();
  await wait(240);
}
function gainBlock(n) {
  const C = G.combat;
  C.block += n + C.st.dex;
  floater(150, 250, `⬡ +${n + C.st.dex}`, 'block');
  sfx.block();
}
async function playSelected(targetIdx) {
  const C = G.combat;
  const c = C.hand.find((x) => x.uid === C.selected);
  if (!c || C.busy) return;
  const d = CARDS[c.id], n = cardNums(c);
  C.selected = null; C.busy = true;
  C.energy -= d.cost;
  C.hand = C.hand.filter((x) => x.uid !== c.uid);
  G.stats.cards++;
  sfx.play();
  log(`🂠 ${cardName(c)}`);
  const alive = () => C.foes.map((f, i) => (f.dead ? -1 : i)).filter((i) => i >= 0);
  let exhausted = false;
  switch (c.id) {
    case 'cut': case 'heavy': await damageFoe(targetIdx, n[0]); break;
    case 'pierce': await damageFoe(targetIdx, n[0], { pierce: true }); break;
    case 'flurry': for (let k = 0; k < n[1]; k++) await damageFoe(targetIdx, n[0]); break;
    case 'sweep': for (const i of alive()) await damageFoe(i, n[0]); break;
    case 'kindle': case 'meteor':
      await damageFoe(targetIdx, n[0]);
      if (!C.foes[targetIdx].dead) { C.foes[targetIdx].st.ember += n[1]; log(`♨ ${C.foes[targetIdx].name}: +${n[1]} Ember.`); }
      break;
    case 'drain': {
      const before = C.foes[targetIdx].hp;
      await damageFoe(targetIdx, n[0]);
      const healed = Math.min(n[1], G.maxhp - G.hp);
      if (before > 0 && healed > 0) { G.hp += healed; floater(150, 220, `+${healed} ♥`, 'heal'); }
      break;
    }
    case 'execute': {
      const vuln = C.foes[targetIdx].st.vuln > 0;
      await damageFoe(targetIdx, vuln ? n[0] * 2 : n[0]);
      break;
    }
    case 'nova':
      for (const i of alive()) { await damageFoe(i, n[0]); if (!C.foes[i].dead) C.foes[i].st.ember += n[1]; }
      break;
    case 'aegis': case 'wall': case 'ward': gainBlock(n[0]); break;
    case 'guard': gainBlock(n[0]); drawCards(n[1]); break;
    case 'focus': drawCards(n[0]); break;
    case 'sigil': drawCards(n[0]); exhausted = true; break;
    case 'surge': C.energy += n[0]; floater(60, 470, `+${n[0]} Energy`, 'small'); exhausted = true; break;
    case 'gambit': drawCards(n[0]); C.energy += n[1]; exhausted = true; break;
    case 'expose': C.foes.forEach((f) => { if (!f.dead) f.st.vuln += n[0]; }); log(`◎ All enemies: +${n[0]} Vulnerable.`); break;
    case 'sap': C.foes.forEach((f) => { if (!f.dead) f.st.weak += n[0]; }); gainBlock(n[1]); break;
    case 'thorn': C.st.thorns += n[0]; log(`❦ Thorns ${C.st.thorns}.`); break;
    case 'might': C.st.strength += n[0]; log(`♞ Strength ${C.st.strength}.`); break;
    case 'dex': C.st.dex += n[0]; log(`♡ Dexterity ${C.st.dex}.`); break;
    case 'regen': C.st.regen += n[0]; log(`♨ Regen ${C.st.regen}.`); break;
    case 'ritual': C.st.ritual += n[0]; log(`☉ Slow Orbit ${C.st.ritual}.`); break;
    case 'aegis2': gainBlock(n[0]); C.st.thorns += n[1]; break;
    case 'rally': C.st.strength += n[0]; gainBlock(n[1]); break;
    default: break;
  }
  if (exhausted || d.kind === 'power') {
    C.exhaust.push(c);
    if (G.relics.includes('inkwell') && exhausted) drawCards(1);
  } else C.discard.push(c);
  C.busy = false;
  renderCombat();
  checkEnd();
}
async function usePotion(i) {
  const C = G.combat, p = G.potions[i];
  if (!p || C.busy || C.over) return;
  G.potions[i] = null; C.busy = true;
  log(`⚗ ${POTIONS[p].name}`);
  sfx.pick();
  if (p === 'fire') {
    const alive = C.foes.map((f, j) => (f.dead ? -1 : j)).filter((j) => j >= 0);
    if (alive.length) await damageFoe(pick(alive), 14, { flat: true });
  } else if (p === 'shield') gainBlock(12);
  else if (p === 'swift') { C.energy += 2; drawCards(2); }
  else if (p === 'heal') { const h = Math.min(14, G.maxhp - G.hp); G.hp += h; floater(150, 220, `+${h} ♥`, 'heal'); }
  C.busy = false;
  renderCombat();
  checkEnd();
}
async function endTurn() {
  const C = G.combat;
  if (C.busy || C.over) return;
  C.busy = true; C.selected = null;
  if (C.st.regen > 0 && G.hp > 0) {
    const h = Math.min(C.st.regen, G.maxhp - G.hp);
    if (h > 0) { G.hp += h; floater(150, 220, `+${h} ♥`, 'heal'); }
  }
  C.discard.push(...C.hand); C.hand = [];
  renderCombat();
  banner('Enemy Turn');
  await wait(520);
  for (let i = 0; i < C.foes.length; i++) {
    const f = C.foes[i];
    if (f.dead) continue;
    f.block = 0;
    if (f.st.ember > 0) {
      f.hp -= f.st.ember;
      const p = foePos(i);
      floater(p.x, p.y, `♨ -${f.st.ember}`, 'hurt');
      log(`♨ ${f.name} burns for ${f.st.ember}.`);
      f.st.ember = Math.max(0, f.st.ember - 1);
      if (f.hp <= 0) { f.dead = true; G.stats.kills++; log(`✦ ${f.name} burns away.`); sfx.death(); }
      renderCombat();
      await wait(320);
      if (checkEnd()) return;
      if (f.dead) { f.moveIdx++; continue; }
    }
    const intent = intentOf(f);
    const el = document.getElementById(`foe-${i}`);
    if (el && intent.type.startsWith('atk')) { el.style.setProperty('--dir', '-46px'); shake(`foe-${i}`, 'lunge'); }
    await wait(260);
    if (intent.type === 'atk' || intent.type === 'atkx2') {
      const hits = intent.type === 'atkx2' ? 2 : 1;
      for (let h = 0; h < hits; h++) {
        let dmg = intent.amt;
        if (f.st.weak > 0) dmg = Math.floor(dmg * 0.75);
        await hurtPlayer(dmg);
        if (C.st.thorns > 0 && !f.dead) await damageFoe(i, C.st.thorns, { flat: true });
        if (checkEnd()) return;
      }
      log(`⚔ ${f.name} hits for ${intent.amt}${hits > 1 ? '×2' : ''}.`);
    } else if (intent.type === 'def') {
      f.block += intent.amt; log(`⬡ ${f.name} gains ${intent.amt} Block.`);
      const p = foePos(i); floater(p.x, p.y, `⬡ +${intent.amt}`, 'block'); sfx.block();
    } else if (intent.type === 'buff') {
      f.st.strength += intent.amt; log(`↑ ${f.name}: +${intent.amt} Strength.`);
      const p = foePos(i); floater(p.x, p.y, `↑ Str +${intent.amt}`, 'small');
    } else if (intent.type === 'debuff') {
      C.st.weak += intent.amt; C.st.vuln += intent.amt;
      log(`↓ ${f.name} dims your light: Weak & Vulnerable ${intent.amt}.`);
      floater(150, 250, '↓ Weak+Vuln', 'small');
    } else if (intent.type === 'ember') {
      C.st.ember += intent.amt; log(`♨ ${f.name} sets you smouldering: Ember ${intent.amt}.`);
      floater(150, 250, `♨ Ember ${intent.amt}`, 'small');
    }
    f.moveIdx++;
    if (f.st.vuln > 0) f.st.vuln--;
    if (f.st.weak > 0) f.st.weak--;
    renderCombat();
    await wait(300);
    if (checkEnd()) return;
  }
  if (C.st.vuln > 0) C.st.vuln--;
  if (C.st.weak > 0) C.st.weak--;
  C.busy = false;
  await beginPlayerTurn();
}
function checkEnd() {
  const C = G.combat;
  if (!C || C.over) return true;
  if (G.hp <= 0) { C.over = true; renderEnd(false); return true; }
  if (C.foes.every((f) => f.dead)) {
    C.over = true;
    setTimeout(() => combatVictory(), SHOT ? 40 : 650);
    return true;
  }
  return false;
}
function combatVictory() {
  const C = G.combat;
  if (C.kind === 'boss') { renderEnd(true); return; }
  if (G.relics.includes('boots')) G.hp = Math.min(G.maxhp, G.hp + 4);
  let gold = C.kind === 'elite' ? ri(38, 55) : ri(14, 26);
  if (G.relics.includes('purse')) gold = Math.round(gold * 1.25);
  G.gold += gold; G.stats.goldEarned += gold;
  const potion = rng() < 0.35 ? pick(Object.keys(POTIONS)) : null;
  const emptySlot = G.potions.indexOf(null);
  let potionNote = '';
  if (potion && emptySlot >= 0) { G.potions[emptySlot] = potion; potionNote = ` · ⚗ ${POTIONS[potion].name}`; }
  const relic = C.kind === 'elite' ? gainRandomRelic() : null;
  G.reward = { gold, potionNote, relic, cards: draftChoices(C.kind === 'elite' ? 0.25 : 0.08) };
  sfx.coin();
  renderReward();
}
function gainRandomRelic() {
  const left = Object.keys(RELICS).filter((r) => !G.relics.includes(r));
  if (!left.length) return null;
  const r = pick(left);
  G.relics.push(r);
  if (r === 'heart') { G.maxhp += 12; G.hp = Math.min(G.maxhp, G.hp + 12); }
  return r;
}
function draftChoices(rareBoost = 0) {
  const out = [];
  while (out.length < 3) {
    const roll = rng();
    const rar = roll < 0.08 + rareBoost ? 'rare' : roll < 0.42 ? 'uncommon' : 'common';
    const ids = POOL.filter((id) => CARDS[id].rar === rar && !out.includes(id));
    out.push(pick(ids.length ? ids : POOL));
  }
  return out.map((id) => mkCard(id));
}

/* ============================== reward / rest / shop / event ============================== */
function renderReward() {
  G.screen = 'reward';
  const R = G.reward;
  app.innerHTML = `${topbar()}<div class="panelwrap">
    <h2>✦ Victory ✦</h2>
    <div class="rewardline">⬣ +${R.gold} gold${esc(R.potionNote)}${R.relic ? ` · ${RELICS[R.relic].icon} Relic: <b>${esc(RELICS[R.relic].name)}</b> — ${esc(RELICS[R.relic].desc)}` : ''}</div>
    <div class="sub">Draft one card into your deck — or skip, and keep it lean.</div>
    <div class="choices">${R.cards.map((c) => cardHTML(c, 'choicecard')).join('')}</div>
    <div style="margin-top:26px"><button class="btn ghost" id="skip">Skip — keep the deck lean</button></div>
  </div>`;
  bindTopbar();
  document.querySelectorAll('.choicecard').forEach((el) => {
    el.onclick = () => {
      const c = R.cards.find((x) => x.uid === Number(el.dataset.uid));
      G.deck.push(c); sfx.pick();
      toast(`🂠 ${cardName(c)} added to your deck (${G.deck.length} cards)`);
      renderMap();
    };
  });
  $('#skip').onclick = () => { sfx.draw(); renderMap(); };
}
function renderRest() {
  G.screen = 'rest';
  const heal = Math.floor(G.maxhp * 0.3);
  app.innerHTML = `${topbar()}<div class="panelwrap">
    <h2>☾ A Quiet Margin</h2>
    <div class="sub">Candlelight, cold tea, and a page that asks nothing of you. HP ${G.hp}/${G.maxhp}.</div>
    <div class="choices">
      <button class="bigchoice" id="rest-heal"><div class="bic">♥</div><h3>Rest</h3><p>Heal <b>${heal} HP</b> (30% of max).${G.relics.includes('mirror') ? '<br>Cracked Mirror: also upgrade a random card.' : ''}</p></button>
      <button class="bigchoice" id="rest-up"><div class="bic">✎</div><h3>Annotate</h3><p>Upgrade a card in your deck — permanently stronger, marked with a <b>+</b>.</p></button>
    </div>
  </div>`;
  bindTopbar();
  $('#rest-heal').onclick = () => {
    G.hp = Math.min(G.maxhp, G.hp + heal);
    if (G.relics.includes('mirror')) {
      const ups = G.deck.filter((c) => !c.up);
      if (ups.length) pick(ups).up = true;
    }
    sfx.pick(); toast(`♥ Healed to ${G.hp}/${G.maxhp}`); renderMap();
  };
  $('#rest-up').onclick = () => {
    const ups = G.deck.filter((c) => !c.up);
    if (!ups.length) { toast('Every card is already upgraded.'); return; }
    showDeck('Choose a card to upgrade', ups, {
      sub: 'click a card',
      onPick: (c) => { c.up = true; sfx.pick(); toast(`✎ ${cardName(c)} — annotated!`); renderMap(); },
    });
  };
}
function renderShop() {
  G.screen = 'shop';
  if (!G.shop || G.shop.at !== G.at) {
    G.shop = {
      at: G.at,
      cards: draftChoices(0.12).map((c) => ({ card: c, price: CARDS[c.id].rar === 'rare' ? ri(140, 175) : CARDS[c.id].rar === 'uncommon' ? ri(70, 95) : ri(40, 60), sold: false })),
      relic: (() => { const left = Object.keys(RELICS).filter((r) => !G.relics.includes(r)); return left.length ? { id: pick(left), price: ri(130, 170), sold: false } : null; })(),
      potion: { id: pick(Object.keys(POTIONS)), price: ri(38, 55), sold: false },
      removePrice: 75, removed: false,
    };
  }
  const S = G.shop;
  app.innerHTML = `${topbar()}<div class="panelwrap" style="justify-content:flex-start;padding-top:26px">
    <h2>⬣ The Marginalia Market</h2>
    <div class="sub" style="margin-bottom:14px">“Everything must go,” says the bookseller, who is also a moth. You have <b style="color:#ffd970">⬣ ${G.gold}</b>.</div>
    <div class="shoprow">${S.cards.map((it, i) => `
      <div class="shopitem ${it.sold ? 'sold' : ''}">${cardHTML(it.card, 'choicecard')}
      <div class="price ${G.gold < it.price ? 'cant' : ''}">${it.sold ? 'SOLD' : `⬣ ${it.price}`}</div></div>`).join('')}
    </div>
    <div class="choices">
      ${S.relic ? `<button class="bigchoice" id="buy-relic" ${S.relic.sold || G.gold < S.relic.price ? 'disabled' : ''} style="width:240px;padding:16px">
        <div class="bic" style="font-size:38px">${RELICS[S.relic.id].icon}</div><h3 style="font-size:19px">${esc(RELICS[S.relic.id].name)}</h3>
        <p>${esc(RELICS[S.relic.id].desc)}</p><div class="price">${S.relic.sold ? 'SOLD' : `⬣ ${S.relic.price}`}</div></button>` : ''}
      <button class="bigchoice" id="buy-potion" ${S.potion.sold || G.gold < S.potion.price || !G.potions.includes(null) ? 'disabled' : ''} style="width:240px;padding:16px">
        <div class="bic" style="font-size:38px">${POTIONS[S.potion.id].icon}</div><h3 style="font-size:19px">${esc(POTIONS[S.potion.id].name)}</h3>
        <p>${esc(POTIONS[S.potion.id].desc)}</p><div class="price">${S.potion.sold ? 'SOLD' : `⬣ ${S.potion.price}`}</div></button>
      <button class="bigchoice" id="buy-remove" ${S.removed || G.gold < S.removePrice ? 'disabled' : ''} style="width:240px;padding:16px">
        <div class="bic" style="font-size:38px">✂</div><h3 style="font-size:19px">Tear Out a Page</h3>
        <p>Remove a card from your deck forever.</p><div class="price">${S.removed ? 'DONE' : `⬣ ${S.removePrice}`}</div></button>
    </div>
    <div style="margin-top:20px"><button class="btn" id="leave-shop">Leave the Market →</button></div>
  </div>`;
  bindTopbar();
  document.querySelectorAll('.shopitem .choicecard').forEach((el, i) => {
    el.onclick = () => {
      const it = S.cards[i];
      if (it.sold || G.gold < it.price) { toast('Not enough gold.'); return; }
      G.gold -= it.price; it.sold = true; G.deck.push(it.card); sfx.coin();
      toast(`🂠 ${cardName(it.card)} added (${G.deck.length} cards)`); renderShop();
    };
  });
  const br = $('#buy-relic');
  if (br) br.onclick = () => {
    G.gold -= S.relic.price; S.relic.sold = true;
    G.relics.push(S.relic.id);
    if (S.relic.id === 'heart') { G.maxhp += 12; G.hp = Math.min(G.maxhp, G.hp + 12); }
    sfx.coin(); toast(`${RELICS[S.relic.id].icon} ${RELICS[S.relic.id].name} acquired`); renderShop();
  };
  $('#buy-potion').onclick = () => {
    G.gold -= S.potion.price; S.potion.sold = true;
    G.potions[G.potions.indexOf(null)] = S.potion.id;
    sfx.coin(); renderShop();
  };
  $('#buy-remove').onclick = () => {
    showDeck('Tear out which page?', G.deck, {
      sub: `⬣ ${S.removePrice} · click a card to remove it`,
      onPick: (c) => {
        G.gold -= S.removePrice; S.removed = true;
        G.deck = G.deck.filter((x) => x.uid !== c.uid);
        sfx.draw(); toast(`✂ ${cardName(c)} torn out (${G.deck.length} cards left)`); renderShop();
      },
    });
  };
  $('#leave-shop').onclick = () => renderMap();
}
function renderTreasure() {
  G.screen = 'treasure';
  const gold = ri(45, 75);
  app.innerHTML = `${topbar()}<div class="panelwrap">
    <div style="font-size:90px">✦</div>
    <h2>A Gilded Cache</h2>
    <div class="sub">Someone hid their savings inside a hollow atlas. Their loss, your legend.</div>
    <button class="btn" id="open-cache">Open it</button>
  </div>`;
  bindTopbar();
  $('#open-cache').onclick = () => {
    G.gold += gold; G.stats.goldEarned += gold;
    const relic = rng() < 0.6 ? gainRandomRelic() : null;
    sfx.coin();
    toast(`⬣ +${gold} gold${relic ? ` · ${RELICS[relic].icon} ${RELICS[relic].name}` : ''}`);
    renderMap();
  };
}
const EVENTS = [
  { title: 'The Ink Fountain', icon: '◉', text: 'A fountain bubbles with living ink. It whispers your name in a handwriting you almost recognise.',
    choices: [
      { label: 'Drink deep', sub: 'Heal 18 HP, but a random card is blotted out (removed).', run: () => { G.hp = Math.min(G.maxhp, G.hp + 18); if (G.deck.length > 6) { const i = ri(0, G.deck.length - 1); G.deck.splice(i, 1); } return 'Warmth, and a page goes blank.'; } },
      { label: 'Fill your inkwell', sub: 'Upgrade 2 random cards.', run: () => { shuffle(G.deck.filter((c) => !c.up)).slice(0, 2).forEach((c) => { c.up = true; }); return 'Your annotations gleam.'; } },
      { label: 'Walk away', sub: 'Nothing happens. The whispering stops.', run: () => 'Probably wise.' },
    ] },
  { title: 'A Moth Bookseller', icon: '⬣', text: '“A page for a page,” says the moth, unfolding wings printed with tiny prices.',
    choices: [
      { label: 'Trade a card', sub: 'Remove a random card, gain a random Rare card.', run: () => { const i = ri(0, G.deck.length - 1); G.deck.splice(i, 1); const rares = POOL.filter((id) => CARDS[id].rar === 'rare'); const c = mkCard(pick(rares)); G.deck.push(c); return `You receive ${cardName(c)}.`; } },
      { label: 'Buy a secret', sub: 'Pay 40 gold, gain a relic.', run: () => { if (G.gold < 40) return 'You cannot afford secrets today.'; G.gold -= 40; const r = gainRandomRelic(); return r ? `${RELICS[r].icon} ${RELICS[r].name} is yours.` : 'The moth shrugs: no secrets left.'; } },
      { label: 'Decline politely', sub: 'Gain 20 gold for your manners.', run: () => { G.gold += 20; return 'Moths value courtesy.'; } },
    ] },
  { title: 'The Unfinished Star', icon: '★', text: 'A star hangs half-drawn, its last lines missing. Your quill itches.',
    choices: [
      { label: 'Finish it boldly', sub: 'Lose 8 HP, gain a relic.', run: () => { G.hp = Math.max(1, G.hp - 8); const r = gainRandomRelic(); return r ? `It burns — and grants ${RELICS[r].icon} ${RELICS[r].name}.` : 'It burns, and grants only light.'; } },
      { label: 'Sketch it gently', sub: 'Heal 10 HP and gain 30 gold.', run: () => { G.hp = Math.min(G.maxhp, G.hp + 10); G.gold += 30; return 'A quiet, profitable hour.'; } },
      { label: 'Leave it unfinished', sub: 'Upgrade a random card.', run: () => { const ups = G.deck.filter((c) => !c.up); if (ups.length) pick(ups).up = true; return 'Some things complete themselves.'; } },
    ] },
];
function renderEvent() {
  G.screen = 'event';
  const ev = pick(EVENTS);
  app.innerHTML = `${topbar()}<div class="panelwrap">
    <div style="font-size:72px">${ev.icon}</div>
    <h2>${esc(ev.title)}</h2>
    <div class="sub">${esc(ev.text)}</div>
    <div class="choices">${ev.choices.map((ch, i) => `
      <button class="bigchoice" data-ev="${i}"><h3>${esc(ch.label)}</h3><p>${esc(ch.sub)}</p></button>`).join('')}
    </div>
  </div>`;
  bindTopbar();
  document.querySelectorAll('[data-ev]').forEach((el) => {
    el.onclick = () => {
      const msg = ev.choices[Number(el.dataset.ev)].run();
      sfx.pick(); toast(msg, 3000);
      if (G.hp <= 0) renderEnd(false); else renderMap();
    };
  });
}
function scoreRun(won) {
  return Math.max(0, (won ? 1000 : 0) + G.floor * 90 + G.stats.kills * 35 + G.hp * 4 + G.relics.length * 60 + G.deck.filter((c) => c.up).length * 25);
}
function renderEnd(won) {
  G.screen = 'end';
  const score = scoreRun(won);
  const grade = !won ? '—' : score >= 2300 ? 'S' : score >= 1950 ? 'A' : score >= 1650 ? 'B' : 'C';
  if (won) sfx.win(); else sfx.lose();
  app.innerHTML = `<div class="panelwrap" style="inset:0">
    <div class="kicker">${won ? 'The last page burns clean' : 'The atlas closes'}</div>
    <h2 style="font-size:64px">${won ? '✦ ATLAS COMPLETE ✦' : 'The Ink Claims You'}</h2>
    <div class="sub">${won
      ? 'The Hollow Astronomer folds into a footnote. Somewhere, a new star is being drawn — by you.'
      : `You fell on floor ${G.floor}, ${G.stats.kills} beasts inked out along the way. The atlas keeps your place.`}</div>
    ${won ? `<div class="grade">${grade}</div>` : ''}
    <div class="endstats">
      <div class="statbox"><div class="v">${score}</div><div class="k">Score</div></div>
      <div class="statbox"><div class="v">${G.floor}/9</div><div class="k">Floors</div></div>
      <div class="statbox"><div class="v">${G.stats.kills}</div><div class="k">Kills</div></div>
      <div class="statbox"><div class="v">${G.deck.length}</div><div class="k">Cards</div></div>
      <div class="statbox"><div class="v">${G.relics.length}</div><div class="k">Relics</div></div>
      <div class="statbox"><div class="v">${G.stats.turns}</div><div class="k">Turns</div></div>
    </div>
    <div class="sub" style="margin:0 0 18px">Seed ${seed} · Deck: ${G.deck.map((c) => esc(cardName(c))).join(', ')}</div>
    <div class="title-btns" style="margin:0">
      <button class="btn" id="again">✦ &nbsp;New Run</button>
      <button class="btn ghost" id="same-seed">Replay Seed ${seed}</button>
    </div>
  </div>`;
  $('#again').onclick = () => { seed = Math.floor(Math.random() * 900000) + 100000; newRun(); renderMap(); };
  $('#same-seed').onclick = () => { newRun(); renderMap(); };
  if (won) for (let i = 0; i < 5; i++) setTimeout(() => burst(240 + i * 200, 180 + (i % 2) * 90, pick(['#ffd970', '#ff9a5e', '#b98aff', '#6ee8b8']), 40), i * 180);
}

/* ============================== particles & ambience ============================== */
const fx = $('#fx'), fctx = fx.getContext('2d');
let particles = [], stars = [];
for (let i = 0; i < 150; i++) stars.push({ x: Math.random() * 1280, y: Math.random() * 520, r: Math.random() * 1.7 + 0.4, p: Math.random() * 6.28 });
function burst(x, y, color, n = 18) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.28, v = 0.6 + Math.random() * 3.2;
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.2, life: 1, color, r: 1.5 + Math.random() * 2.6 });
  }
}
function fxLoop(t) {
  fctx.clearRect(0, 0, 1280, 720);
  for (const s of stars) {
    fctx.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(t / 1400 + s.p));
    fctx.fillStyle = '#dfe9ff';
    fctx.beginPath(); fctx.arc(s.x, s.y, s.r, 0, 6.28); fctx.fill();
  }
  fctx.globalAlpha = 1;
  particles = particles.filter((p) => p.life > 0);
  for (const p of particles) {
    p.x += p.vx; p.y += p.vy; p.vy += 0.05; p.life -= 0.022;
    fctx.globalAlpha = Math.max(0, p.life);
    fctx.fillStyle = p.color;
    fctx.beginPath(); fctx.arc(p.x, p.y, p.r, 0, 6.28); fctx.fill();
  }
  fctx.globalAlpha = 1;
  requestAnimationFrame(fxLoop);
}
requestAnimationFrame(fxLoop);

/* ============================== input & scaling ============================== */
function fit() {
  const s = Math.min(innerWidth / 1280, innerHeight / 720);
  $('#stage').style.transform = `scale(${s})`;
}
addEventListener('resize', fit);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!$('#modal').classList.contains('hidden')) { hideModal(); return; }
    if (G && G.screen === 'combat' && G.combat.selected) { G.combat.selected = null; renderCombat(); }
    return;
  }
  if (!G || G.screen !== 'combat' || !$('#modal').classList.contains('hidden')) return;
  if (e.key === 'e' || e.key === 'E' || e.key === 'Enter') { endTurn(); return; }
  const idx = Number(e.key) - 1;
  if (idx >= 0 && idx < G.combat.hand.length) clickCard(G.combat.hand[idx].uid);
});
function render() {
  if (!G) return;
  if (G.screen === 'combat') renderCombat();
  else if (G.screen === 'map') renderMap();
  else if (G.screen === 'title') renderTitle();
  else if (G.screen === 'reward') renderReward();
  else if (G.screen === 'shop') renderShop();
}

/* ============================== screenshot staging ============================== */
function stageShot(kind) {
  newRun();
  if (kind === 'start') { renderTitle(); return; }
  // a mid-run hero for play/map/end shots
  G.hp = 54; G.maxhp = 84; G.gold = 187; G.floor = 5;
  G.relics = ['compass', 'lantern', 'lens', 'boots'];
  G.potions = ['fire', 'shield', null];
  G.deck = ['cut', 'cut', 'aegis', 'aegis', 'sigil', 'flurry', 'kindle', 'guard', 'focus', 'expose', 'drain', 'might', 'nova']
    .map((id, i) => mkCard(id, i === 5 || i === 10));
  if (kind === 'map') {
    // walk a plausible path up the atlas
    let cur = G.map[0][1] || G.map[0][0];
    G.visited.add(cur.id);
    for (let r = 0; r < 4; r++) { cur = nodeById(cur.next[0]); G.visited.add(cur.id); }
    G.at = cur.id; G.floor = cur.row + 1;
    renderMap();
    return;
  }
  if (kind === 'end') {
    G.floor = 9; G.hp = 41; G.stats = { kills: 17, cards: 96, goldEarned: 640, turns: 58 };
    renderEnd(true);
    return;
  }
  // play: a rich combat moment — hand, energy, intents, statuses
  G.screen = 'combat';
  G.combat = {
    kind: 'elite', turn: 3, energy: 2, maxEnergy: 3, busy: false, over: false, selected: null,
    foes: [mkFoe('elite1'), mkFoe('acolyte')],
    draw: G.deck.slice(0, 6), hand: [], discard: G.deck.slice(6, 9), exhaust: [mkCard('sigil')],
    block: 9, log: ['🂠 Twin Comets+', '◎ All enemies: +2 Vulnerable.', '⚔ The Pale Cartographer hits for 6×2.'],
    st: { strength: 2, dex: 0, thorns: 3, regen: 0, ritual: 0, vuln: 0, weak: 0, ember: 0 },
  };
  const C = G.combat;
  C.foes[0].hp = 52; C.foes[0].st.vuln = 2; C.foes[0].moveIdx = 2;
  C.foes[1].hp = 24; C.foes[1].st.ember = 3; C.foes[1].block = 6; C.foes[1].moveIdx = 0;
  C.hand = [mkCard('nova'), mkCard('kindle', true), mkCard('guard'), mkCard('execute'), mkCard('surge')];
  C.selected = C.hand[1].uid;
  renderCombat();
}

/* ============================== boot ============================== */
fit();
if (SHOT) stageShot(SHOT);
else { newRun(); renderTitle(); }
