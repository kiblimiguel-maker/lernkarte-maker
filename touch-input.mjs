// Browsers can report programmatic focus as :focus-visible, for example when a
// tap or click opens a dialog. Remember how the user is operating the app so
// focus rings only guide keyboard users.
const root = document.documentElement;
const navigationKeys = new Set(['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End']);
const editable = 'input, textarea, select, [contenteditable="true"]';

if (matchMedia('(hover: none) and (pointer: coarse)').matches) root.dataset.input = 'touch';
addEventListener('pointerdown', event => { root.dataset.input = event.pointerType === 'touch' ? 'touch' : 'mouse'; }, true);
addEventListener('keydown', event => {
  // The on-screen keyboard also sends key events while typing.
  if (event.key === 'Tab' || (navigationKeys.has(event.key) && !event.target.closest?.(editable))) delete root.dataset.input;
}, true);

// iOS lays the keyboard over the page instead of resizing it. Publish the part
// that stays visible so dialogs can keep their actions above the keyboard.
const viewport = window.visualViewport;
let frame = 0;
let lift = 0;

// Safari does not scroll fixed screens. In landscape it leaves their fields
// behind the keyboard, so raise the open screen just enough to see the field.
function raiseField(field) {
  let next = 0;
  if (field) {
    const bounds = field.getBoundingClientRect();
    const top = bounds.top + lift - viewport.offsetTop;
    const hidden = bounds.bottom + lift - viewport.offsetTop - viewport.height;
    // The floating bar above the keyboard still covers part of the reported area.
    if (hidden > -24) next = Math.max(0, Math.round(Math.min(hidden + 24, top - 4)));
  }
  if (next === lift) return;
  lift = next;
  root.toggleAttribute('data-keyboard-lift', lift > 0);
  if (lift) root.style.setProperty('--keyboard-lift', `${-lift}px`);
  else root.style.removeProperty('--keyboard-lift');
}

function updateVisibleArea() {
  frame = 0;
  const covered = window.innerHeight - viewport.height;
  // Pinch zoom also shrinks the visual viewport, but it hides nothing.
  const field = document.activeElement?.matches(editable) ? document.activeElement : null;
  const keyboard = viewport.scale < 1.05 && covered > 120 && Boolean(field);
  const open = keyboard && viewport.height >= 260;
  // With enough room a dialog shrinks instead of moving.
  const raised = field?.closest(open ? '.study-dialog' : '.dialog, .study-dialog');
  raiseField(keyboard && raised ? field : null);
  const opened = open && !root.hasAttribute('data-keyboard');
  root.toggleAttribute('data-keyboard', open);
  if (open) {
    root.style.setProperty('--visible-height', `${Math.floor(viewport.height)}px`);
    root.style.setProperty('--visible-top', `${Math.max(0, Math.round(viewport.offsetTop))}px`);
    if (opened && field.closest('.dialog')) field.scrollIntoView({ block: 'nearest' });
  } else {
    root.style.removeProperty('--visible-height');
    root.style.removeProperty('--visible-top');
  }
}

if (viewport) {
  const schedule = () => { frame ||= requestAnimationFrame(updateVisibleArea); };
  viewport.addEventListener('resize', schedule);
  viewport.addEventListener('scroll', schedule);
  document.addEventListener('focusin', schedule);
  document.addEventListener('focusout', schedule);
}
