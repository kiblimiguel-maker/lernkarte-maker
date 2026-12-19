import { clearShareRoute, importLibraryShare, isShareToken, previewLibraryShare, readShareRoute, restoreShareAfterSignIn } from './library-sharing.mjs';
import { formatExamDateInput } from './exam-date.mjs';

export function createLibraryShareReceiver({ onRouteChange }) {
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
  let userId = null;
  let actionMessage = '';
  let busy = false;

  function render() {
    if (token === null || !userId || new URLSearchParams(window.location.hash.slice(1)).has('legal')) {
      if (dialog.open) dialog.close();
      return;
    }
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
    destination.hidden = !preview || Boolean(result);
    subject.disabled = busy;
    action.hidden = false;
    action.disabled = busy;
    dismissButtons.forEach(button => { button.disabled = busy; });
    status.textContent = '';
    error.textContent = actionMessage;
    error.hidden = !error.textContent;

    if (previewState === 'loading') {
      status.textContent = 'Freigabe wird geladen …';
      action.hidden = true;
    } else if (previewState === 'library-error') {
      status.textContent = 'Deine Bibliothek konnte nicht geladen werden. Die Freigabe bleibt beim Neuladen erhalten.';
      action.textContent = 'App neu laden';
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
    } else {
      action.textContent = busy ? 'Wird hinzugefügt …' : isExam ? 'Zu meinen Tests hinzufügen' : 'Zur Bibliothek hinzufügen';
    }
    if (!dialog.open) dialog.showModal();
  }

  function refreshDestinations() {
    subject.replaceChildren();
    if (!preview || result) return;
    const destinations = window.WortwerkShareDestinations();
    if (!destinations) {
      preview = null;
      previewState = 'library-error';
      return;
    }
    const items = destinations.filter(item => typeof item.name === 'string' && item.name.trim());
    const sourceName = preview.kind === 'exam' ? preview.subjectName?.trim().normalize('NFC') : '';
    const existing = sourceName && (items.find(item => item.name.trim().normalize('NFC') === sourceName)
      || items.find(item => item.name.trim().normalize('NFC').toLowerCase() === sourceName.toLowerCase()));
    if (!existing) {
      const defaultLabel = sourceName ? `${sourceName} (wird angelegt)` : 'Geteilt mit dir (Standard)';
      subject.add(new Option(defaultLabel, ''));
    }
    for (const item of items) subject.add(new Option(item.name, item.id));
    subject.value = existing?.id || '';
  }

  async function loadPreview() {
    if (token === null || !userId) return;
    const version = ++routeVersion;
    previewState = 'loading';
    render();
    try {
      const details = await previewLibraryShare(token);
      if (version !== routeVersion) return;
      preview = details;
      previewState = 'loaded';
      refreshDestinations();
    } catch {
      if (version !== routeVersion) return;
      previewState = 'error';
    }
    render();
  }

  // A preview and any in-flight import belong to one link and one account.
  // Leave the fragment intact while the normal Google sign-in screen is shown.
  function resetShare() {
    routeVersion++;
    preview = null;
    result = null;
    actionMessage = '';
    busy = false;
    subject.replaceChildren();
    title.textContent = 'Geteilter Lerninhalt';
    kind.textContent = 'Freigabelink';
    counts.textContent = '';
    status.textContent = '';
    error.textContent = '';
    if (token !== null && userId) void loadPreview();
    else render();
  }

  function syncRoute() {
    const nextToken = readShareRoute();
    if (nextToken === token) { render(); return; }
    token = nextToken;
    onRouteChange({ hasShare: token !== null, valid: isShareToken(token) });
    resetShare();
  }

  function dismiss() {
    if (busy) return;
    clearShareRoute();
    syncRoute();
  }

  function setUser(id) {
    if (id === userId) return;
    userId = id;
    resetShare();
  }

  async function saveCopy() {
    const version = routeVersion;
    const importingUser = userId;
    const current = () => version === routeVersion;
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
    if (!userId || token === null || busy) return;
    if (previewState === 'error') void loadPreview();
    else if (previewState === 'library-error') window.location.reload();
    else if (preview) void saveCopy();
  });
  restoreShareAfterSignIn();
  syncRoute();
  window.addEventListener('hashchange', syncRoute);
  return { setUser, dismiss };
}
