'use strict';
/* Global Domination 2 — DOM UI: top bar, action panel, targeting, modals, ticker. */
var UI = (function () {
  const $ = id => document.getElementById(id);
  const C = DATA.COSTS, PL = DATA.PAYLOADS, RS = DATA.RESEARCH;
  let els = {};
  let currentTab = 'military';
  let pending = null;     // {item, params, label}
  let busy = false;
  let tickerQueue = [];
  let tickerX = 0;

  const money = n => '$' + Math.round(n).toLocaleString('en-US');

  // ---------------- targeting ----------------
  // targeting: {want:'enemyCity'|'cityOrSite'|'enemy'|'carrier', nation?, cb(hit|null)}
  // pickTarget resolves with the clicked target, or null on cancel — it ALWAYS settles,
  // so execute() can never be left awaiting forever.
  let targeting = null;
  function pickTarget(want, opts) {
    return new Promise(res => {
      targeting = Object.assign({ want, cb: res }, opts || {});
      const msgs = {
        enemyCity: 'Click an ENEMY CITY on the map',
        cityOrSite: 'Click an enemy CITY or any RESOURCE SITE on the map',
        enemy: 'Click an ENEMY PORTRAIT at the top right',
        carrier: 'Click an ENEMY CARRIER at sea',
      };
      els.targetbanner.textContent = '🎯 ' + msgs[want] + ' — or click here to cancel';
      els.targetbanner.classList.remove('hidden');
      renderTopbar(); // enemy cards pick up the .targetable pulse
    });
  }
  // Settle the active targeting request exactly once (hit = null means cancelled).
  function resolveTargeting(hit) {
    if (!targeting) return;
    const cb = targeting.cb;
    targeting = null;
    els.targetbanner.classList.add('hidden');
    renderTopbar();
    cb(hit);
  }
  function clearTargeting() { resolveTargeting(null); }
  const CANCELLED = { ok: false, msg: 'Cancelled.' };
  function cancelPending() {
    pending = null;
    clearTargeting();
    renderExec();
    renderItems();
  }

  // ---------------- modal helpers ----------------
  function modal(html) {
    els.modal.classList.remove('hidden');
    els.modalbox.innerHTML = html;
  }
  function closeModal() {
    els.modal.classList.add('hidden');
    els.modalbox.innerHTML = '';
  }
  // options: [{label, sub, value, disabled}] -> Promise<value|null>
  function modalChoice(title, desc, options, allowCancel) {
    return new Promise(res => {
      modal('<h3>' + title + '</h3>' + (desc ? '<p class="mdesc">' + desc + '</p>' : '') +
        '<div class="mopts"></div>' +
        (allowCancel ? '<button class="btn cancelbtn">Cancel</button>' : ''));
      const box = els.modalbox.querySelector('.mopts');
      options.forEach(o => {
        const b = document.createElement('button');
        b.className = 'btn mopt' + (o.disabled ? ' disabled' : '');
        b.innerHTML = '<b>' + o.label + '</b>' + (o.sub ? '<span>' + o.sub + '</span>' : '');
        if (!o.disabled) b.onclick = () => { AUDIO.play('click'); closeModal(); res(o.value); };
        box.appendChild(b);
      });
      if (allowCancel) els.modalbox.querySelector('.cancelbtn').onclick = () => { closeModal(); res(null); };
    });
  }

  function payloadModal(n) {
    const opts = Object.keys(PL).map(k => {
      const p = PL[k];
      const locked = p.req && !n.research[p.req];
      const poor = n.treasury < p.cost;
      return {
        label: p.name, value: k,
        sub: money(p.cost) + (locked ? ' — requires ' + RS[p.req].name : poor ? ' — too expensive' : p.bio ? ' — wipes out ~35% of the city' : ' — kills ' + p.dmg[0] + '–' + p.dmg[1] + 'M'),
        disabled: locked || poor,
      };
    });
    return modalChoice('Choose payload', 'The warhead is bought at launch time.', opts, true);
  }

  // ---------------- action item catalogue (player) ----------------
  function items() {
    const st = Game.state, n = st.nations[0];
    const armed = t => n.prepared.some(p => p.type === t && p.round < st.round);
    const half = n.research.defense ? 0.5 : 1;
    const myCarrier = st.carriers.find(c => c.owner === 0 && c.arrived && !c.struckThisRound);
    const enemyCarriers = st.carriers.filter(c => c.owner !== 0);
    const pactPartners = Object.keys(n.pacts).map(Number);

    const list = {
      military: [
        { id: 'gi', label: 'Infantry Assault', cost: C.gi, desc: 'Instant raid. Low damage to a city, or capture a resource site (65%).',
          run: async () => {
            const hit = await pickTarget('cityOrSite');
            if (!hit) return CANCELLED;
            if (hit.type === 'site') return Game.actions.gi(n, { site: hit.site.id });
            return Game.actions.gi(n, { nation: hit.nation.id, ci: hit.nation.cities.indexOf(hit.city) });
          } },
        { id: 'prepR', label: 'Prepare Rocket', cost: C.rocket, desc: 'Opens a silo (visible to all). Launch it NEXT turn with any payload, or lose it.',
          run: () => Game.actions.prepare(n, 'rocket') },
        { id: 'prepB', label: 'Prepare Bomber', cost: C.bomber, desc: 'Readies a bomber (visible to all). Launch NEXT turn. Stopped by Anti-Air.',
          run: () => Game.actions.prepare(n, 'bomber') },
        { id: 'prepS', label: 'Prepare Submarine', cost: C.sub, desc: 'Deploys a sub (visible). Launch NEXT turn. CANNOT be intercepted.',
          run: () => Game.actions.prepare(n, 'sub') },
        armed('rocket') && { id: 'lR', label: '🔥 LAUNCH ROCKET', cost: 0, hot: true, desc: 'Your silo is armed! Pick a payload and target now — or waste it.',
          run: () => launchFlow(n, 'rocket') },
        armed('bomber') && { id: 'lB', label: '🔥 LAUNCH BOMBER', cost: 0, hot: true, desc: 'Your bomber is armed! Pick a payload and target now — or waste it.',
          run: () => launchFlow(n, 'bomber') },
        armed('sub') && { id: 'lS', label: '🔥 LAUNCH FROM SUB', cost: 0, hot: true, desc: 'Your sub is on station! Unstoppable. Pick payload and target.',
          run: () => launchFlow(n, 'sub') },
        { id: 'carrier', label: 'Aircraft Carrier', cost: C.carrier, desc: 'Mobile airbase. Sails toward a target coast over turns; strikes repeatedly when in range. Can be sunk.',
          run: async () => {
            const en = await pickTarget('enemy');
            return en ? Game.actions.buyCarrier(n, en.id) : CANCELLED;
          } },
        myCarrier && { id: 'cstrike', label: '🔥 CARRIER STRIKE', cost: 0, hot: true, desc: 'Your carrier is in range of ' + st.nations[myCarrier.target].leader.country + '. Launch aircraft!',
          run: async () => {
            const pay = await payloadModal(n);
            if (!pay) return CANCELLED;
            const hit = await pickTarget('enemyCity', { nation: myCarrier.target });
            return hit ? Game.actions.carrierStrike(n, myCarrier.id, pay, hit.nation.cities.indexOf(hit.city)) : CANCELLED;
          } },
        enemyCarriers.length ? { id: 'sink', label: 'Attack Carrier', cost: C.attackCarrier, desc: 'Send subs & bombers after an enemy carrier at sea. 70% to sink it.',
          run: async () => {
            const hit = await pickTarget('carrier');
            return hit ? Game.actions.attackCarrier(n, hit.carrier.id) : CANCELLED;
          } } : null,
        { id: 'shAir', label: 'Anti-Air Defense', cost: Math.round(C.shieldAir * half), desc: 'Shields you THIS turn vs bombers & carrier strikes. Play it the turn an attack lands!',
          run: () => Game.actions.shield(n, 'air'), active: n.shieldAir },
        { id: 'shRock', label: 'Anti-Rocket Defense', cost: Math.round(C.shieldRocket * half), desc: 'Shields you THIS turn vs rockets. Subs cannot be intercepted.',
          run: () => Game.actions.shield(n, 'rocket'), active: n.shieldRocket },
        n.research.satellite && { id: 'sat', label: '🛰 FIRE SATELLITE', cost: C.satShot, hot: true,
          desc: n.satCooldown > 0 ? 'Recharging: ' + n.satCooldown + ' turn(s).' : 'Orbital superweapon. Massive damage. Ignores ALL defenses.',
          disabled: n.satCooldown > 0,
          run: async () => {
            const hit = await pickTarget('enemyCity');
            return hit ? Game.actions.satellite(n, hit.nation.id, hit.nation.cities.indexOf(hit.city)) : CANCELLED;
          } },
      ].filter(Boolean),

      covert: [
        { id: 'spy', label: 'Send Spy', cost: C.spy, desc: 'Reveal an enemy\'s treasury, stockpile & plans (ⓘ on their portrait). Big success steals money or tech.',
          run: async () => {
            const en = await pickTarget('enemy');
            return en ? Game.actions.spy(n, en.id) : CANCELLED;
          } },
        { id: 'prop0', label: 'Propaganda: Leaflets', cost: C.prop[0], desc: '45% to convert citizens of an enemy city to your nation. Failure costs you citizens!',
          run: () => propFlow(n, 0) },
        { id: 'prop1', label: 'Propaganda: Radio', cost: C.prop[1], desc: '60% success. Bigger campaigns, better odds.',
          run: () => propFlow(n, 1) },
        { id: 'prop2', label: 'Propaganda: TV Blitz', cost: C.prop[2], desc: '75% success. The only way to GROW your population.',
          run: () => propFlow(n, 2) },
        { id: 'aspy', label: 'Counter-Intelligence', cost: C.antiSpy, desc: 'Passive Anti-Spy (level ' + n.antiSpy + '/3). Each level makes enemy spies much less likely to succeed.',
          disabled: n.antiSpy >= 3, run: () => Game.actions.antiSpy(n) },
      ],

      diplomacy: [
        { id: 'giftS', label: 'Modest Gift', cost: C.giftS, desc: 'Send money. Opinion +6–12. Friends attack you less.',
          run: async () => {
            const en = await pickTarget('enemy');
            return en ? Game.actions.gift(n, en.id, false) : CANCELLED;
          } },
        { id: 'giftL', label: 'Lavish Gift', cost: C.giftL, desc: 'Send a fortune. Opinion +14–25.',
          run: async () => {
            const en = await pickTarget('enemy');
            return en ? Game.actions.gift(n, en.id, true) : CANCELLED;
          } },
        { id: 'mission', label: 'Diplomatic Mission', cost: C.mission, desc: 'Cheap charm offensive. Opinion −2…+12 (diplomacy is fickle).',
          run: async () => {
            const en = await pickTarget('enemy');
            return en ? Game.actions.mission(n, en.id) : CANCELLED;
          } },
        { id: 'pact', label: 'Non-Aggression Pact', cost: C.pact, desc: 'Needs their opinion of you ≥ 65. Most leaders honor pacts… most.',
          run: async () => {
            const en = await pickTarget('enemy');
            return en ? Game.actions.pact(n, en.id) : CANCELLED;
          } },
        { id: 'demand', label: 'Demand Tribute', cost: 0, desc: 'Blackmail a leader: pay up or face attack. Refusal sours relations badly.',
          run: async () => {
            const en = await pickTarget('enemy');
            return en ? Game.actions.demand(n, en.id) : CANCELLED;
          } },
        pactPartners.length ? { id: 'press', label: 'Joint Pressure', cost: C.pressure, desc: 'You and a pact partner squeeze a third leader for concessions.',
          run: async () => {
            let partner = pactPartners[0];
            if (pactPartners.length > 1) {
              partner = await modalChoice('Choose pact partner', '', pactPartners.map(p =>
                ({ label: Game.state.nations[p].leader.name, value: p })), true);
              if (partner == null) return CANCELLED;
            }
            const en = await pickTarget('enemy');
            if (!en) return CANCELLED;
            if (en.id === partner) return { ok: false, msg: 'Pick someone other than your pact partner.' };
            return Game.actions.pressure(n, partner, en.id);
          } } : null,
      ].filter(Boolean),

      development: Object.keys(RS).map(k => {
        const r = RS[k];
        const done = n.research[k];
        const active = n.researching && n.researching.key === k;
        const locked = r.req && !n.research[r.req];
        return {
          id: 'rs_' + k,
          label: (done ? '✔ ' : active ? '⏳ ' : '') + r.name,
          cost: r.cost,
          desc: r.desc + ' (' + r.turns + ' turns)' +
            (locked ? ' — requires ' + RS[r.req].name : '') +
            (active ? ' — ' + n.researching.left + ' turn(s) left' : ''),
          disabled: done || active || locked || !!n.researching,
          run: () => Game.actions.research(n, k),
        };
      }),
    };
    return list;
  }

  async function launchFlow(n, kind) {
    const pay = await payloadModal(n);
    if (!pay) return CANCELLED;
    const hit = await pickTarget('enemyCity');
    return hit ? Game.actions.launch(n, kind, pay, hit.nation.id, hit.nation.cities.indexOf(hit.city)) : CANCELLED;
  }
  async function propFlow(n, tier) {
    const hit = await pickTarget('enemyCity');
    return hit ? Game.actions.propaganda(n, tier, hit.nation.id, hit.nation.cities.indexOf(hit.city)) : CANCELLED;
  }

  // ---------------- rendering ----------------
  function renderTabs() {
    els.tabs.innerHTML = '';
    [['military', '⚔ Military'], ['covert', '🕵 Covert'], ['diplomacy', '🕊 Diplomacy'], ['development', '🔬 Development']]
      .forEach(([id, label]) => {
        const b = document.createElement('button');
        b.className = 'tab' + (currentTab === id ? ' on' : '');
        b.textContent = label;
        b.onclick = () => { AUDIO.play('click'); currentTab = id; cancelPending(); renderTabs(); };
        els.tabs.appendChild(b);
      });
    renderItems();
  }

  function renderItems() {
    const st = Game.state;
    if (!st) return;
    const n = st.nations[0];
    els.items.innerHTML = '';
    for (const it of items()[currentTab]) {
      const b = document.createElement('button');
      const poor = it.cost > n.treasury;
      b.className = 'item' + (it.hot ? ' hot' : '') + (it.disabled || poor ? ' disabled' : '') +
        (pending && pending.item.id === it.id ? ' selected' : '') + (it.active ? ' activated' : '');
      b.innerHTML = '<span class="ilabel">' + it.label + '</span>' +
        '<span class="icost">' + (it.cost ? money(it.cost) : it.hot ? 'payload cost' : 'free') + '</span>' +
        '<span class="idesc">' + it.desc + '</span>';
      if (!it.disabled && !poor && !busy) b.onclick = () => selectItem(it);
      els.items.appendChild(b);
    }
    renderExec();
  }

  function selectItem(it) {
    if (busy) return; // stale handlers from a pre-busy render must not swap the selection mid-execute
    AUDIO.play('click');
    pending = { item: it };
    clearTargeting();
    renderItems();
    renderExec();
  }

  function renderExec() {
    const st = Game.state;
    if (!st) return;
    const can = pending && !busy && st.actionsLeft > 0 && !st.over;
    els.exec.disabled = !can;
    els.exec.textContent = busy ? '…' : 'EXECUTE';
    els.pendinginfo.innerHTML = pending
      ? '<b>' + pending.item.label + '</b> selected <button id="btn-cancelpend" class="xbtn">✕</button>'
      : (st.actionsLeft > 0 ? 'Select an action (' + st.actionsLeft + ' left)' : 'No actions left');
    const xb = $('btn-cancelpend');
    if (xb) xb.onclick = cancelPending;
    els.endturn.disabled = busy || st.over;
  }

  async function execute() {
    if (!pending || busy) return;
    const st = Game.state;
    if (st.actionsLeft <= 0) return;
    const it = pending.item;
    AUDIO.play('click');
    busy = true; renderExec();
    let r;
    try { r = await it.run(); } catch (e) { console.error(e); r = { ok: false, msg: 'Something went wrong.' }; }
    busy = false;
    clearTargeting();
    if (r && r.ok) {
      st.actionsLeft--;
      pending = null;
      renderAll();
      if (st.actionsLeft <= 0 && !st.over) setTimeout(endTurn, 700);
    } else {
      if (r && r.msg && r.msg !== 'Cancelled.') flashMsg(r.msg);
      pending = null;
      renderAll();
    }
  }

  function flashMsg(msg) {
    AUDIO.play('error');
    els.targetbanner.textContent = '⚠ ' + msg;
    els.targetbanner.classList.remove('hidden');
    setTimeout(() => { if (!targeting) els.targetbanner.classList.add('hidden'); }, 2200);
  }

  async function endTurn() {
    const st = Game.state;
    if (busy || st.over) return;
    busy = true;
    st.actionsLeft = 0;
    cancelPending();
    renderAll();
    document.body.classList.add('aiturn');
    await AI.runTurns();
    if (!st.over) await Game.endRound();
    document.body.classList.remove('aiturn');
    busy = false;
    renderAll();
  }

  function renderTopbar() {
    const st = Game.state;
    if (!st) return;
    const n = st.nations[0];
    els.playerpanel.innerHTML = '';
    const pc = Portraits.makeCanvas(n.leader, 56);
    pc.className = 'portrait';
    els.playerpanel.appendChild(pc);
    const info = document.createElement('div');
    info.className = 'pinfo';
    info.innerHTML =
      '<div class="pname">' + n.leader.country + ' <small>(You)</small></div>' +
      '<div class="pstats">💰 ' + money(n.treasury) + ' <small>(+' + money(Game.income(n)) + '/turn)</small>' +
      ' &nbsp;👥 ' + Game.totalPop(n).toFixed(1) + 'M' +
      ' &nbsp;⛽ ' + Game.sitesOf(n).length + '/' + st.sites.length + ' sites</div>' +
      '<div class="pturn">TURN ' + st.round +
      ' &nbsp;<span class="pips">' + '●'.repeat(st.actionsLeft) + '○'.repeat(2 - st.actionsLeft) + '</span>' +
      (n.shieldAir ? ' 🛡AA' : '') + (n.shieldRocket ? ' 🛡AR' : '') +
      (n.researching ? ' 🔬' + RS[n.researching.key].name + ' (' + n.researching.left + ')' : '') +
      '</div>';
    els.playerpanel.appendChild(info);

    els.enemies.innerHTML = '';
    for (const en of st.nations.slice(1)) {
      const card = document.createElement('div');
      card.className = 'ecard' + (en.alive ? '' : ' dead') +
        (targeting && targeting.want === 'enemy' && en.alive ? ' targetable' : '');
      const pc2 = Portraits.makeCanvas(en.leader, 52);
      card.appendChild(pc2);
      const op = en.opinions[0];
      const meta = document.createElement('div');
      meta.className = 'emeta';
      meta.innerHTML =
        '<div class="ename">' + en.leader.name + '</div>' +
        '<div class="ecountry">' + en.leader.country + (st.nations[0].pacts[en.id] ? ' 🕊' : '') + '</div>' +
        (en.alive
          ? '<div class="opbar"><div class="opfill" style="width:' + op + '%;background:' +
            (op >= 65 ? '#5fd46f' : op >= 35 ? '#e8c84a' : '#e05a4a') + '"></div></div>' +
            '<div class="opnum">Opinion of you: ' + Math.round(op) + '</div>' +
            '<div class="eprep">' + en.prepared.map(p => p.type === 'rocket' ? '🚀' : p.type === 'bomber' ? '✈️' : '🌊').join('') + '</div>'
          : '<div class="skull">☠ ELIMINATED</div>');
      card.appendChild(meta);
      if (en.alive && st.nations[0].intel[en.id]) {
        const ib = document.createElement('button');
        ib.className = 'intelbtn';
        ib.textContent = 'ⓘ';
        ib.title = 'Intel available';
        ib.onclick = ev => { ev.stopPropagation(); showIntel(en); };
        card.appendChild(ib);
      }
      card.title = en.alive ? 'Click for ' + en.leader.name + "'s relations with the other leaders" : '';
      if (en.alive) card.onclick = () => {
        if (targeting && targeting.want === 'enemy') resolveTargeting(en);
        else showRelations(en);
      };
      els.enemies.appendChild(card);
    }
  }

  function showRelations(en) {
    AUDIO.play('click');
    const st = Game.state;
    const rows = st.nations.filter(m => m.id !== en.id && m.alive).map(m => {
      const op = Math.round(en.opinions[m.id] ?? 50);
      const col = op >= 65 ? '#5fd46f' : op >= 35 ? '#e8c84a' : '#e05a4a';
      const name = m.isPlayer ? 'You (' + m.leader.country + ')' : m.leader.name;
      return '<div class="relrow"><span class="relname">' + name + (en.pacts[m.id] ? ' 🕊' : '') + '</span>' +
        '<div class="opbar"><div class="opfill" style="width:' + op + '%;background:' + col + '"></div></div>' +
        '<span class="relnum">' + op + '</span></div>';
    }).join('');
    modal('<h3>🕊 Relations: ' + en.leader.name + '</h3>' +
      '<p class="mdesc">How ' + en.leader.country + ' feels about the other leaders (🕊 = pact in force).</p>' +
      '<div class="relrows">' + rows + '</div><button class="btn cancelbtn">Close</button>');
    els.modalbox.querySelector('.cancelbtn').onclick = closeModal;
  }

  function showLog() {
    const st = Game.state;
    if (!st) return;
    AUDIO.play('click');
    const rows = st.log.slice(-100).reverse().map(e =>
      '<div class="logrow ' + (e.cls || '') + '"><span class="logturn">T' + e.round + '</span>' + e.msg + '</div>'
    ).join('');
    modal('<h3>📰 GNN Event Log</h3><div class="logscroll">' + rows + '</div>' +
      '<button class="btn cancelbtn">Close</button>');
    els.modalbox.querySelector('.cancelbtn').onclick = closeModal;
  }

  function showIntel(en) {
    AUDIO.play('spy');
    const st = Game.state;
    const plans = st.pendingStrikes.filter(s => s.attacker === en.id)
      .map(s => s.via + ' → ' + st.nations[s.target].leader.country).join(', ') || 'none in flight';
    const prep = en.prepared.map(p => p.type).join(', ') || 'none';
    modal('<h3>🕵 Intel: ' + en.leader.country + '</h3>' +
      '<table class="inteltable">' +
      '<tr><td>Treasury</td><td>' + money(en.treasury) + ' (+' + money(Game.income(en)) + '/turn)</td></tr>' +
      '<tr><td>Prepared vehicles</td><td>' + prep + '</td></tr>' +
      '<tr><td>Strikes in flight</td><td>' + plans + '</td></tr>' +
      '<tr><td>Research done</td><td>' + (Object.keys(en.research).map(k => RS[k].name).join(', ') || 'none') + '</td></tr>' +
      '<tr><td>Researching</td><td>' + (en.researching ? RS[en.researching.key].name + ' (' + en.researching.left + ' turns)' : 'nothing') + '</td></tr>' +
      '<tr><td>Anti-Spy level</td><td>' + en.antiSpy + '/3</td></tr>' +
      '<tr><td>Carriers at sea</td><td>' + st.carriers.filter(c => c.owner === en.id).length + '</td></tr>' +
      '</table><button class="btn cancelbtn">Close</button>');
    els.modalbox.querySelector('.cancelbtn').onclick = closeModal;
  }

  // ---------------- ticker ----------------
  function pushTicker(msg, cls) {
    const span = document.createElement('span');
    span.className = 'titem ' + (cls || '');
    span.textContent = msg;
    els.tickertext.appendChild(span);
    tickerQueue.push(span);
    while (tickerQueue.length > 14) tickerQueue.shift().remove();
  }
  function tickerLoop() {
    tickerX -= 2.4;
    const first = els.tickertext.firstChild;
    if (first && tickerX < -(first.offsetWidth + 28)) {
      tickerX += first.offsetWidth + 28;
      // recycle so quiet periods still scroll
      if (tickerQueue.length > 3) { tickerQueue.shift(); first.remove(); }
      else els.tickertext.appendChild(first);
    }
    els.tickertext.style.transform = 'translateX(' + tickerX + 'px)';
    requestAnimationFrame(tickerLoop);
  }

  // ---------------- map mouse ----------------
  function canvasPoint(ev) {
    const r = els.canvas.getBoundingClientRect();
    return {
      x: (ev.clientX - r.left) * (els.canvas.width / r.width),
      y: (ev.clientY - r.top) * (els.canvas.height / r.height),
    };
  }

  function onMapMove(ev) {
    const p = canvasPoint(ev);
    const hit = GameMap.hitTest(p.x, p.y);
    GameMap.setHover(hit);
    if (!hit) { els.tooltip.classList.add('hidden'); return; }
    const st = Game.state;
    let html = '';
    if (hit.type === 'city') {
      html = '<b>' + hit.city.name + '</b> — ' + hit.nation.leader.country +
        '<br>Population: ' + hit.city.pop.toFixed(2) + 'M' +
        '<br>Tax income: ' + money(hit.city.pop * DATA.TAX_PER_MILLION) + '/turn';
    } else if (hit.type === 'site') {
      const owner = hit.site.owner >= 0 ? st.nations[hit.site.owner].leader.country : 'Unclaimed';
      html = '<b>' + DATA.SITE_INFO[hit.site.type].name + '</b>' +
        '<br>Controlled by: ' + owner +
        '<br>Income: ' + money(DATA.SITE_INFO[hit.site.type].income) + '/turn';
    } else if (hit.type === 'carrier') {
      const o = st.nations[hit.carrier.owner];
      html = '<b>Aircraft Carrier</b> — ' + o.leader.country +
        '<br>Heading: ' + st.nations[hit.carrier.target].leader.country +
        '<br>Status: ' + (hit.carrier.arrived ? 'IN RANGE' : 'at sea');
    }
    els.tooltip.innerHTML = html;
    els.tooltip.classList.remove('hidden');
    const wrap = els.mapwrap.getBoundingClientRect();
    els.tooltip.style.left = Math.min(ev.clientX - wrap.left + 16, wrap.width - 190) + 'px';
    els.tooltip.style.top = (ev.clientY - wrap.top - 10) + 'px';
  }

  function onMapClick(ev) {
    if (!targeting) return;
    const p = canvasPoint(ev);
    const hit = GameMap.hitTest(p.x, p.y);
    if (!hit) return;
    const tg = targeting;
    if (tg.want === 'enemyCity' && hit.type === 'city' && !hit.nation.isPlayer && hit.nation.alive && hit.city.pop > 0) {
      if (tg.nation != null && hit.nation.id !== tg.nation) return;
      resolveTargeting(hit);
    } else if (tg.want === 'cityOrSite') {
      if (hit.type === 'city' && !hit.nation.isPlayer && hit.nation.alive && hit.city.pop > 0) resolveTargeting(hit);
      else if (hit.type === 'site' && hit.site.owner !== 0) resolveTargeting(hit);
    } else if (tg.want === 'carrier' && hit.type === 'carrier' && hit.carrier.owner !== 0) {
      resolveTargeting(hit);
    }
  }

  // ---------------- hooks ----------------
  function installHooks() {
    Game.Hooks.news = (msg, cls) => pushTicker(msg, cls);
    Game.Hooks.sound = name => AUDIO.play(name);
    Game.Hooks.anim = (type, opts) => (GameMap.fx[type] ? GameMap.fx[type](opts) : Promise.resolve());
    Game.Hooks.refresh = () => { renderTopbar(); renderItems(); };
    Game.Hooks.askPlayerDemand = (from, amount) => new Promise(res => {
      modal('<h3>💀 ULTIMATUM</h3><p class="mdesc"><b>' + from.leader.name + '</b> of ' + from.leader.country +
        ' demands <b>' + money(amount) + '</b> — or face attack!</p><div class="mopts"></div>');
      const box = els.modalbox.querySelector('.mopts');
      const pay = document.createElement('button');
      pay.className = 'btn mopt';
      const can = Game.state.nations[0].treasury >= amount;
      pay.innerHTML = '<b>Pay the tribute</b><span>' + (can ? 'Lose ' + money(amount) + ', keep the peace (for now)' : 'You cannot afford it!') + '</span>';
      if (can) pay.onclick = () => { closeModal(); res(true); };
      else pay.className += ' disabled';
      const ref = document.createElement('button');
      ref.className = 'btn mopt';
      ref.innerHTML = '<b>REFUSE</b><span>Relations will suffer — expect retaliation</span>';
      ref.onclick = () => { closeModal(); res(false); };
      box.appendChild(pay); box.appendChild(ref);
    });
    Game.Hooks.gameOver = (won, title, text) => {
      setTimeout(() => {
        AUDIO.play(won ? 'fanfare' : 'defeat');
        $('screen-game').classList.add('hidden');
        const es = $('screen-end');
        es.classList.remove('hidden');
        es.className = 'screen ' + (won ? 'won' : 'lost');
        $('endtitle').textContent = title;
        $('endtext').textContent = text;
      }, 900);
    };
  }

  function renderAll() {
    renderTopbar();
    renderTabs();
  }

  function init() {
    els = {
      canvas: $('map'), mapwrap: $('mapwrap'), tooltip: $('tooltip'), targetbanner: $('targetbanner'),
      playerpanel: $('playerpanel'), enemies: $('enemies'),
      tabs: $('tabs'), items: $('items'), exec: $('btn-exec'), endturn: $('btn-endturn'),
      pendinginfo: $('pendinginfo'), tickertext: $('tickertext'),
      modal: $('modal'), modalbox: $('modalbox'),
    };
    GameMap.init(els.canvas);
    installHooks();
    els.canvas.addEventListener('mousemove', onMapMove);
    els.canvas.addEventListener('click', onMapClick);
    els.canvas.addEventListener('mouseleave', () => { els.tooltip.classList.add('hidden'); GameMap.setHover(null); });
    els.exec.onclick = execute;
    els.endturn.onclick = () => { AUDIO.play('click'); endTurn(); };
    els.targetbanner.onclick = () => { if (targeting) cancelPending(); else els.targetbanner.classList.add('hidden'); };
    const tw = document.getElementById('tickerwrap');
    tw.title = 'Click to open the full event log';
    tw.onclick = showLog;
    $('btn-sound').onclick = () => {
      const m = AUDIO.toggleMute();
      $('btn-sound').textContent = m ? '🔇' : '🔊';
      if (!m) AUDIO.play('click');
    };
    tickerLoop();
  }

  function startGame() {
    GameMap.setStarted(true);
    renderAll();
    pushTicker('Welcome, Commander. You have 2 actions per turn. Good luck — the world is watching.', 'turn');
  }

  return {
    init, startGame, renderAll,
    get targeting() { return targeting; },
  };
})();
