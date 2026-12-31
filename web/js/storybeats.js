/* THE TWENTY-ONE, STAGED ONE AT A TIME.
 *
 * storystage.js can put any two people in front of any place. These are the
 * beats of the main story, and each of them is about a particular thing, so the
 * particular thing is on the stage: the trees swap places, two lanterns walk
 * toward each other, the floor lights up behind you. One row per spoken line.
 * No words in here: they come from the server like all the others.
 *
 * A row says what is ADDED to the picture. `me` and `them` move the hero and
 * whoever is speaking (null takes them off); everything else is the stage's own. */
const HERO = 'hero/you/ready', BACK = 'hero/you/up/1', FACE = 'hero/you/down/1';
const GREEN = 'rgba(90,230,150,.6)', GOLD = 'rgba(255,205,120,.7)', BLUE = 'rgba(120,180,255,.6)', RED = 'rgba(255,80,60,.5)';
const land = (id, x, o = {}) => ({ key: 'land/' + id, x, y: 606, s: .72, still: true, ...o });
const foe = (key, x, o = {}) => ({ key, x, y: 610, s: .8, a: .9, seed: 3, ...o });
const lamp = (x, y, r = 130, col = GOLD, a = .8) => ({ x, y, r, col, a });
const seven = (fn, n = 7) => Array.from({ length: n }, (_, i) => fn(i));

