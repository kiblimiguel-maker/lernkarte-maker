// One controller for every action menu: context clicks, long presses and the
// visible menu buttons. The panel stays inside its tile in the DOM, so actions
// keep their delegated handlers, but it is painted in the browser's top layer.
// Nothing can clip or cover it there.
const supportsPopover = 'popover' in HTMLElement.prototype;
const rootSelector = '.item-menu, .management-menu';
const itemSelector = '[role="menuitem"]';
const submenuDelay = 70;
const aimPause = 160;
const gap = 6;

const clamp = (value, low, high) => Math.max(low, Math.min(value, high));
const listItems = panel => [...panel.children].flatMap(child =>
  child.matches(itemSelector) ? [child] : [...child.children].filter(item => item.matches(itemSelector))
).filter(item => !item.disabled);

// The part of the page that is actually visible, less the safe areas.
function visibleArea(panel) {
  const viewport = window.visualViewport;
  const left = viewport?.offsetLeft ?? 0;
  const top = viewport?.offsetTop ?? 0;
  const style = getComputedStyle(panel);
  const inset = side => parseFloat(style[`scrollMargin${side}`]) || 8;
  return {
    left: left + inset('Left'),
    top: top + inset('Top'),
    right: left + (viewport?.width ?? window.innerWidth) - inset('Right'),
    bottom: top + (viewport?.height ?? window.innerHeight) - inset('Bottom')
  };
}

// offsetWidth and offsetHeight ignore the opening scale.
function place(panel, left, top, originX, originY) {
  panel.style.left = `${Math.round(left)}px`;
  panel.style.top = `${Math.round(top)}px`;
  panel.style.transformOrigin = `${Math.round(clamp(originX - left, 0, panel.offsetWidth))}px ${Math.round(clamp(originY - top, 0, panel.offsetHeight))}px`;
}

function placeAtPoint(panel, { x, y }) {
  const area = visibleArea(panel);
  panel.style.maxHeight = `${Math.floor(area.bottom - area.top)}px`;
  const width = panel.offsetWidth, height = panel.offsetHeight;
  const left = x + width <= area.right || x - width < area.left ? x : x - width;
  const top = y + height <= area.bottom || y - height < area.top ? y : y - height;
  place(panel,
    clamp(left, area.left, Math.max(area.left, area.right - width)),
    clamp(top, area.top, Math.max(area.top, area.bottom - height)), x, y);
}

function placeAtTrigger(panel, trigger) {
  const area = visibleArea(panel);
  const button = trigger.getBoundingClientRect();
  const below = area.bottom - button.bottom - gap;
  const above = button.top - gap - area.top;
  panel.style.maxHeight = '';
  const opensUp = panel.offsetHeight > below && above > below;
  panel.style.maxHeight = `${Math.max(96, Math.floor(opensUp ? above : below))}px`;
  const width = panel.offsetWidth, height = panel.offsetHeight;
  const top = opensUp ? button.top - gap - height : button.bottom + gap;
  place(panel,
    clamp(button.right - width, area.left, Math.max(area.left, area.right - width)),
    clamp(top, area.top, Math.max(area.top, area.bottom - height)),
    (button.left + button.right) / 2, opensUp ? button.top : button.bottom);
}

function placeBeside(panel, item, parent) {
  const area = visibleArea(panel);
  panel.style.maxHeight = `${Math.floor(area.bottom - area.top)}px`;
  const row = item.getBoundingClientRect(), owner = parent.getBoundingClientRect();
  const width = panel.offsetWidth, height = panel.offsetHeight;
  const maxTop = Math.max(area.top, area.bottom - height);
  const middle = (row.top + row.bottom) / 2;
  // Line the first action up with the row that opened it.
  const top = clamp(row.top - panel.clientTop - parseFloat(getComputedStyle(panel).paddingTop), area.top, maxTop);
  if (owner.right + width - 3 <= area.right) return place(panel, owner.right - 3, top, owner.right, middle);
  if (owner.left - width + 3 >= area.left) return place(panel, owner.left - width + 3, top, owner.left, middle);
  // On a phone, unfold over the menu and leave the opening row visible.
  const left = clamp(row.left + 12, area.left, Math.max(area.left, area.right - width));
  const opensUp = row.bottom + height > area.bottom && row.top - area.top > area.bottom - row.bottom;
  panel.style.maxHeight = `${Math.max(96, Math.floor(opensUp ? row.top - area.top : area.bottom - row.bottom))}px`;
  place(panel, left, opensUp ? row.top - panel.offsetHeight : row.bottom, row.left, opensUp ? row.top : row.bottom);
}

const closings = new WeakMap();

function reveal(panel, position) {
  closings.delete(panel);
  panel.inert = false;
  // Measure and place the menu before its first frame, then start from there.
  panel.dataset.state = 'preparing';
  if (supportsPopover && !panel.matches(':popover-open')) panel.showPopover();
  panel.scrollTop = 0;
  position();
  void panel.offsetWidth;
  panel.dataset.state = 'open';
}

