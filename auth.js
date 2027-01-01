import './touch-input.mjs';
import './starfield.mjs';
import { isSupabaseConfigured, supabase, supabaseAuthStorageKey } from './supabaseClient.js';
import { accountInitials, accountName, createAuthLifecycle } from './auth-lifecycle.mjs';
import { getAppAppearance } from './appearance.mjs';
import { createLibraryShareReceiver } from './library-share-receiver.js';
import { forgetShareForSignIn, rememberShareForSignIn } from './library-sharing.mjs';
import { bindAppInstall } from './app-install.mjs';
import { getAnalytics } from './analytics.mjs';
import { analyticsConfig } from './analytics-config.mjs';
import { createVercelAnalytics } from './vercel-analytics.mjs';
import './privacy-actions.css';
import { bindControlFeedback, swapText } from './motion.mjs';
import { finishBoot, resetBoot, revealPage } from './transitions.mjs';

bindControlFeedback(document);

// Apply the same saved surface during authentication and in the library.
getAppAppearance();
bindAppInstall();


const authScreen = document.querySelector('#auth-screen');
const bootScreen = document.querySelector('#boot-screen');
const appShell = document.querySelector('#app-shell');
const googleButton = document.querySelector('#google-sign-in');
const authError = document.querySelector('#auth-error');
const authRetry = document.querySelector('#auth-retry');
const signInStatus = document.querySelector('#auth-sign-in-status');
const accountEmail = document.querySelector('#account-email');
const accountInitial = document.querySelector('#account-initial');
const accountDisplayName = document.querySelector('#account-display-name');
const settingsDialog = document.querySelector('#settings-dialog');
const nameInput = document.querySelector('#account-name');
const nameInitial = document.querySelector('#account-name-initial');
const nameStatus = document.querySelector('#account-name-status');
const signOutButton = document.querySelector('#sign-out');
const switchAccountButton = document.querySelector('#account-switch');
const accountMenu = document.querySelector('.account-menu');
const accountError = document.querySelector('#account-error');
const offlineSignIn = 'Für die Anmeldung brauchst du eine Internetverbindung. Verbinde dich und versuche es erneut.';
const shareStorageError = 'Dein Browser kann den Link nicht zwischenspeichern. Wähle «Link schliessen», melde dich an und öffne den Link aus dem Chat erneut.';
const offlineSwitch = 'Für den Kontowechsel brauchst du eine Internetverbindung. Dein aktuelles Konto bleibt geöffnet.';

const showAccountDeletion = import.meta.env.DEV || __ACCOUNT_DELETION_RELEASED__;
if (showAccountDeletion) {
  document.querySelectorAll('[data-account-deletion-entry]').forEach(entry => { entry.hidden = false; });
}


let authEventObserved = false;
let signingIn = null;
let googleCallback = new URLSearchParams(window.location.search).has('code');
let welcomeUserId = null;
let signingOut = false;
let switchingAccount = false;
let reloadingApp = false;
let accountUserId = null;
let accountUser = null;
let savingName = false;
const analytics = getAnalytics();
const statisticsProvider = analyticsConfig.enabled ? 'google' : 'vercel';
const statistics = statisticsProvider === 'google' ? analytics : createVercelAnalytics();
let legalUI, legalLoad, privacyActions, privacyLoad;

async function currentPrivacySession() {
  const result = await supabase?.auth.getSession();
  if (result?.error) throw new Error('Die Anmeldung konnte nicht geprüft werden.');
  return result?.data?.session || null;
}

function loadLegal() {
  legalLoad ??= Promise.all([import('./legal-ui.mjs'), import('./legal-ui.css')]).then(([{ createLegalUI }]) => {
    legalUI = createLegalUI({ analytics: statistics, statisticsProvider });
    return legalUI;
  }).catch(error => { legalLoad = null; throw error; });
  return legalLoad;
}

