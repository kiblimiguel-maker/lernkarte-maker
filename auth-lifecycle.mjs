const words = text => String(text ?? '').match(/\p{L}+(?:['’]\p{L}+)*/gu) || [];

// Google sign-in refreshes its own name fields, so the chosen name has its own.
export function accountName(user) {
  const { display_name, full_name, name } = user.user_metadata || {};
  return String(display_name || full_name || name || '').trim().replace(/\s+/gu, ' ');
}

// First and last name give two initials. Without them the email address helps,
// and a single word gives its first two letters. A chosen name always counts.
export function accountInitials(user) {
  const name = words(accountName(user));
  if (user.user_metadata?.display_name && name.length === 1) return Array.from(name[0])[0].toLocaleUpperCase('de-CH');
  const address = words(user.email?.split('@')[0]);
  const source = name.length > 1 || address.length < 2 ? (name.length ? name : address) : address;
  const initials = source.length > 1
    ? Array.from(source[0])[0] + Array.from(source.at(-1))[0]
    : Array.from(source[0] || 'Konto').slice(0, 2).join('');
  return initials.toLocaleUpperCase('de-CH');
}

/** Keep asynchronous workspace loading tied to the current authenticated user. */
export function createAuthLifecycle({ loadApp, loadLibrary, updateAccount, showLoading, showSignedIn, showSignedOut, resetWorkspace, onError }) {
  let userId = null;
  let generation = 0;
  let status = 'idle';
  let appPromise = null;
  let pending = Promise.resolve();

  const ensureApp = () => {
    if (!appPromise) appPromise = Promise.resolve().then(loadApp).catch(error => { appPromise = null; throw error; });
    return appPromise;
  };

  function apply(session, message = '') {
    const nextUserId = session?.user?.id || null;
    if (nextUserId && nextUserId === userId && (status === 'loading' || status === 'ready')) {
      updateAccount(session.user);
      return pending;
    }

    const changedUser = nextUserId !== userId;
    const version = ++generation;
    if (changedUser && userId) resetWorkspace();
    userId = nextUserId;

    if (!userId) {
      status = 'idle';
      showSignedOut(message);
      pending = Promise.resolve();
      return pending;
    }

    status = 'loading';
    updateAccount(session.user);
    showLoading();
    pending = (async () => {
      try {
        await ensureApp();
        if (version !== generation) return;
        await loadLibrary(nextUserId);
        if (version !== generation) return;
        status = 'ready';
        showSignedIn();
      } catch (error) {
        if (version !== generation) return;
        status = 'error';
        onError(error);
      }
    })();
    return pending;
  }

  return { apply };
}
