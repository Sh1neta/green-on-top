const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/sim.js');

const bot = require('./bot.js');

function run(cfg, seed, player, onStep) {
  const st = S.createRound(cfg, seed);
  while (st.status === 'running') {
    if (player) player(st);
    S.step(st);
    if (onStep) onStep(st);
  }
  return st;
}

function checkInvariants(st) {
  // 1. no two conflicting groups are ever non-red at the same time
  const live = st.groups.filter((g) => g.state !== 'red');
  for (const a of live) for (const b of live) assert.ok(!S.conflicts(a.id, b.id), `conflict ${a.id}+${b.id} at t=${st.t}`);
  // 2. cars in a lane never overlap
  for (const lane of Object.keys(st.lanes)) {
    const arr = st.lanes[lane];
    for (let i = 1; i < arr.length; i++) {
      const lead = arr[i - 1];
      const gap = lead.s - S.KINDS[lead.kind].len - arr[i].s;
      assert.ok(gap >= -1e-9, `overlap in ${lane} at t=${st.t}: ${gap}`);
    }
  }
  // 3. vehicles from conflicting groups are never inside the crossing together, nor with walkers
  const inside = new Set();
  for (const lane of Object.keys(st.lanes)) if (st.lanes[lane].some(S.inZone)) inside.add(st.laneGroup[lane]);
  if (st.peds.some((p) => p.state === 'walk')) inside.add('WALK');
  for (const a of inside) for (const b of inside) assert.ok(!S.conflicts(a, b), `${a} and ${b} in the crossing at t=${st.t}`);
}

const ALL = [...S.LEVELS, S.dailyConfig('2027-01-01'), S.dailyConfig('2027-03-15')];

test('invariants hold for every crossing under the bot and under button mashing', () => {
  for (const cfg of ALL) {
    for (let seed = 1; seed <= 6; seed++) {
      run(cfg, seed, bot, checkInvariants);
      const mash = { rng: seed * 7 };
      run(cfg, seed, (st) => {
        mash.rng = (mash.rng * 1103515245 + 12345) >>> 0;
        if (mash.rng % 9 === 0) S.request(st, st.groups[mash.rng % st.groups.length].id);
      }, checkInvariants);
    }
  }
});

test('same seed gives the same round, different seed a different one', () => {
  const inputs = (st) => { if (Math.round(st.t / S.DT) % 97 === 0) S.request(st, st.groups[Math.round(st.t) % st.groups.length].id); };
  for (const cfg of ALL) {
    const a = run(cfg, 42, inputs);
    const b = run(cfg, 42, inputs);
    assert.deepEqual(a, b);
    const c = run(cfg, 43, inputs);
    assert.notDeepEqual(a.lanes, c.lanes);
  }
});

test('doing nothing loses the round with a reason', () => {
  for (const cfg of S.LEVELS) {
    const st = run(cfg, 5, null);
    assert.equal(st.status, 'lost');
    assert.match(st.reason, /patience/);
    assert.ok(st.t < cfg.duration);
  }
});

test('every crossing can be won by a simple greedy player', () => {
  for (const cfg of ALL) {
    let wins = 0;
    for (let seed = 1; seed <= 6; seed++) if (run(cfg, seed, bot).status === 'won') wins++;
    assert.ok(wins >= 4, `${cfg.name}: bot won only ${wins}/6`);
  }
});

test('green waits until the crossing is clear and the all-red time has passed', () => {
  const st = S.createRound(S.LEVELS[0], 1);
  S.request(st, 'NS');
  S.step(st);
  assert.equal(st.groups[0].state, 'green');
  S.request(st, 'EW'); // calls EW, turns NS amber
  assert.equal(st.groups[0].state, 'amber');
  let t = 0;
  while (st.groups[1].state !== 'green') { S.step(st); t += S.DT; }
  assert.ok(t >= S.AMBER + S.ALL_RED - 1e-6, `EW went green after ${t}s`);
});

test('tram and East-West can be green together, tram and North-South cannot', () => {
  const st = S.createRound(S.LEVELS[2], 1);
  S.request(st, 'EW');
  S.request(st, 'TRAM');
  S.step(st);
  assert.deepEqual(st.groups.map((g) => g.state), ['red', 'green', 'green']);
  S.request(st, 'NS');
  assert.deepEqual(st.groups.map((g) => g.state), ['red', 'amber', 'amber']);
});

test('daily crossing is stable per date and differs between dates', () => {
  assert.deepEqual(S.dailyConfig('2027-05-05'), S.dailyConfig('2027-05-05'));
  assert.notDeepEqual(S.dailyConfig('2027-05-05'), S.dailyConfig('2027-05-06'));
});

test('sensor loops report the queue length', () => {
  const st = S.createRound({ ...S.LEVELS[0], rates: { N: 0, S: 0, E: 0, W: 0 } }, 3);
  for (let i = 0; i < 6; i++) st.lanes.W.push({ id: 100 + i, kind: 'car', s: -30 * i, v: 0, patience: 20, honk: false });
  for (let i = 0; i < 150; i++) S.step(st);
  assert.deepEqual(S.loopState(st, 'W'), [true, true, false], 'six waiting cars cover the stop and queue loops');
  assert.deepEqual(S.loopState(st, 'E'), [false, false, false]);
});

test('a double press does not cancel your own green', () => {
  const st = S.createRound(S.LEVELS[0], 1);
  S.request(st, 'NS');
  S.request(st, 'NS'); // same tick: must stay called
  S.step(st);
  assert.equal(st.groups[0].state, 'green');
  for (let i = 0; i < 3; i++) S.step(st); // 0.1 s later: second tap of a double tap
  S.request(st, 'NS');
  assert.equal(st.groups[0].state, 'green', 'a fresh green ignores a quick second press');
  for (let i = 0; i < 60; i++) S.step(st);
  S.request(st, 'NS'); // a deliberate later press still turns it off
  assert.equal(st.groups[0].state, 'amber');
});
