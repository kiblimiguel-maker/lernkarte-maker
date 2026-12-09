import { clearShareRoute, importLibraryShare, previewLibraryShare, readShareRoute, restoreShareAfterSignIn } from './library-sharing.mjs';
import { formatExamDateInput } from './exam-date.mjs';

export function createLibraryShareReceiver({ signIn }) {
  const dialog = document.querySelector('#shared-library-dialog');
  const find = id => dialog.querySelector(`#shared-library-${id}`);
  const title = find('title');
  const kind = find('kind');
  const counts = find('counts');
  const description = find('description');
  const destination = find('destination');
  const subject = find('subject');
  const status = find('status');
  const error = find('error');
  const action = find('action');
  const report = find('report');
  const dismissButtons = dialog.querySelectorAll('[data-dismiss-shared-library]');
  let token = null;
  let routeVersion = 0;
  let preview = null;
  let result = null;
  let previewState = 'loading';
  let authState = 'loading';
  let userId = null;
  let authVersion = 0;
  let authMessage = '';
  let actionMessage = '';
  let busy = false;

  function render() {
    if (token === null) return;
    if(new URLSearchParams(window.location.hash.slice(1)).has('legal')){if(dialog.open)dialog.close();return;}
    const isFolder = preview?.kind === 'folder';
    const isExam = preview?.kind === 'exam';
    const label = isExam ? 'Test' : isFolder ? 'Ordner' : 'Lernstapel';
    kind.textContent = isExam && preview.subjectName ? `Geteilter Test · ${preview.subjectName}` : preview ? `Geteilter ${label}` : 'Freigabelink';
    title.textContent = preview?.title || 'Geteilter Lerninhalt';
    counts.hidden = !preview;
    counts.textContent = preview ? [
      ...(isFolder ? [`${preview.folderCount} Unterordner`] : []),
      ...(isFolder || isExam ? [`${preview.setCount} Lernstapel`] : []),
      `${preview.cardCount} ${preview.cardCount === 1 ? 'Lernkarte' : 'Lernkarten'}`,
      ...(isExam && formatExamDateInput(preview.examDate) ? [`Test am ${formatExamDateInput(preview.examDate)}`] : [])
    ].join(' · ') : '';
    description.textContent = isExam && preview.snapshot === true
      ? 'Du erhältst den Test mit Datum, Lernzielen, Notizen, Links und allen zugehörigen Lernstapeln. Das Fach kannst du auch später unter «Test bearbeiten» wechseln.'
      : 'Du erhältst eine eigene, private Kopie.';
    description.hidden = !preview || Boolean(result);
    if(report){report.hidden=!preview;report.disabled=busy;}
    destination.hidden = !preview || Boolean(result) || authState !== 'ready';
    subject.disabled = busy;
    action.hidden = false;
    action.disabled = busy;
    dismissButtons.forEach(button => { button.disabled = busy; });
    status.textContent = '';
    error.textContent = actionMessage || authMessage;
    error.hidden = !error.textContent;

    if (previewState === 'loading') {
      status.textContent = 'Freigabe wird geladen …';
      action.hidden = true;
    } else if (previewState === 'error') {
      status.textContent = 'Die Vorschau konnte nicht geladen werden. Prüfe deine Verbindung.';
      action.textContent = 'Erneut laden';
    } else if (!preview) {
      status.textContent = 'Dieser Freigabelink ist ungültig oder der Inhalt ist nicht mehr verfügbar.';
      action.hidden = true;
    } else if (result) {
      status.textContent = result.missing
        ? 'Du hast deine Kopie dieses Inhalts bereits gelöscht.'
        : result.status === 'already_imported'
          ? (isExam ? 'Dieser Test ist bereits unter «Tests» gespeichert.' : 'Bereits in deiner Bibliothek.')
          : (isExam ? 'Unter «Tests» gespeichert.' : `${label} hinzugefügt.`);
      action.hidden = Boolean(result.missing);
      action.textContent = busy ? 'Bibliothek wird geladen …' : `${label} öffnen`;
    } else if (authState === 'ready') {
      action.textContent = busy ? 'Wird hinzugefügt …' : isExam ? 'Zu meinen Tests hinzufügen' : 'Zur Bibliothek hinzufügen';
    } else if (authState === 'signed-out') {
      status.textContent = 'Melde dich mit Google an, um eine Kopie zu speichern.';
      action.textContent = 'Mit Google anmelden';
    } else if (authState === 'app-error') {
      action.textContent = 'App neu laden';
    } else {
      status.textContent = authState === 'signing-in' ? 'Weiter zu Google …' : 'Deine Anmeldung wird geprüft …';
      action.hidden = true;
    }
    if (!dialog.open) dialog.showModal();
  }

  function refreshDestinations(preserveSelection = false) {
    const previous = preserveSelection && subject.options.length ? subject.value : null;
    subject.replaceChildren();
    if (authState !== 'ready' || !preview || result) return;
    const items = window.WortwerkShareDestinations().filter(item => typeof item.name === 'string' && item.name.trim());
    const sourceName = preview.kind === 'exam' ? preview.subjectName?.trim().normalize('NFC') : '';
    const existing = sourceName && (items.find(item => item.name.trim().normalize('NFC') === sourceName)
      || items.find(item => item.name.trim().normalize('NFC').toLowerCase() === sourceName.toLowerCase()));
    if (!existing) {
      const defaultLabel = sourceName ? `${sourceName} (wird angelegt)` : 'Geteilt mit dir (Standard)';
      subject.add(new Option(defaultLabel, ''));
    }
    for (const item of items) subject.add(new Option(item.name, item.id));
    subject.value = previous !== null && [...subject.options].some(option => option.value === previous)
      ? previous : existing?.id || '';
  }

  async function loadPreview() {
    const version = ++routeVersion;
    previewState = 'loading';
    render();
    try {
      const details = await previewLibraryShare(token);
      if (version !== routeVersion) return;
      preview = details;
      refreshDestinations();
      previewState = 'loaded';
    } catch {
      if (version !== routeVersion) return;
      previewState = 'error';
    }
    render();
  }

  function syncRoute() {
    const nextToken = readShareRoute();
    if (nextToken === token) {if(token!==null)render();return;}
    token = nextToken;
    routeVersion++;
    preview = null;
    result = null;
    actionMessage = '';
    busy = false;
    refreshDestinations();
    if (token === null) dialog.close();
    else void loadPreview();
  }

  function dismiss() {
    if (busy) return;
    clearShareRoute();
    syncRoute();
  }

  function setAuth(state, { id = null, message = '' } = {}) {
    const sameAccount = userId === id;
    if (userId !== id) {
      authVersion++;
      result = null;
      actionMessage = '';
      busy = false;
    }
    authState = state;
    userId = id;
    authMessage = message;
    refreshDestinations(sameAccount);
    render();
  }

  async function saveCopy() {
    const version = routeVersion;
    const accountVersion = authVersion;
    const importingUser = userId;
    const current = () => version === routeVersion && accountVersion === authVersion;
    busy = true;
    actionMessage = '';
    render();
    try {
      if (result) {
        const opened = await window.WortwerkOpenSharedCopy(result.kind, result.id);
        if (!current()) return;
        if (!opened) {
          actionMessage = 'Die Bibliothek konnte nicht geöffnet werden. Versuche es erneut.';
        } else {
          busy = false;
          dismiss();
        }
        return;
      }
      const selectedSubject = subject.value;
      const requestedToken = token;
      const copy = await window.WortwerkSaveSharedCopy(importingUser,
        () => importLibraryShare(requestedToken, selectedSubject, importingUser), current);
      if (!current()) return;
      if (copy) {
        result = copy;
      } else {
        preview = null;
      }
      refreshDestinations();
    } catch (failure) {
      if (!current()) return;
      actionMessage = failure?.code === 'SHARE_LIBRARY_NOT_READY'
        ? failure.message
        : 'Kopieren fehlgeschlagen. Prüfe deine Verbindung und versuche es erneut.';
    } finally {
      if (current()) {
        busy = false;
        render();
      }
    }
  }

  dialog.querySelector('form').addEventListener('submit', event => event.preventDefault());
  dismissButtons.forEach(button => button.addEventListener('click', dismiss));
  report?.addEventListener('click',()=>{if(!busy)dialog.close();});
  dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
  action.addEventListener('click', () => {
    if (previewState === 'error') void loadPreview();
    else if (authState === 'signed-out') void signIn();
    else if (authState === 'app-error') window.location.reload();
    else if (authState === 'ready' && preview && !busy) void saveCopy();
  });
  restoreShareAfterSignIn();
  syncRoute();
  window.addEventListener('hashchange', syncRoute);
  return { setAuth };
}
