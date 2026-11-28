import { matchWrittenAnswer } from './study-writing.mjs';

export function bindStudyWriting(dialog, { cardSideContent, onMode, onGrade, onContinue }) {
  const find = id => dialog.querySelector('#study-' + id);
  const panel = find('write-panel');
  const input = find('write-input');
  const form = find('write-form');
  const submit = find('write-submit');
  const feedback = find('write-feedback');
  const verdict = find('write-verdict');
  const solution = find('write-solution');
  const prompt = find('write-prompt');
  const example = find('write-example');
  const note = find('write-note');
  const cardsButton = find('mode-cards');
  const writeButton = find('mode-write');
  let cardId = null;
  let expected = '';
  let confirmingComposition = false;

  function clearAnswer() {
    cardId = null;
    confirmingComposition = false;
    expected = '';
    input.value = '';
    input.readOnly = false;
    submit.disabled = true;
    submit.textContent = 'Prüfen';
    submit.removeAttribute('aria-describedby');
    delete panel.dataset.result;
    feedback.hidden = true;
    verdict.textContent = '';
    solution.textContent = '';
    prompt.textContent = '';
    example.textContent = '';
    example.hidden = true;
  }

  function show(card, requested) {
    if (cardId !== card?.id && cardId !== null) clearAnswer();
    const back = requested && card ? cardSideContent(card, 'back') : null;
    const multipleAnswers = (back?.bullets?.length ?? 0) > 1;
    const active = Boolean(back && !multipleAnswers);
    cardsButton.setAttribute('aria-pressed', String(!requested));
    writeButton.setAttribute('aria-pressed', String(requested));
    dialog.dataset.studyMode = active ? 'write' : 'cards';
    panel.hidden = !active;
    note.hidden = !multipleAnswers;
    if (!active) return false;
    if (cardId !== card.id) {
      const front = cardSideContent(card, 'front');
      prompt.textContent = front.bullets ? front.bullets.join(' · ') : front.term;
      example.textContent = front.exampleSentence;
      example.hidden = !front.exampleSentence;
      expected = back.bullets?.[0] ?? back.term;
      cardId = card.id;
      submit.disabled = true;
    }
    (input.readOnly ? submit : input).focus({ preventScroll: true });
    return true;
  }

  cardsButton.addEventListener('click', () => onMode(false));
  writeButton.addEventListener('click', () => onMode(true));
  input.addEventListener('input', () => { submit.disabled = !input.value.trim(); });
  form.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    // Let the keyboard commit its selected character without grading the draft.
    confirmingComposition = event.isComposing || event.keyCode === 229;
    if (event.repeat && !confirmingComposition) event.preventDefault();
  });
  form.addEventListener('keyup', event => {
    if (event.key === 'Enter') confirmingComposition = false;
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (confirmingComposition || panel.hidden || !dialog.open || !find('complete').hidden) return;
    if (input.readOnly) {
      onContinue();
      return;
    }
    if (!input.value.trim()) return;
    const correct = matchWrittenAnswer(input.value, expected);
    input.readOnly = true;
    const finished = onGrade(correct);
    panel.dataset.result = correct ? 'correct' : 'incorrect';
    verdict.textContent = correct ? 'Richtig' : 'Falsch';
    solution.textContent = expected;
    feedback.hidden = false;
    submit.textContent = finished ? 'Ergebnis anzeigen' : 'Weiter';
    submit.setAttribute('aria-describedby', feedback.id);
    submit.focus({ preventScroll: true });
  });

  return {
    show,
    reset() {
      clearAnswer();
      show(null, false);
    }
  };
}
