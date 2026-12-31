import { createPairGame, choosePairTile, advancePairRound } from './study-pairs.mjs';
import './study-pairs.css';
import { celebrate, play, shake, stopMotion, swapText, updateCount } from './motion.mjs';

const roundDelay = 400;

function clock(milliseconds) {
  const seconds = Math.floor(milliseconds / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

export function bindStudyPairs(dialog, applyCardTheme) {
  const element = name => dialog.querySelector('#study-pairs-' + name);
  const panel = element('panel');
  const board = element('board');
  const selectionMark = element('selection-mark').content;
  const round = element('round');
  const progress = element('progress');
  const lives = element('lives');
  const heart = panel.querySelector('.pairs-life-count svg');
  const time = element('time');
  const feedback = element('feedback');
  const result = element('result');
  const resultTitle = element('result-title');
  const summary = element('summary');
  const restart = element('restart');
  let entries = [];
  let game = null;
  let elapsed = 0;
  let activeSince = null;
  let tick;
  let roundTimer;
  let wrongTimer;

  function updateTime() {
    time.textContent = clock(elapsed + (activeSince === null ? 0 : performance.now() - activeSince));
  }

  function freezeTime() {
    if (activeSince !== null) elapsed += performance.now() - activeSince;
    activeSince = null;
    clearInterval(tick);
    updateTime();
  }

  function refreshTimer() {
    clearInterval(tick);
    if (activeSince !== null && !document.hidden) {
      updateTime();
      tick = setInterval(updateTime, 1000);
    }
  }

  function updateStats() {
    panel.dataset.status = game.status;
    panel.style.setProperty('--pairs-completed', game.matchedCount / game.totalPairs);
    panel.classList.toggle('is-last-life', game.lives === 1);
    swapText(round, 'Runde ' + game.round);
    updateCount(progress, game.matchedCount + ' / ' + game.totalPairs + (game.totalPairs === 1 ? ' Paar' : ' Paare'));
    updateCount(lives, game.lives);
  }

  function announce(text, kind = '') {
    swapText(feedback, text);
    feedback.dataset.kind = kind;
  }

  function announceChoice(button) {
    if (button) announce('Was passt zu «' + button.textContent + '»?', 'selected');
    else announce('Finde die passenden Paare.');
  }

  function tileButton(tile) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pairs-tile';
    button.dataset.id = tile.id;
    button.dataset.side = tile.side;
    if (tile.themeId && tile.themeId !== document.documentElement.dataset.cardTheme) {
      applyCardTheme(tile.themeId, button);
    }
    button.textContent = tile.text;
    button.append(selectionMark.cloneNode(true));
    button.setAttribute('aria-label', tile.text + (tile.side === 'front' ? ', Vorderseite' : ', Rückseite'));
    button.setAttribute('aria-pressed', String(game.selectedId === tile.id));
    if (tile.matched) markMatched(button);
    return button;
  }

  function markMatched(button) {
    button.disabled = true;
    button.dataset.matched = 'true';
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-hidden', 'true');
  }

  function showBoard(focus = true) {
    feedback.hidden = false;
    result.hidden = true;
    board.hidden = false;
    board.style.setProperty('--pairs-columns', Math.min(6, game.tiles.length));
    board.style.setProperty('--pairs-mobile-columns', Math.min(3, game.tiles.length));
    board.replaceChildren(...game.tiles.map(tileButton));
    updateStats();
    const selected = board.querySelector('[aria-pressed="true"]');
    announceChoice(selected);
    if (focus) {
      const next = selected ?? board.querySelector('button:enabled');
      next?.focus({ preventScroll: true });
    }
  }

  function showResult() {
    freezeTime();
    feedback.hidden = true;
    board.hidden = true;
    result.hidden = false;
    const won = game.status === 'won';
    resultTitle.textContent = won ? 'Alle Paare gefunden!' : 'Keine Leben mehr';
    const pairCount = game.totalPairs + (game.totalPairs === 1 ? ' Paar' : ' Paare');
    summary.textContent = won
      ? pairCount + ' in ' + clock(elapsed)
      : game.matchedCount + ' / ' + pairCount + ' · ' + clock(elapsed);
    resultTitle.focus({ preventScroll: true });
  }

  function suspend() {
    clearTimeout(roundTimer);
    clearTimeout(wrongTimer);
    if (game) freezeTime();
    panel.hidden = true;
  }

  function stop() {
    suspend();
    game = null;
    entries = [];
    elapsed = 0;
    board.replaceChildren();
    delete panel.dataset.status;
  }

  function resume() {
    if (!game) return false;
    if (!panel.hidden) return true;
    panel.hidden = false;
    if (game.status === 'won' || game.status === 'lost') {
      showResult();
    } else {
      if (game.status === 'round-complete') advancePairRound(game);
      activeSince = performance.now();
      refreshTimer();
      showBoard();
    }
    return true;
  }

  function start(pairs) {
    stop();
    if (!pairs.length) return;
    entries = pairs;
    game = createPairGame(entries);
    resume();
  }

  // A recent tap can clear the browser's pressed state before Space is released.
  // Activate once on release, and cancel if focus left the tile in between.
  let spaceTile = null;
  board.addEventListener('keydown', event => {
    if (event.key !== ' ' || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!event.target.matches('button.pairs-tile:enabled')) return;
    event.preventDefault();
    if (!event.repeat) spaceTile = event.target;
  });
  board.addEventListener('focusout', () => { spaceTile = null; });
  board.addEventListener('keyup', event => {
    if (event.key !== ' ' || !spaceTile) return;
    const tile = spaceTile;
    spaceTile = null;
    event.preventDefault();
    if (event.target === tile) tile.click();
  });

  board.addEventListener('click', event => {
    const button = event.target.closest('button.pairs-tile');
    if (!button || button.disabled || panel.hidden || game?.status !== 'playing') return;
    const previous = board.querySelector('[aria-pressed="true"]');
    const outcome = choosePairTile(game, button.dataset.id);
    if (outcome === 'ignored') return;
    clearTimeout(wrongTimer);
    board.querySelectorAll('.is-wrong').forEach(tile => {
      stopMotion(tile);
      tile.classList.remove('is-wrong');
    });
    previous?.setAttribute('aria-pressed', 'false');
    if (outcome === 'selected' || outcome === 'deselected') {
      button.setAttribute('aria-pressed', String(outcome === 'selected'));
      announceChoice(outcome === 'selected' ? button : null);
      return;
    }
    updateStats();
    if (outcome === 'unavailable') {
      announce('Das passt auch. Suche ein anderes Paar.');
      return;
    }
    if (outcome === 'wrong') {
      play(heart, [
        { transform: 'scale(1)' }, { transform: 'scale(.72)', offset: .32 }, { transform: 'scale(1)' }
      ], 240);
      if (game.status === 'lost') { showResult(); return; }
      previous.classList.add('is-wrong');
      button.classList.add('is-wrong');
      shake(button);
      wrongTimer = setTimeout(() => {
        previous.classList.remove('is-wrong');
        button.classList.remove('is-wrong');
      }, 450);
      announce(game.lives === 1 ? 'Kein Paar. Letztes Leben!' : 'Kein Paar. Noch ' + game.lives + ' Leben.', 'wrong');
      return;
    }
    const moveFocus = board.contains(document.activeElement);
    markMatched(previous);
    markMatched(button);
    if (game.status === 'won') {
      showResult();
      celebrate(resultTitle);
      return;
    }
    if (game.status === 'round-complete') {
      announce('Runde ' + game.round + ' geschafft!', 'correct');
      roundTimer = setTimeout(() => {
        const stillOnBoard = board.contains(document.activeElement) || document.activeElement === document.body;
        advancePairRound(game);
        showBoard(moveFocus && stillOnBoard);
      }, roundDelay);
    } else {
      announce('Paar gefunden! ' + game.matchedCount + ' von ' + game.totalPairs + '.', 'correct');
      if (moveFocus) {
        const available = board.querySelectorAll('button:enabled');
        const next = [...available].find(tile => button.compareDocumentPosition(tile) & Node.DOCUMENT_POSITION_FOLLOWING);
        (next ?? available[0])?.focus({ preventScroll: event.detail !== 0 });
      }
    }
  });
  restart.addEventListener('click', () => start(entries));
  document.addEventListener('visibilitychange', refreshTimer);

  return { start, stop, suspend, resume };
}
