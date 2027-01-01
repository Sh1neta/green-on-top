// Green on Top: the traffic simulation. Pure and deterministic: no DOM, no Date, no Math.random.
// Works as a browser script (window.GreenSim) and as a CommonJS module for node --test.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GreenSim = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DT = 1 / 30;
  // Every lane is a 1D track measured in world units from where it enters the screen.
  const GEO = {
    size: 720,
    stop: 296, // front bumper stops here
    zoneStart: 300, // crosswalk + box + far crosswalk
    zoneEnd: 420,
    exit: 760,
    loops: [
      { name: 'stop', a: 272, b: 296 },
      { name: 'queue', a: 176, b: 200 },
      { name: 'far', a: 64, b: 88 },
    ],
  };
  const KINDS = {
    car: { len: 22, vmax: 120, patience: 20, points: 10 },
    truck: { len: 38, vmax: 85, patience: 20, points: 15 },
    tram: { len: 84, vmax: 70, patience: 12, points: 40 },
  };
  const ACC = 150;
  const GAP = 6;
  const AMBER = 2;
  const ALL_RED = 1;
  const GREEN_HOLD = 1; // presses in the first second of green are ignored, so a double tap cannot cancel it
  const AMBER_COMMIT = 14; // on amber, a car this close to the stop line keeps going
  const PED = { patience: 24, speed: 34, path: 120, points: 10 };
  const HONK_AT = 0.4; // fraction of patience left when horns start
  const WIN_BONUS = 100;

  const GROUP_DEFS = {
    NS: { label: 'North-South', axis: 'v', lanes: ['N', 'S'] },
    EW: { label: 'East-West', axis: 'h', lanes: ['E', 'W'] },
    TRAM: { label: 'Tram', axis: 'h', lanes: ['T'] },
    WALK: { label: 'Walk', axis: 'all', lanes: [] },
  };

  // Groups conflict when their paths cross. The tram runs parallel to East-West, so those two may share green.
  function conflicts(a, b) {
    if (a === b) return false;
    const x = GROUP_DEFS[a].axis;
    const y = GROUP_DEFS[b].axis;
    return x === 'all' || y === 'all' || x !== y;
  }

  const LEVELS = [
    {
      id: 'quiet', name: 'Quiet Corner', duration: 75, growth: 0.6,
      rule: 'Two roads meet. Give each side its turn.',
      groups: ['NS', 'EW'], rates: { N: 0.25, S: 0.25, E: 0.35, W: 0.35 },
    },
    {
      id: 'school', name: 'School Lane', duration: 80, growth: 0.5,
      rule: 'Walkers wait at the corners. WALK holds every car.',
      groups: ['NS', 'EW', 'WALK'], rates: { N: 0.25, S: 0.25, E: 0.3, W: 0.3 }, pedRate: 0.3,
    },
    {
      id: 'tram', name: 'Tram Line', duration: 85, growth: 0.5,
      rule: 'A tram runs east on its own track. It can share green with East-West, never with North-South. Trams are impatient.',
      groups: ['NS', 'EW', 'TRAM'], rates: { N: 0.3, S: 0.3, E: 0.3, W: 0.3 }, tramEvery: 18,
    },
    {
      id: 'fog', name: 'Fog Bank', duration: 85, growth: 0.5,
      rule: 'Fog hides the far road. Read the sensor loops: the further back a loop lights up, the longer the queue.',
      groups: ['NS', 'EW', 'WALK'], rates: { N: 0.275, S: 0.275, E: 0.325, W: 0.325 }, pedRate: 0.25, fog: true,
    },
    {
      id: 'rush', name: 'Rush Hour', duration: 90, growth: 1.0,
      rule: 'Everything at once. Trucks are long and slow, and traffic keeps growing.',
      groups: ['NS', 'EW', 'TRAM', 'WALK'], rates: { N: 0.325, S: 0.325, E: 0.35, W: 0.35 },
      pedRate: 0.3, tramEvery: 20, truckShare: 0.25,
    },
  ];

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  // mulberry32 step on a state object, so a whole round stays plain JSON.
  function rand(st) {
    st.rng = (st.rng + 0x6d2b79f5) | 0;
    let t = st.rng;
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // The daily crossing: a date string like "2027-01-01" picks the rules and the seed.
  function dailyConfig(dateStr) {
    const st = { rng: hashString('daily:' + dateStr) };
    const groups = ['NS', 'EW'];
    const cfg = {
      id: 'daily-' + dateStr, name: 'Daily crossing ' + dateStr, duration: 90,
      growth: 0.4 + 0.4 * rand(st), groups, rates: {},
    };
    for (const l of ['N', 'S', 'E', 'W']) cfg.rates[l] = +(0.2 + 0.15 * rand(st)).toFixed(3);
    const notes = [];
    if (rand(st) < 0.5) { groups.push('TRAM'); cfg.tramEvery = 18 + Math.floor(rand(st) * 8); notes.push('a tram'); }
    if (rand(st) < 0.5) { groups.push('WALK'); cfg.pedRate = 0.25; notes.push('walkers'); }
    if (rand(st) < 0.3) { cfg.fog = true; notes.push('fog'); }
    if (rand(st) < 0.4) { cfg.truckShare = 0.2; notes.push('trucks'); }
    cfg.rule = 'Today: ' + (notes.length ? notes.join(', ') : 'just cars') + '. Same crossing for everyone today.';
    cfg.seed = hashString('seed:' + dateStr);
    return cfg;
  }

  function createRound(config, seed) {
    const groups = config.groups.map((id) => ({ id, state: 'red', timer: 0, redFor: ALL_RED, called: false }));
    const laneGroup = {};
    for (const g of groups) for (const l of GROUP_DEFS[g.id].lanes) laneGroup[l] = g.id;
    const lanes = {};
    for (const l of Object.keys(laneGroup)) lanes[l] = [];
    return {
      config, rng: seed | 0, t: 0, nextId: 1, groups, laneGroup, lanes, peds: [],
      score: 0, served: 0, status: 'running', reason: '',
      nextTram: config.tramEvery ? config.tramEvery * 0.5 : -1, events: [],
    };
  }

  function group(st, id) {
    return st.groups.find((g) => g.id === id);
  }

  function inZone(v) {
    return v.s > GEO.stop && v.s - KINDS[v.kind].len < GEO.zoneEnd;
  }

  function zoneClear(st, gid) {
    if (gid === 'WALK') return !st.peds.some((p) => p.state === 'walk');
    return GROUP_DEFS[gid].lanes.every((l) => !st.lanes[l].some(inZone));
  }

  function canGoGreen(st, id) {
    return st.groups.every((o) => !conflicts(o.id, id) || (o.state === 'red' && o.redFor >= ALL_RED && zoneClear(st, o.id)));
  }

  // Player input. Red: call green (pressing again keeps the call). Green held for GREEN_HOLD: turn it off.
  // A call turns conflicting greens to amber and drops their calls; the group goes green once the crossing is clear.
  function request(st, id) {
    const g = group(st, id);
    if (!g || st.status !== 'running') return;
    if (g.state === 'green') {
      if (g.timer < GREEN_HOLD) return;
      g.state = 'amber';
      g.timer = AMBER;
    } else if (g.state === 'red') {
      if (g.called) return;
      g.called = true;
      for (const o of st.groups) {
        if (!conflicts(o.id, id)) continue;
        o.called = false;
        if (o.state === 'green') { o.state = 'amber'; o.timer = AMBER; }
      }
    }
  }

  function updateSignals(st, dt) {
    for (const g of st.groups) {
      if (g.state === 'amber') {
        g.timer -= dt;
        if (g.timer <= 0) { g.state = 'red'; g.redFor = 0; g.timer = 0; }
      } else if (g.state === 'red') g.redFor += dt;
      else g.timer += dt;
    }
    for (const g of st.groups) {
      if (g.called && g.state === 'red' && canGoGreen(st, g.id)) {
        g.state = 'green'; g.called = false; g.timer = 0;
        st.events.push({ type: 'green', group: g.id });
      }
    }
  }

  function addVehicle(st, lane, kind) {
    const arr = st.lanes[lane];
    const tail = arr[arr.length - 1];
    const s = tail ? Math.min(0, tail.s - KINDS[tail.kind].len - GAP) : 0;
    const k = KINDS[kind];
    arr.push({ id: st.nextId++, kind, s, v: s < 0 ? 0 : k.vmax, patience: k.patience, honk: false });
  }

  function spawn(st, dt) {
    const cfg = st.config;
    const grow = 1 + (cfg.growth || 0) * (st.t / cfg.duration);
    for (const lane of ['N', 'S', 'E', 'W']) {
      if (!st.lanes[lane]) continue;
      if (rand(st) < cfg.rates[lane] * grow * dt) {
        const kind = cfg.truckShare && rand(st) < cfg.truckShare ? 'truck' : 'car';
        addVehicle(st, lane, kind);
      }
    }
    if (st.lanes.T && st.nextTram >= 0 && st.t >= st.nextTram) {
      addVehicle(st, 'T', 'tram');
      st.nextTram += cfg.tramEvery;
    }
    if (group(st, 'WALK') && rand(st) < cfg.pedRate * grow * dt) {
      const from = Math.floor(rand(st) * 4);
      const to = (from + (rand(st) < 0.5 ? 1 : 3)) % 4;
      st.peds.push({ id: st.nextId++, from, to, state: 'wait', p: 0, patience: PED.patience, honk: false });
    }
  }

  function drain(st, unit, max, dt, where) {
    unit.patience -= dt;
    if (!unit.honk && unit.patience < max * HONK_AT) {
      unit.honk = true;
      st.events.push({ type: 'honk', where });
    }
  }

  function moveVehicles(st, dt) {
    for (const lane of Object.keys(st.lanes)) {
      const g = group(st, st.laneGroup[lane]);
      const arr = st.lanes[lane];
      let leader = null;
      for (const car of arr) {
        const k = KINDS[car.kind];
        let limit = Infinity;
        if (car.s <= GEO.stop) {
          const pass = g.state === 'green' || (g.state === 'amber' && car.s > GEO.stop - AMBER_COMMIT && car.v > 0);
          if (!pass) limit = GEO.stop;
        }
        if (leader) limit = Math.min(limit, leader.s - KINDS[leader.kind].len - GAP);
        car.v = Math.min(k.vmax, car.v + ACC * dt);
        const ns = Math.max(car.s, Math.min(car.s + car.v * dt, limit));
        car.v = (ns - car.s) / dt;
        car.s = ns;
        if (car.v < 5) drain(st, car, k.patience, dt, lane);
        leader = car;
      }
      while (arr.length && arr[0].s - KINDS[arr[0].kind].len > GEO.exit) {
        const done = arr.shift();
        st.score += KINDS[done.kind].points;
        st.served++;
        st.events.push({ type: 'served', kind: done.kind });
      }
    }
  }

  function movePeds(st, dt) {
    const walk = group(st, 'WALK');
    if (!walk) return;
    for (const p of st.peds) {
      if (p.state === 'wait') {
        if (walk.state === 'green') p.state = 'walk';
        else drain(st, p, PED.patience, dt, 'corner');
      }
      if (p.state === 'walk') p.p = Math.min(1, p.p + (PED.speed * dt) / PED.path);
    }
    const before = st.peds.length;
    st.peds = st.peds.filter((p) => p.p < 1);
    const done = before - st.peds.length;
    st.score += done * PED.points;
    st.served += done;
  }

  const LANE_NAMES = { N: 'north', S: 'south', E: 'east', W: 'west', T: 'tram track' };

  function checkEnd(st) {
    for (const lane of Object.keys(st.lanes)) {
      const out = st.lanes[lane].find((c) => c.patience <= 0);
      if (out) {
        st.status = 'lost';
        st.reason = (out.kind === 'tram' ? 'The tram driver' : 'A driver from the ' + LANE_NAMES[lane]) + ' ran out of patience.';
        st.events.push({ type: 'lost' });
        return;
      }
    }
    if (st.peds.some((p) => p.patience <= 0)) {
      st.status = 'lost';
      st.reason = 'A walker ran out of patience.';
      st.events.push({ type: 'lost' });
      return;
    }
    if (st.t >= st.config.duration) {
      st.status = 'won';
      st.score += WIN_BONUS;
      st.events.push({ type: 'won' });
    }
  }

  // Advance one fixed tick. The UI calls this at DT; tests call it in a loop.
  function step(st, dt) {
    dt = dt || DT;
    if (st.status !== 'running') return st;
    st.events = [];
    st.t += dt;
    updateSignals(st, dt);
    spawn(st, dt);
    moveVehicles(st, dt);
    movePeds(st, dt);
    checkEnd(st);
    return st;
  }

  // Which sensor loops in a lane are covered by a vehicle right now.
  function loopState(st, lane) {
    return GEO.loops.map((lp) => st.lanes[lane].some((c) => c.s > lp.a && c.s - KINDS[c.kind].len < lp.b));
  }

  // Lowest patience fraction of anyone waiting: 1 is calm, 0 is lost.
  function worstPatience(st) {
    let w = 1;
    for (const lane of Object.keys(st.lanes)) for (const c of st.lanes[lane]) w = Math.min(w, c.patience / KINDS[c.kind].patience);
    for (const p of st.peds) w = Math.min(w, p.patience / PED.patience);
    return Math.max(0, w);
  }

  return {
    DT, GEO, KINDS, PED, GROUP_DEFS, LEVELS, AMBER, ALL_RED, GAP, GREEN_HOLD,
    conflicts, createRound, step, request, loopState, worstPatience, dailyConfig, hashString, inZone,
  };
});
