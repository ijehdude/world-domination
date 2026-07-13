'use strict';
/* Global Domination 2 — core engine: state, economy, actions, resolution, win/lose.
   DOM-free: all presentation goes through Game.Hooks (overridden by ui.js, stubbed in tests). */
var Game = (function () {
  const C = DATA.COSTS, PL = DATA.PAYLOADS, RS = DATA.RESEARCH;

  const Hooks = {
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    news: (msg, cls) => {},
    anim: async (type, opts) => {},          // returns when animation done
    sound: name => {},
    askPlayerDemand: async (fromNation, amount) => false, // pay?
    refresh: () => {},
    gameOver: (won, title, text) => {},
  };

  let state = null;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function money(n) { return '$' + Math.round(n).toLocaleString('en-US'); }

  // ---------- setup ----------
  function newGame(enemyLeaders) {
    const leaders = [DATA.PLAYER_LEADER].concat(enemyLeaders);
    const nations = leaders.map((leader, slot) => {
      const s = DATA.SLOTS[slot];
      return {
        id: slot, leader, isPlayer: slot === 0, alive: true,
        treasury: DATA.START_TREASURY,
        cities: DATA.CITY_OFFSETS.map((o, i) => ({
          name: DATA.cityName(slot, i, leader.country),
          x: s.cx + o[0] * s.r, y: s.cy + o[1] * s.r,
          pop: DATA.START_POPS[i],
        })),
        prepared: [],            // {type, round} usable when state.round > round
        shieldAir: false, shieldRocket: false,
        antiSpy: 0,
        research: {},            // key -> true
        researching: null,       // {key, left}
        satCooldown: 0,
        opinions: {},            // otherId -> 0..100
        pacts: {},               // otherId -> true
        intel: {},               // targetId -> expires round
        grudges: {},             // otherId -> rounds remaining
      };
    });
    for (const n of nations) for (const m of nations) if (n !== m) n.opinions[m.id] = 50;

    const sites = [];
    DATA.SLOTS.forEach((s, slot) => {
      DATA.SITE_OFFSETS.forEach((o, i) => {
        sites.push({
          id: sites.length, type: DATA.SITE_TYPES[i],
          x: s.cx + o[0] * s.r, y: s.cy + o[1] * s.r,
          owner: slot, home: slot,
        });
      });
    });

    state = {
      round: 1, nations, sites, carriers: [], nextCarrierId: 1,
      pendingStrikes: [],       // {attacker, target, ci, via, payload}
      actionsLeft: 2,
      majorityCount: {}, majorityHolder: -1,
      log: [], over: false, busy: false,
    };
    news('Turn 1 — the world holds its breath. ' + DATA.PLAYER_LEADER.country + ' enters the stage.');
    return state;
  }

  // ---------- economy ----------
  function totalPop(n) { return n.cities.reduce((s, c) => s + c.pop, 0); }
  function sitesOf(n) { return state.sites.filter(s => s.owner === n.id); }
  function income(n) {
    if (!n.alive) return 0;
    let inc = totalPop(n) * DATA.TAX_PER_MILLION;
    for (const s of sitesOf(n)) inc += DATA.SITE_INFO[s.type].income;
    return Math.round(inc);
  }
  function powerScore(n) {
    return Math.round(totalPop(n) * 60 + n.treasury * 0.5 + income(n) +
      n.prepared.length * 500 + Object.keys(n.research).length * 700 +
      state.carriers.filter(c => c.owner === n.id).length * 1500);
  }
  function spend(n, amount) {
    if (n.treasury < amount) return false;
    n.treasury -= amount;
    return true;
  }

  function news(msg, cls) {
    state.log.push({ round: state.round, msg, cls: cls || '' });
    Hooks.news(msg, cls);
  }

  function nationCenter(n) { const s = DATA.SLOTS[n.id]; return { x: s.cx, y: s.cy }; }

  // ---------- opinion & diplomacy helpers ----------
  function bumpOpinion(holder, about, delta) {
    const n = state.nations[holder];
    if (holder === about) return;
    n.opinions[about] = Math.max(0, Math.min(100, (n.opinions[about] || 50) + delta));
  }
  function breakPactIfAny(a, b) {
    const na = state.nations[a], nb = state.nations[b];
    if (na.pacts[b] || nb.pacts[a]) {
      delete na.pacts[b]; delete nb.pacts[a];
      bumpOpinion(b, a, -30);
      news('💔 ' + na.leader.name + ' BREAKS the non-aggression pact with ' + nb.leader.name + '!', 'bad');
    }
  }
  function registerAttack(attacker, victim, severity) {
    breakPactIfAny(attacker, victim);
    bumpOpinion(victim, attacker, -severity);
    state.nations[victim].grudges[attacker] = 3;
    // world disapproval for heavy weapons
    if (severity >= 25) for (const n of state.nations) {
      if (n.id !== attacker && n.id !== victim) bumpOpinion(n.id, attacker, -5);
    }
  }

  // ---------- damage ----------
  async function damageCity(attackerId, targetId, ci, payload, via) {
    const tn = state.nations[targetId];
    const city = tn.cities[ci];
    let killed;
    if (payload.bio) killed = Math.max(0.4, city.pop * PL.bio.pct * rnd(0.8, 1.2));
    else killed = rnd(payload.dmg[0], payload.dmg[1]);
    killed = Math.min(city.pop, killed);
    city.pop = Math.round((city.pop - killed) * 100) / 100;
    tn.treasury = Math.max(0, tn.treasury - Math.round(killed * 60));
    const at = { x: city.x, y: city.y };
    if (payload.nuke) { Hooks.sound('nuke'); await Hooks.anim('nuke', at); }
    else if (payload.bio) { Hooks.sound('boom'); await Hooks.anim('bio', at); }
    else { Hooks.sound('boom'); await Hooks.anim('explosion', at); }
    news('💥 ' + city.name + ' (' + tn.leader.country + ') hit by ' + payload.name.toLowerCase() +
      ' — ' + killed.toFixed(1) + 'M casualties!', 'bad');
    registerAttack(attackerId, targetId, payload.nuke ? 25 : payload.bio ? 30 : 18);
    checkElimination(tn);
    Hooks.refresh();
  }

  // ---------- actions (each spends money; caller manages the 2-action budget) ----------
  const actions = {

    // MILITARY
    async gi(n, target) { // target: {city:{nation,ci}} or {site:id}
      if (!spend(n, C.gi)) return fail(n, 'Not enough funds for infantry.');
      if (target.site != null) {
        const site = state.sites[target.site];
        const prevOwner = site.owner;
        Hooks.sound('boom');
        await Hooks.anim('gi', { x: site.x, y: site.y });
        if (Math.random() < 0.65) {
          site.owner = n.id;
          news('🪖 ' + n.leader.name + "'s GIs seize the " + DATA.SITE_INFO[site.type].name +
            (prevOwner >= 0 ? ' from ' + state.nations[prevOwner].leader.country : '') + '!', 'warn');
          if (prevOwner >= 0 && prevOwner !== n.id) registerAttack(n.id, prevOwner, 10);
        } else {
          news('🪖 ' + n.leader.name + "'s raid on the " + DATA.SITE_INFO[site.type].name + ' is repelled.');
          if (prevOwner >= 0 && prevOwner !== n.id) registerAttack(n.id, prevOwner, 8);
        }
      } else {
        const tn = state.nations[target.nation];
        const city = tn.cities[target.ci];
        const killed = Math.min(city.pop, rnd(0.3, 0.8));
        Hooks.sound('boom');
        await Hooks.anim('gi', { x: city.x, y: city.y });
        city.pop = Math.round((city.pop - killed) * 100) / 100;
        news('🪖 ' + n.leader.name + ' sends infantry into ' + city.name + ' — ' + killed.toFixed(1) + 'M casualties.', 'bad');
        registerAttack(n.id, target.nation, 10);
        checkElimination(tn);
      }
      Hooks.refresh();
      return ok();
    },

    async prepare(n, kind) { // rocket | bomber | sub
      const cost = C[kind];
      if (!spend(n, cost)) return fail(n, 'Not enough funds.');
      n.prepared.push({ type: kind, round: state.round });
      const src = kind === 'sub' ? subPoint(n) : nationCenter(n);
      Hooks.sound(kind === 'sub' ? 'sonar' : 'launch');
      await Hooks.anim('prep', src);
      const what = kind === 'rocket' ? 'opens a rocket silo' : kind === 'bomber' ? 'readies a bomber at its airbase' : 'deploys a submarine';
      news('⚠ ' + n.leader.country + ' ' + what + ' — everyone can see it. It must launch NEXT turn or be wasted.', 'warn');
      Hooks.refresh();
      return ok();
    },

    async launch(n, kind, payloadKey, targetId, ci) {
      const idx = n.prepared.findIndex(p => p.type === kind && p.round < state.round);
      if (idx < 0) return fail(n, 'No armed ' + kind + ' ready.');
      const pay = PL[payloadKey];
      if (pay.req && !n.research[pay.req]) return fail(n, 'Payload not researched.');
      if (!spend(n, pay.cost)) return fail(n, 'Cannot afford that payload.');
      n.prepared.splice(idx, 1);
      const tn = state.nations[targetId];
      const from = kind === 'sub' ? subPoint(tn) : nationCenter(n);
      state.pendingStrikes.push({ attacker: n.id, target: targetId, ci, via: kind, payload: payloadKey, from });
      Hooks.sound('launch');
      await Hooks.anim('prep', from);
      news('🚀 ' + n.leader.name + ' launches a ' + kind + ' toward ' + tn.leader.country + '! (' + pay.name + ')', 'bad');
      Hooks.refresh();
      return ok();
    },

    async buyCarrier(n, targetId) {
      if (!spend(n, C.carrier)) return fail(n, 'Not enough funds for a carrier.');
      const from = subPoint(n), dest = subPoint(state.nations[targetId]);
      state.carriers.push({
        id: state.nextCarrierId++, owner: n.id, target: targetId,
        x: from.x, y: from.y, dx: dest.x, dy: dest.y, arrived: false, struckThisRound: false,
      });
      Hooks.sound('sonar');
      await Hooks.anim('prep', from);
      news('🚢 ' + n.leader.country + ' puts an aircraft carrier to sea, steaming toward ' +
        state.nations[targetId].leader.country + '.', 'warn');
      Hooks.refresh();
      return ok();
    },

    async carrierStrike(n, carrierId, payloadKey, ci) {
      const car = state.carriers.find(c => c.id === carrierId && c.owner === n.id);
      if (!car || !car.arrived) return fail(n, 'Carrier not in range.');
      if (car.struckThisRound) return fail(n, 'Carrier already launched this turn.');
      const pay = PL[payloadKey];
      if (pay.req && !n.research[pay.req]) return fail(n, 'Payload not researched.');
      if (!spend(n, pay.cost)) return fail(n, 'Cannot afford that payload.');
      car.struckThisRound = true;
      state.pendingStrikes.push({ attacker: n.id, target: car.target, ci, via: 'carrier', payload: payloadKey, from: { x: car.x, y: car.y } });
      Hooks.sound('launch');
      news('🛫 Strike aircraft roar off ' + n.leader.country + "'s carrier deck toward " +
        state.nations[car.target].leader.country + '!', 'bad');
      Hooks.refresh();
      return ok();
    },

    async attackCarrier(n, carrierId) {
      const car = state.carriers.find(c => c.id === carrierId);
      if (!car) return fail(n, 'No such carrier.');
      if (!spend(n, C.attackCarrier)) return fail(n, 'Not enough funds.');
      const ownerN = state.nations[car.owner];
      Hooks.sound('sonar');
      await Hooks.anim('projectile', { from: subPoint(n), to: { x: car.x, y: car.y }, dur: 900 });
      if (Math.random() < 0.7) {
        state.carriers = state.carriers.filter(c => c.id !== carrierId);
        Hooks.sound('sink');
        await Hooks.anim('sink', { x: car.x, y: car.y });
        news('🌊 ' + ownerN.leader.country + "'s aircraft carrier is SUNK by " + n.leader.name + '!', 'bad');
      } else {
        Hooks.sound('flak');
        await Hooks.anim('intercept', { x: car.x, y: car.y });
        news('🌊 ' + n.leader.name + "'s attack on the carrier misses.");
      }
      if (car.owner !== n.id) registerAttack(n.id, car.owner, 12);
      Hooks.refresh();
      return ok();
    },

    async shield(n, which) { // 'air' | 'rocket' — protects for the rest of this round
      const half = n.research.defense ? 0.5 : 1;
      const cost = Math.round((which === 'air' ? C.shieldAir : C.shieldRocket) * half);
      if (!spend(n, cost)) return fail(n, 'Not enough funds.');
      if (which === 'air') n.shieldAir = true; else n.shieldRocket = true;
      Hooks.sound('flak');
      await Hooks.anim('intercept', nationCenter(n));
      news('🛡 ' + n.leader.country + ' activates ' + (which === 'air' ? 'Anti-Air' : 'Anti-Rocket') + ' defenses this turn.');
      Hooks.refresh();
      return ok();
    },

    async satellite(n, targetId, ci) {
      if (!n.research.satellite) return fail(n, 'Satellite not researched.');
      if (n.satCooldown > 0) return fail(n, 'Satellite recharging (' + n.satCooldown + ' turns).');
      if (!spend(n, C.satShot)) return fail(n, 'Not enough funds.');
      n.satCooldown = 3;
      const tn = state.nations[targetId], city = tn.cities[ci];
      Hooks.sound('nuke');
      await Hooks.anim('sat', { x: city.x, y: city.y });
      const killed = Math.min(city.pop, rnd(8, 12));
      city.pop = Math.round((city.pop - killed) * 100) / 100;
      tn.treasury = Math.max(0, tn.treasury - Math.round(killed * 80));
      news('🛰 ORBITAL STRIKE! ' + n.leader.name + "'s satellite vaporizes " + city.name +
        ' — ' + killed.toFixed(1) + 'M casualties. No defense could stop it.', 'bad');
      registerAttack(n.id, targetId, 30);
      checkElimination(tn);
      Hooks.refresh();
      return ok();
    },

    // COVERT
    async spy(n, targetId) {
      if (!spend(n, C.spy)) return fail(n, 'Not enough funds.');
      const tn = state.nations[targetId];
      const p = Math.max(0.1, Math.min(0.95, 0.65 + (n.research.spytech ? 0.12 : 0) - tn.antiSpy * 0.18));
      Hooks.sound('spy');
      await Hooks.anim('spy', nationCenter(tn));
      if (Math.random() < p) {
        n.intel[targetId] = state.round + 3;
        if (Math.random() < 0.25) {
          // big success: steal money or tech
          const stealable = Object.keys(tn.research).filter(k => !n.research[k]);
          if (stealable.length && Math.random() < 0.5) {
            const k = pick(stealable);
            n.research[k] = true;
            news('🕵 ' + n.leader.name + "'s spy STEALS the " + RS[k].name + ' blueprints from ' + tn.leader.country + '!', 'good');
          } else {
            const amt = Math.max(300, Math.round(tn.treasury * 0.15));
            const got = Math.min(tn.treasury, amt);
            tn.treasury -= got; n.treasury += got;
            Hooks.sound('cash');
            news('🕵 ' + n.leader.name + "'s spy embezzles " + money(got) + ' from ' + tn.leader.country + "'s treasury!", 'good');
          }
        } else {
          news('🕵 ' + n.leader.name + ' successfully plants a spy in ' + tn.leader.country + '. Intel available for 3 turns.');
        }
      } else {
        news('🕵 A spy from ' + n.leader.country + ' is CAUGHT in ' + tn.leader.country + '!');
        bumpOpinion(targetId, n.id, -6);
      }
      Hooks.refresh();
      return ok();
    },

    async propaganda(n, tier, targetId, ci) {
      const cost = C.prop[tier];
      if (!spend(n, cost)) return fail(n, 'Not enough funds.');
      const tn = state.nations[targetId];
      const city = tn.cities[ci];
      const p = [0.45, 0.6, 0.75][tier] + (n.research.spytech ? 0.05 : 0);
      Hooks.sound('protest');
      await Hooks.anim('protest', { x: city.x, y: city.y });
      if (Math.random() < p && city.pop > 0) {
        const moved = Math.max(0.3, city.pop * rnd(0.08, 0.18));
        const got = Math.min(city.pop, moved);
        city.pop = Math.round((city.pop - got) * 100) / 100;
        const mine = pick(n.cities.filter(c => c.pop > 0).length ? n.cities.filter(c => c.pop > 0) : n.cities);
        mine.pop = Math.round((mine.pop + got) * 100) / 100;
        news('📢 Propaganda triumph! ' + got.toFixed(1) + 'M citizens of ' + city.name +
          ' defect to ' + mine.name + ' (' + n.leader.country + ')!', 'good');
        bumpOpinion(targetId, n.id, -8);
      } else {
        const own = pick(n.cities.filter(c => c.pop > 0));
        if (own) {
          const lost = Math.min(own.pop, own.pop * rnd(0.04, 0.08));
          own.pop = Math.round((own.pop - lost) * 100) / 100;
          news('📢 ' + n.leader.country + "'s propaganda backfires — " + lost.toFixed(1) + 'M of its own citizens flee ' + own.name + '!', 'bad');
        } else {
          news('📢 ' + n.leader.country + "'s propaganda campaign fizzles out.");
        }
        bumpOpinion(targetId, n.id, -4);
      }
      checkElimination(tn); checkElimination(n);
      Hooks.refresh();
      return ok();
    },

    async antiSpy(n) {
      if (n.antiSpy >= 3) return fail(n, 'Counter-intelligence already at maximum.');
      if (!spend(n, C.antiSpy)) return fail(n, 'Not enough funds.');
      n.antiSpy++;
      Hooks.sound('spy');
      news('🛡 ' + n.leader.country + ' strengthens counter-intelligence (level ' + n.antiSpy + ').');
      Hooks.refresh();
      return ok();
    },

    // DIPLOMACY
    async gift(n, targetId, large) {
      const cost = large ? C.giftL : C.giftS;
      if (!spend(n, cost)) return fail(n, 'Not enough funds.');
      const tn = state.nations[targetId];
      tn.treasury += Math.round(cost * 0.8);
      const gain = large ? Math.round(rnd(14, 25)) : Math.round(rnd(6, 12));
      bumpOpinion(targetId, n.id, gain);
      Hooks.sound('cash');
      await Hooks.anim('cash', nationCenter(tn));
      news('🎁 ' + n.leader.name + ' sends a ' + (large ? 'lavish' : 'modest') + ' gift to ' +
        tn.leader.name + ' (+' + gain + ' opinion).', 'good');
      Hooks.refresh();
      return ok();
    },

    async mission(n, targetId) {
      if (!spend(n, C.mission)) return fail(n, 'Not enough funds.');
      const tn = state.nations[targetId];
      const gain = Math.round(rnd(-2, 12)); // diplomacy is fickle
      bumpOpinion(targetId, n.id, gain);
      await Hooks.anim('cash', nationCenter(tn));
      news('🤝 Diplomatic mission from ' + n.leader.country + ' to ' + tn.leader.country +
        (gain >= 0 ? ' goes well (+' + gain + ').' : ' ends in an awkward dinner (' + gain + ').'));
      Hooks.refresh();
      return ok();
    },

    async pact(n, targetId) {
      const tn = state.nations[targetId];
      if (tn.opinions[n.id] < 65) return fail(n, tn.leader.name + ' does not trust you enough (needs opinion ≥ 65).');
      if (n.pacts[targetId]) return fail(n, 'Pact already in force.');
      if (!spend(n, C.pact)) return fail(n, 'Not enough funds.');
      n.pacts[targetId] = true; tn.pacts[n.id] = true;
      Hooks.sound('fanfare');
      news('🕊 NON-AGGRESSION PACT signed between ' + n.leader.country + ' and ' + tn.leader.country + '!', 'good');
      Hooks.refresh();
      return ok();
    },

    async demand(n, targetId) { // blackmail: pay or face attack
      const tn = state.nations[targetId];
      const amount = Math.max(500, Math.min(1500, Math.round(tn.treasury * 0.25 / 100) * 100));
      let paid;
      if (tn.isPlayer) {
        Hooks.sound('siren');
        paid = await Hooks.askPlayerDemand(n, amount);
      } else {
        const fear = powerScore(n) / Math.max(1, powerScore(tn));
        paid = tn.treasury >= amount && Math.random() < Math.min(0.85, 0.25 + fear * 0.3 + (tn.opinions[n.id] > 60 ? 0.15 : 0));
      }
      if (paid) {
        const got = Math.min(tn.treasury, amount);
        tn.treasury -= got; n.treasury += got;
        bumpOpinion(targetId, n.id, -8);
        Hooks.sound('cash');
        news('💰 ' + tn.leader.name + ' pays ' + money(got) + ' tribute to ' + n.leader.name + "'s blackmail.", 'warn');
      } else {
        bumpOpinion(targetId, n.id, -15);
        bumpOpinion(n.id, targetId, -10);
        n.grudges[targetId] = 2;
        news('✊ ' + tn.leader.name + ' REFUSES ' + n.leader.name + "'s demand for " + money(amount) + '. Tension rises!', 'warn');
      }
      Hooks.refresh();
      return ok();
    },

    async pressure(n, partnerId, targetId) { // joint pressure with a pact partner
      if (!n.pacts[partnerId]) return fail(n, 'You need a pact with that partner first.');
      if (!spend(n, C.pressure)) return fail(n, 'Not enough funds.');
      const tn = state.nations[targetId], pn = state.nations[partnerId];
      if (Math.random() < 0.6 && tn.treasury >= 800) {
        tn.treasury -= 800; n.treasury += 400; pn.treasury += 400;
        bumpOpinion(targetId, n.id, -10); bumpOpinion(targetId, partnerId, -6);
        Hooks.sound('cash');
        news('⚖ ' + n.leader.country + ' and ' + pn.leader.country + ' jointly squeeze ' +
          tn.leader.country + ' — it pays $800 in concessions!', 'good');
      } else {
        bumpOpinion(targetId, n.id, -12);
        news('⚖ ' + tn.leader.name + ' shrugs off joint pressure from ' + n.leader.country + ' and ' + pn.leader.country + '.');
      }
      Hooks.refresh();
      return ok();
    },

    // DEVELOPMENT
    async research(n, key) {
      const r = RS[key];
      if (n.research[key]) return fail(n, 'Already researched.');
      if (n.researching) return fail(n, 'Laboratory busy with ' + RS[n.researching.key].name + '.');
      if (r.req && !n.research[r.req]) return fail(n, 'Requires ' + RS[r.req].name + '.');
      if (!spend(n, r.cost)) return fail(n, 'Not enough funds.');
      n.researching = { key, left: r.turns };
      Hooks.sound('click');
      news('🔬 ' + n.leader.country + ' begins researching ' + r.name + ' (' + r.turns + ' turns).');
      Hooks.refresh();
      return ok();
    },
  };

  function ok() { return { ok: true }; }
  function fail(n, msg) {
    if (n.isPlayer) { Hooks.sound('error'); }
    return { ok: false, msg };
  }

  // A point in the ocean just off a nation's coast (sub pens / carrier lanes).
  function subPoint(n) {
    const s = DATA.SLOTS[n.id];
    const ocx = 640, ocy = 340; // world center
    const dx = s.cx - ocx, dy = s.cy - ocy;
    const d = Math.hypot(dx, dy) || 1;
    return { x: s.cx - (dx / d) * (s.r + 40), y: s.cy - (dy / d) * (s.r + 34) };
  }

  // ---------- round resolution ----------
  async function resolveStrikes() {
    const strikes = state.pendingStrikes;
    state.pendingStrikes = [];
    for (const s of strikes) {
      const an = state.nations[s.attacker], tn = state.nations[s.target];
      if (!tn.alive) continue;
      let ci = s.ci;
      if (!tn.cities[ci] || tn.cities[ci].pop <= 0) {
        const alive = tn.cities.map((c, i) => c.pop > 0 ? i : -1).filter(i => i >= 0);
        if (!alive.length) continue;
        ci = pick(alive);
      }
      const city = tn.cities[ci];
      const kind = s.via === 'carrier' ? 'plane' : s.via === 'bomber' ? 'plane' : 'rocket';
      await Hooks.anim('projectile', { from: s.from, to: { x: city.x, y: city.y }, kind });
      // interception
      const shielded = (s.via === 'rocket' && tn.shieldRocket) ||
                       ((s.via === 'bomber' || s.via === 'carrier') && tn.shieldAir);
      if (shielded && s.via !== 'sub') {
        let p = tn.research.defense ? 1.0 : 0.85;
        if (an.research.vehicles) p -= 0.25;
        if (Math.random() < p) {
          Hooks.sound('flak');
          await Hooks.anim('intercept', { x: city.x, y: city.y - 20 });
          news('🎯 ' + tn.leader.country + "'s defenses INTERCEPT " + an.leader.country + "'s " + s.via + '!', 'good');
          bumpOpinion(s.target, s.attacker, -12);
          continue;
        }
      }
      await damageCity(s.attacker, s.target, ci, PL[s.payload], s.via);
    }
  }

  function moveCarriers() {
    for (const c of state.carriers) {
      c.struckThisRound = false;
      if (c.arrived) continue;
      const n = state.nations[c.owner];
      const speed = n.research.vehicles ? 130 : 65;
      const dx = c.dx - c.x, dy = c.dy - c.y;
      const d = Math.hypot(dx, dy);
      if (d <= speed) {
        c.x = c.dx; c.y = c.dy; c.arrived = true;
        news('🚢 ' + n.leader.country + "'s carrier is IN RANGE of " + state.nations[c.target].leader.country + "'s coast!", 'warn');
      } else {
        c.x += dx / d * speed; c.y += dy / d * speed;
      }
    }
  }

  function checkElimination(n) {
    if (!n.alive || state.over) return;
    const pop = totalPop(n);
    if (pop <= 0.05) {
      n.cities.forEach(c => c.pop = 0);
      eliminate(n, 'its population has been wiped out');
    } else if (n.treasury <= 0 && income(n) <= 0) {
      eliminate(n, 'it is bankrupt with nothing left to tax');
    }
  }
  function eliminate(n, why) {
    n.alive = false;
    n.prepared = [];
    state.carriers = state.carriers.filter(c => c.owner !== n.id);
    state.pendingStrikes = state.pendingStrikes.filter(s => s.attacker !== n.id);
    Hooks.sound('defeat');
    news('☠ ' + n.leader.country + ' has FALLEN — ' + why + '. ' + n.leader.name + ' flees in disgrace.', 'bad');
    checkVictory();
  }

  function checkVictory() {
    if (state.over) return;
    const alive = state.nations.filter(n => n.alive);
    const player = state.nations[0];
    if (!player.alive) {
      state.over = true;
      Hooks.gameOver(false, 'DEFEAT', 'Your nation has fallen. The world will remember ' + player.leader.country + '... briefly.');
      return;
    }
    if (alive.length === 1) {
      state.over = true;
      Hooks.sound('fanfare');
      Hooks.gameOver(true, 'TOTAL DOMINATION', 'Every rival has fallen. The world is yours, Commander!');
    }
  }

  function checkResourceVictory() {
    if (state.over) return;
    const total = state.sites.length;
    const need = Math.ceil(total * 0.6);
    let holder = -1;
    for (const n of state.nations) {
      if (n.alive && sitesOf(n).length >= need) holder = n.id;
    }
    if (holder >= 0) {
      state.majorityCount[holder] = (state.majorityCount[holder] || 0) + 1;
      const left = 5 - state.majorityCount[holder];
      const nm = state.nations[holder];
      if (left > 0) {
        news('⛽ ' + nm.leader.country + ' controls the majority of world resources! ' + left +
          ' more turn' + (left > 1 ? 's' : '') + ' to economic victory!', 'warn');
      } else {
        state.over = true;
        if (holder === 0) {
          Hooks.sound('fanfare');
          Hooks.gameOver(true, 'ECONOMIC DOMINATION', 'You controlled the world\'s resources for 5 turns. The markets kneel before ' + nm.leader.country + '!');
        } else {
          Hooks.gameOver(false, 'DEFEAT', nm.leader.name + ' has strangled the world\'s resources. ' + nm.leader.country + ' wins the economic war.');
        }
      }
    }
    for (const k of Object.keys(state.majorityCount)) {
      if (Number(k) !== holder) delete state.majorityCount[k];
    }
  }

  async function endRound() {
    // carriers steam onward
    moveCarriers();
    // in-flight strikes land (defenses played this round apply)
    await resolveStrikes();
    if (state.over) return;
    // wasted prepared vehicles
    for (const n of state.nations) {
      const wasted = n.prepared.filter(p => p.round < state.round);
      if (wasted.length && n.alive) news('🗑 ' + n.leader.country + ' wasted ' + wasted.length + ' prepared vehicle(s) — never launched.');
      n.prepared = n.prepared.filter(p => p.round >= state.round);
      // shields expire
      n.shieldAir = n.shieldRocket = false;
      if (n.satCooldown > 0) n.satCooldown--;
      // research ticks
      if (n.alive && n.researching && --n.researching.left <= 0) {
        n.research[n.researching.key] = true;
        news('🔬 ' + n.leader.country + ' completes ' + RS[n.researching.key].name + '!', n.isPlayer ? 'good' : 'warn');
        n.researching = null;
      }
      // grudges cool, intel expires
      for (const k of Object.keys(n.grudges)) if (--n.grudges[k] <= 0) delete n.grudges[k];
      for (const k of Object.keys(n.intel)) if (n.intel[k] <= state.round) delete n.intel[k];
      // income
      if (n.alive) n.treasury += income(n);
      checkElimination(n);
    }
    checkResourceVictory();
    if (state.over) return;
    state.round++;
    state.actionsLeft = 2;
    news('— Turn ' + state.round + ' begins. —');
    Hooks.refresh();
  }

  return {
    get state() { return state; },
    Hooks, newGame, actions, endRound,
    income, totalPop, sitesOf, powerScore, subPoint, nationCenter, money,
    PAYLOADS: PL, RESEARCH: RS, COSTS: C,
  };
})();
if (typeof module !== 'undefined') module.exports = Game;
