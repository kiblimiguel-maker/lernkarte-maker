import { allowsMotion, motion, play, stopMotion } from './motion.mjs';

const settle = motion.decelerate;

// Only link a tile to its own detail page. No snapshots, clones or deferred
// rendering: users can follow the next link before the first animation ends.
export function navigationAnchor({ subject, folder, set, exam }) {
  if (exam) return [`[data-exam-open="${CSS.escape(exam)}"] .exam-card-title`, '#exam-title'];
  if (set) return [`[data-open-set="${CSS.escape(set)}"] .set-card-heading h2`, '.subpage-heading h1'];
  if (folder) return [`[data-open-folder="${CSS.escape(folder)}"] .folder-icon`, '.library-folder-heading .subject-icon'];
  if (subject) return [`[data-open-subject="${CSS.escape(subject)}"] .subject-icon`, '.subject-heading .subject-icon'];
  return null;
}

function visibleBounds(node) {
  const rect = node?.getBoundingClientRect();
  return rect?.width && rect.height && rect.top < innerHeight && rect.bottom > 0 ? rect : null;
}

export function captureNavigation(root, previous, next) {
  if (!allowsMotion()) return;
  const source = next && visibleBounds(root.querySelector(next[0]));
  if (source) return { source, selector: next[1] };
  const returning = previous && visibleBounds(root.querySelector(previous[1]));
  if (returning) return { source: returning, selector: previous[0] };
}

function connectAnchor(root, { source, selector }) {
  const node = root.querySelector(selector);
  const dest = visibleBounds(node);
  if (!dest) return;
  // Project long journeys onto a short vector. Keep text close to its final
  // baseline and allow a little more travel for a matching folder or emoji.
  const icon = node.matches('.subject-icon,.folder-icon');
  const x = source.left - dest.left;
  const y = source.top - dest.top;
  const distance = Math.hypot(x,y);
  if (distance < 2) return;
  const weight = Math.min(1, (icon ? 24 : 12) / distance);
  const scale = icon ? Math.max(.85, Math.min(1.15, source.height / dest.height)) : 1;
  play(node, [
    { translate: `${x*weight}px ${y*weight}px`, scale, opacity: .65 },
    { translate: '0 0', scale: 1, opacity: 1 }
  ], motion.shared, settle);
}

const panels = { cards: '#study-stage', write: '#study-write-panel', play: '#study-pairs-panel' };
const modes = Object.keys(panels);
export function switchPanel(dialog, previous, next) {
  if (previous === next || !dialog.open) return;
  if (!panels[previous] || !panels[next]) return;
  stopMotion(dialog.querySelector(panels[previous]));
  if (!allowsMotion()) return;
  // The board is clickable from the first frame. Keep the tiles stationary,
  // including their offset parent, while the mode indicator slides into place.
  if (next === 'play') return reveal(dialog.querySelector(panels.play));
  const direction = modes.indexOf(next) > modes.indexOf(previous) ? 1 : -1;
  play(dialog.querySelector(panels[next]), [
    { translate: `${direction * 6}px 0`, opacity: .68 }, { translate: '0 0', opacity: 1 }
  ], motion.switch, settle);
}

// Keep container reveals stationary so they never compete with drag and hover.
function reveal(element, delay = 0) {
  if (element) play(element, [{ opacity: .58 }, { opacity: 1 }], motion.page, settle, undefined, delay);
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

export function revealPage(root, anchor) {
  if (!allowsMotion()) return;
  if (anchor) connectAnchor(root, anchor);
  reveal(root.querySelector('.page-heading, .subpage-heading, h1'));
  reveal(root.querySelector('.study-banner, .guide-tabs, .donation-layout, .empty-state, .library-search-toolbar, .exam-filter'), 12);

  // Only animate the leading items. A large set still costs at most six reveals.
  let count = 0;
  for (const group of root.querySelectorAll('.subject-grid, .folder-grid, .set-grid, .exam-grid, .card-list')) {
    for (const item of group.children) {
      if (count >= 6) return;
      reveal(item, count * 16);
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
  play(screen, [{ opacity: 1 }, { opacity: 0 }], motion.state, motion.easeOut, () => {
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
    { height: current + 'px', opacity },
    { height: height + 'px', opacity: expanded ? 1 : 0 }
  ], expanded ? 215 : 150, settle, finish);
}