export const BEATS = {
  main_00_the_shattering: [
    { plate: 'standing_index', dark: .1, me: null, fx: ['index'], zoom: [1, 1.12], glows: [lamp(640, 300, 520, GREEN, .5)] },
    { plate: 'standing_index', dark: .5, me: null, cast: [{ key: 'king/still', x: 640, y: 620, s: 1.05, fadeIn: true, still: true, glow: GREEN }], fx: ['wash', 'index'], zoom: [1.1, 1.24], lift: 40 },
    { cut: true, dark: .42, me: { key: 'hero/you/guard', x: 640, y: 646, s: 1.08 }, props: [{ key: 'crates', x: 300, y: 600, h: .9 }, { key: 'barrels', x: 1010, y: 600, h: .8 }], fx: ['embers', 'dust'], glows: [lamp(300, 560, 200, RED), lamp(1010, 560, 200, RED)], zoom: [1.2, 1.08] },
    { dark: .1, me: { key: BACK, x: 420, y: 650 }, cast: [{ key: 'folk/byte', x: 860, y: 610, s: .9, glow: GREEN }, land('python_village', 1010, { a: .95 })], fx: ['dust'], zoom: [1.04, 1.12] },
  ],
  main_01_half_spoken: [
    { props: [{ key: 'well', x: 1050, y: 600, h: 1.6 }], zoom: [1, 1.06] },
    { props: [{ key: 'well', x: 1050, y: 600, h: 1.6 }], zoom: [1.12, 1.18], focus: 760 },
    { props: [{ key: 'well', x: 1050, y: 600, h: 1.6 }, { key: 'signpost', x: 210, y: 612, h: 1.3 }], them: { hop: true }, me: { key: FACE }, zoom: [1.04, 1.1] },
  ],
  main_02_the_village_stands: [
    { me: { key: BACK, x: 380 }, them: { x: 560, s: .9 }, cast: [land('python_village', 980)], glows: [lamp(980, 420, 260)], zoom: [1, 1.08], focus: 760 },
    { me: { key: BACK, x: 380 }, them: { x: 560, s: .9 }, cast: [land('python_village', 980), { key: 'folk/ibb_tallow', x: 800, y: 626, s: .9, from: { x: 1380 } }, { key: 'folk/child', x: 1130, y: 630, s: .9, from: { x: 1400 }, hop: true }], glows: [lamp(980, 420, 320)], zoom: [1.06, 1.12], focus: 820 },
    { me: { key: FACE, x: 560, s: 1.1 }, them: { x: 800 }, shafts: [{ x: 560, a: .4 }], fx: ['dust', 'hearts'], zoom: [1.16, 1.26], focus: 640 },
  ],
  main_03_weeds: [
    { cast: [foe('mob/tuftling', 1050, { s: .9 }), foe('mob/lashvine', 1180, { s: .9 })], zoom: [1, 1.08] },
    { cast: [foe('mob/tuftling', 1050, { s: .9, leave: .6 }), foe('mob/lashvine', 1180, { s: .9, leave: 1.1 })], them: { hop: true }, zoom: [1.14, 1.2], focus: 740 },
    { cast: [land('fields_of_syntax', 1040), { key: 'folk/armorer', x: 1160, y: 600, s: .5, a: .7, fadeIn: true }], me: { key: BACK }, zoom: [1.02, 1.1], focus: 760 },
  ],
  main_04_the_bargain: [
    { props: seven(i => ({ key: `shield${i % 3}`, x: 300 + i * 120, y: 330 + (i % 2) * 60, h: .8, shadow: false }), 7), dark: .3, fx: ['embers'], zoom: [1, 1.08] },
    { props: [{ key: 'hammer1', x: 640, y: 560, h: 1.3 }], dark: .36, glows: [lamp(640, 520, 260, 'rgba(255,140,60,.8)')], fx: ['embers'], zoom: [1.18, 1.26], focus: 700 },
    { me: { key: 'hero/you/guard', x: 520, s: 1.1 }, them: { x: 860 }, dark: .3, glows: [lamp(520, 500, 220, 'rgba(255,170,90,.8)')], fx: ['embers'], zoom: [1.2, 1.12], focus: 600 },
  ],
  main_05_one_key: [
    { props: seven(i => ({ key: `chest${i % 3}`, x: 560 + (i % 4) * 170, y: 560 + (i >> 2) * 50, h: .75 }), 7), them: { x: 300 }, me: { x: 160 }, zoom: [1, 1.06] },
    { props: seven(i => ({ key: `chest${i % 3}${i === 2 ? 'o' : ''}`, x: 560 + (i % 4) * 170, y: 560 + (i >> 2) * 50, h: i === 2 ? .95 : .75 }), 7), them: { x: 300 }, me: { x: 760, y: 650, from: { x: 160 } }, glows: [lamp(900, 500, 200)], zoom: [1.1, 1.22], focus: 860 },
    { me: { key: FACE }, props: [{ key: 'chest2o', x: 640, y: 630, h: 1.1 }], glows: [lamp(640, 560, 220)], fx: ['dust', 'hearts'], zoom: [1.1, 1.16] },
  ],
  main_06_the_titan_waits: [
    { cast: [foe('boss/titan', 940, { s: .95, dim: .4 })], them: { x: 250, s: .9 }, me: { key: BACK, x: 460 }, dark: .4, zoom: [1, 1.08], focus: 700 },
    { cast: [foe('boss/titan@d', 940, { s: .95, dim: .3 })], them: { x: 250, s: .9 }, me: { key: 'hero/you/victory', x: 460 }, dark: .22, glows: [lamp(460, 480, 240)], zoom: [1.12, 1.18], focus: 640 },
    { me: { key: FACE }, props: [{ key: 'relic2', x: 640, y: 590, h: .8 }], glows: [lamp(640, 540, 260, BLUE)], zoom: [1.18, 1.1] },
  ],
  main_07_the_grove: [
    { cast: seven(i => land(i % 2 ? 'recursive_forest' : 'binary_tree_canopy', 150 + i * 245, { y: 590, s: .5, a: .85, from: { x: 150 + ((i + 2) % 5) * 245 } }), 5), zoom: [1, 1.05] },
    { cast: seven(i => land(i % 2 ? 'recursive_forest' : 'binary_tree_canopy', 150 + ((i * 2) % 5) * 245, { y: 590, s: .5, a: .85, from: { x: 150 + i * 245 } }), 5), glows: [lamp(640, 420, 300, GREEN)], zoom: [1.08, 1.14] },
    { me: { key: FACE, x: 500 }, them: { x: 780 }, dark: .34, shafts: [{ x: 500, a: .4 }], zoom: [1.24, 1.34], focus: 620, lift: 30 },
  ],
  main_08_from_zero: [
    { props: seven(i => ({ key: 'niche', x: 200 + i * 148, y: 470, h: 1.3 }), 7), glows: seven(i => lamp(200 + i * 148, 400, 90, GOLD, .45), 7), dark: .3, zoom: [1, 1.08] },
    { props: seven(i => ({ key: 'niche', x: 200 + i * 148, y: 470, h: 1.3 }), 7), glows: [lamp(200, 400, 150, GREEN), lamp(1088, 400, 150, RED)], dark: .4, zoom: [1.1, 1.02] },
    { cast: [foe('boss/hydra', 960, { fadeIn: true, dim: .3 })], me: { key: 'hero/you/guard', x: 340 }, them: { x: 180, s: .9 }, dark: .5, glows: [lamp(960, 420, 320, RED, .5)], zoom: [1.06, 1.18], focus: 760 },
  ],
  main_09_the_frame: [
    { glows: [lamp(560, 420, 240, BLUE)], shafts: [{ x: 460, a: .5, col: 'rgba(140,200,255,.5)' }, { x: 760, a: .5, col: 'rgba(140,200,255,.5)' }], zoom: [1, 1.1] },
    { cast: [foe('boss/wraith', 1040, { fadeIn: true, a: .8 })], dark: .46, me: { x: 300 }, them: { x: 560 }, shafts: [{ x: 640, a: .5, col: 'rgba(140,200,255,.5)' }, { x: 900, a: .5, col: 'rgba(140,200,255,.5)' }], zoom: [1.08, 1.16], focus: 760 },
    { me: { key: BACK, x: 620, from: { x: 380 } }, them: { x: 900 }, cast: [land('sliding_window_marsh', 1080, { a: .9 })], shafts: [{ x: 720, a: .5, col: 'rgba(140,200,255,.5)' }], zoom: [1.12, 1.04] },
  ],
  main_10_two_lanterns: [
    { me: null, them: null, dark: .52, cast: [{ key: 'folk/josa_fell', x: 470, y: 640, s: .9, from: { x: 60 }, glow: GOLD }, { key: 'folk/nessa_vey', x: 810, y: 640, s: .9, from: { x: 1220 }, glow: GOLD, flip: false }], glows: [lamp(470, 540, 170), lamp(810, 540, 170)], zoom: [1, 1.12] },
    { me: null, dark: .46, them: { x: 640, y: 600, s: .84 }, cast: [{ key: 'folk/josa_fell', x: 560, y: 648, s: .9, from: { x: 400 }, glow: GOLD }, { key: 'folk/nessa_vey', x: 860, y: 648, s: .9, glow: GOLD, flip: false }], glows: [lamp(560, 550, 170), lamp(860, 550, 120)], zoom: [1.14, 1.2], focus: 700 },
    { cast: [land('twin_pointer_pass', 1000)], me: { key: BACK, x: 460 }, zoom: [1.04, 1.12], focus: 700 },
  ],
  main_11_last_in: [
    { props: [{ key: 'crates', x: 1000, y: 600, h: 1 }, { key: 'crates', x: 1010, y: 505, h: .9, shadow: false }, { key: 'barrels', x: 1000, y: 425, h: .7, shadow: false }], dark: .26, zoom: [1, 1.08] },
    { props: [{ key: 'crates', x: 1040, y: 600, h: 1 }], me: { x: 160 }, them: { x: 860 }, cast: ['greave', 'alek_rill', 'corin_ashe', 'torv_bael'].map((n, i) => ({ key: 'folk/' + n, x: 330 + i * 118, y: 604, s: .8, seed: i, from: { x: 210 + i * 118 } })), dark: .22, zoom: [1.04, 1.1] },
    { cast: [land('stack_queue_mines', 1020)], me: { key: BACK }, zoom: [1.1, 1.18], focus: 780 },
  ],
  main_12_the_floor_turns: [
    { cast: [land('matrix_citadel', 1000)], glows: seven(i => lamp(300 + (i % 3) * 90, 560 + ((i / 3) | 0) * 40, 60, BLUE, .7), 9), zoom: [1, 1.1] },
    { cast: [foe('boss/golem', 1000, { fadeIn: true, dim: .4 })], dark: .4, me: { x: 300 }, them: { x: 600 }, zoom: [1.08, 1.16], focus: 780 },
    { me: { key: FACE }, glows: seven(i => lamp(200 + i * 150, 470 - Math.sin(i / 6 * Math.PI) * 110, 80, BLUE), 7), zoom: [1.12, 1.04] },
  ],
  main_13_forest_inside: [
    { cast: seven(i => land('recursive_forest', 900 - i * 34, { y: 610 - i * 4, s: .78 * .58 ** i, a: 1 - i * .12 }), 4), glows: [lamp(840, 520, 200, GREEN)], me: { x: 300 }, them: { x: 500 }, zoom: [1, 1.24], focus: 820 },
    { me: { key: BACK, x: 840, y: 606, s: .5, from: { x: 420 } }, them: { x: 420 }, cast: [land('recursive_forest', 900)], glows: [lamp(880, 520, 220, GREEN)], zoom: [1.1, 1.3], focus: 820 },
    { me: { key: FACE, x: 640, s: 1.12, from: { x: 860 } }, them: { x: 960 }, shafts: [{ x: 640, a: .4 }], zoom: [1.16, 1.06] },
  ],
  main_14_every_branch: [
    { cast: [land('binary_tree_canopy', 640, { s: .84 })], me: { x: 240 }, them: { x: 1010 }, zoom: [1, 1.06] },
    { cast: [foe('boss/ent', 960, { fadeIn: true, dim: .25 })], me: { key: 'hero/you/guard', x: 320 }, them: { x: 540 }, dark: .34, zoom: [1.06, 1.12], focus: 720 },
    { cast: [foe('boss/dragon', 940, { fadeIn: true, dim: .3, s: .95 })], me: { x: 300 }, them: { x: 500 }, dark: .5, fx: ['embers'], glows: [lamp(940, 420, 340, RED, .5)], zoom: [1.08, 1.2], focus: 780 },
  ],
  main_15_rings_of_light: [
    { glows: [lamp(640, 560, 160, GOLD), lamp(640, 560, 360, GOLD, .5), lamp(640, 560, 620, GOLD, .35)], cast: [land('graph_wastes', 1060, { a: .9 })], zoom: [1.2, 1] },
    { cast: seven(i => foe('mob/skullswarm', 700 + i * 130, { s: .8, a: .8, fadeIn: true, y: 600 + (i % 2) * 24 }), 4), props: [{ key: 'lamppost', x: 560, y: 610, h: 1.7 }], me: { x: 260 }, them: { x: 430 }, dark: .5, glows: [lamp(560, 440, 180)], zoom: [1.04, 1.12] },
    { me: { key: BACK }, props: [{ key: 'signpost', x: 640, y: 612, h: 1.5 }], zoom: [1.1, 1.18] },
  ],
  main_16_already_paid: [
    { me: { key: BACK, x: 880, y: 640, from: { x: 220 } }, them: { x: 1060 }, glows: seven(i => lamp(220 + i * 104, 636, 70, GOLD, .9), 7), dark: .4, zoom: [1, 1.06] },
    { me: { key: FACE, x: 240, y: 640, from: { x: 880 } }, them: { x: 1000 }, glows: seven(i => lamp(220 + i * 104, 636, 90, GOLD, .9), 7), dark: .4, zoom: [1.06, 1.1] },
    { cast: [land('dp_ruins', 980)], glows: [lamp(980, 400, 300)], zoom: [1.08, 1.02], focus: 700 },
  ],
  main_17_the_climb: [
    { cast: [land('complexity_tower', 980, { s: .95 }), ...seven(i => foe('mob/plinthguard', 640 + (i % 4) * 90, { s: .5, y: 600 + (i >> 2) * 26, a: .85 }), 7)], me: { key: BACK, x: 260 }, them: { x: 440 }, dark: .3, zoom: [1.16, 1], lift: 40 },
    { cast: seven(i => ({ key: 'mob/chiselmite', x: 560 + (i % 4) * 150, y: 560 + (i >> 2) * 46, s: .8, seed: i, fadeIn: true }), 8), me: { x: 200 }, them: { x: 380 }, dark: .34, zoom: [1, 1.08] },
    { me: { key: FACE, x: 520, s: 1.1 }, shafts: [{ x: 520, a: .5, col: 'rgba(140,180,255,.5)' }], zoom: [1.2, 1.3], focus: 640, lift: 24 },
  ],
  main_18_sand_and_clock: [
    { cast: [land('coding_coliseum', 1000)], glows: [lamp(1000, 380, 300)], zoom: [1, 1.08], focus: 700 },
    { me: { key: 'hero/you/guard', x: 480 }, cast: [foe('mob/sanddervish', 1080, { a: .8 })], shafts: [{ x: 640, a: .5 }], zoom: [1.18, 1.24], focus: 620 },
    { me: { key: 'hero/you/strike', x: 760, from: { x: 360 } }, them: { x: 1020 }, fx: ['dust', 'embers'], zoom: [1.2, 1.08] },
  ],
  main_19_nothing_labelled: [
    { me: { key: BACK, x: 640 }, them: null, dark: .62, cast: [land('null_kings_castle', 960, { dim: .4 })], fx: ['index'], zoom: [1.12, 1] },
    { me: { key: BACK, x: 360 }, dark: .5, fx: ['index'], zoom: [1.06, 1.14], focus: 720 },
    { me: { key: FACE, x: 380 }, dark: .3, shafts: [{ x: 380, a: .4 }, { x: 900, a: .3 }], zoom: [1.12, 1.04] },
  ],
  main_20_what_it_was_for: [
    { me: { key: BACK, x: 420 }, dark: .5, cast: [{ key: 'king/open', x: 860, y: 620, s: 1, still: true, fadeIn: true, leave: 4.6, glow: GREEN }], fx: ['index', 'wash'], zoom: [1.04, 1.16], focus: 720 },
    { plate: 'standing_index', me: { key: HERO, x: 640 }, dark: .06, fx: ['index', 'free'], glows: [lamp(640, 360, 520, GREEN, .5)], zoom: [1.16, 1.02] },
    { plate: 'python_village', cut: true, me: { key: FACE, x: 640, s: 1.08 }, dark: 0, cast: ['byte', 'archivist', 'armorer', 'ranger', 'druid', 'oracle'].map((n, i) => ({ key: 'folk/' + n, x: [210, 340, 470, 810, 940, 1070][i], y: 622, s: .92, seed: i, from: { x: i < 3 ? -100 - i * 80 : 1400 + i * 60 } })), fx: ['dust', 'hearts'], shafts: [{ x: 640, a: .4 }], zoom: [1, 1.12] },
  ],
};
