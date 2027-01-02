import { englishImportExamples, englishImportPrompt, englishVerbPrompt, frenchImportPrompt, importGuideExamples } from './import-guide.mjs';
import { englishVerbExample, parseEnglishVerbImport } from './english-verbs.mjs';
import { frenchVerbExample, frenchVerbPrompt, parseFrenchVerbImport } from './french-verbs.mjs';

import { escapeText } from './view-helpers.mjs';

const icons = {
  play: '<path fill="currentColor" stroke="none" d="M6 5.1a1.6 1.6 0 0 1 2.4-1.38l12 6.9a1.6 1.6 0 0 1 0 2.76l-12 6.9A1.6 1.6 0 0 1 6 18.9Z"/>',
  close: '<path d="M6 6l12 12M6 18 18 6"/>',
  goals: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  vocabulary: '<path d="M3 5h12M9 3v2M6 8c1.4 3.3 4 5.7 6 7M13 5c-.7 5-4.4 9-9 11M12 21l4.5-11L21 21M13.5 17.5h6"/>',
  book: '<path d="M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14"/>',
  verbs: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18M3 14.5h18M12 9v11"/>',
  flip: '<path d="M3 9a9.6 9.6 0 0 1 17.3-2L22 10m0 0V4m0 6h-6M21 15a9.6 9.6 0 0 1-17.3 2L2 14m0 0v6m0-6h6"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15.5 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v10a1 1 0 0 0 1 1h1"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  write: '<path d="m15 5 4 4M4 16 17 3a2.83 2.83 0 0 1 4 4L8 20l-5 1Z"/>',
  audio: '<path d="M11 4 5 9H2v6h3l6 5zM15 8a5 5 0 0 1 0 8m3-11a9 9 0 0 1 0 14"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7">${icons[name]}</svg>`;

function previewCard(id, card, side, cardSideMarkup) {
  const language = side === 'back' && card.language;
  return `<div class="guide-card guide-card-${side}" id="guide-${id}-${side}" aria-hidden="${side === 'back'}">
    <span class="guide-card-label">${side === 'front' ? 'Vorderseite' : 'Rückseite'}</span>
    <div class="guide-card-copy"${language ? ` lang="${language}"` : ''}>${cardSideMarkup(card, side)}</div>
    <span class="guide-turn-hint" aria-hidden="true">${icon('flip')} Karte umdrehen</span>
  </div>`;
}

const guideVideos = {
  'learning-goals': [new URL('./assets/lernziele.mp4', import.meta.url).href, new URL('./assets/lernziele-vorschau.jpg', import.meta.url).href, 'Vom PDF zum Lernstapel'],
  vocabulary: [new URL('./assets/fr-vok.mp4', import.meta.url).href, new URL('./assets/fr-vok-vorschau.jpg', import.meta.url).href, 'Französische Vokabeln erstellen'],
  'french-verbs': [new URL('./assets/fr-verb.mp4', import.meta.url).href, new URL('./assets/fr-verb-vorschau.jpg', import.meta.url).href, 'Französische Verben erstellen'],
  'english-vocabulary': [new URL('./assets/en-vok.mp4', import.meta.url).href, new URL('./assets/en-vok-vorschau.jpg', import.meta.url).href, 'Englische Vokabeln erstellen'],
  'english-verbs': [new URL('./assets/en-verb.mp4', import.meta.url).href, new URL('./assets/en-verb-vorschau.jpg', import.meta.url).href, 'Englische Verben erstellen'],
};

function guideVideo(id) {
  const [url, preview, title] = guideVideos[id];
  const dialogId = id === 'learning-goals' ? 'guide-video-dialog' : 'guide-video-dialog-' + id;
  return `
    <button type="button" class="guide-video" aria-haspopup="dialog" aria-controls="${dialogId}">
      <span class="guide-video-preview">
        <img src="${preview}" alt="" width="112" height="63">
        <span class="guide-video-play">${icon('play')}</span>
      </span>
      <strong>${title}</strong>
      <span class="guide-video-cta">Video ansehen</span>
      <span class="guide-video-duration"><span>Videoanleitung </span>· 41 Sek.</span>
    </button>
    <dialog id="${dialogId}" class="dialog guide-video-dialog" aria-label="${title}" closedby="any">
      <video controls playsinline preload="none" aria-label="${title}" aria-describedby="${dialogId}-description"></video>
      <span id="${dialogId}-description" class="sr-only">Lade dein PDF in einem KI-Chat hoch. Kopiere den passenden Prompt aus der Anleitung und sende ihn mit dem PDF ab. Kopiere die Antwort und füge sie im Lernstapel unter Karten importieren ein. Prüfe und erstelle die Karten.</span>
      <p class="guide-video-error" role="alert" hidden>Das Video konnte nicht abgespielt werden.
        <a href="${url}" download="${title}.mp4">Video herunterladen</a>
      </p>
      <button type="button" class="guide-video-close" aria-label="Video schliessen">${icon('close')}</button>
    </dialog>`;
}

function promptPanel({ id, label, source, card, prompt }, index, cardSideMarkup) {
  return `
    <section class="guide-panel" id="guide-panel-${id}" role="tabpanel" aria-labelledby="guide-tab-${id}"${index ? ' hidden' : ''}>
      ${guideVideo(id)}
      <figure class="guide-result">
        <figcaption class="sr-only">Beispielkarte für ${label}</figcaption>
        <div class="guide-card-pair">
          <button type="button" class="guide-flip" aria-label="Beispielkarte umdrehen" aria-pressed="false" aria-describedby="guide-${id}-front"></button>
          <div class="guide-card-inner">
            ${previewCard(id, card, 'front', cardSideMarkup)}
            ${previewCard(id, card, 'back', cardSideMarkup)}
          </div>
        </div>
        <div class="guide-panel-tools">
          <details class="guide-disclosure">
            <summary>Importtext ansehen</summary>
            <pre class="guide-example" data-guide-source><code>${escapeText(source)}</code></pre>
          </details>
          <button type="button" class="text-button" data-guide-import="${id}">Beispiel im Import öffnen ${icon('arrow')}</button>
        </div>
      </figure>
      <ol class="guide-steps" aria-label="Karten mit KI erstellen">
        <li>
          <h2>Prompt an die KI senden</h2>
          <p>Kopiere den Prompt und sende ihn mit deinen Unterlagen an eine KI deiner Wahl.${id === 'english-verbs' ? ' Der Prompt wählt nur Verben mit <b>besonderen Formen</b> aus. Auch «studied», «stopping» oder «she watches» zählen.' : ''}</p>
          <div class="guide-prompt-toolbar">
            <button type="button" class="primary-button" data-guide-copy aria-label="Prompt kopieren">
              <span class="guide-copy-label">${icon('copy')} Prompt kopieren</span>
              <span class="guide-copy-status" role="status"></span>
            </button>
            <button type="button" class="text-button" data-guide-show aria-expanded="false" aria-controls="guide-prompt-${id}">Prompt anzeigen</button>
          </div>
          <textarea hidden readonly spellcheck="false" class="guide-prompt" aria-label="KI-Prompt für ${label}" rows="7" id="guide-prompt-${id}">${escapeText(prompt)}</textarea>
          <span class="guide-copy-hint" role="status"></span>
        </li>
        <li>
          <h2>Antwort einfügen</h2>
          <p>Öffne im Lernstapel <b>Karten importieren</b>${id.startsWith('english-') ? `, wähle <b>${label}</b>` : ''} und füge die Antwort der KI ein.</p>
        </li>
        <li>
          <h2>Karten prüfen und speichern</h2>
          <p>Wähle <b>Import prüfen</b>. Korrigiere bei Bedarf die Vorschau und wähle <b>Lernkarten erstellen</b>.</p>
        </li>
      </ol>
    </section>`;
}

function vocabularyExample(source, language) {
  const [front, back] = source.split(' = ');
  return { source, card: { front, back, language } };
}

export function renderImportGuide({ cardSideMarkup, learningGoalPrompt, learningGoalExample }) {
  const formats = [
    {
      id: 'learning-goals', label: 'Lernziele & Stichpunkte', compact: ['Lernziele'], symbol: 'goals',
      source: learningGoalExample.source, card: learningGoalExample, prompt: learningGoalPrompt,
    },
    {
      id: 'vocabulary', label: 'Französische Vokabeln', compact: ['FR', 'Vokabeln'], symbol: 'vocabulary',
      ...vocabularyExample(importGuideExamples[3], 'fr'), prompt: frenchImportPrompt,
    },
    {
      id: 'french-verbs', label: 'Französische Verben', compact: ['FR', 'Verben'], symbol: 'verbs',
      source: frenchVerbExample, card: parseFrenchVerbImport(frenchVerbExample).rows[0], prompt: frenchVerbPrompt,
    },
    {
      id: 'english-vocabulary', label: 'Englische Vokabeln', compact: ['EN', 'Vokabeln'], symbol: 'book',
      ...vocabularyExample(englishImportExamples[0], 'en'), prompt: englishImportPrompt,
    },
    {
      id: 'english-verbs', label: 'Englische Verben', compact: ['EN', 'Verben'], symbol: 'verbs',
      source: englishVerbExample, card: parseEnglishVerbImport(englishVerbExample).rows[0], prompt: englishVerbPrompt,
    },
  ];
  return `
    <section class="guide-page" aria-labelledby="guide-title">
      <header class="page-heading">
        <div>
          <h1 class="page-title" id="guide-title" tabindex="-1">Anleitung</h1>
          <p class="page-subtitle">Erstelle in drei Schritten Lernkarten aus deinen Unterlagen.</p>
        </div>
      </header>
      <div class="guide-formats">
        <div class="guide-tabs" role="tablist" aria-label="Kartentyp wählen">
          ${formats.map(({ id, label, compact, symbol }, index) => `
            <button type="button" class="guide-tab" role="tab" aria-label="${label}" id="guide-tab-${id}" aria-controls="guide-panel-${id}" aria-selected="${index === 0}" tabindex="${index === 0 ? 0 : -1}">
              ${tabFace(label, compact, symbol)}
            </button>`).join('')}
          <div class="guide-pill-layer" aria-hidden="true"><div class="guide-pill">${formats.map(({ label, compact, symbol }) => `<div class="guide-tab">${tabFace(label, compact, symbol)}</div>`).join('')}</div></div>
        </div>
      </div>
      ${formats.map((format, index) => promptPanel(format, index, cardSideMarkup)).join('')}
      <section class="guide-reference" aria-labelledby="guide-reference-title">
        <h2 id="guide-reference-title">Tipps zum Import</h2>
        <details class="guide-disclosure">
          <summary>${icon('write')} Karten selbst schreiben</summary>
          <p>Schreibe eine Karte pro Zeile. Bei Vokabeln und Lernzielen trennt das erste Gleichheitszeichen Vorder- und Rückseite.</p>
          <pre class="guide-example"><code>Vorderseite ((Beispielsatz vorne)) = Rückseite ((Beispielsatz hinten))</code></pre>
          <p>Beispielsätze sind optional. Setze sie in doppelte Klammern. Bei Lernzielen beginnt jeder Stichpunkt mit <code>•</code>.</p>
          <p>Für französische Verben trennst du zwölf Felder mit <code>|</code>. Nach der Bedeutung und dem Infinitiv folgen die Stämme für Imparfait und Futur simple. Das vollständige Beispiel findest du unter <b>Französische Verben</b> bei <b>Importtext ansehen</b>.</p>
        </details>
        <details class="guide-disclosure">
          <summary>${icon('book')} Englische Vokabeln lernen</summary>
          <p>Öffne einen Lernstapel oder erstelle zuerst einen, etwa «Unit 1» im Fach Englisch. Wähle <b>Karten importieren</b> und dann <b>Englische Vokabeln</b>.</p>
          <p>Schreibe links den deutschen Begriff und rechts die englische Übersetzung. Auch ganze Wendungen passen auf eine Karte.</p>
          <pre class="guide-example"><code>${escapeText(englishImportExamples[1])}</code></pre>
          <p>Im Modus <b>Schreiben</b> genügt der englische Ausdruck ohne Beispielsatz. Stehen mehrere Übersetzungen mit <code> / </code> auf der Rückseite, reicht eine davon.</p>
          <p>Du kannst <code>sb.</code> als <span lang="en">somebody</span> oder <span lang="en">someone</span> und <code>sth.</code> als <span lang="en">something</span> ausschreiben. Teile in Klammern wie bei <code>ring (sb)</code> kannst du mitschreiben oder weglassen. Ein <code>to</code> ausserhalb der Klammern musst du mitschreiben.</p>
        </details>
        <details class="guide-disclosure">
          <summary>${icon('verbs')} Englische Verben lernen</summary>
          <p>Für ein einzelnes Verb wähle im Lernstapel <b>Karte erstellen</b> und dann den Kartentyp <b>Englisches Verb</b>.</p>
          <p>Für eine Liste wähle <b>Karten importieren</b> und dann <b>Englische Verben</b>. Schreibe ein Verb pro Zeile und trenne die sechs Felder mit <code>|</code>.</p>
          <p>Beginne mit der deutschen Bedeutung. Danach folgen der Infinitiv ohne <span lang="en">«to»</span>, <span lang="en">Simple Past</span>, <span lang="en">Past Participle</span>, die <span lang="en">-ing</span>-Form und die Präsensform für <span lang="en">«he / she / it»</span>. Lass die Pronomen weg.</p>
          <pre class="guide-example"><code>${escapeText(englishVerbExample)}</code></pre>
          <p>Gibt es eine Form nicht, setze einen Strich, zum Beispiel <code>können | can | could | – | – | can</code>. Die App fragt diese Form dann nicht ab.</p>
          <p>Vorne steht «fahren». Hinten zeigt die Tabelle die Stammformen und Beispiele für drei Zeitformen. Die App bildet aus <span lang="en">«driven»</span> automatisch <span lang="en">«I have driven»</span> und <span lang="en">«he has driven»</span>.</p>
          <p>Im Modus <b>Schreiben</b> übst du die fünf englischen Formen und das <span lang="en">Present Perfect</span> für <span lang="en">«I»</span> und <span lang="en">«he»</span>. In den letzten beiden Feldern genügen <span lang="en">«have driven»</span> und <span lang="en">«has driven»</span>.</p>
        </details>
        <details class="guide-disclosure">
          <summary>${icon('vocabulary')} Geschlecht französischer Nomen</summary>
          <p><code>(m)</code> steht für maskulin, <code>(f)</code> für feminin. <code>(m pl)</code> und <code>(f pl)</code> kennzeichnen die Mehrzahl. Bei <code>le</code>, <code>la</code>, <code>un</code> und <code>une</code> genügt der Artikel.</p>
        </details>
        <details class="guide-disclosure">
          <summary>${icon('audio')} Englische und französische Aussprache anhören</summary>
          <p>Wähle auf der englischen oder französischen Kartenseite <strong>Begriff</strong> oder <strong>Beispielsatz</strong>. Bei Verben hörst du mit <strong>Begriff</strong> den Infinitiv. Unter <strong>Verbformen</strong> findest du die englischen Formen und Beispiele oder die französischen Präsensformen. Erneutes Antippen stoppt die Wiedergabe.</p>
          <p>Unter <strong>Lernstapel bearbeiten</strong> wählst du die Seite für die Aussprache. Fehlt eine lokale Stimme für die Sprache, lade sie in den Spracheinstellungen deines Geräts.</p>
        </details>
      </section>
    </section>`;
}

function turnCard(panel, back) {
  const flip = panel.querySelector('.guide-flip');
  const frontFace = panel.querySelector('.guide-card-front');
  const backFace = panel.querySelector('.guide-card-back');
  flip.setAttribute('aria-pressed', String(back));
  frontFace.setAttribute('aria-hidden', String(back));
  backFace.setAttribute('aria-hidden', String(!back));
  flip.setAttribute('aria-describedby', back ? backFace.id : frontFace.id);
}

function bindGuideVideos(root) {
  root.querySelectorAll('.guide-video').forEach(button => {
    const dialog = root.querySelector('#' + button.getAttribute('aria-controls'));
    const video = dialog.querySelector('video');
    const error = dialog.querySelector('.guide-video-error');
    const url = error.querySelector('a').href;
    button.addEventListener('click', () => {
      error.hidden = true;
      video.hidden = false;
      dialog.showModal();
      video.src = url;
      video.play().catch(() => { /* Native controls remain available. */ });
    });
    video.addEventListener('error', () => {
      if (!dialog.open || !video.error) return;
      video.hidden = true;
      error.hidden = false;
    });
    dialog.querySelector('.guide-video-close').addEventListener('click', () => dialog.close());
    if (!('closedBy' in dialog)) {
      dialog.addEventListener('click', event => {
        if (event.target === dialog) dialog.close();
      });
    }
    dialog.addEventListener('close', () => {
      if (dialog.open) return;
      video.pause();
      video.removeAttribute('src');
      video.load();
    });
  });
}

const tabFace = (label, compact, symbol) => `${icon(symbol)}<span class="guide-tab-full">${label}</span><span class="guide-tab-compact">${compact.map(part => `<span>${part}</span>`).join(' ')}</span>`;

// The selection works like a slider: press anywhere on the track, move
// sideways, and the thumb follows until it settles on the nearest format.
// A press without movement stays an ordinary click on that tab.
function bindGuideSlider(track, tabs, selectTab) {
  let press = null, slid = false;
  track.addEventListener('pointerdown', event => {
    slid = false;
    if (press || event.button !== 0 || !event.isPrimary) return;
    const origin = tabs[0].getBoundingClientRect();
    const current = tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true');
    const at = event.clientX - origin.left, start = current * origin.width;
    const onThumb = at >= start && at <= start + origin.width;
    press = { id: event.pointerId, x: event.clientX, left: origin.left, width: origin.width, current,
      grip: onThumb ? at - start : origin.width / 2 };
  });
  track.addEventListener('pointermove', event => {
    if (press?.id !== event.pointerId) return;
    if (!slid) {
      if (Math.abs(event.clientX - press.x) < 5) return;
      slid = true;
      track.setPointerCapture(event.pointerId);
      track.classList.add('is-sliding');
    }
    const end = press.width * (tabs.length - 1);
    const left = Math.max(0, Math.min(end, event.clientX - press.left - press.grip));
    track.style.setProperty('--from', left / press.width);
    track.style.setProperty('--to', left / press.width + 1);
    const nearest = Math.round(left / press.width);
    if (nearest !== press.current) selectTab(press.current = nearest);
  });
  const release = event => {
    if (press?.id !== event.pointerId) return;
    // A finger first belongs to the pressed tab; handing it over is no release.
    if (event.type === 'lostpointercapture' && event.target !== track) return;
    if (slid && track.contains(document.activeElement)) tabs[press.current].focus({ preventScroll: true });
    press = null;
    track.classList.remove('is-sliding');
    track.style.removeProperty('--from');
    track.style.removeProperty('--to');
  };
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) track.addEventListener(name, release);
  // The click that ends a slide must not select the tab below the pointer.
  track.addEventListener('click', event => {
    if (!slid) return;
    slid = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);
}

export function bindImportGuide(root, { showCopyConfirmation, onImport }) {
  bindGuideVideos(root);
  const tabs = [...root.querySelectorAll('.guide-tab[role="tab"]')];
  const panels = tabs.map(tab => root.querySelector(`#${tab.getAttribute('aria-controls')}`));
  function selectTab(index) {
    // The leading end of the pill moves first, so it stretches on its way.
    const from = tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true');
    if (index !== from) tabs[0].parentElement.classList.toggle('is-leftward', index < from);
    tabs.forEach((tab, position) => {
      const selected = position === index;
      tab.tabIndex = selected ? 0 : -1;
      tab.setAttribute('aria-selected', String(selected));
      panels[position].hidden = !selected;
      if (!selected) turnCard(panels[position], false);
    });
  }

  bindGuideSlider(root.querySelector('.guide-tabs'), tabs, selectTab);
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(index));
    tab.addEventListener('keydown', event => {
      const targets = {
        ArrowRight: (index + 1) % tabs.length,
        ArrowLeft: (index + tabs.length - 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      };
      if (!Object.hasOwn(targets, event.key)) return;
      event.preventDefault();
      const target = targets[event.key];
      selectTab(target);
      tabs[target].focus();
    });
  });

  panels.forEach(panel => {
    const flip = panel.querySelector('.guide-flip');
    flip.addEventListener('click', () => turnCard(panel, flip.getAttribute('aria-pressed') !== 'true'));

    const prompt = panel.querySelector('.guide-prompt');
    const toggle = panel.querySelector('[data-guide-show]');
    const hint = panel.querySelector('.guide-copy-hint');
    function showPrompt(visible) {
      prompt.hidden = !visible;
      toggle.setAttribute('aria-expanded', String(visible));
      toggle.textContent = visible ? 'Prompt ausblenden' : 'Prompt anzeigen';
      hint.textContent = '';
    }
    toggle.addEventListener('click', () => showPrompt(prompt.hidden));
    let resetCopy;
    const status = panel.querySelector('.guide-copy-status');
    panel.querySelector('[data-guide-copy]').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(prompt.value);
        if (!prompt.isConnected || panel.hidden) return;
        hint.textContent = '';
        showCopyConfirmation(status, 'Kopiert');
        clearTimeout(resetCopy);
        resetCopy = setTimeout(() => status.replaceChildren(), 2200);
      } catch {
        if (!prompt.isConnected || panel.hidden) return;
        status.replaceChildren();
        showPrompt(true);
        prompt.focus();
        prompt.select();
        hint.textContent = 'Der Prompt ist markiert. Wähle «Kopieren».';
      }
    });
    panel.querySelector('[data-guide-import]').addEventListener('click', event => {
      const source = panel.querySelector('[data-guide-source]').textContent;
      onImport(source, event.currentTarget.dataset.guideImport);
    });
  });
}
