const htmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeText = value => String(value ?? '').replace(/[&<>"']/g, character => htmlEntities[character]);

function conjugationCell({ pronoun, form, separator }) {
  if (!form) return '<span role="cell"></span>';
  return `<span role="cell">${escapeText(pronoun)}${escapeText(separator ?? ' ')}<strong>${escapeText(form)}</strong></span>`;
}

export function frenchVerbCardMarkup(verb, german, side = 'back') {
  const singular = verb.forms.slice(0, 3);
  const plural = verb.forms.slice(3);
  // A deck with swapped sides keeps its original compact question.
  const detailed = side === 'back';
  const label = text => detailed ? `<span class="french-verb-label">${text}</span>` : '';

  return `<span class="french-verb-card${detailed ? ' french-verb-detailed' : ''}" role="table" aria-label="Französische Verbformen">
    <span class="french-verb-row french-verb-heading" role="row">
      <span role="cell" lang="de">${label('Deutsch')}<strong>${escapeText(german)}</strong></span>
      <span role="cell" lang="fr">${label('infinitif')}<strong>${escapeText(verb.infinitive)}</strong></span>
    </span>
    <span class="french-verb-row french-verb-meta" role="row" lang="fr">
      <span role="cell">${label('Stamm imparfait')}<span>${escapeText(verb.stem)}</span></span>
      ${detailed ? `<span role="cell">${label('Stamm futur simple')}<span class="french-verb-future">${escapeText(verb.futureStem)}</span></span>` : ''}
      <span role="cell" class="french-verb-auxiliary">${label('auxiliaire (passé composé)')}<strong>${escapeText(verb.auxiliary)}</strong></span>
      <span role="cell">${label('participe passé')}<span>${escapeText(verb.participle)}</span></span>
    </span>
    ${detailed ? `<span class="french-verb-row french-verb-tense" role="row" lang="fr">
      <span role="columnheader">${label('présent')}</span><span role="columnheader">${label('présent')}</span>
    </span>` : ''}
    ${singular.map((form, index) => `<span class="french-verb-row french-verb-conjugation" role="row" lang="fr">${conjugationCell(form)}${conjugationCell(plural[index])}</span>`).join('')}
  </span>`;
}
