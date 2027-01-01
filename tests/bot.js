const S = require('../src/sim.js');

// A simple greedy player: every second, serve the group whose waiters are closest to giving up.
function bot(st) {
  if (Math.round(st.t / S.DT) % 30 !== 0) return;
  let best = null;
  let bestUrg = -1;
  for (const g of st.groups) {
    let urg = 0;
    for (const l of S.GROUP_DEFS[g.id].lanes) {
      for (const c of st.lanes[l]) if (c.s <= S.GEO.stop) urg = Math.max(urg, 1 - c.patience / S.KINDS[c.kind].patience);
    }
    if (g.id === 'WALK') for (const p of st.peds) if (p.state === 'wait') urg = Math.max(urg, 1 - p.patience / S.PED.patience);
    if (urg > bestUrg) { bestUrg = urg; best = g; }
  }
  const green = st.groups.find((g) => g.state === 'green');
  if (best.state === 'red' && !best.called && (!green || green.timer > 2)) S.request(st, best.id);
  // the tram never conflicts with East-West, so call it whenever it is waiting and allowed
  const tram = st.groups.find((g) => g.id === 'TRAM');
  if (tram && tram.state === 'red' && !tram.called && st.lanes.T.length && S.conflicts(best.id, 'TRAM') === false) S.request(st, 'TRAM');
}

module.exports = bot;
