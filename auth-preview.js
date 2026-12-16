const preview = document.querySelector('#auth-preview-toggle');
const status = document.querySelector('#auth-preview-status');
const [front, back] = preview.querySelectorAll('.auth-preview-face');
const stack = preview.closest('.auth-preview-stack');
const tiltAllowed = matchMedia('(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)');

function finishEntrance(event) {
  if (event.animationName === 'auth-preview-appear') stack.classList.add('has-appeared');
}
stack.addEventListener('animationend', finishEntrance);
stack.addEventListener('animationcancel', finishEntrance);

let tiltFrame = 0;
let pointerX = 0;
let pointerY = 0;

function updateTilt() {
  tiltFrame = 0;
  const bounds = preview.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const x = (pointerX - bounds.left) / bounds.width - .5;
  const y = (pointerY - bounds.top) / bounds.height - .5;
  preview.style.setProperty('--preview-tilt', `rotateX(${(-y * 6).toFixed(2)}deg) rotateY(${(x * 8).toFixed(2)}deg)`);
}

function resetTilt() {
  cancelAnimationFrame(tiltFrame);
  tiltFrame = 0;
  preview.style.removeProperty('--preview-tilt');
}

preview.addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse' || !tiltAllowed.matches) return;
  pointerX = event.clientX;
  pointerY = event.clientY;
  if (!tiltFrame) tiltFrame = requestAnimationFrame(updateTilt);
});
preview.addEventListener('pointerleave', resetTilt);
preview.addEventListener('pointercancel', resetTilt);
preview.addEventListener('keydown', resetTilt);
tiltAllowed.addEventListener('change', resetTilt);

preview.addEventListener('click', () => {
  const face = preview.classList.toggle('is-flipped') ? back : front;
  const language = face.querySelector('small').textContent;
  // CSS changes face visibility halfway through the turn. The name must
  // already describe the new action if the user immediately turns it back.
  const term = face.querySelector('strong');
  const action = face.querySelector('.auth-preview-action-label').textContent;
  preview.setAttribute('aria-label', [language, term.textContent, action].join(' '));
  status.replaceChildren(`${language}. `, term.cloneNode(true));
});
