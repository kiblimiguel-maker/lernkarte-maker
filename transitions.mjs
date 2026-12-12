import { allowsMotion, play, stopMotion } from './motion.mjs';

const settle = 'cubic-bezier(.2,.83,.27,1)';

// Page changes never reuse the position of an outgoing icon or title.
// Fade the incoming content in place, leaving hover and drag transforms free.
function reveal(element, delay = 0) {
  if (element) play(element, [{ opacity: .42 }, { opacity: 1 }], 180, settle, undefined, delay);
}

export function fillMeter(meter, previous = 0) {
  if (!meter?.firstElementChild || !allowsMotion()) return;
  const next = Number(meter.getAttribute('aria-valuenow'));
  if (previous === next) return;
  play(meter.firstElementChild, [
    { transform: 'scaleX(' + previous / 100 + ')' },
    { transform: 'scaleX(' + next / 100 + ')' }
  ], 410, settle);
}

export function revealPage(root) {
  if (!allowsMotion()) return;
  reveal(root.querySelector('.page-heading, .subpage-heading, h1'));
  reveal(root.querySelector('.study-banner, .guide-tabs, .donation-layout, .empty-state, .library-search-toolbar, .exam-filter'), 12);
  fillMeter(root.querySelector('.study-banner .library-progress'));

  // Only animate the leading items. A large set still costs at most six reveals.
  let count = 0;
  for (const group of root.querySelectorAll('.subject-grid, .folder-grid, .set-grid, .exam-grid, .card-list')) {
    for (const item of group.children) {
      if (count >= 6) return;
      reveal(item, count * 16);
      fillMeter(item.querySelector('.library-progress'));
      count++;
    }
  }
}

export function resetBoot(screen) {
  stopMotion(screen);
  screen.classList.remove('boot-exit');
  screen.inert = false;
  screen.hidden = false;
}

// The outgoing screen is inert and out of flow throughout the handoff.
// A session that resolves before the panel is visible skips the exit entirely.
export function finishBoot(screen, destination) {
  const panel = screen.querySelector('.boot-panel');
  const departing = !screen.hidden && allowsMotion() && Number(getComputedStyle(panel).opacity) > .65;
  screen.hidden = true;
  destination.hidden = false;
  if (!departing) return;
  screen.inert = true;
  screen.classList.add('boot-exit');
  play(screen, [{ opacity: 1 }, { opacity: 0 }], 165, 'ease-out', () => {
    screen.classList.remove('boot-exit');
  });
}

export function toggleBranch(list, expanded) {
  // Capture the current, possibly mid-animation height before reversing.
  const current = list.hidden ? 0 : list.getBoundingClientRect().height;
  const opacity = list.hidden ? .25 : Number(getComputedStyle(list).opacity);
  stopMotion(list);
  list.hidden = false;
  list.inert = !expanded;
  const finish = () => {
    list.classList.remove('resizing');
    list.hidden = !expanded;
    if (!expanded) list.replaceChildren();
  };
  if (!allowsMotion()) return finish();
  const height = expanded ? list.scrollHeight : 0;
  list.classList.add('resizing');
  play(list, [
    { height: current + 'px', opacity, marginBlock: current ? '3px 7px' : '0px' },
    { height: height + 'px', opacity: expanded ? 1 : 0, marginBlock: expanded ? '3px 7px' : '0px' }
  ], expanded ? 215 : 150, settle, finish);
}