function loadPrivacyActions() {
  privacyLoad ??= import('./privacy-account.mjs').then(({ createPrivacyActions }) => {
    privacyActions = createPrivacyActions({
      getSession: currentPrivacySession, analytics, authStorageKey: supabaseAuthStorageKey,
      flush: () => window.WortwerkRepository.flushLibraryWrites(),
      async reauthenticate(expectedUser) {
        if ((await currentPrivacySession())?.user.id !== expectedUser ||
            await window.WortwerkRepository.flushLibraryWrites() !== expectedUser || accountUserId !== expectedUser) {
          throw new Error('Das aktive Konto hat sich geändert.');
        }
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: new URL(window.location.pathname, window.location.origin).toString(),
            queryParams: { prompt: 'select_account', max_age: '0' }
          }
        });
        if (error) throw new Error('Die erneute Anmeldung konnte nicht gestartet werden.');
      },
      async onDeleted(expectedUser) {
        if (accountUserId !== expectedUser) return false;
        try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* Server already deleted the account. */ }
        if (accountUserId === expectedUser) await applySession(null);
        return accountUserId === null;
      },
      onClose: () => window.LernkartenRestoreAnalyticsPage?.()
    });
    return privacyActions;
  }).catch(error => { privacyLoad = null; throw error; });
  return privacyLoad;
}

function showPrivacyFailure() {
  window.alert('Dieser Bereich konnte nicht geladen werden. Prüfe deine Verbindung und versuche es nochmals.');
}

function openLegalRoute() {
  const page = new URLSearchParams(window.location.hash.slice(1)).get('legal');
  if (page) {
    analytics.navigate(page);
    void loadLegal().catch(showPrivacyFailure);
  } else if (accountUserId && !appShell.hidden) {
    window.LernkartenRestoreAnalyticsPage?.();
  }
}
window.addEventListener('hashchange', openLegalRoute);
openLegalRoute();
function offerStatisticsChoice() {
  if (!legalUI && statistics.bannerMode()) {
    void loadLegal().catch(() => { /* A failed optional banner must not interrupt the app. */ });
  }
}
statistics.subscribe(offerStatisticsChoice);
offerStatisticsChoice();

document.addEventListener('click', event => {
  const link = event.target.closest('[data-legal-page]');
  if (link && !legalUI) {
    event.preventDefault();
    void loadLegal().then(ui => ui.open(link.dataset.legalPage)).catch(showPrivacyFailure);
  }
  const action = event.target.closest('[data-privacy-action]');
  if (showAccountDeletion && action?.dataset.privacyAction === 'delete' && !action.disabled) {
    event.preventDefault();
    const owner = accountUserId;
    void loadPrivacyActions().then(ui => {
      if (owner && accountUserId === owner) return ui.open();
    }).catch(showPrivacyFailure);
  }
});

function resumePrivacyAction() {
  const action = new URLSearchParams(window.location.hash.slice(1)).get('privacy-action');
  let pending;
  try { pending = sessionStorage.getItem('lernkarten-delete-reauth-v1'); } catch { /* Storage is optional. */ }
  if (pending || action === 'delete') void loadPrivacyActions().then(ui => ui.resume()).catch(showPrivacyFailure);
}
const loginTitle = authScreen.querySelector('#auth-title');
const loginDescription = authScreen.querySelector('.auth-description');
const shareActions = authScreen.querySelector('.auth-share-actions');
const defaultTitle = loginTitle.textContent;
const defaultDescription = loginDescription.textContent;
const sharedLibrary = createLibraryShareReceiver({
  onRouteChange({ hasShare, valid }) {
    if (authError.textContent === shareStorageError) setError('');
    shareActions.hidden = !hasShare;
    if (hasShare && !valid) {
      loginTitle.textContent = 'Link unvollständig';
      loginDescription.textContent = 'Öffne den vollständigen Link aus dem Chat oder bitte um eine neue Freigabe.';
      return;
    }
    loginTitle.textContent = hasShare ? 'Geteilten Inhalt öffnen' : defaultTitle;
    loginDescription.textContent = hasShare
      ? 'Auch beim ersten Besuch genügt dein Google-Konto. Nach der Anmeldung öffnet sich die Freigabe automatisch.'
      : defaultDescription;
  }
});
document.querySelector('#auth-share-dismiss').addEventListener('click', () => {
  sharedLibrary.dismiss();
  googleButton.focus({ preventScroll: true });
});

