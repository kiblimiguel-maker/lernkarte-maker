// One standard spelling for legacy cards. An explicitly supplied stem takes precedence.
const irregular = new Map([
  ['aller', 'ir'], ['avoir', 'aur'], ['être', 'ser'], ['savoir', 'saur'],
  ['devoir', 'devr'], ['falloir', 'faudr'], ['pleuvoir', 'pleuvr'],
  ['pouvoir', 'pourr'], ['vouloir', 'voudr'], ['mourir', 'mourr'],
  ['voir', 'verr'], ['revoir', 'reverr'], ['entrevoir', 'entreverr'],
  ['prévoir', 'prévoir'], ['pourvoir', 'pourvoir'], ['asseoir', 'assoir'], ['assoir', 'assoir'],
  ['envoyer', 'enverr'], ['renvoyer', 'renverr'],
]);

export function inferFutureStem(infinitive) {
  if (typeof infinitive !== 'string') return '';
  const verb = infinitive.trim().normalize('NFC').toLowerCase()
    .replace(/^(?:se\s+|s['’]\s*)(?:(?:en|y)\s+)?/u, '');
  if (!/^\p{L}{3,}$/u.test(verb)) return '';
  if (irregular.has(verb)) return irregular.get(verb);

  // Apply suffix rules only to families whose compounds share the same stem.
  if (verb.endsWith('faire')) return verb.slice(0, -5) + 'fer';
  if (verb.endsWith('re')) return verb.slice(0, -1);
  if (verb.endsWith('valoir')) return verb.slice(0, -4) + 'udr';
  if (/(?:cevoir|mouvoir)$/u.test(verb)) return verb.slice(0, -3) + 'r';
  if (verb.endsWith('oir')) return '';
  if (/[vt]enir$/u.test(verb)) return verb.slice(0, -4) + 'iendr';
  if (verb.endsWith('courir')) return verb.slice(0, -2) + 'r';
  if (verb.endsWith('quérir')) return verb.slice(0, -4) + 'err';
  if (verb.endsWith('cueillir')) return verb.slice(0, -2) + 'er';
  if (verb.endsWith('ir') || verb === 'haïr') return verb;
  if (!verb.endsWith('er')) return '';

  if (verb.endsWith('appeler')) return verb.slice(0, -2) + 'ler';
  if (verb.endsWith('jeter')) return verb.slice(0, -2) + 'ter';
  if (/[aou]yer$/u.test(verb)) return verb.slice(0, -3) + 'ier';
  return verb.replace(/e([bcdfgklmnprstvz]er)$/u, 'è$1');
}
