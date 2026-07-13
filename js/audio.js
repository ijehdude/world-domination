'use strict';
/* Global Domination 2 — WebAudio-generated sound effects (no audio files). */
var AUDIO = (function () {
  let ctx = null;
  let muted = false;

  function ac() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function noiseBuffer(c, secs) {
    const buf = c.createBuffer(1, c.sampleRate * secs, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  // Generic enveloped oscillator.
  function tone(freq0, freq1, dur, type, vol, when) {
    const c = ac(); if (!c || muted) return;
    const t = c.currentTime + (when || 0);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, freq1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noise(dur, vol, filterFreq, when) {
    const c = ac(); if (!c || muted) return;
    const t = c.currentTime + (when || 0);
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c, dur);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(filterFreq, t);
    f.frequency.exponentialRampToValueAtTime(60, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(c.destination);
    src.start(t);
  }

  const sfx = {
    click()   { tone(700, 500, 0.06, 'square', 0.08); },
    hover()   { tone(900, 900, 0.03, 'sine', 0.03); },
    error()   { tone(180, 120, 0.2, 'sawtooth', 0.1); },
    cash()    { tone(1180, 1180, 0.07, 'square', 0.09); tone(1560, 1560, 0.09, 'square', 0.09, 0.08); },
    launch()  { noise(1.4, 0.22, 900); tone(90, 380, 1.2, 'sawtooth', 0.12); },
    boom()    { noise(0.9, 0.5, 500); tone(120, 30, 0.7, 'sine', 0.4); },
    nuke()    { noise(2.4, 0.6, 320); tone(70, 22, 2.0, 'sine', 0.5); tone(50, 18, 2.4, 'triangle', 0.3, 0.1); },
    siren()   { for (let i = 0; i < 3; i++) { tone(620, 880, 0.4, 'sawtooth', 0.07, i * 0.5); tone(880, 620, 0.4, 'sawtooth', 0.07, i * 0.5 + 0.35); } },
    flak()    { noise(0.25, 0.25, 1800); noise(0.2, 0.2, 1500, 0.12); },
    spy()     { tone(1200, 400, 0.3, 'sine', 0.06); tone(400, 1200, 0.3, 'sine', 0.06, 0.25); },
    protest() { noise(0.8, 0.12, 700); tone(300, 340, 0.5, 'square', 0.03, 0.1); },
    sonar()   { tone(880, 860, 0.5, 'sine', 0.09); tone(880, 860, 0.4, 'sine', 0.05, 0.6); },
    sink()    { noise(1.2, 0.3, 400); tone(200, 40, 1.4, 'sine', 0.15); },
    fanfare() { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.35, 'triangle', 0.14, i * 0.16)); },
    defeat()  { [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.97, 0.5, 'triangle', 0.14, i * 0.3)); },
    tick()    { tone(1000, 1000, 0.02, 'square', 0.03); },
  };

  return {
    play(name) { try { if (sfx[name]) sfx[name](); } catch (e) { /* audio is optional */ } },
    toggleMute() { muted = !muted; return muted; },
    get muted() { return muted; },
    unlock() { ac(); },
  };
})();