// An open tab can still request chunks from the build preceding a deployment.
// Reload at most once per build, and leave a manual action if that fails.
window.addEventListener('vite:preloadError', () => {
  if (reloadingApp) return;
  const key = 'lernkarten-app-reload-build';
  try {
    if (sessionStorage.getItem(key) === import.meta.url) return;
    sessionStorage.setItem(key, import.meta.url);
  } catch {
    return;
  }
  reloadingApp = true;
  window.location.reload();
});
authRetry.addEventListener('click', () => window.location.reload());

function setError(message = '') {
  authError.textContent = message;
  authError.hidden = !message;
  if (message) googleButton.setAttribute('aria-describedby', authError.id);
  else googleButton.removeAttribute('aria-describedby');
  authRetry.hidden = true;
}

function updateGoogleButton() {
  googleButton.disabled = !isSupabaseConfigured || Boolean(signingIn);
  shareActions.inert = Boolean(signingIn);
  googleButton.setAttribute('aria-busy', String(Boolean(signingIn)));
  swapText(googleButton.querySelector('span'), signingIn ? 'Weiter zu Google …' : 'Mit Google anmelden');
  signInStatus.textContent = signingIn ? 'Die Google-Anmeldung wird geöffnet.' : '';
}

function updateAccountActions() {
  const busy = signingOut || switchingAccount;
  signOutButton.disabled = busy;
  signOutButton.setAttribute('aria-busy', String(signingOut));
  swapText(signOutButton.querySelector('span'), signingOut ? 'Wird abgemeldet …' : 'Abmelden');
  document.querySelectorAll('[data-privacy-action]').forEach(button=>{button.disabled=busy;});
  switchAccountButton.disabled = busy;
  switchAccountButton.setAttribute('aria-busy', String(switchingAccount));
  swapText(switchAccountButton.querySelector('span'), switchingAccount ? 'Weiter zu Google …' : 'Konto wechseln');
}

function setAccountError(message = '') {
  accountError.textContent = message;
  accountError.hidden = !message;
  if (message) accountMenu.open = true;
}

function showNameStatus(message = '', failed = false) {
  nameStatus.textContent = message;
  nameStatus.classList.toggle('is-error', failed);
}

const typedName = () => nameInput.value.trim().replace(/\s+/gu, ' ');

function showAccountName(user) {
  const sameUser = accountUser?.id === user.id;
  const unsaved = sameUser && typedName() !== accountName(accountUser);
  accountUser = user;
  accountDisplayName.textContent = accountName(user);
  accountInitial.textContent = accountInitials(user);
  // A session refresh must not replace a name that is being typed.
  if (unsaved || (sameUser && document.activeElement === nameInput)) return;
  nameInput.value = accountName(user);
  nameInitial.textContent = accountInitials(user);
  if (!sameUser) showNameStatus();
}

async function saveName() {
  if (savingName || !supabase || !accountUser) return;
  const owner = accountUser.id, name = typedName();
  if (name === accountName(accountUser)) {
    nameInput.value = name;
    if (nameStatus.classList.contains('is-error')) showNameStatus();
    return;
  }
  savingName = true;
  showNameStatus('Wird gespeichert …');
  let user = null;
  try {
    const { data, error } = await supabase.auth.updateUser({ data: { display_name: name } });
    if (!error) user = data.user;
  } catch { /* The message below covers every failed attempt. */ }
  savingName = false;
  if (accountUserId !== owner) return;
  if (!user) {
    const message = 'Der Name konnte nicht gespeichert werden. Prüfe deine Internetverbindung und versuche es erneut.';
    showNameStatus(message, true);
    if (!settingsDialog.open) setAccountError(message);
    return;
  }
  const changedMeanwhile = typedName() !== name;
  if (!changedMeanwhile) nameInput.value = accountName(user);
  showAccountName(user);
  if (!changedMeanwhile) nameInitial.textContent = accountInitials(user);
  showNameStatus('Name gespeichert');
  if (changedMeanwhile && document.activeElement !== nameInput) void saveName();
}

