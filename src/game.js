// Green on Top: drawing, input, sound and menus. All rules live in sim.js.
(function () {
  'use strict';
  const S = window.GreenSim;
  const { GEO, KINDS, DT } = S;

  const canvas = document.getElementById('view');
  const ctx = canvas.getContext('2d');
  const overlay = document.getElementById('overlay');
  const signalsNav = document.getElementById('signals');
  const hud = {
    level: document.getElementById('hud-level'),
    score: document.getElementById('hud-score'),
    time: document.getElementById('hud-time'),
    patience: document.getElementById('hud-patience'),
  };
  const btnPause = document.getElementById('btn-pause');
  const btnMute = document.getElementById('btn-mute');
  const COLORS = { red: '#ef5b3c', amber: '#f4c430', green: '#2ec4b6', called: '#8fb8ff', off: '#2a2e36' };
  const BODY = ['#d9dde4', '#8ab4f8', '#c3a6ff', '#f6a6b2', '#a8e6a1', '#ffd28a'];

  // ---------- saved progress ----------
  const KEY = 'green-on-top.v1';
  let save = { unlocked: 1, best: {}, daily: {} };
  try { Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { /* private mode: play without saving */ }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } }

  function today() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  // ---------- sound ----------
  let audio = null;
  let muted = false;
  let lastHorn = 0;
  function tone(freq, len, type, vol, delay) {
    if (muted || !audio) return;
    const t = audio.currentTime + (delay || 0);
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(audio.destination);
    o.start(t); o.stop(t + len);
  }
  function horn() {
    const now = performance.now();
    if (now - lastHorn < 250) return;
    lastHorn = now;
    tone(370, 0.16, 'square', 0.04); tone(466, 0.16, 'square', 0.03);
  }
  function wakeAudio() {
    if (!audio && window.AudioContext) audio = new AudioContext();
    if (audio && audio.state === 'suspended') audio.resume();
  }

  // ---------- round state ----------
  let cfg = S.LEVELS[0];
  let levelIndex = 0; // -1 for the daily crossing
  let seed = 1;
  let round = S.createRound(cfg, seed);
  let screen = 'menu';
  let buttons = [];

  function start(index) {
    wakeAudio();
    levelIndex = index;
    if (index < 0) { cfg = S.dailyConfig(today()); seed = cfg.seed; }
    else { cfg = S.LEVELS[index]; seed = (Math.random() * 2 ** 31) | 0; }
    round = S.createRound(cfg, seed);
    buildSignalButtons();
    screen = 'play';
    overlay.hidden = true;
    hud.level.textContent = cfg.name;
    showIntro();
  }

  // A short pause card with the crossing's rule before the clock starts.
  function showIntro() {
    screen = 'intro';
    overlay.hidden = false;
    overlay.innerHTML = '';
    overlay.append(el('h2', cfg.name), el('p', cfg.rule), el('p', 'Press a signal button (or its number key) to call green. Cars already in the crossing must clear first. Press a green group again to turn it red.'));
    const go = el('button', 'Start', 'primary');
    go.onclick = () => { screen = 'play'; overlay.hidden = true; };
    overlay.append(go);
    go.focus();
  }

  function el(tag, text, cls) {
    const e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }

  function showMenu() {
    screen = 'menu';
    overlay.hidden = false;
    overlay.innerHTML = '';
    overlay.append(el('h2', 'Green on Top'));
    overlay.append(el('p', 'Run a street crossing. Switch the lights, let the crossing clear, watch the sensor loops. If anyone runs out of patience, the round is lost.'));
    const grid = el('div', null, 'levels');
    S.LEVELS.forEach((lv, i) => {
      const b = el('button');
      b.append(el('span', (i + 1) + '. ' + lv.name));
      const best = save.best[lv.id];
      b.append(el('small', i < save.unlocked ? (best ? 'best ' + best : 'not cleared yet') : 'clear the one before'));
      b.disabled = i >= save.unlocked;
      b.onclick = () => start(i);
      grid.append(b);
    });
    const d = el('button', null, 'primary');
    const best = save.daily[today()];
    d.append(el('span', 'Daily crossing'), el('small', today() + (best ? ' - best ' + best : '')));
    d.onclick = () => start(-1);
    grid.append(d);
    overlay.append(grid);
    overlay.append(el('p', 'Keys: 1-4 signals, P pause, R restart, M sound. Signals: square = stop (top), diamond = changing (middle), circle = go (bottom).', 'help'));
    const first = grid.querySelector('button:not(:disabled)');
    if (first) first.focus();
  }

  function showEnd() {
    screen = 'end';
    const won = round.status === 'won';
    const id = levelIndex < 0 ? null : cfg.id;
    let record = false;
    if (id) {
      if (!save.best[id] || round.score > save.best[id]) { save.best[id] = round.score; record = true; }
      if (won) save.unlocked = Math.max(save.unlocked, Math.min(S.LEVELS.length, levelIndex + 2));
    } else {
      const k = today();
      if (!save.daily[k] || round.score > save.daily[k]) { save.daily[k] = round.score; record = true; }
    }
    persist();
    overlay.hidden = false;
    overlay.innerHTML = '';
    overlay.append(el('h2', won ? 'Crossing cleared' : 'Round lost'));
    overlay.append(el('p', won ? 'Everyone got through. +100 bonus.' : round.reason));
    overlay.append(el('p', 'Score ' + round.score + ' - ' + round.served + ' through' + (record ? ' - new best' : '')));
    const row = el('div', null, 'tools');
    const again = el('button', 'Play again (R)');
    again.onclick = () => start(levelIndex);
    row.append(again);
    if (won && levelIndex >= 0 && levelIndex < S.LEVELS.length - 1) {
      const next = el('button', 'Next crossing', 'primary');
      next.onclick = () => start(levelIndex + 1);
      row.append(next);
    }
    const menu = el('button', 'Crossings');
    menu.onclick = showMenu;
    row.append(menu);
    overlay.append(row);
    (row.querySelector('.primary') || again).focus();
  }

  function setPaused(p) {
    if (p && screen === 'play') {
      screen = 'paused';
      overlay.hidden = false;
      overlay.innerHTML = '';
      const r = el('button', 'Resume (P)', 'primary');
      r.onclick = () => setPaused(false);
      overlay.append(el('h2', 'Paused'), el('p', cfg.rule), r);
      r.focus();
    } else if (!p && screen === 'paused') {
      screen = 'play';
      overlay.hidden = true;
    }
  }

  // ---------- signal buttons ----------
  function lampSvg(state) {
    const c = COLORS[state === 'called' ? 'called' : state];
    if (state === 'green') return `<svg class="lamp" viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="11" fill="${c}"/></svg>`;
    if (state === 'amber') return `<svg class="lamp" viewBox="0 0 26 26" aria-hidden="true"><path d="M13 1 25 13 13 25 1 13Z" fill="${c}"/></svg>`;
    if (state === 'called') return `<svg class="lamp" viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="10" fill="none" stroke="${c}" stroke-width="3" stroke-dasharray="4 3"/></svg>`;
    return `<svg class="lamp" viewBox="0 0 26 26" aria-hidden="true"><rect x="2" y="2" width="22" height="22" fill="${c}"/></svg>`;
  }
  const STATE_TEXT = { red: 'stop', amber: 'changing', green: 'go', called: 'called' };
  const STATE_SPOKEN = { ...STATE_TEXT, called: 'called, waiting for the crossing to clear' };

  function buildSignalButtons() {
    signalsNav.innerHTML = '';
    buttons = round.groups.map((g, i) => {
      const b = el('button');
      b.type = 'button';
      b.onclick = () => { wakeAudio(); if (screen === 'play') S.request(round, g.id); };
      b.dataset.group = g.id;
      signalsNav.append(b);
      return { b, g: g.id, key: i + 1, shown: '' };
    });
    updateButtons();
    fitStage();
  }

  // The stage is square, so cap its width by the height left once the HUD and (in portrait) the buttons are placed.
  const stage = canvas.parentElement;
  const main = stage.parentElement;
  function fitStage() {
    stage.style.width = '';
    const r = stage.getBoundingClientRect();
    const beside = getComputedStyle(main).display === 'grid'; // short landscape: buttons sit to the right
    const below = beside ? 0 : main.getBoundingClientRect().bottom - r.bottom;
    const room = innerHeight - (r.top + scrollY) - below - 8; // 8 = body padding
    stage.style.width = Math.floor(Math.max(200, Math.min(r.width, room))) + 'px';
  }
  addEventListener('resize', fitStage);
  const refit = new ResizeObserver(fitStage); // level name, score or a button label can change their height
  refit.observe(document.querySelector('.hud'));
  refit.observe(signalsNav);

  function groupLook(g) {
    return g.state === 'red' && g.called ? 'called' : g.state;
  }

  function updateButtons() {
    for (const btn of buttons) {
      const g = round.groups.find((x) => x.id === btn.g);
      const look = groupLook(g);
      if (btn.shown === look) continue;
      btn.shown = look;
      btn.b.className = look;
      btn.b.innerHTML = lampSvg(look) + `<span class="txt"><span>${S.GROUP_DEFS[g.id].label} <kbd>${btn.key}</kbd></span><span class="state">${STATE_TEXT[look]}</span></span>`;
      btn.b.setAttribute('aria-label', `${S.GROUP_DEFS[g.id].label}, key ${btn.key}, ${STATE_SPOKEN[look]}`);
    }
  }

  // ---------- input ----------
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k >= '1' && k <= '9') {
      const btn = buttons[+k - 1];
      if (btn && screen === 'play') { wakeAudio(); S.request(round, btn.g); }
    } else if (k === 'p' || k === ' ' || k === 'escape') {
      if (k === ' ' && document.activeElement && document.activeElement.tagName === 'BUTTON' && screen !== 'play') return;
      e.preventDefault();
      if (screen === 'play') setPaused(true);
      else if (screen === 'paused') setPaused(false);
    } else if (k === 'm') {
      toggleMute();
    } else if (k === 'r' && (screen === 'play' || screen === 'paused' || screen === 'end')) {
      start(levelIndex);
    }
  });
  btnPause.onclick = () => setPaused(screen === 'play');
  btnMute.onclick = toggleMute;
  document.getElementById('btn-menu').onclick = showMenu;
  document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });
  function toggleMute() {
    muted = !muted;
    btnMute.innerHTML = (muted ? 'Sound off' : 'Sound on') + ' <kbd>M</kbd>';
  }

  // ---------- drawing ----------
  function lanePos(lane, s) {
    switch (lane) {
      case 'N': return { x: 340, y: s, dx: 0, dy: 1 };
      case 'S': return { x: 380, y: GEO.size - s, dx: 0, dy: -1 };
      case 'W': return { x: s, y: 380, dx: 1, dy: 0 };
      case 'E': return { x: GEO.size - s, y: 340, dx: -1, dy: 0 };
      default: return { x: s, y: 360, dx: 1, dy: 0 };
    }
  }

  const HEADS = { N: [300, 236], S: [420, 444], W: [236, 420], E: [484, 236], T: [252, 292] };

  function lamp(shape, x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    if (shape === 'square') ctx.rect(x - r, y - r, r * 2, r * 2);
    else if (shape === 'diamond') { ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); }
    else ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawHead(x, y, g, label) {
    ctx.fillStyle = '#0c0d10';
    ctx.fillRect(x - 9, y - 27, 18, 54);
    lamp('square', x, y - 17, 6, g.state === 'red' ? COLORS.red : COLORS.off);
    lamp('diamond', x, y, 7, g.state === 'amber' ? COLORS.amber : COLORS.off);
    lamp('circle', x, y + 17, 6, g.state === 'green' ? COLORS.green : COLORS.off);
    if (g.called && g.state === 'red') {
      ctx.strokeStyle = COLORS.called; ctx.setLineDash([3, 3]); ctx.lineWidth = 2;
      ctx.strokeRect(x - 12, y - 30, 24, 60); ctx.setLineDash([]);
    }
    ctx.fillStyle = '#eef1f5';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y + 40);
  }

  function drawRoads(hasTram, hasWalk) {
    ctx.fillStyle = '#2f3b2f';
    ctx.fillRect(0, 0, 720, 720);
    ctx.fillStyle = '#4a4f57'; // pavements
    ctx.fillRect(290, 0, 140, 720); ctx.fillRect(0, 290, 720, 140);
    ctx.fillStyle = '#30343b'; // asphalt
    ctx.fillRect(320, 0, 80, 720); ctx.fillRect(0, 320, 720, 80);
    ctx.strokeStyle = '#c9ccd1'; ctx.lineWidth = 2; ctx.setLineDash([14, 12]);
    ctx.beginPath();
    ctx.moveTo(360, 0); ctx.lineTo(360, 296); ctx.moveTo(360, 424); ctx.lineTo(360, 720);
    if (!hasTram) { ctx.moveTo(0, 360); ctx.lineTo(296, 360); ctx.moveTo(424, 360); ctx.lineTo(720, 360); }
    ctx.stroke(); ctx.setLineDash([]);
    // stop lines
    ctx.fillStyle = '#eef1f5';
    ctx.fillRect(320, 294, 40, 4); ctx.fillRect(360, 422, 40, 4);
    ctx.fillRect(294, 360, 4, 40); ctx.fillRect(422, 320, 4, 40);
    if (hasWalk) {
      ctx.fillStyle = 'rgba(238,241,245,0.55)';
      for (let i = 0; i < 8; i++) {
        const o = 323 + i * 10;
        ctx.fillRect(o, 302, 5, 14); ctx.fillRect(o, 404, 5, 14);
        ctx.fillRect(302, o, 14, 5); ctx.fillRect(404, o, 14, 5);
      }
    }
    if (hasTram) {
      ctx.strokeStyle = '#8a8f98'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, 354); ctx.lineTo(720, 354); ctx.moveTo(0, 366); ctx.lineTo(720, 366); ctx.stroke();
    }
  }

  function drawLoops() {
    for (const lane of ['N', 'S', 'E', 'W']) {
      if (!round.lanes[lane]) continue;
      const on = S.loopState(round, lane);
      GEO.loops.forEach((lp, i) => {
        const a = lanePos(lane, lp.a);
        const b = lanePos(lane, lp.b);
        const horiz = a.dy === 0;
        const x = horiz ? Math.min(a.x, b.x) : a.x - 14;
        const y = horiz ? a.y - 14 : Math.min(a.y, b.y);
        const w = horiz ? Math.abs(a.x - b.x) : 28;
        const h = horiz ? 28 : Math.abs(a.y - b.y);
        ctx.lineWidth = on[i] ? 3 : 1.5;
        ctx.setLineDash(on[i] ? [] : [4, 4]);
        ctx.strokeStyle = on[i] ? COLORS.amber : '#7b828e';
        ctx.strokeRect(x, y, w, h);
        ctx.setLineDash([]);
        if (on[i]) {
          ctx.fillStyle = 'rgba(244,196,48,0.25)'; ctx.fillRect(x, y, w, h);
          ctx.fillStyle = COLORS.amber;
          ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, 4, 0, Math.PI * 2); ctx.fill();
        }
      });
    }
  }

  function drawVehicle(lane, c) {
    const k = KINDS[c.kind];
    const mid = lanePos(lane, c.s - k.len / 2);
    const width = c.kind === 'tram' ? 14 : c.kind === 'truck' ? 20 : 17;
    ctx.save();
    ctx.translate(mid.x, mid.y);
    ctx.rotate(Math.atan2(mid.dy, mid.dx));
    ctx.fillStyle = c.kind === 'tram' ? '#e9e2c8' : c.kind === 'truck' ? '#b8c0cc' : BODY[c.id % BODY.length];
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-k.len / 2, -width / 2, k.len, width, 4); else ctx.rect(-k.len / 2, -width / 2, k.len, width);
    ctx.fill();
    ctx.fillStyle = '#1b1e24'; // windscreen shows the heading
    ctx.fillRect(k.len / 2 - 8, -width / 2 + 3, 4, width - 6);
    if (c.kind === 'tram') for (let x = -k.len / 2 + 8; x < k.len / 2 - 12; x += 14) ctx.fillRect(x, -4, 8, 8);
    // patience bar along the roof: it shrinks as patience runs out
    const f = Math.max(0, c.patience / k.patience);
    ctx.fillStyle = '#1b1e24'; ctx.fillRect(-k.len / 2 + 2, -1.5, k.len - 12, 3);
    ctx.fillStyle = f < 0.4 ? COLORS.red : COLORS.green; ctx.fillRect(-k.len / 2 + 2, -1.5, (k.len - 12) * f, 3);
    if (c.honk) { // horn: zigzag lines ahead of the bumper
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
      const t = (round.t * 8) % 1;
      ctx.beginPath();
      for (const side of [-1, 1]) {
        ctx.moveTo(k.len / 2 + 3, side * 4);
        ctx.lineTo(k.len / 2 + 8 + t * 4, side * 9);
        ctx.lineTo(k.len / 2 + 12 + t * 4, side * 5);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  const SIDES = { '0-1': [[292, 309], [428, 309]], '1-2': [[411, 292], [411, 428]], '2-3': [[428, 411], [292, 411]], '0-3': [[309, 292], [309, 428]] };
  function pedPos(p) {
    const lo = Math.min(p.from, p.to);
    const hi = Math.max(p.from, p.to);
    const ends = SIDES[lo + '-' + hi];
    const a = ends[p.from === lo ? 0 : 1];
    const b = ends[p.from === lo ? 1 : 0];
    if (p.state === 'wait') { // step back onto the pavement, spread out a little
      const dx = Math.sign(a[0] - b[0]);
      const dy = Math.sign(a[1] - b[1]);
      const j = (p.id % 5) * 5 - 10;
      return [a[0] + dx * 10 + (dx === 0 ? j : 0), a[1] + dy * 10 + (dy === 0 ? j : 0)];
    }
    return [a[0] + (b[0] - a[0]) * p.p, a[1] + (b[1] - a[1]) * p.p];
  }

  function drawPeds() {
    for (const p of round.peds) {
      const [x, y] = pedPos(p);
      ctx.fillStyle = '#f2efe9';
      ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
      const f = Math.max(0, p.patience / S.PED.patience);
      ctx.strokeStyle = f < 0.4 ? COLORS.red : COLORS.green; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f); ctx.stroke();
      if (p.honk && p.state === 'wait') {
        ctx.fillStyle = '#ffffff'; ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.fillText('!', x + 10, y - 10);
      }
    }
  }

  function drawFog() {
    ctx.fillStyle = 'rgba(150,158,170,0.97)';
    ctx.beginPath();
    ctx.rect(0, 0, 720, 720);
    ctx.rect(222, 222, 276, 276); // clear window around the crossing
    ctx.fill('evenodd');
  }

  function draw() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const want = Math.round(720 * dpr);
    if (canvas.width !== want) { canvas.width = want; canvas.height = want; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const hasTram = !!round.lanes.T;
    const walk = round.groups.find((g) => g.id === 'WALK');
    drawRoads(hasTram, !!walk);
    drawLoops();
    for (const lane of Object.keys(round.lanes)) for (const c of round.lanes[lane]) drawVehicle(lane, c);
    drawPeds();
    if (cfg.fog) { drawFog(); drawLoops(); }
    round.groups.forEach((g, i) => {
      const label = String(i + 1);
      if (g.id === 'WALK') {
        for (const [x, y] of [[276, 276], [444, 276], [444, 444], [276, 444]]) {
          ctx.fillStyle = '#0c0d10'; ctx.fillRect(x - 10, y - 10, 20, 20);
          lamp(g.state === 'green' ? 'circle' : g.state === 'amber' ? 'diamond' : 'square', x, y, 6, COLORS[g.state]);
          ctx.fillStyle = '#eef1f5'; ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(label, x, y + 18);
        }
      } else {
        for (const lane of S.GROUP_DEFS[g.id].lanes) drawHead(HEADS[lane][0], HEADS[lane][1], g, label);
      }
    });
  }

  function updateHud() {
    hud.score.textContent = round.score;
    hud.time.textContent = Math.max(0, Math.ceil(cfg.duration - round.t));
    const w = S.worstPatience(round);
    hud.patience.style.width = Math.round(w * 100) + '%';
    hud.patience.className = w < 0.4 ? 'low' : '';
    updateButtons();
  }

  // ---------- loop: fixed simulation steps, drawing every frame ----------
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (screen === 'play') {
      acc += dt;
      while (acc >= DT) {
        S.step(round);
        acc -= DT;
        for (const ev of round.events) {
          if (ev.type === 'honk') { if (ev.where === 'corner') tone(880, 0.06, 'sine', 0.05); else horn(); }
          else if (ev.type === 'green') tone(660, 0.05, 'sine', 0.03);
        }
        if (round.status !== 'running') {
          if (round.status === 'won') { tone(523, 0.15, 'triangle', 0.08); tone(659, 0.15, 'triangle', 0.08, 0.15); tone(784, 0.25, 'triangle', 0.08, 0.3); }
          else { tone(300, 0.3, 'sawtooth', 0.05); tone(200, 0.4, 'sawtooth', 0.05, 0.25); }
          acc = 0;
          showEnd();
          break;
        }
      }
    } else acc = 0;
    draw();
    updateHud();
    requestAnimationFrame(frame);
  }

  hud.level.textContent = cfg.name;
  buildSignalButtons();
  showMenu();
  requestAnimationFrame(frame);
})();