function dismiss(panel) {
  const closing = {};
  closings.set(panel, closing);
  panel.inert = true;
  panel.dataset.state = 'closing';
  // Without transitions, as with reduced motion, there is nothing to wait for.
  Promise.allSettled(panel.getAnimations().map(animation => animation.finished)).then(() => {
    if (closings.get(panel) !== closing) return;
    closings.delete(panel);
    delete panel.dataset.state;
    if (supportsPopover && panel.matches(':popover-open')) panel.hidePopover();
  });
}

function insideTriangle(point, a, b, c) {
  const side = (p, q) => (point.x - q.x) * (p.y - q.y) - (p.x - q.x) * (point.y - q.y);
  const sides = [side(a, b), side(b, c), side(c, a)];
  return !(sides.some(value => value < 0) && sides.some(value => value > 0));
}

export function createActionMenus({ container, tileSelector, canOpen = () => true, onOpen, prepare }) {
  let current = null;
  let submenuTimer, aimTimer;
  let pointer = { x: 0, y: 0 };
  let swallowClick = false;
  let pressedInside = false;

  const isOpen = () => Boolean(current?.root.isConnected);

  function closeSubmenu(restoreFocus = false) {
    clearTimeout(submenuTimer);
    clearTimeout(aimTimer);
    const submenu = current?.submenu;
    if (!submenu) return;
    current.submenu = null;
    submenu.item.setAttribute('aria-expanded', 'false');
    if (restoreFocus) submenu.item.focus({ preventScroll: true });
    dismiss(submenu.panel);
  }

  function openSubmenu(item, focusFirst = false) {
    clearTimeout(submenuTimer);
    if (!isOpen() || item.disabled) return;
    if (current.submenu?.item !== item) {
      closeSubmenu();
      const panel = item.nextElementSibling;
      item.setAttribute('aria-expanded', 'true');
      current.submenu = { item, panel };
      reveal(panel, () => placeBeside(panel, item, current.panel));
    }
    if (focusFirst) listItems(current.submenu.panel)[0]?.focus({ preventScroll: true });
  }

  function close({ restoreFocus = false } = {}) {
    if (!current) return;
    closeSubmenu();
    const { root, trigger, panel } = current;
    current = null;
    delete root.dataset.menuOpen;
    trigger.setAttribute('aria-expanded', 'false');
    if (!root.isConnected) return;
    if (restoreFocus || panel.contains(document.activeElement)) trigger.focus({ preventScroll: true });
    dismiss(panel);
  }

  function position() {
    if (current.point) placeAtPoint(current.panel, current.point);
    else placeAtTrigger(current.panel, current.trigger);
  }

  function open(root, { point = null, focusFirst = false } = {}) {
    if (!root?.isConnected || !canOpen()) return false;
    close();
    pressedInside = false;
    onOpen?.();
    prepare?.(root);
    const trigger = root.querySelector('.menu-trigger'), panel = root.querySelector('.action-menu');
    current = { root, trigger, panel, point, submenu: null, scrollY: window.scrollY };
    root.dataset.menuOpen = '';
    trigger.setAttribute('aria-expanded', 'true');
    reveal(panel, position);
    // A pointer starts without a selection, as in a native menu.
    (focusFirst && listItems(panel)[0] || panel).focus({ preventScroll: true });
    return true;
  }

  function highlight(target) {
    clearTimeout(aimTimer);
    if (!isOpen()) return;
    const { panel, submenu } = current;
    const over = target?.closest?.('.action-menu');
    const item = target?.closest?.(itemSelector);
    if (!over || !current.root.contains(over)) {
      clearTimeout(submenuTimer);
      if (!submenu) panel.focus({ preventScroll: true });
      return;
    }
    if (submenu && over === panel && item !== submenu.item) closeSubmenu();
    if (!item || item.disabled) {
      clearTimeout(submenuTimer);
      over.focus({ preventScroll: true });
      return;
    }
    if (item === document.activeElement) return;
    clearTimeout(submenuTimer);
    item.focus({ preventScroll: true });
    if (item.hasAttribute('aria-haspopup') && item.nextElementSibling?.matches('.action-menu') && current.submenu?.item !== item)
      submenuTimer = setTimeout(() => openSubmenu(item), submenuDelay);
  }

  // Crossing a neighbouring row on the way to the submenu keeps it open.
  function isAiming(next) {
    const submenu = current.submenu;
    if (!submenu || submenu.panel.contains(next.target) || submenu.item.contains(next.target)) return false;
    const target = submenu.panel.getBoundingClientRect(), owner = current.panel.getBoundingClientRect();
    const edge = target.left >= owner.left + owner.width / 2 ? target.left : target.right;
    return insideTriangle(next, pointer, { x: edge, y: target.top - 8 }, { x: edge, y: target.bottom + 8 });
  }

  document.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse') return;
    const next = { x: event.clientX, y: event.clientY, target: event.target };
    if (isOpen() && (next.x !== pointer.x || next.y !== pointer.y)) {
      if (isAiming(next)) {
        clearTimeout(aimTimer);
        aimTimer = setTimeout(() => highlight(document.elementFromPoint(pointer.x, pointer.y)), aimPause);
      } else highlight(next.target);
    }
    pointer = { x: next.x, y: next.y };
  }, { passive: true });

  document.addEventListener('pointerdown', event => {
    swallowClick = false;
    pressedInside = isOpen() && current.root.contains(event.target);
    if (!isOpen() || pressedInside) return;
    close();
    // The press that dismisses a menu does not also open the tile below it.
    const tile = event.button === 0 && event.target.closest?.(tileSelector);
    swallowClick = Boolean(tile) && !event.target.closest('button:not([data-exam-open])');
  }, true);

  document.addEventListener('click', event => {
    if (swallowClick && event.detail) {
      swallowClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    const trigger = event.target.closest('.menu-trigger');
    if (trigger) {
      event.preventDefault();
      if (isOpen() && current.trigger === trigger) close({ restoreFocus: true });
      else open(trigger.closest(rootSelector), { focusFirst: event.detail === 0 });
      return;
    }
    if (!isOpen()) return;
    const panel = event.target.closest('.action-menu');
    if (!panel || !current.root.contains(panel)) return;
    // The tap that ends a long press can land on the menu it has just opened.
    if (event.detail && !pressedInside) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    const item = event.target.closest(itemSelector);
    if (!item || item.disabled) return;
    if (item.nextElementSibling?.matches('.action-menu')) {
      event.preventDefault();
      // On touch, tapping the row again folds the submenu away.
      if (event.detail && current.submenu?.item === item && document.documentElement.dataset.input === 'touch') closeSubmenu(true);
      else openSubmenu(item, event.detail === 0);
      return;
    }
    // Restore focus before the action opens an editor or a confirmation.
    close({ restoreFocus: true });
  }, true);

  // WebKit otherwise moves focus to the tile between the press and the click.
  document.addEventListener('mousedown', event => {
    if (event.button === 0 && event.target.closest('.action-menu')) event.preventDefault();
  });

  document.addEventListener('contextmenu', event => {
    if (event.target.closest('.action-menu')) return event.preventDefault();
    if (event.defaultPrevented || !container.contains(event.target)) return;
    const keyboard = event.button === 0 && !event.ctrlKey;
    if (openFor(event.target, keyboard ? null : { x: event.clientX, y: event.clientY }, keyboard)) event.preventDefault();
  });

  function openFor(target, point, focusFirst = false) {
    return open(target?.closest(tileSelector)?.querySelector('.item-menu'), { point, focusFirst });
  }

  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing) return;
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      if (container.contains(event.target) && openFor(event.target, null, true)) event.preventDefault();
      return;
    }
    if (!isOpen() || event.altKey || event.ctrlKey || event.metaKey) return;
    const submenu = current.submenu;
    const inSubmenu = Boolean(submenu?.panel.contains(document.activeElement));
    const panel = inSubmenu ? submenu.panel : current.panel;
    const items = listItems(panel), index = items.indexOf(document.activeElement);
    const active = items[index];
    let next;
    switch (event.key) {
      case 'Tab': close({ restoreFocus: true }); return;
      case 'Escape': if (submenu) closeSubmenu(true); else close({ restoreFocus: true }); break;
      case 'ArrowDown': next = items[(index + 1) % items.length]; break;
      case 'ArrowUp': next = items[index <= 0 ? items.length - 1 : index - 1]; break;
      case 'Home': next = items[0]; break;
      case 'End': next = items.at(-1); break;
      case 'ArrowRight': if (active?.nextElementSibling?.matches('.action-menu')) openSubmenu(active, true); break;
      case 'ArrowLeft': if (inSubmenu) closeSubmenu(true); break;
      default: {
        if (event.key.length !== 1 || event.key === ' ') return;
        const key = event.key.toLocaleLowerCase('de');
        next = [...items.slice(index + 1), ...items.slice(0, index + 1)]
          .find(item => item.textContent.trim().toLocaleLowerCase('de').startsWith(key));
      }
    }
    event.preventDefault();
    event.stopPropagation();
    if (!next) return;
    if (!inSubmenu) closeSubmenu();
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'nearest' });
  }, true);

  document.addEventListener('focusout', event => {
    const next = event.relatedTarget;
    if (!isOpen() || !next || !current.root.contains(event.target)) return;
    // The end of a long press also focuses the tile around the new menu.
    if (!current.root.contains(next) && !next.contains(current.root)) close();
  });

  // A menu opened while the page still settles must not disappear at once.
  window.addEventListener('scroll', () => {
    if (isOpen() && Math.abs(window.scrollY - current.scrollY) > 8) close();
  }, { passive: true });
  window.addEventListener('resize', () => {
    if (!isOpen()) return;
    closeSubmenu();
    position();
  }, { passive: true });

  return { open: openFor, close };
}
