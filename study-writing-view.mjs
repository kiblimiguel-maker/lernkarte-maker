import { matchWrittenAnswer, verbWritingFields } from './study-writing.mjs';
import { celebrate, shake, stopMotion, swapText } from './motion.mjs';
import { vocabularyPair } from './study-pairs.mjs';

function writingExercise(front, back, english) {
  if (front.bullets || back.bullets) return null;
  const verb = back.verb || front.verb;
  if (verb) {
    const fields = verbWritingFields(verb);
    const meaning = back.verb ? front.term : back.term;
    if (!fields.length) return null;
    return verb.language === 'en'
      ? { prompt: meaning, fields, verbLanguage: 'en' }
      : { prompt: verb.infinitive, hint: meaning, fields, verbLanguage: 'fr' };
  }
  const pair = vocabularyPair(front, back);
  return pair && { prompt: pair.front, hint: front.exampleSentence, answer: pair.back, answerExample: back.exampleSentence, english };
}

function makeVerbField(field, last, language) {
  const row = document.createElement('div');
  row.className = 'study-verb-field';
  row.dataset.form = field.key;
  const label = document.createElement('label');
  const answer = document.createElement('div');
  answer.className = 'study-verb-answer';
  const input = document.createElement('input');
  const result = document.createElement('small');
  input.id = 'study-write-' + field.key;
  label.htmlFor = input.id;
  input.lang = language;
  if (language === 'en' || field.key.startsWith('present-') || field.key === 'participle') label.lang = language;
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
  answer.append(input, result);
  row.append(label, answer);
  return { row, input, result, field };
}

function renderVerbGroups(container, heading, rows, language) {
  // Keep the visual groups in the same order as Tab and Enter.
  container.dataset.language = language;
  if (language === 'en') {
    container.replaceChildren(heading, ...rows.map(item => item.row));
    return;
  }
  const present = document.createElement('div');
  const details = document.createElement('div');
  present.className = 'study-verb-present';
  details.className = 'study-verb-details';
  for (const { row, field } of rows) {
    const group = field.key.startsWith('present-') ? present : details;
    group.append(row);
  }
  container.replaceChildren(heading);
  if (present.childElementCount) {
    const tense = document.createElement('span');
    tense.className = 'study-verb-tense';
    tense.lang = 'fr';
    tense.textContent = 'Présent';
    container.append(tense, present);
  }
  if (details.childElementCount) container.append(details);
}

