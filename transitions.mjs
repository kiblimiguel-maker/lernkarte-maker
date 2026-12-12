import { allowsMotion, play, stopMotion } from './motion.mjs';

const settle = 'cubic-bezier(.2,.83,.27,1)';
const tileParts = {
  subject: ['.subject-icon', '.subject-heading .subject-icon'],
  folder: ['.folder-icon', '.library-folder-heading .subject-icon'],
  set: ['h2', '.subpage-heading h1'],
  exam: ['.exam-symbol', '.exam-detail-heading .exam-symbol']
};

function tileSelector({ type, id }) {
  const attr = type === 'exam' ? 'data-exam-open' : 'data-open-' + type;
  return '[' + attr + '="' + CSS.escape(id) + '"] ' + tileParts[type][0];
}

function visibleBox(element) {
  const box = element?.getBoundingClientRect();
  if (!box?.width || !box.height || box.bottom <= 0 || box.top >= innerHeight ||
      box.left < -1 || box.right > innerWidth + 1) return null;
  return box;
}

// Animate the real destination from the old screen position. No screenshot,
// duplicate focus targets, delayed navigation or changes to the scroll offset.
function connect(from, target, text = false) {
  if (!from || !target) return false;
  const to = visibleBox(target);
  if (!to) return false;
  const x = from.left - to.left;
  const y = from.top - to.top;
  const scale = from.height / to.height;
  if (Math.hypot(x, y) > 860 || scale < .45 || scale > 2.2) return false;
  // Titles with different line breaks are clearer with a simple reveal.
  if (text && (to.height > 46 || from.height > 46 || Math.abs(to.width * scale - from.width) > 44)) return false;
  const card = target.closest('.subject-card, .exam-card, .set-card, .folder-card');
  card?.classList.add('sharing-symbol');
  target.classList.add('motion-connecting');
  play(target, [
    { transformOrigin: '0 0', transform: 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')', opacity: .85 },
    { transformOrigin: '0 0', transform: 'none', opacity: 1 }
  ], 320, settle, () => {
    target.classList.remove('motion-connecting');
    card?.classList.remove('sharing-symbol');
  });
  return true;
}

// Called before replacing the page. A back action reverses the same link.
export function capturePage(root, previous, next) {
  if (!allowsMotion() || document.body.classList.contains('is-organising')) return null;
  const tile = next && root.querySelector(tileSelector(next));
  const forward = visibleBox(tile);
  if (forward) return { from: forward, target: tileParts[next.type][1], text: next.type === 'set' };
  if (!previous) return {};
  return {
    from: visibleBox(root.querySelector(tileParts[previous.type][1])),
    target: tileSelector(previous), text: previous.type === 'set', back: true
  };
}

function reveal(element, offset, delay = 0) {
  play(element, [
    { opacity: .38, translate: '0 ' + offset + 'px' },
    { opacity: 1, translate: '0 0' }
  ], 225, settle, undefined, delay);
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

export function revealPage(root, transition = {}) {
  if (!transition || !allowsMotion()) return;
  const shared = transition.from && root.querySelector(transition.target);
  const linked = connect(transition.from, shared, transition.text);
  const heading = root.querySelector('h1');
  if (heading && (!linked || heading !== shared)) {
    play(heading, [
      { opacity: .48, translate: '0 4px', filter: 'blur(2px)' },
      { opacity: 1, translate: '0 0', filter: 'blur(0)' }
    ], 205, settle);
  }
  const first = root.querySelector('.study-banner, .guide-tabs, .donation-layout, .empty-state, .library-search-toolbar, .exam-filter');
  if (first) reveal(first, 5);
  const subtitle = root.querySelector('.page-subtitle');
  if (subtitle) reveal(subtitle, 4, 20);
  fillMeter(root.querySelector('.study-banner .library-progress'));

  // Only animate the leading items. A large set still costs at most six reveals.
  let count = 0;
  for (const group of root.querySelectorAll('.subject-grid, .folder-grid, .set-grid, .exam-grid, .card-list')) {
    for (const item of group.children) {
      if (count >= 6) return;
      if (linked && item.contains(shared)) continue;
      reveal(item, transition.back && linked ? -5 : 8, count * 22);
      fillMeter(item.querySelector('.library-progress'));
      count++;
    }
  }
}

export function resetBoot(screen) {
  stopMotion(screen);
  screen.classList.remove('boot-exit', 'logo-linked');
  screen.inert = false;
  screen.hidden = false;
}

// The outgoing screen is inert and out of flow throughout the handoff.
// A session that resolves before the panel is visible skips the exit entirely.
export function finishBoot(screen, destination) {
  const panel = screen.querySelector('.boot-panel');
  const departing = !screen.hidden && allowsMotion() && Number(getComputedStyle(panel).opacity) > .65;
  const logo = departing && visibleBox(panel.querySelector('img'));
  screen.hidden = true;
  destination.hidden = false;
  if (!departing) return;
  screen.inert = true;
  screen.classList.add('boot-exit');
  const target = destination.querySelector('.wordmark img');
  if (connect(logo, target)) screen.classList.add('logo-linked');
  play(screen, [{ opacity: 1 }, { opacity: 0 }], 165, 'ease-out', () => {
    screen.classList.remove('boot-exit', 'logo-linked');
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
