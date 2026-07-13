'use strict';
/* Global Domination 2 — canvas world map: landmasses, cities, sites, carriers, animations. */
var GameMap = (function () {
  let canvas = null, ctx = null;
  let anims = [];          // {t0, dur, draw(k), resolve}
  let hover = null;        // current hitTest result (set by ui.js)
  let started = false;

  // ---- landmass blobs ----
  const blobs = DATA.SLOTS.map(s => {
    const pts = [];
    const N = 18;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const w = 0.80 + 0.18 * Math.sin(s.seed * 3.7 + i * 2.3) + 0.10 * Math.sin(s.seed * 1.9 + i * 4.1);
      pts.push([s.cx + Math.cos(a) * s.r * w, s.cy + Math.sin(a) * s.r * 0.82 * w]);
    }
    return pts;
  });

  function traceBlob(pts) {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.quadraticCurveTo(a[0], a[1], mx, my);
    }
    ctx.quadraticCurveTo(pts[0][0], pts[0][1], (pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2);
    ctx.closePath();
  }

  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.min(255, ((n >> 16) & 255) * f | 0), g = Math.min(255, ((n >> 8) & 255) * f | 0), b = Math.min(255, (n & 255) * f | 0);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  // ---- drawing pieces ----
  function drawOcean(t) {
    const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
    g.addColorStop(0, '#07293f');
    g.addColorStop(1, '#0c4062');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // faint latitude lines
    ctx.strokeStyle = 'rgba(140,200,255,0.06)';
    ctx.lineWidth = 1;
    for (let y = 40; y < canvas.height; y += 80) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
    }
    // shimmering wave dashes
    ctx.strokeStyle = 'rgba(160,220,255,0.10)';
    for (let i = 0; i < 26; i++) {
      const x = (i * 173 + Math.sin(t / 1600 + i) * 12) % canvas.width;
      const y = (i * 97) % canvas.height;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 9, y - 3, x + 18, y); ctx.stroke();
    }
  }

  function drawNation(n, slotIdx) {
    const pts = blobs[slotIdx];
    const dead = !n.alive;
    const base = dead ? '#4a4a4a' : n.leader.color;
    // drop shadow / coast
    ctx.save();
    traceBlob(pts);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.save(); ctx.translate(4, 6); traceBlob(pts); ctx.fill(); ctx.restore();
    // land
    const s = DATA.SLOTS[slotIdx];
    const g = ctx.createLinearGradient(s.cx, s.cy - s.r, s.cx, s.cy + s.r);
    g.addColorStop(0, shade(base, 0.9));
    g.addColorStop(1, shade(base, 0.55));
    traceBlob(pts);
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = n.isPlayer ? '#e8c84a' : 'rgba(240,230,200,0.55)';
    ctx.stroke();
    // inner bevel highlight
    ctx.save();
    traceBlob(pts); ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 10;
    ctx.save(); ctx.translate(0, 6); traceBlob(pts); ctx.stroke(); ctx.restore();
    ctx.restore();
    ctx.restore();

    // label
    ctx.font = 'bold 15px Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(n.leader.country.toUpperCase(), s.cx + 1, s.cy - s.r * 0.62 + 1);
    ctx.fillStyle = dead ? '#999' : '#f2dc9a';
    ctx.fillText(n.leader.country.toUpperCase(), s.cx, s.cy - s.r * 0.62);
    if (dead) {
      ctx.font = 'bold 12px Verdana, sans-serif';
      ctx.fillStyle = '#ddd';
      ctx.fillText('☠ ELIMINATED', s.cx, s.cy - s.r * 0.62 + 15);
    } else if (n.isPlayer) {
      ctx.font = 'bold 11px Verdana, sans-serif';
      ctx.fillStyle = '#ffe27a';
      ctx.fillText('★ YOU ★', s.cx, s.cy - s.r * 0.62 + 15);
    }

    // prepared-vehicle indicators (visible to all players)
    let px = s.cx - (n.prepared.length - 1) * 11;
    for (const p of n.prepared) {
      drawVehicleIcon(p.type, px, s.cy - s.r * 0.62 - 22, p.round < Game.state.round);
      px += 22;
    }
  }

  function drawVehicleIcon(type, x, y, armed) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = armed ? '#ff5340' : '#e8e0c8';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1;
    if (type === 'rocket') {
      ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(3.5, -1); ctx.lineTo(3.5, 6); ctx.lineTo(-3.5, 6); ctx.lineTo(-3.5, -1); ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else if (type === 'bomber') {
      ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(7, 4); ctx.lineTo(2, 3); ctx.lineTo(0, 7); ctx.lineTo(-2, 3); ctx.lineTo(-7, 4); ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else { // sub
      ctx.beginPath(); ctx.ellipse(0, 1, 8, 3.5, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillRect(-2, -5, 4, 5);
    }
    if (armed) { // pulsing warning
      const k = (performance.now() / 300) % 2;
      ctx.strokeStyle = 'rgba(255,80,60,' + (k < 1 ? k : 2 - k) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 11, 0, 7); ctx.stroke();
    }
    ctx.restore();
  }

  function drawCity(city, nation) {
    const x = city.x, y = city.y;
    const pop = city.pop;
    // ground pad
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(x, y + 6, 20, 6, 0, 0, 7); ctx.fill();
    // buildings: count & height scale with population
    const count = Math.max(1, Math.min(7, Math.round(pop * 0.7) + 1));
    const seedBase = (city.x * 13 + city.y * 7) | 0;
    for (let i = 0; i < count; i++) {
      const seed = Math.abs(Math.sin(seedBase + i * 3.7));
      const w = 5 + (seed * 4) | 0;
      const h = Math.min(34, 4 + pop * 2.0 * (0.6 + seed * 0.8));
      const bx = x - count * 4 + i * 8;
      const col = pop > 6 ? '#cdd6e0' : pop > 3 ? '#b7a98c' : '#9c8a6e';
      ctx.fillStyle = shade(col.length === 7 ? col : '#b7a98c', 0.75 + seed * 0.4);
      ctx.fillRect(bx, y + 5 - h, w, h);
      // windows
      ctx.fillStyle = 'rgba(255,238,150,0.75)';
      for (let wy = y + 2 - h; wy < y + 2; wy += 5) {
        if (Math.sin(seed * 90 + wy) > -0.3) ctx.fillRect(bx + 1.5, wy, 2, 2);
      }
    }
    if (pop <= 0) { // ruins
      ctx.fillStyle = '#544c44';
      ctx.beginPath(); ctx.moveTo(x - 12, y + 5); ctx.lineTo(x - 6, y - 2); ctx.lineTo(x, y + 5); ctx.lineTo(x + 5, y); ctx.lineTo(x + 12, y + 5); ctx.closePath(); ctx.fill();
    }
    // population label
    ctx.font = 'bold 10px Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillText(pop.toFixed(1) + 'M', x + 1, y + 18);
    ctx.fillStyle = '#fff';
    ctx.fillText(pop.toFixed(1) + 'M', x, y + 17);
    // hover ring
    if (hover && hover.type === 'city' && hover.city === city) ring(x, y, 24, '#ffe27a');
  }

  function drawSite(site) {
    const x = site.x, y = site.y;
    const owner = site.owner >= 0 ? Game.state.nations[site.owner] : null;
    // owner ring
    ctx.strokeStyle = owner ? owner.leader.color : '#888';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(x, y, 14, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath(); ctx.arc(x, y, 13, 0, 7); ctx.fill();
    ctx.save();
    ctx.translate(x, y);
    if (site.type === 'oil') {
      ctx.strokeStyle = '#e8d8a0'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-6, 8); ctx.lineTo(0, -9); ctx.lineTo(6, 8); ctx.moveTo(-4, 3); ctx.lineTo(4, 3); ctx.stroke();
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.ellipse(0, -9, 4, 2.4, 0, 0, 7); ctx.fill();
    } else if (site.type === 'mine') {
      ctx.fillStyle = '#9a8f80';
      ctx.beginPath(); ctx.moveTo(-9, 8); ctx.quadraticCurveTo(0, -10, 9, 8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2b2b2b'; ctx.beginPath(); ctx.arc(0, 7, 4, Math.PI, 0); ctx.fill();
    } else {
      ctx.fillStyle = '#8f97a3'; ctx.fillRect(-9, -2, 18, 10);
      ctx.fillStyle = '#6d747e'; ctx.fillRect(-7, -9, 4, 8); ctx.fillRect(1, -7, 4, 6);
      ctx.fillStyle = 'rgba(220,220,220,0.5)';
      const k = (performance.now() / 900) % 1;
      ctx.beginPath(); ctx.arc(-5, -12 - k * 6, 2.5 + k * 2, 0, 7); ctx.fill();
    }
    ctx.restore();
    if (hover && hover.type === 'site' && hover.site === site) ring(x, y, 19, '#ffe27a');
  }

  function drawCarrier(c) {
    ctx.save();
    ctx.translate(c.x, c.y);
    const col = Game.state.nations[c.owner].leader.color;
    // wake
    ctx.strokeStyle = 'rgba(220,240,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-16, 5); ctx.lineTo(-26, 8); ctx.moveTo(-16, 5); ctx.lineTo(-26, 3); ctx.stroke();
    // hull
    ctx.fillStyle = '#5d6670';
    ctx.beginPath(); ctx.moveTo(-16, 2); ctx.lineTo(16, 2); ctx.lineTo(12, 8); ctx.lineTo(-13, 8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7d8894'; ctx.fillRect(-15, -1, 30, 4);
    ctx.fillStyle = '#3c434b'; ctx.fillRect(4, -7, 6, 6);
    ctx.fillStyle = col; ctx.fillRect(-14, -5, 7, 4);
    ctx.restore();
    if (hover && hover.type === 'carrier' && hover.carrier === c) ring(c.x, c.y, 24, '#ffe27a');
    if (c.arrived) ring(c.x, c.y, 20, 'rgba(255,90,70,0.8)');
  }

  function ring(x, y, r, col) {
    const k = (performance.now() / 500) % 1;
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(x, y, r + k * 4, 0, 7); ctx.stroke();
  }

  // Targeting highlights: pulse every valid target.
  function drawTargeting() {
    const tg = window.UI && UI.targeting;
    if (!tg) return;
    const st = Game.state;
    if (tg.want === 'enemyCity') {
      for (const n of st.nations) {
        if (n.isPlayer || !n.alive || (tg.nation != null && n.id !== tg.nation)) continue;
        for (const c of n.cities) if (c.pop > 0) ring(c.x, c.y, 26, 'rgba(255,70,60,0.9)');
      }
    } else if (tg.want === 'cityOrSite') {
      for (const n of st.nations) {
        if (n.isPlayer || !n.alive) continue;
        for (const c of n.cities) if (c.pop > 0) ring(c.x, c.y, 26, 'rgba(255,70,60,0.9)');
      }
      for (const s of st.sites) if (s.owner !== 0) ring(s.x, s.y, 20, 'rgba(255,180,60,0.9)');
    } else if (tg.want === 'carrier') {
      for (const c of st.carriers) if (c.owner !== 0) ring(c.x, c.y, 24, 'rgba(255,70,60,0.9)');
    }
  }

  // ---- animation system ----
  function play(drawFn, dur) {
    return new Promise(res => {
      anims.push({ t0: performance.now(), dur, draw: drawFn, resolve: res });
      // Backstop: rAF pauses in background tabs; never leave the engine awaiting an anim.
      setTimeout(res, dur + 1000);
    });
  }

  function lerp(a, b, k) { return a + (b - a) * k; }
  function ease(k) { return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; }

  const FX = {
    // opening silo / airbase / sub-pen flash at a nation
    prep(o) {
      return play(k => {
        ctx.strokeStyle = 'rgba(255,220,120,' + (1 - k) + ')';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(o.x, o.y, 10 + k * 42, 0, 7); ctx.stroke();
        ctx.fillStyle = 'rgba(255,240,200,' + (1 - k) * 0.5 + ')';
        ctx.beginPath(); ctx.arc(o.x, o.y, 8, 0, 7); ctx.fill();
      }, 900);
    },
    projectile(o) { // rocket / plane / sub-launched missile arc
      const mid = { x: (o.from.x + o.to.x) / 2, y: Math.min(o.from.y, o.to.y) - 130 };
      return play(k => {
        const e = ease(k);
        const x = lerp(lerp(o.from.x, mid.x, e), lerp(mid.x, o.to.x, e), e);
        const y = lerp(lerp(o.from.y, mid.y, e), lerp(mid.y, o.to.y, e), e);
        // trail
        ctx.strokeStyle = 'rgba(255,200,120,0.6)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(o.from.x, o.from.y);
        for (let i = 0; i <= 20; i++) {
          const kk = (i / 20) * e;
          ctx.lineTo(lerp(lerp(o.from.x, mid.x, kk), lerp(mid.x, o.to.x, kk), kk),
                     lerp(lerp(o.from.y, mid.y, kk), lerp(mid.y, o.to.y, kk), kk));
        }
        ctx.stroke();
        ctx.save(); ctx.translate(x, y);
        if (o.kind === 'plane') {
          ctx.fillStyle = '#e8e8e8';
          ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-6, -5); ctx.lineTo(-3, 0); ctx.lineTo(-6, 5); ctx.closePath(); ctx.fill();
        } else {
          ctx.fillStyle = '#f2f2f2';
          ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-4, -3); ctx.lineTo(-4, 3); ctx.closePath(); ctx.fill();
          ctx.fillStyle = 'rgba(255,150,60,0.9)';
          ctx.beginPath(); ctx.arc(-6, 0, 3 + Math.random() * 2, 0, 7); ctx.fill();
        }
        ctx.restore();
      }, o.dur || 1300);
    },
    explosion(o) {
      return play(k => {
        const r = 8 + k * 34;
        ctx.fillStyle = 'rgba(255,' + (200 - k * 160 | 0) + ',60,' + (1 - k) + ')';
        ctx.beginPath(); ctx.arc(o.x, o.y, r, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,' + (1 - k) * 0.8 + ')';
        ctx.beginPath(); ctx.arc(o.x, o.y, r + 6, 0, 7); ctx.stroke();
      }, 800);
    },
    nuke(o) { // mushroom cloud
      return play(k => {
        const g = 1 - Math.pow(1 - Math.min(1, k * 1.4), 2);
        // flash
        if (k < 0.18) {
          ctx.fillStyle = 'rgba(255,255,240,' + (0.7 - k * 3) + ')';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        const h = 62 * g, w = 34 * g;
        // stem
        ctx.fillStyle = 'rgba(230,180,120,' + (1 - k * 0.7) + ')';
        ctx.beginPath();
        ctx.moveTo(o.x - 7 * g, o.y);
        ctx.quadraticCurveTo(o.x - 4 * g, o.y - h * 0.6, o.x - 10 * g, o.y - h);
        ctx.lineTo(o.x + 10 * g, o.y - h);
        ctx.quadraticCurveTo(o.x + 4 * g, o.y - h * 0.6, o.x + 7 * g, o.y);
        ctx.closePath(); ctx.fill();
        // cap
        const cg = ctx.createRadialGradient(o.x, o.y - h, 4, o.x, o.y - h, w);
        cg.addColorStop(0, 'rgba(255,220,150,' + (1 - k * 0.6) + ')');
        cg.addColorStop(1, 'rgba(180,90,50,' + (1 - k) * 0.9 + ')');
        ctx.fillStyle = cg;
        ctx.beginPath(); ctx.ellipse(o.x, o.y - h, w, w * 0.62, 0, 0, 7); ctx.fill();
        // ground ring
        ctx.strokeStyle = 'rgba(255,190,90,' + (1 - k) + ')';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.ellipse(o.x, o.y, 12 + k * 55, (12 + k * 55) * 0.4, 0, 0, 7); ctx.stroke();
      }, 2200);
    },
    bio(o) { // sickly green cloud
      return play(k => {
        for (let i = 0; i < 6; i++) {
          const a = i * 1.05 + k * 2;
          ctx.fillStyle = 'rgba(120,220,80,' + (1 - k) * 0.4 + ')';
          ctx.beginPath();
          ctx.arc(o.x + Math.cos(a) * 14 * (0.5 + k), o.y + Math.sin(a) * 9 * (0.5 + k) - k * 10, 8 + k * 10, 0, 7);
          ctx.fill();
        }
      }, 1800);
    },
    intercept(o) { // flak bursts
      return play(k => {
        for (let i = 0; i < 5; i++) {
          const s = Math.abs(Math.sin(i * 5.3 + 1));
          const kk = Math.max(0, Math.min(1, k * 1.6 - i * 0.12));
          if (kk <= 0) continue;
          ctx.strokeStyle = 'rgba(255,255,255,' + (1 - kk) + ')';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(o.x + (s - 0.5) * 60, o.y - 30 - s * 40, 3 + kk * 12, 0, 7);
          ctx.stroke();
        }
      }, 900);
    },
    protest(o) { // propaganda crowd
      return play(k => {
        for (let i = 0; i < 14; i++) {
          const s = Math.abs(Math.sin(i * 7.7));
          const x = o.x + (s - 0.5) * 52;
          const y = o.y + 10 + Math.abs(Math.sin(i * 3.1)) * 10 - Math.sin(k * Math.PI * 3 + i) * 3;
          ctx.fillStyle = 'rgba(' + (i % 2 ? '255,90,70' : '255,220,120') + ',' + (1 - k * 0.6) + ')';
          ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 7); ctx.fill();
        }
        ctx.font = 'bold 13px Verdana';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,255,255,' + (1 - k) + ')';
        ctx.fillText('✊ ✊ ✊', o.x, o.y - 22 - k * 14);
      }, 1600);
    },
    spy(o) {
      return play(k => {
        ctx.font = 'bold 15px Verdana';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(230,230,255,' + Math.sin(k * Math.PI) + ')';
        ctx.fillText('🕶', o.x, o.y - k * 26);
      }, 1200);
    },
    sat(o) { // orbital beam
      return play(k => {
        if (k < 0.55) {
          ctx.fillStyle = 'rgba(160,220,255,' + (0.85 - k) + ')';
          ctx.fillRect(o.x - 4 - k * 6, 0, 8 + k * 12, o.y);
        }
        const r = 6 + k * 46;
        ctx.fillStyle = 'rgba(210,240,255,' + (1 - k) + ')';
        ctx.beginPath(); ctx.arc(o.x, o.y, r, 0, 7); ctx.fill();
      }, 1500);
    },
    sink(o) {
      return play(k => {
        ctx.save();
        ctx.translate(o.x, o.y + k * 12);
        ctx.rotate(k * 0.5);
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = '#5d6670';
        ctx.beginPath(); ctx.moveTo(-16, 2); ctx.lineTo(16, 2); ctx.lineTo(12, 8); ctx.lineTo(-13, 8); ctx.closePath(); ctx.fill();
        ctx.restore();
        ctx.strokeStyle = 'rgba(220,240,255,' + (1 - k) + ')';
        ctx.beginPath(); ctx.arc(o.x, o.y, 10 + k * 26, 0, 7); ctx.stroke();
      }, 1400);
    },
    gi(o) { // infantry raid: little soldiers + muzzle flashes
      return play(k => {
        for (let i = 0; i < 6; i++) {
          const s = Math.abs(Math.sin(i * 9.1));
          const x = lerp(o.x - 60 - s * 20, o.x - 8, Math.min(1, k * 1.5));
          const y = o.y + 8 + (s - 0.5) * 16;
          ctx.fillStyle = '#3d4a33';
          ctx.fillRect(x, y - 4, 3, 6);
          if (k > 0.5 && Math.sin(k * 40 + i * 3) > 0.4) {
            ctx.fillStyle = 'rgba(255,230,120,0.9)';
            ctx.beginPath(); ctx.arc(x + 5, y - 2, 2.2, 0, 7); ctx.fill();
          }
        }
      }, 1400);
    },
    cash(o) {
      return play(k => {
        ctx.font = 'bold 14px Verdana';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(120,255,140,' + (1 - k) + ')';
        ctx.fillText('$', o.x, o.y - k * 30);
      }, 1000);
    },
  };

  // ---- main loop ----
  function frame(t) {
    if (ctx) {
      drawOcean(t);
      const st = window.Game && Game.state;
      if (st && started) {
        st.nations.forEach((n, i) => drawNation(n, i));
        for (const s of st.sites) drawSite(s);
        for (const n of st.nations) for (const c of n.cities) drawCity(c, n);
        for (const c of st.carriers) drawCarrier(c);
        drawTargeting();
      } else {
        // idle title backdrop: silhouettes
        ctx.save(); ctx.globalAlpha = 0.35;
        blobs.forEach((pts, i) => {
          traceBlob(pts);
          ctx.fillStyle = '#123c52'; ctx.fill();
          ctx.strokeStyle = 'rgba(200,220,255,0.2)'; ctx.stroke();
        });
        ctx.restore();
      }
      // animations on top
      const now = performance.now();
      anims = anims.filter(a => {
        const k = (now - a.t0) / a.dur;
        if (k >= 1) { a.resolve(); return false; }
        ctx.save();
        try { a.draw(k); } catch (e) { /* keep loop alive */ }
        ctx.restore();
        return true;
      });
    }
    requestAnimationFrame(frame);
  }

  // ---- hit testing (canvas coords) ----
  function hitTest(x, y) {
    const st = window.Game && Game.state;
    if (!st) return null;
    for (const c of st.carriers) {
      if ((x - c.x) ** 2 + (y - c.y) ** 2 < 22 * 22) return { type: 'carrier', carrier: c };
    }
    for (const n of st.nations) {
      for (const c of n.cities) {
        if ((x - c.x) ** 2 + (y - c.y) ** 2 < 24 * 24) return { type: 'city', city: c, nation: n };
      }
    }
    for (const s of st.sites) {
      if ((x - s.x) ** 2 + (y - s.y) ** 2 < 18 * 18) return { type: 'site', site: s };
    }
    return null;
  }

  return {
    init(cv) { canvas = cv; ctx = cv.getContext('2d'); requestAnimationFrame(frame); },
    setStarted(v) { started = v; },
    setHover(h) { hover = h; },
    hitTest,
    fx: FX,
  };
})();