nameInput.addEventListener('input', () => {
  showNameStatus();
  const metadata = { ...accountUser?.user_metadata, display_name: typedName() };
  nameInitial.textContent = accountInitials({ ...accountUser, user_metadata: metadata });
});
nameInput.addEventListener('blur', saveName);
// Closing with Escape or «Fertig» keeps the name as well.
settingsDialog.addEventListener('close', saveName);
document.querySelector('#account-name-form').addEventListener('submit', event => {
  event.preventDefault();
  void saveName();
});

window.addEventListener('online', () => {
  if (authError.textContent === offlineSignIn) setError('');
  if (accountError.textContent === offlineSwitch) setAccountError('');
});

accountMenu.addEventListener('focusout', event => {
  // Safari may leave focus on the body when a menu button is clicked. Closing
  // on that null focus target would hide the action before its click fires.
  if (event.relatedTarget && !switchingAccount && !accountMenu.contains(event.relatedTarget)) accountMenu.open = false;
});

function readOAuthError() {
  const query = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const error = query.get('error_description') || query.get('error') || hash.get('error_description') || hash.get('error') || query.get('error_code') || hash.get('error_code');
  // After Supabase finishes a successful PKCE exchange it removes the single-use code.
  if (!error && !(googleCallback && query.has('code'))) return '';

  const denied = [query.get('error'), hash.get('error'), query.get('error_code'), hash.get('error_code')].includes('access_denied');
  const description = query.get('error_description') || hash.get('error_description') || error;
  const codeExchangeFailed = /unable to exchange external code:/i.test(description);
  const message = denied || /access_denied|cancel/i.test(description)
    ? 'Anmeldung abgebrochen. Du kannst es erneut versuchen.'
    : codeExchangeFailed
      ? 'Die App konnte die Anmeldung bei Google nicht bestätigen. Versuche es erneut oder wende dich über «Kontakt» an den Support.'
      : 'Die Anmeldung mit Google ist fehlgeschlagen. Versuche es erneut.';
  const callbackKeys = ['code', 'error', 'error_description', 'error_code', 'state', 'sb_flow_id', 'access_token', 'refresh_token', 'token_type', 'expires_in', 'expires_at'];
  const url = new URL(window.location.href);
  callbackKeys.forEach(key => url.searchParams.delete(key));
  const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
  callbackKeys.forEach(key => hashParams.delete(key));
  url.hash = hashParams.toString() ? `#${hashParams}` : '';
  window.history.replaceState(window.history.state, document.title, `${url.pathname}${url.search}${url.hash}`);
  return message;
}

async function applyRestoredSession(session) {
  const callbackMessage = readOAuthError();
  await applySession(session, callbackMessage);
  if (callbackMessage && session && accountUserId === session.user.id && !appShell.hidden) setAccountError(callbackMessage);
}

function showSignedOut(message = '') {
  sharedLibrary.setUser(null);
  if (accountUserId) privacyActions?.accountChanged();
  accountUserId = null;
  welcomeUserId = null;
  appShell.classList.remove('auth-arrival');
  accountEmail.textContent = '';
  accountInitial.textContent = '';
  accountUser = null;
  accountDisplayName.textContent = nameInput.value = nameInitial.textContent = '';
  showNameStatus();
  void analytics.updateAudience(null);
  analytics.suspend();
  accountMenu.open = false;
  setAccountError('');
  appShell.hidden = true;
  finishBoot(bootScreen, authScreen);
  updateGoogleButton();
  const notice = message || (!isSupabaseConfigured
    ? 'Die Anmeldung ist noch nicht eingerichtet. Bei Fragen erreichst du uns über «Kontakt».'
    : '');
  setError(notice);
}

