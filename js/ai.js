'use strict';
/* Global Domination 2 — AI leaders. Same rules and budget as the player: 2 actions each. */
var AI = (function () {
  const C = DATA.COSTS, PL = DATA.PAYLOADS, RS = DATA.RESEARCH;

  function rnd() { return Math.random(); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  // How much `n` wants to hit `t` right now.
  function hostility(n, t, strongestId) {
    if (!t.alive || t.id === n.id) return -1;
    if (n.pacts[t.id] && !(n.leader.personality === 'sneaky' && rnd() < 0.12)) return -1; // honor pact (sneaky may not)
    let h = (100 - (n.opinions[t.id] ?? 50));
    if (n.grudges[t.id]) h += 45;                      // retaliation
    if (t.id === strongestId) h += 25;                 // gang up on the leader
    if (t.isPlayer) h += 5;
    return h + rnd() * 20;
  }

  function pickTarget(n) {
    const st = Game.state;
    let strongest = -1, best = -1;
    for (const m of st.nations) {
      if (!m.alive || m.id === n.id) continue;
      const p = Game.powerScore(m);
      if (p > best) { best = p; strongest = m.id; }
    }
    let target = null, hb = 0;
    for (const m of st.nations) {
      const h = hostility(n, m, strongest);
      if (h > hb) { hb = h; target = m; }
    }
    return target;
  }

  function richestCity(t) {
    let bi = 0;
    t.cities.forEach((c, i) => { if (c.pop > t.cities[bi].pop) bi = i; });
    return bi;
  }

  function bestPayload(n) {
    const order = ['nuke25', 'nuke10', 'nuke5', 'bio', 'conv'];
    for (const k of order) {
      const p = PL[k];
      if ((!p.req || n.research[p.req]) && n.treasury >= p.cost + 200) return k;
    }
    return 'conv';
  }

  // Threat sensed from visible prepared vehicles pointed at the world.
  function visibleThreats(n) {
    const st = Game.state;
    let rockets = 0, planes = 0;
    for (const m of st.nations) {
      if (m.id === n.id || !m.alive) continue;
      if ((m.opinions?.[n.id] ?? 50) > 55 && !m.grudges[n.id]) continue; // probably not aimed at us
      for (const p of m.prepared) {
        if (p.type === 'rocket') rockets++;
        else if (p.type === 'bomber') planes++;
      }
    }
    const inbound = st.pendingStrikes.filter(s => s.target === n.id);
    for (const s of inbound) {
      if (s.via === 'rocket') rockets += 2;
      else if (s.via === 'bomber' || s.via === 'carrier') planes += 2;
    }
    const carriersInbound = st.carriers.filter(c => c.target === n.id && c.owner !== n.id).length;
    return { rockets, planes: planes + carriersInbound };
  }

  // One AI action. Returns a short description or null if it passed.
  async function act(n) {
    const st = Game.state;
    const A = Game.actions;
    const pers = n.leader.personality;
    const target = pickTarget(n);
    const threats = visibleThreats(n);
    const inc = Game.income(n);

    // 0) Desperation: blackmail the richest when broke.
    if (n.treasury < 400 && inc < 800 && target) {
      const richest = st.nations.filter(m => m.alive && m.id !== n.id).sort((a, b) => b.treasury - a.treasury)[0];
      if (richest) { await A.demand(n, richest.id); return 'demand'; }
    }

    // 1) Armed vehicle ready? Use it or lose it.
    const armed = n.prepared.find(p => p.round < st.round);
    if (armed && target) {
      const pay = bestPayload(n);
      const r = await A.launch(n, armed.type, pay, target.id, richestCity(target));
      if (r.ok) return 'launch';
    }

    // 2) Carrier in range? Strike.
    const car = st.carriers.find(c => c.owner === n.id && c.arrived && !c.struckThisRound);
    if (car && st.nations[car.target].alive && n.treasury > 500) {
      const r = await A.carrierStrike(n, car.id, bestPayload(n), richestCity(st.nations[car.target]));
      if (r.ok) return 'carrierStrike';
    }

    // 3) Defend against visible threats (defensive leaders are jumpy, others gamble).
    const jumpy = pers === 'defensive' ? 0.7 : 0.35;
    if (threats.rockets > 0 && !n.shieldRocket && rnd() < jumpy && n.treasury >= C.shieldRocket) {
      const r = await A.shield(n, 'rocket'); if (r.ok) return 'shield';
    }
    if (threats.planes > 0 && !n.shieldAir && rnd() < jumpy && n.treasury >= C.shieldAir) {
      const r = await A.shield(n, 'air'); if (r.ok) return 'shield';
    }

    // 3b) Enemy carrier bearing down on us? Try to sink it.
    const hostileCar = st.carriers.find(c => c.target === n.id && c.owner !== n.id);
    if (hostileCar && rnd() < 0.55 && n.treasury >= C.attackCarrier + 300) {
      const r = await A.attackCarrier(n, hostileCar.id); if (r.ok) return 'attackCarrier';
    }

    // 3c) Recapture a lost home resource site.
    const lost = st.sites.find(s => s.home === n.id && s.owner !== n.id);
    if (lost && rnd() < 0.5 && n.treasury >= C.gi) {
      const r = await A.gi(n, { site: lost.id }); if (r.ok) return 'gi-recapture';
    }

    // 4) Personality-weighted choice of a new move.
    const options = [];
    const add = (w, fn) => { if (w > 0) options.push({ w, fn }); };
    const t = target;
    const satReady = n.research.satellite && n.satCooldown <= 0 && n.treasury >= C.satShot + 500;

    if (t) {
      if (satReady) add(50, () => A.satellite(n, t.id, richestCity(t)));
      add(pers === 'aggressive' ? 30 : 12, () => A.prepare(n, pick(['rocket', 'bomber', 'rocket'])));
      add(pers === 'sneaky' ? 22 : 8, () => A.prepare(n, 'sub'));
      add(pers === 'aggressive' ? 22 : 9, () => A.gi(n, { nation: t.id, ci: richestCity(t) }));
      add(pers === 'aggressive' && n.treasury > C.carrier + 800 ? 14 : 4, () => A.buyCarrier(n, t.id));
      add(pers === 'sneaky' ? 26 : 10, () => A.spy(n, t.id));
      add(pers === 'sneaky' || pers === 'diplomatic' ? 20 : 8,
        () => A.propaganda(n, n.treasury > 3000 ? 1 : 0, t.id, richestCity(t)));
      // steal an enemy resource site
      const foreign = st.sites.filter(s => s.owner !== n.id && s.owner >= 0 && st.nations[s.owner].alive);
      if (foreign.length) add(pers === 'aggressive' ? 12 : 7, () => A.gi(n, { site: pick(foreign).id }));
      if ((n.opinions[t.id] ?? 50) < 35 && n.treasury > 1200) add(6, () => A.demand(n, t.id));
    }
    // diplomacy: befriend whoever likes us most (that we don't hate)
    const friend = st.nations.filter(m => m.alive && m.id !== n.id && !n.grudges[m.id])
      .sort((a, b) => (b.opinions[n.id] ?? 50) - (a.opinions[n.id] ?? 50))[0];
    if (friend) {
      add(pers === 'diplomatic' ? 24 : 6, () => A.gift(n, friend.id, n.treasury > 3500));
      add(pers === 'diplomatic' ? 12 : 4, () => A.mission(n, friend.id));
      if ((friend.opinions[n.id] ?? 50) >= 65 && !n.pacts[friend.id])
        add(pers === 'diplomatic' ? 30 : 10, () => A.pact(n, friend.id));
      const partnerId = Object.keys(n.pacts)[0];
      if (partnerId != null && t && Number(partnerId) !== t.id)
        add(pers === 'diplomatic' ? 10 : 4, () => A.pressure(n, Number(partnerId), t.id));
    }
    // development
    if (!n.researching) {
      const wanted = ['nuke5', 'defense', 'spytech', 'nuke10', 'vehicles', 'bio', 'nuke25', 'satellite']
        .filter(k => !n.research[k] && (!RS[k].req || n.research[RS[k].req]) && n.treasury >= RS[k].cost + 400);
      if (wanted.length) {
        const key = pers === 'defensive' && wanted.includes('defense') ? 'defense'
                  : pers === 'sneaky' && wanted.includes('spytech') ? 'spytech'
                  : wanted[0];
        add(pers === 'defensive' ? 26 : 14, () => A.research(n, key));
      }
    }
    add(pers === 'defensive' && n.antiSpy < 3 ? 14 : 3, () => A.antiSpy(n));

    // weighted pick; try up to 3 candidates in case one fails
    for (let attempt = 0; attempt < 3 && options.length; attempt++) {
      let sum = options.reduce((s, o) => s + o.w, 0);
      let roll = rnd() * sum, chosen = options[0], ci = 0;
      for (let i = 0; i < options.length; i++) { roll -= options[i].w; if (roll <= 0) { chosen = options[i]; ci = i; break; } }
      options.splice(ci, 1);
      const r = await chosen.fn();
      if (r && r.ok) return 'acted';
    }
    // fallback: hoard cash
    return null;
  }

  // Run all AI turns (called after the player's 2 actions).
  async function runTurns() {
    const st = Game.state;
    for (const n of st.nations) {
      if (st.over) return;
      if (n.isPlayer || !n.alive) continue;
      Game.Hooks.news('… ' + n.leader.name + ' (' + n.leader.country + ') is taking their turn …', 'turn');
      await Game.Hooks.sleep(500);
      for (let a = 0; a < 2; a++) {
        if (st.over || !n.alive) break;
        try { await act(n); } catch (e) { console.error('AI error', n.leader.id, e); }
        await Game.Hooks.sleep(650);
      }
    }
  }

  return { runTurns };
})();
if (typeof module !== 'undefined') module.exports = AI;
