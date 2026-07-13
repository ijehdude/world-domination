'use strict';
/* Global Domination 2 — bootstrap: start screen, roster selection, help. */
(function () {
  const $ = id => document.getElementById(id);
  const picked = [];

  function renderRoster() {
    const roster = $('roster');
    roster.innerHTML = '';
    for (const leader of DATA.LEADERS) {
      const card = document.createElement('div');
      card.className = 'lcard' + (picked.includes(leader) ? ' picked' : '');
      card.appendChild(Portraits.makeCanvas(leader, 84));
      const info = document.createElement('div');
      info.innerHTML = '<b>' + leader.name + '</b>' +
        '<i>' + leader.country + ' — ' + DATA.PERSONALITY_LABEL[leader.personality] + '</i>' +
        '<span>' + leader.desc + '</span>';
      card.appendChild(info);
      card.onclick = () => {
        AUDIO.unlock(); AUDIO.play('click');
        const i = picked.indexOf(leader);
        if (i >= 0) picked.splice(i, 1);
        else if (picked.length < 4) picked.push(leader);
        else AUDIO.play('error');
        renderRoster();
      };
      roster.appendChild(card);
    }
    $('pickcount').textContent = picked.length + ' / 4 rivals selected';
    $('btn-start').disabled = picked.length !== 4;
  }

  function show(id) {
    for (const s of document.querySelectorAll('.screen')) s.classList.add('hidden');
    $(id).classList.remove('hidden');
  }

  function start() {
    AUDIO.unlock(); AUDIO.play('fanfare');
    Game.newGame(picked.slice());
    show('screen-game');
    UI.startGame();
  }

  let helpReturn = 'screen-start';
  function openHelp(from) {
    helpReturn = from;
    show('screen-help');
  }

  window.addEventListener('DOMContentLoaded', () => {
    UI.init();
    renderRoster();
    $('btn-start').onclick = start;
    $('btn-help').onclick = () => { AUDIO.play('click'); openHelp('screen-start'); };
    $('btn-help2').onclick = () => { AUDIO.play('click'); openHelp('screen-game'); };
    $('btn-help-back').onclick = () => { AUDIO.play('click'); show(helpReturn); };
    $('btn-again').onclick = () => location.reload();

    // testing hook: ?autostart=1 picks the first four leaders and begins
    if (/[?&]autostart=1/.test(location.search)) {
      picked.length = 0;
      picked.push(...DATA.LEADERS.slice(0, 4));
      start();
    }
    document.body.dataset.gdReady = '1';
  });

  window.onerror = (msg) => { document.body.dataset.gdError = String(msg); };
})();
