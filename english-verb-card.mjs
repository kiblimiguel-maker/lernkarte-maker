import { englishVerbTenses } from './english-verbs.mjs';
import { escapeText } from './view-helpers.mjs';

function label(text) {
  return `<span class="english-verb-label">${escapeText(text)}</span>`;
}

// Forms that do not exist keep their place in the table.
function value(form) {
  return `<strong>${escapeText(form || '—')}</strong>`;
}

function phrase(pronoun, form) {
  return `<span>${escapeText(pronoun)} <strong>${escapeText(form)}</strong></span>`;
}

export function englishVerbCardMarkup(verb, meaning) {
  return `<span class="english-verb-card" role="table" lang="de" aria-label="Englische Verbformen" aria-colcount="6">
    <span class="english-verb-row english-verb-heading" role="row">
      <span role="cell" aria-colspan="3" lang="de">${label('Deutsch')}<strong>${escapeText(meaning)}</strong></span>
      <span role="cell" aria-colspan="3" lang="en">${label('-ing form')}${value(verb.ing)}</span>
    </span>
    <span class="english-verb-row" role="row" lang="en">
      <span role="cell" aria-colspan="2">${label('Infinitive')}<strong>${escapeText(verb.infinitive)}</strong></span>
      <span role="cell" aria-colspan="2">${label('Simple past')}${value(verb.past)}</span>
      <span role="cell" aria-colspan="2">${label('Past participle')}${value(verb.participle)}</span>
    </span>
    <span class="english-verb-row english-verb-tenses" role="row" lang="en">
      ${englishVerbTenses(verb).map(tense => `<span role="cell" aria-colspan="2">${label(tense.label)}${tense.forms.map(([pronoun, form]) => phrase(pronoun, form)).join('') || value('')}</span>`).join('')}
    </span>
  </span>`;
}
