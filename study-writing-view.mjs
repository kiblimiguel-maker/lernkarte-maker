import { matchWrittenAnswer, verbWritingFields } from './study-writing.mjs';

function writingExercise(front, back) {
  if (front.bullets || back.bullets) return null;
  const verb = back.verb || front.verb;
  if (verb) {
    const fields = verbWritingFields(verb);
    const meaning = back.verb ? front.term : back.term;
    return fields.length ? { prompt: verb.infinitive, hint: meaning, fields } : null;
  }
  if (!front.term.trim() || !back.term.trim()) return null;
  return { prompt: front.term, hint: front.exampleSentence, answer: back.term };
}

function makeVerbField(field, last) {
  const row = document.createElement('div');
  row.className = 'study-verb-field';
  row.dataset.form = field.key;
  const label = document.createElement('label');
  const input = document.createElement('input');
  const result = document.createElement('small');
  input.id = 'study-write-' + field.key;
  label.htmlFor = input.id;
  label.lang = input.lang = 'fr';
  label.textContent = field.label;
  input.type = 'text';
  input.autocomplete = 'off';
  input.autocapitalize = 'none';
  input.setAttribute('autocorrect', 'off');
  input.spellcheck = false;
  input.enterKeyHint = last ? 'go' : 'next';
  input.setAttribute('aria-describedby', 'study-write-prompt');
  result.id = input.id + '-feedback';
  result.className = 'study-verb-feedback';
  result.hidden = true;
  row.append(label, input, result);
  return { row, input, result, field };
}

export function bindStudyWriting(dialog, { cardSideContent, onMode, onGrade, onContinue }) {
  const find = id => dialog.querySelector('#study-' + id);
  const panel = find('write-panel');
  const input = find('write-input');
  const form = find('write-form');
  const submit = find('write-submit');
  const feedback = find('write-feedback');
  const verdict = find('write-verdict');
  const solution = find('write-solution');
  const heading = find('write-heading');
  const prompt = find('write-prompt');
  const example = find('write-example');
  const modeSwitch = find('mode-switch');
  const cardsButton = find('mode-cards');
  const writeButton = find('mode-write');
  const single = find('write-single');
  const verbGroup = find('write-verb');
  const verbFields = find('write-verb-fields');
  const solutionRow = find('write-solution-row');
  let currentCard = null;
  let exercise = null;
  let rows = [];
  let confirmingComposition = false;

  function clearAnswer() {
    confirmingComposition = false;
    input.value = '';
    input.readOnly = false;
    rows = [];
    if (heading.parentElement === verbFields) form.before(heading);
    verbFields.replaceChildren();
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
    if (card !== currentCard) {
      clearAnswer();
      currentCard = card;
      exercise = card && writingExercise(cardSideContent(card, 'front'), cardSideContent(card, 'back'));
    }
    const active = Boolean(exercise && requested);
    modeSwitch.hidden = !exercise;
    cardsButton.setAttribute('aria-pressed', String(!active));
    writeButton.setAttribute('aria-pressed', String(active));
    dialog.dataset.studyMode = active ? 'write' : 'cards';
    panel.hidden = !active;
    if (!active) return false;

    prompt.textContent = exercise.prompt;
    example.textContent = exercise.hint || '';
    example.hidden = !exercise.hint;
    const isVerb = Boolean(exercise.fields);
    single.hidden = isVerb;
    solutionRow.hidden = isVerb;
    verbGroup.hidden = !isVerb;
    if (isVerb && !rows.length) {
      rows = exercise.fields.map((field, i) => makeVerbField(field, i === exercise.fields.length - 1));
      verbFields.replaceChildren(heading, ...rows.map(item => item.row));
    }
    const focusTarget = panel.dataset.result ? submit : (rows[0]?.input ?? input);
    focusTarget.focus({ preventScroll: true });
    return true;
  }

  function hasAnswers() {
    return rows.length ? rows.every(item => item.input.value.trim()) : Boolean(input.value.trim());
  }

  cardsButton.addEventListener('click', () => onMode(false));
  writeButton.addEventListener('click', () => onMode(true));
  form.addEventListener('input', () => { submit.disabled = !hasAnswers(); });
  form.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    // Let the keyboard commit its selected character without grading the draft.
    confirmingComposition = event.isComposing || event.keyCode === 229;
    if (confirmingComposition) return;
    if (event.repeat) { event.preventDefault(); return; }
    const index = rows.findIndex(item => item.input === event.target);
    if (index < 0 || panel.dataset.result) return;
    const next = rows[index + 1] || rows.find(item => !item.input.value.trim());
    if (next) { event.preventDefault(); next.input.focus(); }
  });
  form.addEventListener('keyup', event => {
    if (event.key === 'Enter') confirmingComposition = false;
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (confirmingComposition || panel.hidden || !dialog.open || !find('complete').hidden) return;
    if (panel.dataset.result) {
      onContinue();
      return;
    }
    if (!hasAnswers()) return;
    let correct;
    if (rows.length) {
      let right = 0;
      for (const item of rows) {
        const matches = item.field.matches(item.input.value);
        if (matches) right++;
        item.row.dataset.result = matches ? 'correct' : 'incorrect';
        item.input.readOnly = true;
        const answer = document.createElement('span');
        answer.lang = 'fr';
        answer.textContent = item.field.solution;
        item.result.replaceChildren(matches ? 'Richtig · ' : 'Falsch · ', answer);
        item.result.hidden = false;
        item.input.setAttribute('aria-describedby', item.result.id);
      }
      correct = right === rows.length;
      verdict.textContent = (correct ? 'Richtig' : 'Falsch') + ' · ' + right + ' von ' + rows.length + (rows.length === 1 ? ' Form' : ' Formen') + ' richtig';
    } else {
      correct = matchWrittenAnswer(input.value, exercise.answer);
      input.readOnly = true;
      verdict.textContent = correct ? 'Richtig' : 'Falsch';
      solution.textContent = exercise.answer;
    }
    panel.dataset.result = correct ? 'correct' : 'incorrect';
    const finished = onGrade(correct);
    feedback.hidden = false;
    submit.textContent = finished ? 'Ergebnis anzeigen' : 'Weiter';
    submit.setAttribute('aria-describedby', feedback.id);
    submit.focus({ preventScroll: true });
  });

  return { show, reset: () => show(null, false) };
}
