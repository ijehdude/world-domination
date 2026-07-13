'use strict';
/* Global Domination 2 — procedural glossy cartoon portraits (no image assets). */
var Portraits = (function () {

  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.min(255, Math.max(0, ((n >> 16) & 255) * f | 0));
    const g = Math.min(255, Math.max(0, ((n >> 8) & 255) * f | 0));
    const b = Math.min(255, Math.max(0, (n & 255) * f | 0));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  // Draws a leader portrait into a canvas of any size (square-ish).
  function draw(canvas, leader) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const f = leader.face;
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    // Background: radial gradient in the leader's colour.
    const bg = ctx.createRadialGradient(W * 0.5, H * 0.35, 8, W * 0.5, H * 0.5, W * 0.75);
    bg.addColorStop(0, shade(leader.color, 1.25));
    bg.addColorStop(1, shade(leader.color, 0.45));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Work in a 100x100 space.
    ctx.scale(W / 100, H / 100);
    const skin = f.skin, dark = shade(skin, 0.78);

    // Shoulders / suit.
    ctx.fillStyle = f.suit;
    ctx.beginPath();
    ctx.moveTo(8, 100); ctx.quadraticCurveTo(12, 68, 34, 64);
    ctx.lineTo(66, 64); ctx.quadraticCurveTo(88, 68, 92, 100);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = shade(f.suit, 1.4);
    ctx.beginPath(); ctx.moveTo(42, 66); ctx.lineTo(50, 78); ctx.lineTo(58, 66); ctx.closePath(); ctx.fill();
    // Shirt V + tie.
    ctx.fillStyle = '#f2ede2';
    ctx.beginPath(); ctx.moveTo(44, 64); ctx.lineTo(50, 74); ctx.lineTo(56, 64); ctx.closePath(); ctx.fill();
    if (f.tie && f.tie !== 'none') {
      ctx.fillStyle = f.tie;
      ctx.beginPath(); ctx.moveTo(48, 68); ctx.lineTo(52, 68); ctx.lineTo(54, 88); ctx.lineTo(50, 94); ctx.lineTo(46, 88); ctx.closePath(); ctx.fill();
    }

    // Neck.
    ctx.fillStyle = dark;
    ctx.fillRect(43, 52, 14, 16);

    // Ears.
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.ellipse(27, 40, 4.5, 6.5, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(73, 40, 4.5, 6.5, 0, 0, 7); ctx.fill();

    // Head.
    const hg = ctx.createLinearGradient(30, 10, 70, 60);
    hg.addColorStop(0, shade(skin, 1.08));
    hg.addColorStop(1, dark);
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.ellipse(50, 38, 22, 26, 0, 0, 7); ctx.fill();

    // Hair (behind accessories).
    ctx.fillStyle = f.hair;
    const hs = f.hairStyle;
    if (hs === 'side') { // combed with side part
      ctx.beginPath(); ctx.ellipse(50, 22, 22, 12, 0, Math.PI, 0); ctx.fill();
      ctx.beginPath(); ctx.moveTo(28, 24); ctx.quadraticCurveTo(34, 12, 58, 13); ctx.quadraticCurveTo(46, 20, 40, 27); ctx.closePath(); ctx.fill();
    } else if (hs === 'thin') { // receding wisps
      ctx.beginPath(); ctx.ellipse(50, 18, 17, 5.5, 0, Math.PI, 0); ctx.fill();
      ctx.fillRect(28, 24, 4, 14); ctx.fillRect(68, 24, 4, 14);
    } else if (hs === 'bouffant') { // tall swept-up
      ctx.beginPath(); ctx.moveTo(28, 26);
      ctx.quadraticCurveTo(30, 2, 52, 4); ctx.quadraticCurveTo(74, 4, 72, 26);
      ctx.quadraticCurveTo(60, 16, 50, 17); ctx.quadraticCurveTo(38, 17, 28, 26);
      ctx.closePath(); ctx.fill();
      ctx.fillRect(26, 24, 5, 12); ctx.fillRect(69, 24, 5, 12);
    } else if (hs === 'slick') { // neat flat top
      ctx.beginPath(); ctx.ellipse(50, 21, 22, 10, 0, Math.PI, 0); ctx.fill();
      ctx.fillRect(28, 20, 44, 6);
    } else if (hs === 'slickback') { // shiny swept back
      ctx.beginPath(); ctx.ellipse(50, 22, 22.5, 12, 0, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = shade(f.hair, 2.5); ctx.lineWidth = 0.8;
      for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(50 + i * 5, 12); ctx.lineTo(50 + i * 6, 22); ctx.stroke(); }
    } else if (hs === 'bob') { // chin-length bob
      ctx.beginPath(); ctx.moveTo(27, 52);
      ctx.quadraticCurveTo(24, 14, 50, 13); ctx.quadraticCurveTo(76, 14, 73, 52);
      ctx.lineTo(66, 52); ctx.quadraticCurveTo(70, 22, 50, 20); ctx.quadraticCurveTo(30, 22, 34, 52);
      ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.ellipse(50, 18, 20, 7, 0, Math.PI, 0); ctx.fill();
    } else if (hs === 'buzz') {
      ctx.beginPath(); ctx.ellipse(50, 20, 20.5, 8.5, 0, Math.PI, 0); ctx.fill();
    } // 'none' = bald

    // Brows — personality driven.
    ctx.strokeStyle = f.hairStyle === 'none' ? '#4a3a2a' : shade(f.hair, 0.8);
    ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    const p = leader.personality;
    ctx.beginPath();
    if (p === 'aggressive') { ctx.moveTo(35, 29); ctx.lineTo(44, 33); ctx.moveTo(65, 29); ctx.lineTo(56, 33); }
    else if (p === 'diplomatic') { ctx.moveTo(35, 30); ctx.quadraticCurveTo(40, 26, 45, 30); ctx.moveTo(55, 30); ctx.quadraticCurveTo(60, 26, 65, 30); }
    else if (p === 'sneaky') { ctx.moveTo(35, 32); ctx.lineTo(45, 30); ctx.moveTo(56, 32); ctx.lineTo(65, 28); }
    else { ctx.moveTo(35, 31); ctx.lineTo(45, 31); ctx.moveTo(55, 31); ctx.lineTo(65, 31); }
    ctx.stroke();

    // Eyes.
    if (f.eyes === 'aviator') {
      ctx.fillStyle = '#20242c';
      ctx.beginPath(); ctx.ellipse(40, 38, 7, 6, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(60, 38, 7, 6, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#d8c56a'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(47, 37); ctx.lineTo(53, 37); ctx.moveTo(33, 37); ctx.lineTo(29, 35); ctx.moveTo(67, 37); ctx.lineTo(71, 35); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.ellipse(38, 36, 2.5, 1.6, -0.5, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(58, 36, 2.5, 1.6, -0.5, 0, 7); ctx.fill();
    } else {
      const narrow = f.eyes === 'narrow';
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.ellipse(40, 37, 4.6, narrow ? 2 : 3.4, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(60, 37, 4.6, narrow ? 2 : 3.4, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#2a2f3a';
      ctx.beginPath(); ctx.arc(40.5, 37, narrow ? 1.4 : 1.9, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(60.5, 37, narrow ? 1.4 : 1.9, 0, 7); ctx.fill();
      if (f.eyes === 'glasses') {
        ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 1.6;
        ctx.strokeRect(33.5, 32.5, 13, 9); ctx.strokeRect(53.5, 32.5, 13, 9);
        ctx.beginPath(); ctx.moveTo(46.5, 36); ctx.lineTo(53.5, 36); ctx.moveTo(33.5, 35); ctx.lineTo(29, 34); ctx.moveTo(66.5, 35); ctx.lineTo(71, 34); ctx.stroke();
      }
    }

    // Nose.
    ctx.strokeStyle = dark; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(50, 40); ctx.quadraticCurveTo(53, 46, 49, 48); ctx.stroke();

    // Mouth.
    ctx.strokeStyle = '#7a4238'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    ctx.beginPath();
    if (f.mouth === 'grin') {
      ctx.moveTo(41, 53); ctx.quadraticCurveTo(50, 60, 59, 53);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.moveTo(43, 54); ctx.quadraticCurveTo(50, 59, 57, 54); ctx.quadraticCurveTo(50, 56.5, 43, 54); ctx.fill();
    } else if (f.mouth === 'smirk') { ctx.moveTo(42, 55); ctx.quadraticCurveTo(52, 57.5, 59, 52.5); ctx.stroke(); }
    else if (f.mouth === 'frown') { ctx.moveTo(42, 56); ctx.quadraticCurveTo(50, 51.5, 58, 56); ctx.stroke(); }
    else if (f.mouth === 'stern') { ctx.moveTo(43, 55); ctx.lineTo(57, 55); ctx.stroke(); }
    else { ctx.moveTo(43, 55); ctx.quadraticCurveTo(50, 56.5, 57, 55); ctx.stroke(); }

    // Facial hair.
    ctx.fillStyle = f.hairStyle === 'none' && f.facial !== 'none' ? '#5c5c56' : f.hair;
    if (f.facial === 'moustache') {
      ctx.beginPath(); ctx.ellipse(45, 51, 5, 1.8, 0.18, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(55, 51, 5, 1.8, -0.18, 0, 7); ctx.fill();
    } else if (f.facial === 'fullbeard') {
      ctx.beginPath(); ctx.moveTo(30, 42);
      ctx.quadraticCurveTo(32, 66, 50, 68); ctx.quadraticCurveTo(68, 66, 70, 42);
      ctx.quadraticCurveTo(66, 56, 50, 58); ctx.quadraticCurveTo(34, 56, 30, 42);
      ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.ellipse(45, 50.5, 5, 1.8, 0.18, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(55, 50.5, 5, 1.8, -0.18, 0, 7); ctx.fill();
    }

    // Accessories (hats).
    if (f.acc === 'cowboy') {
      ctx.fillStyle = '#8a6642';
      ctx.beginPath(); ctx.ellipse(50, 20, 30, 6.5, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.moveTo(34, 20); ctx.quadraticCurveTo(36, 2, 50, 2); ctx.quadraticCurveTo(64, 2, 66, 20); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5f4225'; ctx.fillRect(34, 15, 32, 4);
    } else if (f.acc === 'beret') {
      ctx.fillStyle = '#a41f1f';
      ctx.beginPath(); ctx.ellipse(48, 15, 22, 8, -0.12, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(50, 20, 21, 4, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#d8c56a'; ctx.beginPath(); ctx.arc(40, 14, 2, 0, 7); ctx.fill();
    } else if (f.acc === 'cap' || f.acc === 'peaked') {
      ctx.fillStyle = f.acc === 'peaked' ? '#4d4028' : '#3d4a33';
      ctx.beginPath(); ctx.moveTo(29, 22); ctx.quadraticCurveTo(32, 6, 50, 6); ctx.quadraticCurveTo(68, 6, 71, 22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = shade(f.acc === 'peaked' ? '#4d4028' : '#3d4a33', 0.6);
      ctx.beginPath(); ctx.ellipse(50, 22.5, 22.5, 3.6, 0, 0, 7); ctx.fill();
      if (f.acc === 'peaked') { // gold braid + tall crown
        ctx.fillStyle = '#4d4028';
        ctx.beginPath(); ctx.ellipse(50, 8.5, 16, 4.5, 0, 0, 7); ctx.fill();
        ctx.strokeStyle = '#d8c56a'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(35, 19); ctx.quadraticCurveTo(50, 15, 65, 19); ctx.stroke();
        ctx.fillStyle = '#d8c56a'; ctx.beginPath(); ctx.arc(50, 13, 2.4, 0, 7); ctx.fill();
      } else { // red star
        ctx.fillStyle = '#c33';
        star(ctx, 50, 14, 3.6);
      }
    }

    // Glossy sheen.
    const gl = ctx.createLinearGradient(0, 0, 0, 100);
    gl.addColorStop(0, 'rgba(255,255,255,0.30)');
    gl.addColorStop(0.42, 'rgba(255,255,255,0.05)');
    gl.addColorStop(0.5, 'rgba(255,255,255,0)');
    ctx.fillStyle = gl;
    ctx.fillRect(0, 0, 100, 100);
    ctx.restore();
  }

  function star(ctx, cx, cy, r) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const rr = i % 2 === 0 ? r : r * 0.45;
      ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill();
  }

  // Convenience: make a canvas element with the portrait drawn.
  function makeCanvas(leader, size) {
    const c = document.createElement('canvas');
    c.width = c.height = size * (window.devicePixelRatio > 1 ? 2 : 1);
    c.style.width = c.style.height = size + 'px';
    draw(c, leader);
    return c;
  }

  return { draw, makeCanvas };
})();