// Import the workspace once. Starting an account-specific library load is
// deliberately separate so a sign-out during the import cannot start a read.
const lifecycle = createAuthLifecycle({
  loadApp: () => import('./app.js'),
  loadLibrary: expectedUserId => window.WortwerkReloadLibrary({ expectedUserId }),
  updateAccount(user) {
    setError('');
    if (accountUserId !== user.id) {
      setAccountError('');
      privacyActions?.accountChanged();
    }
    void analytics.updateAudience(user, async () => (await supabase.auth.getUser()).data.user);
    accountUserId = user.id;
    accountEmail.textContent = user.email || 'Angemeldet';
    showAccountName(user);
    updateAccountActions();
  },
  showLoading() {
    sharedLibrary.setUser(null);
    const welcome = Boolean(welcomeUserId) && welcomeUserId === accountUserId;
    bootScreen.classList.toggle('auth-confirmed', welcome);
    bootScreen.querySelector('.auth-loading .sr-only').textContent = welcome ? 'Angemeldet. ' : '';
    bootScreen.querySelector('.auth-loading > span:last-child').textContent = 'Bibliothek wird geladen';
    authScreen.hidden = true;
    resetBoot(bootScreen);
    appShell.hidden = true;
  },
  showSignedIn() {
    const arriving = Boolean(welcomeUserId) && welcomeUserId === accountUserId;
    appShell.classList.toggle('auth-arrival', arriving);
    welcomeUserId = null;
    authScreen.hidden = true;
    finishBoot(bootScreen, appShell);
    revealPage(appShell.querySelector('#content'));
    sharedLibrary.setUser(accountUserId);
    if (showAccountDeletion) resumePrivacyAction();
    if (arriving && document.activeElement === document.body && !document.querySelector('dialog[open]')) {
      const heading = appShell.querySelector('#content h1, #content .empty-state h2');
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
    }
  },
  showSignedOut,
  resetWorkspace: () => window.WortwerkResetWorkspace?.(),
  onError() {
    console.error('Lernkarten-App konnte nicht geladen werden.');
    if (reloadingApp) return;
    const message = 'Die App konnte nicht geladen werden. Lade die Seite neu.';
    showSignedOut(message);
    authRetry.hidden = false;
  }
});

function applySession(session, message = '') {
  if (session?.user && !message && (signingIn || googleCallback)) welcomeUserId = session.user.id;
  googleCallback = false;
  signingIn = null;
  return lifecycle.apply(session, message);
}

googleButton.addEventListener('click', startGoogleSignIn);
async function startGoogleSignIn() {
  if (!supabase || signingIn) return;
  if (!navigator.onLine) {
    setError(offlineSignIn);
    return;
  }
  if (!rememberShareForSignIn()) {
    setError(shareStorageError);
    return;
  }
  const attempt = {};
  signingIn = attempt;
  setError('');
  updateGoogleButton();

  try {
    const redirectTo = new URL(window.location.pathname, window.location.origin).toString();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, skipBrowserRedirect: true }
    });
    if (signingIn !== attempt) return;
    if (error || !data?.url || !navigator.onLine) throw error || new Error('OAuth unavailable');
    window.location.assign(data.url);
  } catch {
    if (signingIn !== attempt) return;
    forgetShareForSignIn();
    signingIn = null;
    showSignedOut(navigator.onLine ? 'Anmeldung fehlgeschlagen. Prüfe deine Verbindung und versuche es erneut.' : offlineSignIn);
    if (!document.querySelector('dialog[open]')) googleButton.focus({ preventScroll: true });
    console.error('Google OAuth konnte nicht gestartet werden.');
  }
}

// Back navigation can restore the exact page that left for Google, busy button included.
window.addEventListener('pageshow', async event => {
  if (!event.persisted || !signingIn) return;
  const attempt = signingIn;
  try {
    const session = await currentPrivacySession();
    if (signingIn !== attempt) return;
    if (session) { void applySession(session); return; }
    forgetShareForSignIn();
    void applySession(null, 'Anmeldung abgebrochen. Du kannst es erneut versuchen.');
  } catch {
    if (signingIn !== attempt) return;
    void applySession(null, 'Anmeldung konnte nicht geprüft werden. Versuche es erneut.');
  }
});

