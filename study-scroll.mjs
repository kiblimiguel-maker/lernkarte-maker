// Fit the visible table inside the fixed deck frame. Preserve the regular
// type size where tighter cells suffice. Very long entries remain scrollable.
function fitVerbTable(copy, table) {
  delete table.dataset.fit;
  if (!copy.clientHeight || copy.scrollHeight <= copy.clientHeight) return;
  table.dataset.fit = 'tight';
  if (copy.scrollHeight > copy.clientHeight) table.dataset.fit = 'small';
}

function fitText(copy) {
  const main = copy.firstElementChild;
  if (main.classList.contains('is-verb-card')) return fitVerbTable(copy, main.firstElementChild);
  main.style.removeProperty('font-size');
  if (!copy.clientHeight || copy.scrollHeight <= copy.clientHeight + 1) return;
  const initial = parseFloat(getComputedStyle(main).fontSize);
  if (initial <= 16) return;
  // Line width and line height scale together. Check the result once more
  // because manual line breaks and long words can defeat that estimate.
  const size = Math.max(16, Math.floor(initial * Math.sqrt(copy.clientHeight / copy.scrollHeight)));
  main.style.fontSize = size + 'px';
  if (size > 16 && copy.scrollHeight > copy.clientHeight + 1) main.style.fontSize = '16px';
}

// Only the visible side is observed. Flips and slot changes start the new side at the top.
export function bindStudyScroll(hint, reducedMotion) {
  let copy = null;
  let card = null;
  const observer = new ResizeObserver(entries => {
    // The fixed face is independent of its text. Never refit in response
    // to changes to the text itself, or when scrolling an oversized answer.
    if (copy && entries.some(entry => entry.target === copy.parentElement)) fitText(copy);
    refresh();
  });

  function refresh() {
    if (!copy) return;
    const more = copy.clientHeight > 0 && copy.scrollHeight - copy.clientHeight - copy.scrollTop > 1;
    copy.parentElement.classList.toggle('has-more-below', more);
    if (!more && document.activeElement === hint) card.focus({ preventScroll: true });
    hint.hidden = !more;
  }

  function pageStep() {
    return Math.max(1, copy.clientHeight - Math.max(36, Math.round(copy.clientHeight * .15)));
  }

  function scrollWithKeys(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return;
    if (!['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'].includes(event.key)) return;
    if (copy.scrollHeight <= copy.clientHeight + 1) return;
    event.preventDefault();
    switch (event.key) {
      case 'Home': copy.scrollTop = 0; break;
      case 'End': copy.scrollTop = copy.scrollHeight; break;
      case 'PageDown': copy.scrollTop += pageStep(); break;
      case 'PageUp': copy.scrollTop -= pageStep(); break;
      case 'ArrowDown': copy.scrollTop += 40; break;
      case 'ArrowUp': copy.scrollTop -= 40; break;
    }
  }

  hint.addEventListener('click', () => {
    if (copy) copy.scrollBy({ top: pageStep(), behavior: reducedMotion.matches ? 'instant' : 'smooth' });
  });

  return function showSide(nextCopy = null) {
    observer.disconnect();
    if (copy) {
      copy.removeEventListener('scroll', refresh);
      card.removeEventListener('keydown', scrollWithKeys);
      copy.parentElement.classList.remove('has-more-below');
    }
    if (nextCopy && document.activeElement === hint) nextCopy.closest('.study-card').focus({ preventScroll: true });
    hint.hidden = true;
    copy = nextCopy;
    if (!copy) return;
    card = copy.closest('.study-card');
    hint.dataset.side = copy.parentElement.classList.contains('study-back') ? 'back' : 'front';
    copy.id = copy.firstElementChild.id + '-scroll';
    hint.setAttribute('aria-controls', copy.id);
    copy.scrollTop = 0;
    copy.addEventListener('scroll', refresh, { passive: true });
    card.addEventListener('keydown', scrollWithKeys);
    observer.observe(copy.parentElement);
    observer.observe(copy);
    for (const child of copy.children) observer.observe(child);
  };
}