export function bindStudyWriting(dialog, { cardSideContent, englishSide, onMode, onGrade, onContinue }) {
  const find = id => dialog.querySelector('#study-' + id);
  const panel = find('write-panel');
  const input = find('write-input');
  const form = find('write-form');
  const submit = find('write-submit');
  const progress = find('write-progress');
  const feedback = find('write-feedback');
  const verdict = find('write-verdict');
  const solution = find('write-solution');
  const heading = find('write-heading');
  const prompt = find('write-prompt');
  const example = find('write-example');
  const modeSwitch = find('mode-switch');
  const cardsButton = find('mode-cards');
  const writeButton = find('mode-write');
  const playButton = find('mode-play');
  const single = find('write-single');
  const verbGroup = find('write-verb');
  const verbFields = find('write-verb-fields');
  const solutionRow = find('write-solution-row');
  const solutionLabel = find('write-solution-label');
  const solutionExample = find('write-solution-example');
  const solutionExampleRow = find('write-solution-example-row');
  let currentCard = null;
  let exercise = null;
  let rows = [];
  let confirmingComposition = false;
  // After a wrong first attempt, the answer is copied until it is right.
  let copying = false;
  let finished = false;

  function clearAnswer() {
    copying = false;
    finished = false;
    confirmingComposition = false;
    stopMotion(input);
    input.value = '';
    input.readOnly = false;
    input.setAttribute('aria-describedby', 'study-write-prompt study-write-example');
    rows = [];
    if (heading.parentElement === verbFields) form.before(heading);
    verbFields.replaceChildren();
    submit.disabled = true;
    progress.hidden = true;
    swapText(submit, 'Prüfen');
    submit.removeAttribute('aria-describedby');
    delete panel.dataset.result;
    feedback.hidden = true;
    verdict.textContent = '';
    solution.textContent = '';
    solutionExample.textContent = '';
    solutionExampleRow.hidden = true;
    prompt.textContent = '';
    example.textContent = '';
    example.hidden = true;
  }

  function show(card, requested) {
    const changed = card !== currentCard;
    if (changed) {
      clearAnswer();
      currentCard = card;
      exercise = card && writingExercise(cardSideContent(card, 'front'), cardSideContent(card, 'back'), englishSide(card));
      for (const [side, nodes] of [['front', [prompt, example]], ['back', [input, solution, solutionExample]]]) {
        for (const node of nodes) {
          if (exercise?.english === side) node.lang = 'en';
          else node.removeAttribute('lang');
        }
      }
    }
    const canPlay = Boolean(exercise?.answer);
    const mode = requested === 'play' && canPlay ? 'play' :
      requested === 'write' && exercise ? 'write' : 'cards';
    // Keep the header at the same height when a mixed deck reaches a goal.
    modeSwitch.hidden = !exercise && !dialog.hasAttribute('data-mixed-modes');
    modeSwitch.classList.toggle('is-reserved', !exercise && !modeSwitch.hidden);
    playButton.hidden = !canPlay;
    cardsButton.setAttribute('aria-pressed', String(mode === 'cards'));
    writeButton.setAttribute('aria-pressed', String(mode === 'write'));
    playButton.setAttribute('aria-pressed', String(mode === 'play'));
    dialog.dataset.studyMode = mode;
    panel.hidden = mode !== 'write';
    if (panel.hidden) {
      verdict.querySelector('.completion-burst')?.remove();
      return mode;
    }

    prompt.textContent = exercise.prompt;
    example.textContent = exercise.hint || '';
    example.hidden = !exercise.hint;
    const isVerb = Boolean(exercise.fields);
    single.hidden = isVerb;
    solutionRow.hidden = isVerb;
    verbGroup.hidden = !isVerb;
    if (isVerb && !rows.length) {
      const { fields, verbLanguage } = exercise;
      verbGroup.querySelector('legend').textContent = verbLanguage === 'en' ? 'Englische Verbformen' : 'Französische Verbformen';
      rows = fields.map((field, i) => makeVerbField(field, i === fields.length - 1, verbLanguage));
      renderVerbGroups(verbFields, heading, rows, verbLanguage);
      updateProgress();
    }
    // Start the next question at the prompt, even after a tall table of corrections.
    if (changed) dialog.scrollTop = 0;
    const focusTarget = panel.dataset.result && !copying ? submit : openInput();
    focusTarget.focus({ preventScroll: true });
    focusTarget.scrollIntoView({ block: 'nearest' });
    return mode;
  }

  function openInput() {
    return rows.length ? (rows.find(item => !item.input.readOnly) ?? rows[0]).input : input;
  }

  function hasAnswers() {
    return rows.length ? rows.every(item => item.input.value.trim()) : Boolean(input.value.trim());
  }

  function updateProgress() {
    if (panel.dataset.result && !copying) return;
    if (!rows.length || copying) {
      submit.disabled = !hasAnswers();
      return;
    }
    const filled = rows.filter(item => item.input.value.trim()).length;
    submit.disabled = filled < rows.length;
    progress.hidden = false;
    progress.textContent = filled + ' von ' + rows.length + ' ausgefüllt';
  }

  // Moving focus must not navigate to another card or discard a draft.
  modeSwitch.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const options = [cardsButton, writeButton, playButton].filter(button => !button.hidden);
    const index = options.indexOf(event.target);
    if (index < 0) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 :
      (index + (event.key === 'ArrowLeft' ? -1 : 1) + options.length) % options.length;
    options[next].focus();
  });
  cardsButton.addEventListener('click', () => onMode('cards'));
  writeButton.addEventListener('click', () => onMode('write'));
  playButton.addEventListener('click', () => onMode('play'));
  form.addEventListener('input', updateProgress);
  form.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    // Let the keyboard commit its selected character without grading the draft.
    confirmingComposition = event.isComposing || event.keyCode === 229;
    if (confirmingComposition) return;
    if (event.repeat) { event.preventDefault(); return; }
    const open = rows.filter(item => !item.input.readOnly);
    const index = open.findIndex(item => item.input === event.target);
    if (index < 0) return;
    const next = open[index + 1] || open.find(item => !item.input.value.trim());
    if (!next) return;
    event.preventDefault();
    next.input.focus();
    if (copying) next.input.select();
  });
  form.addEventListener('keyup', event => {
    if (event.key === 'Enter') confirmingComposition = false;
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (confirmingComposition || panel.hidden || !dialog.open || !find('complete').hidden) return;
    if (panel.dataset.result && !copying) {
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
        item.input.readOnly = matches;
        const answer = document.createElement('span');
        answer.lang = item.input.lang;
        if (matches) answer.className = 'sr-only';
        answer.textContent = item.field.solution;
        const label = document.createElement('span');
        label.className = 'sr-only';
        label.textContent = matches ? 'Richtig · ' : 'Gesucht war ';
        const mark = document.createElement('span');
        mark.setAttribute('aria-hidden', 'true');
        mark.textContent = matches ? '✓' : '→';
        item.result.replaceChildren(mark, label, answer);
        item.result.hidden = false;
        item.input.setAttribute('aria-describedby', item.result.id);
      }
      correct = right === rows.length;
      verdict.textContent = rows.length === 1
        ? (correct ? 'Richtig' : 'Falsch')
        : right + ' von ' + rows.length + ' Formen richtig';
    } else {
      correct = matchWrittenAnswer(input.value, exercise.answer, exercise.english === 'back' ? 'en' : undefined);
      input.readOnly = correct;
      input.setAttribute('aria-describedby', feedback.id);
      verdict.textContent = correct ? 'Richtig' : 'Falsch';
      solution.textContent = exercise.answer;
      solutionExample.textContent = exercise.answerExample || '';
      solutionExampleRow.hidden = !exercise.answerExample;
    }
    panel.dataset.result = correct ? 'correct' : 'incorrect';
    const copied = copying;
    if (copied) {
      verdict.textContent = correct ? 'Jetzt richtig' : 'Noch nicht richtig';
    } else {
      finished = onGrade(correct);
    }
    copying = !correct;
    solutionLabel.textContent = copying ? 'Zum Abschreiben' : 'Lösung';
    progress.hidden = true;
    feedback.hidden = false;
    swapText(submit, copying ? 'Prüfen' : finished ? 'Ergebnis anzeigen' : 'Weiter');
    submit.setAttribute('aria-describedby', feedback.id);
    if (copying) {
      // Typing replaces the selected wrong answer.
      const target = openInput();
      target.focus({ preventScroll: true });
      target.select();
      shake(target);
    } else {
      submit.focus({ preventScroll: true });
    }
    // Keep the next action and its verdict together, also with an onscreen keyboard.
    submit.scrollIntoView({ block: 'nearest' });
    feedback.scrollIntoView({ block: 'nearest' });
    if (correct && !copied && rows.length) celebrate(verdict, { compact: true });
  });

  return { show, reset: () => show(null, 'cards') };
}
