import { supabase } from './supabaseClient.js';
import { libraryFromRows, LIBRARY_TABLES, createLibraryLoadGuard, createLibraryWriter, createPendingRecovery, deriveRecentStudySets, claimLegacyCache, LIBRARY_STORAGE_KEY, LEGACY_MIGRATION_KEY, readLibraryRows } from './repository-core.mjs';

const tables = LIBRARY_TABLES;
export { readAllRows, userLibraryCacheKey, mergePendingLibrary } from './repository-core.mjs';
let browserStorage;
try { browserStorage = globalThis.localStorage; } catch { /* Browser storage can be disabled independently of network saves. */ }
const recovery = createPendingRecovery({ storage: browserStorage });
const loadGuard = createLibraryLoadGuard();
const failedWrites = new Set();
export function resetLibraryOwner() {
  loadGuard.reset();
  writer.releaseOwners();
  failedWrites.clear();
}
export function getPendingRecovery() { return recovery.get(loadGuard.activeUserId); }
export function discardPendingRecovery(token) { return recovery.discard(loadGuard.activeUserId ?? loadGuard.recoveryUserId, token); }
function stageRecovery(userId, library, changes) {
  return recovery.stage(userId, library, {
    changes,
    preserveOrganisation: recovery.get(userId, true)?.preserveOrganisation
  });
}
export function stagePendingRecovery(library) {
  const userId = loadGuard.recoveryUserId;
  return userId ? stageRecovery(userId, library, writer.recoveryChanges(library, userId)) : null;
}
function emitSaveState(name, detail) {
  if (loadGuard.activeUserId && detail.userId === loadGuard.activeUserId) window.dispatchEvent(new CustomEvent(name, { detail }));
}
const writer = createLibraryWriter({
  client: supabase,
  onStart(detail) { emitSaveState('library-save-start', detail); },
  onSuccess(detail) {
    failedWrites.delete(detail.userId);
    emitSaveState('library-save-success', detail);
  },
  onError(error, state) {
    if (state.userId) failedWrites.add(state.userId);
    console.error('Supabase-Speichern fehlgeschlagen.');
    emitSaveState('library-save-error', { ...state, error });
  }
});

export async function loadLibrary(normalize, { client = supabase, storage = browserStorage, persist = saveLibrary, expectedUserId = loadGuard.recoveryUserId } = {}) {
  const ticket = loadGuard.begin();
  await writer.flush();
  const user = await loadGuard.verifyOwner(ticket, client, expectedUserId);
  const assertCurrent = () => loadGuard.assertCurrent(ticket);
  const tableResults = await Promise.all(tables.map(async table => {
    const rows = await readLibraryRows(client, table, user.id, undefined, assertCurrent);
    return [table, rows];
  }));
  assertCurrent();
  const rawRows = Object.fromEntries(tableResults);
  const result = libraryFromRows(rawRows);
  const hasRemote = tableResults.some(([, rows]) => rows.length > 0);
  const remote = normalize(result);
  remote.recent = deriveRecentStudySets(remote);
  await loadGuard.verifyOwner(ticket, client, user.id);
  writer.prime(user.id, remote, rawRows);
  let localRaw = null;
  let migrationOwner = null;
  try {
    localRaw = storage?.getItem(LIBRARY_STORAGE_KEY) ?? null;
    migrationOwner = storage?.getItem(LEGACY_MIGRATION_KEY) ?? null;
  } catch (error) {
    migrationOwner = 'unavailable';
    console.warn('Lokaler Lernkarten-Cache konnte nicht geprüft werden.', error);
  }
  const legacy = await claimLegacyCache({ legacyRaw: localRaw, migrationOwner, hasRemote, remote, normalize, persist, userId: user.id, storage, assertCurrent });
  if (legacy.imported) await loadGuard.verifyOwner(ticket, client, user.id);
  loadGuard.commit(ticket, user.id);
  failedWrites.delete(user.id);
  if (legacy.imported || (localRaw && !migrationOwner)) return legacy.library;
  return remote;
}

export function saveLibrary(library, suppliedUserId, { recoveredToken, studyChange } = {}) {
  const userId = suppliedUserId || loadGuard.activeUserId;
  if (!userId) {
    stagePendingRecovery(library);
    return Promise.reject(new Error('Die Bibliothek wird neu geladen. Ungespeicherte Änderungen können anschliessend wiederhergestellt werden.'));
  }
  let token;
  const ownerVersion = loadGuard.ownerVersion;
  return writer.save(library, userId, {
    studyChange,
    onRecoveryChanges: changes => { token = stageRecovery(userId, library, changes); },
    isCurrentOwner: () => loadGuard.ownerVersion === ownerVersion && (Boolean(suppliedUserId) || loadGuard.recoveryUserId === userId)
  }).then(() => {
    recovery.acknowledge(userId, token);
    // A restored draft can belong to a different tab or an older app version.
    if (recoveredToken) recovery.acknowledge(userId, recoveredToken);
  }, error => {
    if (error?.code === '40001') recovery.preserveOrganisation(userId);
    throw error;
  });
}

export async function saveLibraryOrganisation(before, after) {
  const ownerVersion = loadGuard.ownerVersion;
  const userId = await flushLibraryWrites();
  return writer.organise(before, after, userId, () => loadGuard.ownerVersion === ownerVersion && loadGuard.recoveryUserId === userId);
}

export async function flushLibraryWrites() {
  const userId = loadGuard.activeUserId;
  const ownerVersion = loadGuard.ownerVersion;
  await writer.flush();
  if (!userId || loadGuard.activeUserId !== userId || loadGuard.ownerVersion !== ownerVersion) {
    throw new Error('Die aktive Sitzung hat sich geändert. Bitte versuche es erneut.');
  }
  if (failedWrites.has(userId) || recovery.get(userId)) {
    throw new Error('In deiner Bibliothek sind Änderungen offen. Speichere sie zuerst oder kläre die Wiederherstellung.');
  }
  return userId;
}
