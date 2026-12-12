import { plainRecord, validStoredChange } from './recovery-versions.mjs';

export const LIBRARY_STORAGE_KEY = 'wortwerk-library-v1';
export const LEGACY_MIGRATION_KEY = `${LIBRARY_STORAGE_KEY}:migrated`;
export const userLibraryCacheKey = userId => `${LIBRARY_STORAGE_KEY}:${userId}`;
export const userLibraryPendingKey = userId => `${userLibraryCacheKey(userId)}:pending`;

// One slot per open document. The unsuffixed slot belongs to older app versions.
// Only enumerate an account's other drafts during recovery and account cleanup.
export function pendingKeys(storage, userId) {
  const legacy = userLibraryPendingKey(userId);
  const keys = [legacy];
  try {
    for (let i = 0; i < storage?.length; i++) {
      const key = storage.key(i);
      if (key?.startsWith(legacy + ':')) keys.push(key);
    }
  } catch { /* Some browsers restrict access to local storage. */ }
  return keys;
}

const tables = new Set(['subjects', 'folders', 'sets', 'cards', 'studySessions', 'studyHistory']);
function decode(pending) {
  if (!pending || typeof pending.token !== 'string' || !pending.token) return null;
  const validChanges = pending.version === 2 && plainRecord(pending.changes) &&
    Object.entries(pending.changes).every(([key, entries]) => tables.has(key) && Array.isArray(entries) &&
      entries.every(entry => validStoredChange(key, entry)));
  const content = validChanges ? { changes: pending.changes }
    : pending.version === 1 && plainRecord(pending.library) ? { library: pending.library } : null;
  return content && { ...content, savedAt: pending.savedAt, token: pending.token,
    ...(pending.preserveOrganisation === true && { preserveOrganisation: true }) };
}

export function createPendingRecovery({ storage, now = () => new Date().toISOString() }) {
  const instance = globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2);
  const ownKey = userId => userLibraryPendingKey(userId) + ':' + instance;
  const memory = new Map();
  let sequence = 0;

  function read(key) {
    try { return JSON.parse(storage?.getItem(key) || 'null'); }
    catch { return null; }
  }

  function write(userId, value) {
    const encoded = JSON.stringify(value);
    if (storage) {
      try {
        storage.setItem(ownKey(userId), encoded);
        memory.delete(userId);
        return;
      } catch {
        console.warn('Ungespeicherter Lernstand ist nur in diesem geöffneten Tab gesichert.');
      }
    }
    // Quota errors must leave the last durable version untouched until success.
    memory.set(userId, { pending: JSON.parse(encoded),
      replacedToken: memory.get(userId)?.replacedToken ?? read(ownKey(userId))?.token });
  }

  function get(userId, ownOnly = false) {
    if (!userId) return null;
    const volatile = decode(memory.get(userId)?.pending);
    if (volatile) return { ...volatile, inMemoryOnly: true };
    const own = decode(read(ownKey(userId)));
    if (own || ownOnly) return own;
    let latest = null;
    for (const key of pendingKeys(storage, userId)) {
      if (key === ownKey(userId)) continue;
      const draft = decode(read(key));
      if (draft && (!latest || (draft.savedAt || "") > (latest.savedAt || ""))) latest = draft;
    }
    return latest;
  }

  function acknowledge(userId, token) {
    if (!userId || !token) return false;
    const volatile = memory.get(userId);
    const matching = volatile?.pending.token === token;
    if (matching) memory.delete(userId);
    const own = token.startsWith(instance + ':');
    const keys = own ? [ownKey(userId)] : pendingKeys(storage, userId);
    for (const key of keys) {
      const storedToken = read(key)?.token;
      if (storedToken !== token && !(matching && storedToken && storedToken === volatile.replacedToken)) continue;
      try { storage.removeItem(key); return true; }
      catch { return false; }
    }
    return matching;
  }

  return {
    stage(userId, library, { preserveOrganisation = false, changes } = {}) {
      if (!userId) return null;
      const token = instance + ':' + ++sequence;
      try {
        const content = changes ? { version: 2, changes } : { version: 1, library };
        write(userId, { ...content, token, savedAt: now(), ...(preserveOrganisation && { preserveOrganisation }) });
        return token;
      } catch {
        console.warn('Ungespeicherter Lernstand konnte nicht zusätzlich im Browser gesichert werden.');
        return null;
      }
    },
    get, acknowledge,
    preserveOrganisation(userId) {
      const pending = get(userId, true);
      if (!pending || pending.preserveOrganisation) return;
      const { inMemoryOnly, ...value } = pending;
      write(userId, { version: value.changes ? 2 : 1, ...value, preserveOrganisation: true });
    },
    discard(userId, expectedToken) {
      const token = get(userId)?.token;
      if (!token || (expectedToken && token !== expectedToken)) return false;
      return acknowledge(userId, token);
    }
  };
}
