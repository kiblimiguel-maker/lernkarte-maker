import assert from 'node:assert/strict';
import { accountInitials, accountName, createAuthLifecycle } from './auth-lifecycle.mjs';

const session = (id, email = `${id}@example.test`) => ({ user: { id, email } });
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
function harness(overrides = {}) {
  const events = [], calls = { load: 0, reload: 0, reset: 0 };
  const lifecycle = createAuthLifecycle({
    loadApp: async () => { calls.load++; await overrides.load?.(); },
    loadLibrary: async id => { calls.reload++; events.push('library:' + id); await overrides.reload?.(id); },
    updateAccount: user => events.push(`account:${user.email}`),
    showLoading: () => events.push('loading'),
    showSignedIn: () => events.push('signed-in'),
    showSignedOut: message => events.push(`signed-out:${message}`),
    resetWorkspace: () => { calls.reset++; },
    onError: error => events.push(`error:${error.message}`)
  });
  return { ...lifecycle, events, calls };
}

// Token refresh, tab refocus SIGNED_IN and profile updates preserve the workspace
// and drafts while still refreshing the displayed account information.
const stable = harness();
await stable.apply(session('a'));
await stable.apply(session('a'));
await stable.apply(session('a', 'updated@example.test'));
assert.deepEqual(stable.calls, { load: 1, reload: 1, reset: 0 });
assert.equal(stable.events.filter(event => event === 'signed-in').length, 1);
assert.equal(stable.events.at(-1), 'account:updated@example.test');
await stable.apply(null);
await stable.apply(session('a'));
assert.deepEqual(stable.calls, { load: 1, reload: 2, reset: 1 });
await stable.apply(session('b'));
assert.deepEqual(stable.calls, { load: 1, reload: 3, reset: 2 });

// An initial load completing after logout must never expose the old workspace.
const firstLoad = deferred(), signedOut = harness({ load: () => firstLoad.promise });
const pending = signedOut.apply(session('a'));
await Promise.resolve();
await signedOut.apply(null, 'Abgemeldet');
firstLoad.resolve();
await pending;
assert.equal(signedOut.events.includes('signed-in'), false);
assert.equal(signedOut.events.at(-1), 'signed-out:Abgemeldet');

assert.equal(signedOut.calls.reload, 0, 'a cancelled import must not load private data');
const inFlight = deferred(), replaced = harness({ load: () => inFlight.promise });
const loadingA = replaced.apply(session('a'));
await Promise.resolve();
const loadingB = replaced.apply(session('b'));
inFlight.resolve();
await Promise.all([loadingA, loadingB]);
assert.deepEqual(replaced.events.filter(e => e.startsWith('library:')), ['library:b']);
assert.equal(replaced.calls.load, 1);

// Overlapping same-user notifications share one initial import.
const sharedLoad = deferred(), sameUser = harness({ load: () => sharedLoad.promise });
const first = sameUser.apply(session('a'));
const second = sameUser.apply(session('a'));
sharedLoad.resolve();
await Promise.all([first, second]);
assert.deepEqual(sameUser.calls, { load: 1, reload: 1, reset: 0 });
assert.equal(sameUser.events.filter(event => event === 'signed-in').length, 1);

// Only the most recent identity may finish a reload or surface a load error.
const reloads = [];
let initial = true;
const switching = harness({ reload: () => {
  if (initial) return;
  const next = deferred();
  reloads.push(next);
  return next.promise;
} });
await switching.apply(session('a'));
initial = false;
await switching.apply(null);
const oldReload = switching.apply(session('a'));
await Promise.resolve();
const newReload = switching.apply(session('b'));
await Promise.resolve();
reloads[1].resolve();
await newReload;
const shownCount = switching.events.filter(event => event === 'signed-in').length;
reloads[0].reject(new Error('old user network failure'));
await oldReload;
assert.equal(switching.events.filter(event => event === 'signed-in').length, shownCount);
assert.equal(switching.events.some(event => event.startsWith('error:')), false);

let fail = true;
const retry = harness({ load: () => { if (fail) throw new Error('offline'); } });
await retry.apply(session('a'));
assert.equal(retry.events.at(-1), 'error:offline');
fail = false;
await retry.apply(session('a'));
assert.equal(retry.events.at(-1), 'signed-in');
assert.equal(retry.calls.load, 2);
for (const [full_name, email, expected] of [
  ['Anna Beispiel', 'x@example.test', 'AB'],
  ['  Anna Maria von Beispiel ', 'x@example.test', 'AB'],
  ['Élodie Ünal', undefined, 'ÉÜ'],
  ['annabeispiel', 'anna.beispiel7@example.test', 'AB'],
  ['Anna', 'anna77@example.test', 'AN'],
  [undefined, 'anna_beispiel@example.test', 'AB'],
  ['   ', '123@example.test', 'KO'],
  [undefined, undefined, 'KO']
]) assert.equal(accountInitials({ email, user_metadata: { full_name } }), expected);
assert.equal(accountInitials({ email: 'x@example.test', user_metadata: { name: 'Anna Beispiel' } }), 'AB');
assert.equal(accountInitials({ email: 'anna@example.test' }), 'AN');
const chosen = display_name => ({ email: 'anna.beispiel@example.test', user_metadata: { display_name, full_name: 'Anna Beispiel' } });
assert.deepEqual([accountName(chosen('Mia Muster')), accountInitials(chosen('Mia Muster'))], ['Mia Muster', 'MM']);
assert.equal(accountInitials(chosen('Mia')), 'M', 'a chosen single name does not fall back to the email address');
assert.deepEqual([accountName(chosen('')), accountInitials(chosen(''))], ['Anna Beispiel', 'AB'], 'clearing the name returns to the Google name');
assert.equal(accountName({}), '');
console.log('Auth lifecycle checks passed: account initials, session refresh, duplicate events, logout, account switches, stale loads and recovery.');