switchAccountButton.addEventListener('click', async () => {
  if (!supabase || switchingAccount || signingOut || signingIn || !accountUserId || appShell.hidden) return;
  if (!navigator.onLine) { setAccountError(offlineSwitch); return; }
  const ownerId = accountUserId;
  const wasInert = appShell.inert;
  let prepared = false;
  let failed = false;
  switchingAccount = true;
  setAccountError('');
  updateAccountActions();
  // Freeze edits before flushing the queue. No later click can enqueue a save
  // between the last write and the OAuth redirect.
  appShell.inert = true;
  try {
    const savedOwner = await window.WortwerkRepository.flushLibraryWrites();
    if (savedOwner !== ownerId || accountUserId !== ownerId) throw new Error('Account changed');
    prepared = true;
    if (!rememberShareForSignIn()) throw new Error('Return link unavailable');
    const redirectTo = new URL(window.location.pathname, window.location.origin).toString();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, queryParams: { prompt: 'select_account' }, skipBrowserRedirect: true }
    });
    if (error || !data?.url || accountUserId !== ownerId || !navigator.onLine) throw error || new Error('Account switch unavailable');
    const destination = new URL(data.url);
    if (!['http:', 'https:'].includes(destination.protocol)) throw new Error('Invalid login URL');
    // Stop measurement in the old account before sending the browser to OAuth.
    analytics.suspend({ reloadPage: false });
    window.location.assign(destination.toString());
  } catch {
    failed = true;
    forgetShareForSignIn();
    setAccountError(prepared && !navigator.onLine ? offlineSwitch : prepared
      ? 'Kontowechsel fehlgeschlagen. Du bist weiterhin mit deinem bisherigen Konto angemeldet.'
      : 'Deine Änderungen sind noch nicht vollständig gespeichert. Prüfe die Verbindung und speichere vor dem Kontowechsel erneut.');
  } finally {
    switchingAccount = false;
    appShell.inert = wasInert;
    updateAccountActions();
    if (failed && !appShell.hidden) switchAccountButton.focus({ preventScroll: true });
  }
});

signOutButton.addEventListener('click', async () => {
  if (!supabase || !accountUserId || signingOut || switchingAccount) return;
  const owner = accountUserId;
  const wasInert = appShell.inert;
  signingOut = true;
  setAccountError('');
  updateAccountActions();
  appShell.inert = true;
  try {
    try {
      if (await window.WortwerkRepository.flushLibraryWrites() !== owner) return;
    } catch {
      if (accountUserId !== owner || !window.confirm('Die Speicherung deiner Änderungen konnte nicht bestätigt werden. Trotzdem abmelden?')) return;
    }
    // A different tab can switch accounts while the last save is in flight.
    if (accountUserId !== owner || (await currentPrivacySession())?.user.id !== owner) return;
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  } catch {
    console.error('Abmeldung fehlgeschlagen.');
    if (accountUserId === owner) setAccountError('Abmeldung fehlgeschlagen. Prüfe die Verbindung und versuche es erneut.');
  } finally {
    signingOut = false;
    appShell.inert = wasInert;
    updateAccountActions();
    if (!accountError.hidden && !appShell.hidden) signOutButton.focus({ preventScroll: true });
  }
});

if (!isSupabaseConfigured) {
  showSignedOut();
} else {
  supabase.auth.onAuthStateChange((event, session) => {
    // INITIAL_SESSION is deliberately handled by getSession below. OAuth PKCE
    // URL processing is part of client initialization, so this avoids racing
    // the startup check against Supabase's initial event.
    if (event === 'INITIAL_SESSION') return;
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
      authEventObserved = true;
      // Supabase emits under its auth lock. Queue workspace loads separately:
      // repository requests may themselves ask Supabase for the current user.
      setTimeout(() => { void applyRestoredSession(session); }, 0);
    }
  });

  supabase.auth.getSession().then(async ({ data, error }) => {
    // A real auth event received while restoration was pending is newer than
    // this bootstrap result and must not be overwritten by a stale null/error.
    if (authEventObserved) return;
    if (error) {
      console.error('Supabase-Session konnte nicht wiederhergestellt werden.');
      applySession(null, readOAuthError() || 'Die gespeicherte Sitzung konnte nicht geprüft werden. Bitte melde dich erneut an.');
      authRetry.hidden = false;
      return;
    }
    await applyRestoredSession(data.session);
  }).catch(() => {
    if (authEventObserved) return;
    console.error('Supabase-Session konnte nicht geprüft werden.');
    applySession(null, readOAuthError() || 'Die Anmeldung ist gerade nicht erreichbar. Bitte versuche es erneut.');
    authRetry.hidden = false;
  });
}
