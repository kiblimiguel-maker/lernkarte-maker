import { englishVerbTenses } from './english-verbs.mjs';
import { expandEnglishPlaceholders } from './english-vocabulary.mjs';

// Prepare the spoken text without modifying the stored or displayed card content.
export function speechText(text, language = 'fr') {
  const source = String(text ?? '');
  const spoken = language === 'en' ? expandEnglishPlaceholders(source)
    : source.replace(/\(\s*[mf](?:\s+pl)?\s*\)/giu, ' ');
  return spoken
    .replace(/\s+/gu, ' ')
    .replace(/ \/ |(?<=[\p{L}\p{M}]) ?\/ ?(?=\p{L})/gu, ', ')
    .replace(/ (?=[,.])/gu, '')
    .trim();
}

function languageHint(name) {
  if (/🇫🇷|(?:^|[^\p{L}])(?:französisch(?:e[rnms]?)?|franz|français|french)(?![\p{L}])/iu.test(name)) return 'fr';
  if (/🇬🇧|🇺🇸|🇦🇺|🇳🇿|(?:^|[^\p{L}])(?:englisch(?:e[rnms]?|vokabeln)?|english)(?![\p{L}])/iu.test(name)) return 'en';
  return null;
}

// Keep older decks readable and clear the previous override when changing languages.
export function speechPreference(deck) {
  if (deck?.frenchSpeechSide === 'off') return 'off';
  if (['front', 'back'].includes(deck?.englishSpeechSide)) return 'en-' + deck.englishSpeechSide;
  return deck?.frenchSpeechSide || 'auto';
}

export function speechSettings(preference) {
  return {
    frenchSpeechSide: ['front', 'back', 'off'].includes(preference) ? preference : undefined,
    englishSpeechSide: ['en-front', 'en-back'].includes(preference) ? preference.slice(3) : undefined,
  };
}

// Explicit deck settings win. In auto mode prefer structured card data
// over names and flags, which also work for older decks.
export function resolveSpeech(preference, { frontVerb, backVerb, englishSide, subjectName, subjectSymbol, deckName } = {}) {
  if (preference === 'off') return null;
  if (preference === 'front' || preference === 'back') return { language: 'fr', side: preference };
  if (preference === 'en-front' || preference === 'en-back') return { language: 'en', side: preference.slice(3) };
  const verb = backVerb || frontVerb;
  if (verb) return { language: verb.language === 'en' ? 'en' : 'fr', side: backVerb ? 'back' : 'front' };
  if (englishSide === 'front' || englishSide === 'back') return { language: 'en', side: englishSide };
  const language = languageHint(deckName) ?? languageHint(subjectName) ?? languageHint(subjectSymbol);
  return language ? { language, side: 'back' } : null;
}

export function frenchSpeechSide(preference, hints) {
  const speech = resolveSpeech(preference, hints);
  return speech?.language === 'fr' ? speech.side : null;
}

export function frenchSpeechForms(verb) {
  return verb?.forms?.flatMap(({ pronoun, separator, form }) => {
    if (!form) return [];
    const parts = pronoun.split('/').map(part => part.trim());
    return [{
      label: pronoun + separator + form,
      speech: parts.map(part => part + separator + form).join(', '),
    }];
  }) || [];
}

export function englishSpeechForms(verb) {
  if (verb?.language !== 'en') return [];
  const examples = englishVerbTenses(verb).flatMap(tense => tense.forms.map(pair => pair.join(' ')));
  return [verb.ing, verb.past, verb.participle, ...examples].filter(Boolean).map(label => ({ label, speech: label }));
}

function localVoice(voices, language) {
  if (language !== 'fr' && language !== 'en') return;
  const local = voices.filter(voice => voice.localService === true && voice.lang?.split(/[-_]/, 1)[0].toLowerCase() === language);
  const preferredLocales = language === 'en' ? ['en-gb', 'en-us'] : ['fr-fr', 'fr-ch', 'fr-be', 'fr-ca'];
  const standardNames = language === 'en' ? /^(daniel|serena|samantha|alex)$/iu : /^(thomas|jacques)$/iu;
  for (const locale of preferredLocales) {
    const candidates = local.filter(voice => voice.lang.toLowerCase().replace('_', '-') === locale);
    if (candidates.length) {
      // Chromium on macOS can list novelty voices before the standard voices.
      return candidates.find(voice => voice.default)
        ?? candidates.find(voice => standardNames.test(voice.name))
        ?? candidates[0];
    }
  }
  return local.find(voice => voice.default) ?? local[0];
}

export function createStudySpeech({
  synthesis = globalThis.speechSynthesis,
  Utterance = globalThis.SpeechSynthesisUtterance,
  onState = () => {},
} = {}) {
  const supported = typeof Utterance === 'function' && ['getVoices', 'speak', 'cancel']
    .every(method => typeof synthesis?.[method] === 'function');
  let active = null;

  // Some engines populate the list asynchronously after the first request.
  if (supported) {
    try { synthesis.getVoices(); } catch { /* Try again when the user presses Play. */ }
  }

  const update = (status, key = null) => onState({ status, key });

  function cancelActive() {
    if (!active) return;
    // Invalidate first. cancel() can deliver the old utterance's error immediately.
    active = null;
    try { synthesis.cancel(); } catch { /* The UI can still reset safely. */ }
  }

  function stop() {
    cancelActive();
    update('idle');
  }

  function play(key, value, language = 'fr') {
    if (active && active.key === key && active.language === language) {
      stop();
      return;
    }

    cancelActive();
    const text = speechText(value, language);
    if (!text) {
      update('idle');
      return;
    }
    if (!supported) {
      update('unsupported', key);
      return;
    }

    try {
      const voice = localVoice(synthesis.getVoices(), language);
      if (!voice) {
        update('no-voice', key);
        return;
      }

      const utterance = new Utterance(text);
      utterance.voice = voice;
      utterance.lang = voice.lang.replace('_', '-');
      const request = { key, language, utterance };
      active = request;
      const finish = status => {
        if (active !== request) return;
        active = null;
        update(status, status === 'idle' ? null : key);
      };
      utterance.onend = () => finish('idle');
      utterance.onerror = event => finish(['canceled', 'interrupted'].includes(event.error) ? 'idle' : 'error');
      update('playing', key);
      synthesis.speak(utterance);
    } catch {
      cancelActive();
      update('error', key);
    }
  }

  return { supported, play, stop };
}
