import { allowsMotion } from './motion.mjs';

function studyTiming() {
  const styles = getComputedStyle(document.documentElement);
  function duration(name, fallback) {
    // Production CSS can use seconds, Web Animations expects milliseconds.
    const value = styles.getPropertyValue(`--study-${name}-duration`).trim();
    const time = /^(\d*\.?\d+)(ms|s)$/.exec(value);
    return time ? Number(time[1]) * (time[2] === 's' ? 1000 : 1) : fallback;
  }
  return {
    step: duration('step', 160),
    swipe: duration('swipe', 520),
    flip: duration('flip', 230),
    easing: styles.getPropertyValue('--motion-ease-out').trim() || 'ease-out'
  };
}

// Keep the verdict still long enough to read, then give way to the next card
// with a short fade. The card never travels across the screen.
function ratingExit(direction) {
  return [
    { transform: 'translate3d(0, 0, 0)', opacity: 1 },
    { offset: .5, transform: 'translate3d(0, 0, 0)', opacity: 1 },
    { transform: `translate3d(${direction * 3}%, 0, 0)`, opacity: 0 }
  ];
}

// A flip and a step each own multiple synchronized effects. The DOM always
// describes the destination, so cancellation never has to replay user input.
export function bindStudyMotion(prepareStack) {
  const timing = studyTiming();
  let transition = null;
  let turn = null;

  function stopStudyTransition(settle = false) {
    if (!transition) return;
    const { effects, outgoing, active, nextCardId } = transition;
    transition = null;
    for (const effect of effects) effect.cancel();
    stopStudyFlip(outgoing);
    active.button.style.removeProperty('background-color');
    if (settle) prepareStack(outgoing, nextCardId);
  }

  function stopStudyFlip(slot) {
    if (!turn || (slot && turn.slot !== slot)) return;
    turn.front.cancel();
    turn.back.cancel();
    turn = null;
  }

  function animateStudyFlip(slot, flipped) {
    // A new tap takes precedence over feedback from the preceding card.
    stopStudyTransition(true);
    const to = flipped ? 180 : 0;
    const progress = turn?.front.effect.getComputedTiming().progress ?? 0;
    const from = turn && turn.front.playState !== 'finished'
      ? turn.from + (turn.to - turn.from) * progress : 180 - to;
    stopStudyFlip();
    if (Math.abs(to - from) < 1 || !allowsMotion()) return;

    const options = { duration: timing.flip * Math.abs(to - from) / 180, easing: 'ease-in-out', fill: 'backwards' };
    // Keep each face on its own side of the 90° edge, including mid-turn reversals.
    const angles = [from];
    if (Math.min(from, to) < 90 && Math.max(from, to) > 90) angles.push(90);
    angles.push(to);
    function rotate(face, back) {
      return face.animate(angles.map(angle => {
        const rotation = back ? Math.max(-90, angle - 180) : Math.min(90, angle);
        // Recede with the turn so the near edge clears the score and buttons
        // even at the maximum card width, without measuring layout on tap.
        const depth = -Math.abs(rotation) / 90;
        return {
          offset: (angle - from) / (to - from),
          transform: `perspective(2200px) translateZ(calc(${depth} * min(60vw, 480px))) rotateY(${rotation}deg)`,
          visibility: (back ? angle > 90 : angle < 90) ? 'visible' : 'hidden'
        };
      }), options);
    }
    const front = rotate(slot.inner.querySelector('.study-front'), false);
    const back = rotate(slot.inner.querySelector('.study-back'), true);
    turn = { slot, front, back, from, to };
    const settle = () => { if (turn?.front === front) stopStudyFlip(); };
    front.finished.then(settle, settle);
    back.finished.then(settle, settle);
  }

  function animateStudyStep(outgoing, active, direction, scored, nextCardId) {
    if (scored) stopStudyFlip(outgoing);
    else if (turn?.slot === outgoing) {
      // Fade from the visible angle instead of flashing the other side.
      turn.front.pause();
      turn.back.pause();
    }
    const options = {
      duration: scored ? timing.swipe : timing.step,
      easing: scored ? 'ease-in-out' : timing.easing,
      fill: 'both'
    };
    const exit = outgoing.swipeLayer.animate(scored ? ratingExit(direction) : [
      { transform: 'translate3d(0, 0, 0)', opacity: 1 },
      { offset: .55, opacity: 0 },
      { transform: `translate3d(${direction * 3}%, 0, 0)`, opacity: 0 }
    ], options);
    const enter = active.slot.animate([
      { transform: `translate3d(${scored ? 0 : -direction}%, 0, 0) scale(.99)`, opacity: .86 },
      { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 }
    ], options);
    const effects = [exit, enter];
    if (!scored) {
      // Keep a solid card underneath while one text gives way to the next.
      active.button.style.backgroundColor = 'var(--study-front-surface)';
      effects.push(active.inner.animate([{ opacity: 0 }, { offset: .55, opacity: 0 }, { opacity: 1 }], options));
    }
    transition = { effects, outgoing, active, nextCardId };
    const settle = () => { if (transition?.effects === effects) stopStudyTransition(true); };
    for (const effect of effects) effect.finished.then(settle, settle);
  }

  return { stopStudyTransition, stopStudyFlip, animateStudyFlip, animateStudyStep };
}
