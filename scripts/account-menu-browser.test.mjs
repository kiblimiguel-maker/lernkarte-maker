/**
 * Optional account menu browser regressions. Runs a local Vite fixture with all
 * external traffic mocked; Google OAuth and production accounts are never used.
 * PLAYWRIGHT_MODULE=/path/to/playwright node scripts/account-menu-browser.test.mjs
 * Optional: PLAYWRIGHT_CHROMIUM_EXECUTABLE, QA_ENGINES=chromium.
 */
import assert from 'node:assert/strict';
import { applyFixtureCardChanges } from './card-write-fixture.mjs';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright'); }
catch { throw new Error('Browserprüfung benötigt ein separat installiertes Playwright. Setze PLAYWRIGHT_MODULE auf dessen Modulpfad.'); }
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const backend = 'https://interaction-fixture.supabase.invalid';
const user = { id: '212c8ce0-d613-4864-a588-98da450ca3e3', email: 'very.long.account.address.for.overflow.check@example.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: { provider: 'google' }, user_metadata: {} };
const expires = Math.floor(Date.now() / 1000) + 3600;
const session = {
  user, access_token: `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ sub: user.id, exp: expires, role: 'authenticated' })).toString('base64url')}.c2ln`,
  refresh_token: 'fixture', expires_in: 3600, expires_at: expires, token_type: 'bearer'
};
const cardCount = 24;
assert.ok(Number.isFinite(cardCount), 'QA_CARD_COUNT muss eine Zahl sein.');
const fixture = {
  subjects: [{ id: 'fr', name: 'Französisch', color: '#7D9DBD', emoji: '🇫🇷', position: 0 }],
  folders: [{ id: 'unit', subjectId: 'fr', name: 'Unterricht', parentId: null, position: 0, color: '#7D9DBD' }],
  sets: [{ id: 'vocab', subjectId: 'fr', folderId: 'unit', name: 'Vokabeln', position: 0 }, { id: 'extra', subjectId: 'fr', folderId: 'unit', name: 'Weitere Karten', position: 1 }],
  cards: Array.from({ length: cardCount }, (_, index) => ({ id: `card-${String(index).padStart(8, '0')}`, setId: index < 20 ? 'vocab' : 'extra', front: `Deutsch ${index}`, back: `Französisch ${index}`, position: index, correctCount: 0, incorrectCount: 0 })),
  study_sessions: [], study_history: []
};
const toRow = data => ({ id: data.id, user_id: user.id, data, ...(data.subjectId && { subject_id: data.subjectId }), ...(data.folderId && { folder_id: data.folderId }), ...(data.setId && { set_id: data.setId }) });
const json = body => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS' }, body: JSON.stringify(body) });

async function startServer() {
  const reservation = createServer();
  reservation.listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [resolve(repo, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: repo, env: { ...process.env, VITE_SUPABASE_URL: backend, VITE_SUPABASE_ANON_KEY: 'isolated-browser-fixture-only', VITE_SUPABASE_PUBLISHABLE_KEY: 'isolated-browser-fixture-only' }, stdio: ['ignore', 'pipe', 'pipe']
  });
  let startup = '';
  child.stdout.on('data', chunk => { startup = (startup + chunk).slice(-2000); });
  child.stderr.on('data', chunk => { startup = (startup + chunk).slice(-2000); });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error(`Lokale Testvorschau konnte nicht starten: ${startup}`);
    try { if ((await fetch(origin)).ok) return { child, origin }; } catch { /* Server is starting. */ }
    await delay(100);
  }
  child.kill();
  throw new Error(`Lokale Testvorschau ist nicht erreichbar: ${startup}`);
}

async function setup(browser, origin, viewport, reduced, colorScheme, sharedDatabase, signedIn = true, initialHash = '') {
  const context = await browser.newContext({
    viewport,
    isMobile: viewport.width < 800 && browser.browserType().name() !== 'firefox',
    hasTouch: viewport.width < 800,
    colorScheme,
    reducedMotion: reduced ? 'reduce' : 'no-preference'
  });
  const db = sharedDatabase ?? Object.fromEntries(Object.entries(fixture).map(([table, records]) => [table, new Map(records.map(data => [data.id, toRow(structuredClone(data))]))]));
  const errors = [], unexpected = [];
  let account = user;
  await context.addInitScript(session => {
    if (session && !sessionStorage.getItem('test-bootstrap-complete')) {
      localStorage.setItem('sb-interaction-fixture-auth-token', JSON.stringify(session));
      sessionStorage.setItem('test-bootstrap-complete', '1');
    }
    localStorage.setItem('wortwerk-donation-reminder-enabled-v1', 'false');
    localStorage.setItem('lernkarten-appearance-v1', 'system');
  }, signedIn ? session : null);
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin === origin) return route.continue();
    if (url.origin !== backend) { unexpected.push(`${url.origin}${url.pathname}`); return route.abort(); }
    if (request.method() === 'OPTIONS') return route.fulfill(json(null));
    if (url.pathname === '/auth/v1/user') {
      if (request.method() === 'PUT') account = { ...account, user_metadata: { ...account.user_metadata, ...request.postDataJSON().data } };
      return route.fulfill(json(account));
    }
    if (url.pathname === '/auth/v1/authorize') return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Isolated account chooser</title><p>OAuth fixture</p>' });
    if (url.pathname === '/rest/v1/rpc/save_card_changes') {
      const error = applyFixtureCardChanges(db.cards, user.id, request.postDataJSON());
      return route.fulfill({ ...json(error), status: error ? 409 : 200 });
    }
    if (url.pathname === '/rest/v1/rpc/save_library_organisation_rows') {
      const { p_table, p_rows } = request.postDataJSON();
      assert.ok(db[p_table], 'Unbekannte Tabelle in der isolierten Speicherung');
      for (const { row } of p_rows) db[p_table].set(row.id, row);
      return route.fulfill(json(null));
    }
    const table = url.pathname.split('/').at(-1);
    if (!db[table]) { unexpected.push(url.pathname); return route.fulfill({ ...json({ message: 'Unknown fixture endpoint' }), status: 404 }); }
    if (request.method() === 'POST') {
      const rows = request.postDataJSON();
      for (const row of Array.isArray(rows) ? rows : [rows]) db[table].set(row.id, row);
      return route.fulfill(json(null));
    }
    if (request.method() === 'DELETE') {
      const ids = (url.searchParams.get('id') || '').replace(/^in\.\(/, '').replace(/\)$/, '').split(',');
      ids.forEach(id => db[table].delete(id));
      return route.fulfill(json(null));
    }
    const cursor = url.searchParams.get('id')?.replace(/^gt\./, ''), offset = Number(url.searchParams.get('offset') || 0), limit = Number(url.searchParams.get('limit') || 500);
    const rows = [...db[table].values()].filter(row => !cursor || row.id > cursor).sort((a, b) => a.id.localeCompare(b.id)).slice(offset, offset + limit);
    return route.fulfill({ ...json(rows), headers: { ...json(rows).headers, 'content-range': rows.length ? `0-${rows.length - 1}/*` : '*/*' } });
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + '/' + initialHash, { waitUntil: 'commit' });
  if (signedIn) await page.getByRole('heading', { name: 'Bibliothek', exact: true }).waitFor();
  else await page.locator('#auth-screen').waitFor();
  return { page, context, errors, unexpected, db };
}

async function verifyShareSignIn(browser, origin, engine, mobile) {
  const token = 'ab12'.repeat(16);
  const hash = '#share=' + token;
  const viewport = mobile ? {width: 375, height: 667} : {width: 1366, height: 768};
  const empty = Object.fromEntries(Object.keys(fixture).map(key => [key, new Map()]));
  const {page, context, errors, unexpected, db} = await setup(browser, origin, viewport, mobile, mobile ? 'light' : 'dark', empty, false, hash);
  const login = page.locator('#google-sign-in');
  const dialog = page.locator('#shared-library-dialog');
  const action = dialog.locator('#shared-library-action');
  const previews = [], imports = [];
  const startLogin = async () => {
    await login.click();
    await page.waitForURL(backend + '/auth/v1/authorize?*');
    assert.ok(!page.url().includes(token), 'Freigabelink bleibt aus der Google-Anmeldung heraus');
    assert.equal(new URL(page.url()).searchParams.get('redirect_to'), origin + '/');
  };
  try {
    await page.route(backend + '/rest/v1/rpc/preview_library_share', route => {
      previews.push(route.request().postDataJSON().p_token);
      return route.fulfill(json({ kind: 'set', title: 'Geteilte Verben', cardCount: 1 }));
    });
    await page.route(backend + '/rest/v1/rpc/import_library_share', route => {
      imports.push(route.request().postDataJSON());
      db.subjects.set('shared', toRow({ id: 'shared', name: 'Geteilt mit dir', position: 0 }));
      db.sets.set('copy', toRow({ id: 'copy', name: 'Geteilte Verben', subjectId: 'shared', position: 0 }));
      db.cards.set('word', toRow({ id: 'word', setId: 'copy', front: 'sprechen', back: 'parler', position: 0 }));
      return route.fulfill(json({ kind: 'set', id: 'copy', status: 'imported' }));
    });
    await page.route(backend + '/auth/v1/token?grant_type=pkce', route => route.fulfill(json(session)));
    await page.getByRole('heading', {name:'Geteilten Inhalt öffnen'}).waitFor();
    assert.equal(await dialog.isVisible(), false);
    const example = page.locator('#auth-preview-toggle');
    if (mobile) await example.tap();
    else await example.press('Space');
    await example.locator('.auth-preview-answer').waitFor();
    assert.match(await page.locator('#auth-preview-status').textContent(), /le souvenir/);
    assert.equal(new URL(page.url()).hash, hash);
    assert.ok(await login.isEnabled());
    await startLogin();
    await page.goto(origin + '/?error=access_denied');
    await page.locator('#auth-error').getByText(/abgebrochen/).waitFor();
    assert.equal(new URL(page.url()).hash, hash);
    assert.deepEqual(previews, [], 'Keine Vorschau vor erfolgreicher Anmeldung');
    await startLogin();
    await page.goto(origin + '/?code=fixture-code');
    await dialog.getByRole('heading', {name:'Geteilte Verben'}).waitFor();
    assert.equal(new URL(page.url()).hash, hash);
    assert.equal(await page.evaluate(() => sessionStorage.getItem('lernkarten-share-oauth-v1')), null);
    assert.deepEqual(previews, [token]);
    assert.deepEqual(imports, [], 'Die Anmeldung allein legt keine Kopie an');
    assert.equal(await dialog.locator('select').inputValue(), '');
    await action.click();
    await dialog.getByRole('button', {name:'Lernstapel öffnen'}).click();
    await dialog.waitFor({state:'hidden'});
    await page.locator('#card-list-results').getByText('parler', {exact:true}).waitFor();
    assert.deepEqual(imports, [{p_token:token, p_subject_id:null, p_expected_user:user.id}]);
    assert.equal(new URL(page.url()).hash, '');
    await page.goto(origin + '/' + hash);
    await dialog.getByRole('heading', {name:'Geteilte Verben'}).waitFor();
    assert.equal(await login.isVisible(), false);
    assert.deepEqual(previews, [token, token]);
    assert.equal(imports.length, 1);
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log('PASS existing share link, first login, cancel, retry, empty library and signed-in return', engine, viewport.width);
  } finally { await context.close(); }
}

async function verifySignIn(browser, origin, engine, mobile) {
  const viewport = mobile ? {width:390,height:740} : {width:1366,height:768};
  const reduced = mobile;
  const {page, context, errors, unexpected} = await setup(browser, origin, viewport, reduced, mobile?'light':'dark', undefined, false);
  const google = page.locator('#google-sign-in'), card = page.locator('#auth-preview-toggle');
  const error = page.locator('#auth-error');
  try {
    const front = card.locator('.auth-preview-face:first-child'), back = card.locator('.auth-preview-answer');
    await front.waitFor();
    const continuousCorners = await page.evaluate(() => {
      const surfaces = document.querySelectorAll('.auth-login, .auth-preview-face, #google-sign-in');
      if (CSS.supports('corner-shape: superellipse(1.65)')) {
        return [...surfaces].every(el => getComputedStyle(el).cornerShape.startsWith('superellipse('));
      }
      if (!CSS.supports('clip-path: shape(from 0 0, hline to 1px, close)') || matchMedia('(forced-colors: active)').matches) return true;
      return [...surfaces].every(el => ['::before', '::after'].every(pseudo => {
        const style = getComputedStyle(el, pseudo);
        return style.clipPath.startsWith('shape(') && style.pointerEvents === 'none';
      }));
    });
    assert.ok(continuousCorners, 'Anmeldung, Karten und Anmeldebutton behalten ihre durchgehenden Kurven.');
    assert.equal(await back.isVisible(), false);
    if (mobile) await card.tap();
    else { await card.focus(); await page.keyboard.press('Space'); }
    assert.ok(await page.getByRole('button', { name: /Französisch\s+le souvenir\s+Frage zeigen/i }).count());
    assert.match(await page.locator('#auth-preview-status').textContent(), /le souvenir/);
    await back.waitFor();
    await front.waitFor({state:'hidden'});
    await context.setOffline(true);
    await google.click();
    assert.equal(new URL(page.url()).origin, origin, 'Anmeldung ohne Verbindung muss auf der Vorschau bleiben.');
    await error.getByText(/Internetverbindung/).waitFor({timeout:2000});
    assert.ok(await page.getByRole('button', { name: /Französisch\s+le souvenir\s+Frage zeigen/i }).count());
    await context.setOffline(false);
    await error.waitFor({state:'hidden', timeout:2000});
    if (mobile) assert.equal(await back.evaluate(el=>getComputedStyle(el).transitionDuration), '0s');
    await card.press('Enter');
    assert.ok(await page.getByRole('button', { name: /Deutsch\s+die Erinnerung\s+Antwort zeigen/i }).count());
    await front.waitFor();

    await page.goto(origin+'/?error=access_denied&error_description=User+denied+access');
    await error.getByText(/Anmeldung abgebrochen/).waitFor();
    assert.equal(new URL(page.url()).search, '');
    await page.evaluate(async () => {
      const {supabase} = await import('/supabaseClient.js');
      const signIn = supabase.auth.signInWithOAuth.bind(supabase.auth);
      window.restoreSignIn = () => {supabase.auth.signInWithOAuth = signIn;};
      supabase.auth.signInWithOAuth = () => new Promise(resolve=>{
        window.failSignIn = () => resolve({data:null,error:new Error('Fixture offline')});
      });
    });
    await google.focus();
    await page.keyboard.press('Enter');
    assert.equal(await google.getAttribute('aria-busy'), 'true');
    assert.equal(await google.isDisabled(), true);
    await page.evaluate(() => window.failSignIn());
    await error.getByText(/Verbindung/).waitFor();
    assert.equal(await google.getAttribute('aria-describedby'), 'auth-error');
    assert.equal(await google.isEnabled(), true);

    await google.click();
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted:true})));
    await error.getByText(/Anmeldung abgebrochen/).waitFor();
    assert.equal(await google.isEnabled(), true);
    await page.evaluate(() => {window.failSignIn();window.restoreSignIn();});
    await google.click();
    await page.waitForURL(backend+'/auth/v1/authorize?*');
    assert.equal(new URL(page.url()).searchParams.get('provider'), 'google');
    await page.route(backend+'/auth/v1/token?grant_type=pkce', route => {
      assert.equal(route.request().postDataJSON().auth_code,'fixture-code');
      assert.ok(route.request().postDataJSON().code_verifier);
      return route.fulfill(json(session));
    });
    let resume;
    const hold = new Promise(resolve=>{resume=resolve;});
    await page.route(backend+'/rest/v1/subjects*', async route => {await hold;await route.fallback();});
    const boot = page.locator('#boot-screen');
    try {
      await page.goto(origin+'/?code=fixture-code', {waitUntil:'domcontentloaded'});
      await page.locator('#boot-screen.auth-confirmed').getByText(/Angemeldet/).waitFor();
      const logo = boot.locator('.boot-logo[aria-hidden="true"]');
      assert.ok(await logo.isVisible());
      const moving = await logo.locator('.boot-card').evaluateAll(cards => cards.map(card =>
        card.getAnimations().some(animation => animation.playState === 'running' &&
          animation.effect.getKeyframes().some(frame => frame.transform))
      ));
      assert.deepEqual(moving, Array(3).fill(!reduced), 'The three logo cards shuffle only when motion is allowed.');
      if (!reduced) {
        const { turns, logoInFront } = await logo.locator('.boot-card').evaluateAll(cards => {
          const animations = cards.map(card => card.getAnimations()[0]);
          const cycle = animations[0].effect.getTiming().duration;
          const samplesPerTurn = 12;
          const turns = [];
          let logoInFront = true;
          for (const animation of animations) animation.pause();
          for (let step = 0; step <= 2 * samplesPerTurn; step++) {
            for (const animation of animations) animation.currentTime = cycle * step / (2 * samplesPerTurn);
            const stack = cards.map(card => ({ card, depth: Number(getComputedStyle(card).zIndex) }))
              .sort((a, b) => a.depth - b.depth);
            logoInFront &&= stack[2].card.classList.contains('boot-ink') && stack[2].depth > stack[1].depth;
            if (step % samplesPerTurn) continue;
            turns.push(stack.map(({ card, depth }) => {
              const { x, width } = card.getBoundingClientRect();
              const name = ['paper', 'blue', 'ink'].find(name => card.classList.contains('boot-' + name));
              return { name, depth, center: x + width / 2 };
            }));
          }
          for (const animation of animations) animation.play();
          return { turns, logoInFront };
        });
        assert.ok(logoInFront, 'The L stays above both moving cards throughout the shuffle.');
        assert.deepEqual(turns.map(stack => stack.map(card => card.name)), [
          ['paper', 'blue', 'ink'],
          ['blue', 'paper', 'ink'],
          ['paper', 'blue', 'ink']
        ], 'Each rear card moves into the middle and the cycle returns to the logo.');
        for (const [back, middle, front] of turns) {
          assert.ok(back.depth < middle.depth && middle.depth < front.depth);
          assert.ok(back.center < middle.center && middle.center < front.center, 'The middle card sits between its neighbours.');
        }
      }
    } finally { resume(); }
    await page.locator('#app-shell.auth-arrival').waitFor();
    await boot.waitFor({state:'hidden'});
    const libraryHeading = page.getByRole('heading', {name:'Bibliothek',exact:true});
    await libraryHeading.waitFor();
    assert.ok(await libraryHeading.evaluate(node => node === document.activeElement), 'After sign-in the library heading receives focus.');
    await page.reload();
    await page.getByRole('heading', {name:'Bibliothek',exact:true}).waitFor();
    assert.equal(await page.locator('.auth-arrival').count(), 0);
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log('PASS sign-in',engine,mobile?'touch/reduced':'desktop/keyboard','Google callback, busy, cancel, retry, confirmation and session restoration');
  } finally {await context.close();}
}

async function verifyAccountMenu(browser, origin, engine, viewport, reduced, colorScheme) {
  const { page, context, errors, unexpected } = await setup(browser, origin, viewport, reduced, colorScheme);
  const menu = page.locator('.account-menu'), trigger = menu.locator('summary'), panel = menu.locator('.account-menu-panel');
  const switchButton = page.locator('[data-qa-account-switch]');
  // macOS WebKit uses Option-Tab to include buttons when full keyboard access
  // is disabled in the browser's native preference.
  const optionTab = engine === 'webkit' && process.platform === 'darwin';
  const forwardTab = optionTab ? 'Alt+Tab' : 'Tab';
  const backwardTab = optionTab ? 'Alt+Shift+Tab' : 'Shift+Tab';
  const geometry = () => page.evaluate(() => Object.fromEntries(['.topbar', '#content', '#home-create-set', '.account-menu > summary'].map(selector => {
    const bounds = document.querySelector(selector).getBoundingClientRect();
    return [selector, { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height }];
  })));
  const isOpen = () => menu.evaluate(element => element.open);
  try {
    await page.locator('#account-switch').waitFor({ state: 'attached' });
    await page.locator('#account-switch').evaluate(button => button.setAttribute('data-qa-account-switch', ''));
    assert.equal(await page.locator('#account-initial').textContent(), 'VC', 'Der Konto-Knopf zeigt die Initialen.');
    const closed = await geometry();
    await trigger.click();
    assert.equal(await isOpen(), true);
    assert.deepEqual(await geometry(), closed, 'Konto-Menü darf Kopfzeile oder Inhalt nicht verschieben.');
    const bounds = await panel.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= viewport.width + 1, 'Menü muss horizontal im Bildschirm bleiben.');
    assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= viewport.height + 1, 'Menü muss vertikal im Bildschirm bleiben.');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'Horizontales Überlaufen');
    await page.locator('#sign-out').scrollIntoViewIfNeeded();
    assert.equal(await page.locator('#sign-out').isVisible(), true);
    await page.mouse.click(2, Math.min(viewport.height - 2, 260));
    assert.equal(await isOpen(), false, 'Klick ausserhalb muss das Menü schliessen.');

    await trigger.focus();
    await page.keyboard.press('Enter');
    assert.equal(await isOpen(), true);
    await page.keyboard.press('End');
    assert.ok(await panel.locator('button:enabled:visible').last().evaluate(node => node === document.activeElement));
    await page.keyboard.press('Home');
    assert.ok(await switchButton.evaluate(node => node === document.activeElement));
    await trigger.focus();
    await page.keyboard.press(forwardTab);
    assert.equal(await switchButton.evaluate(button => button === document.activeElement), true, 'Tab soll die erste Kontoaktion erreichen.');
    await page.keyboard.press('Escape');
    assert.equal(await isOpen(), false);
    assert.equal(await trigger.evaluate(element => element === document.activeElement), true, 'Escape soll den Fokus zur Kontoschaltfläche zurückbringen.');

    await page.keyboard.press('Enter');
    for (let index = 0; index < 10 && await isOpen(); index++) await page.keyboard.press(forwardTab);
    assert.equal(await isOpen(), false, 'Menü soll beim Verlassen per Tab schliessen.');
    await trigger.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press(backwardTab);
    assert.equal(await isOpen(), false, 'Rückwärts-Tab soll das Menü verlassen und schliessen.');

    // Patch only this test page's client. No Google request or sign-out occurs.
    await page.evaluate(async () => {
      const { supabase } = await import('/supabaseClient.js');
      window.__qaAuth = { calls: [], signOutCalls: 0 };
      supabase.auth.signOut = async () => { window.__qaAuth.signOutCalls++; return { error: null }; };
      supabase.auth.signInWithOAuth = options => {
        window.__qaAuth.calls.push(options);
        return new Promise(resolve => { window.__qaAuth.fail = () => resolve({ data: { provider: 'google', url: null }, error: new Error('Isolated OAuth failure') }); });
      };
    });
    await page.evaluate(() => {
      window.__qaOriginalRepository = window.WortwerkRepository;
      window.WortwerkRepository = { ...window.WortwerkRepository, flushLibraryWrites: async () => { throw new Error('Isolated flush failure'); } };
    });
    await trigger.click();
    await context.setOffline(true);
    await switchButton.click();
    await page.locator('#account-error').getByText(/Internetverbindung/).waitFor();
    assert.equal(await page.evaluate(() => window.__qaAuth.calls.length), 0);
    await context.setOffline(false);
    await page.locator('#account-error').waitFor({state:'hidden'});
    await switchButton.click();
    await page.waitForFunction(() => !document.querySelector('[data-qa-account-switch]').disabled);
    assert.equal(await page.locator('#account-error').isVisible(), true);
    assert.match(await page.locator('#account-error').textContent(), /noch nicht vollständig gespeichert/);
    assert.equal(await page.evaluate(() => window.__qaAuth.calls.length), 0, 'Vor erfolgreicher Speicherung darf kein OAuth starten.');
    assert.equal(await page.locator('#app-shell').evaluate(element => element.inert), false);
    assert.equal(await page.locator('[data-open-subject="fr"]').count() > 0, true);
    await page.evaluate(() => { window.WortwerkRepository = window.__qaOriginalRepository; });
    if (!await isOpen()) await trigger.click();
    await switchButton.evaluate(button => { button.click(); button.click(); });
    await page.waitForFunction(() => window.__qaAuth.calls.length > 0);
    const pending = await page.evaluate(() => window.__qaAuth.calls);
    assert.equal(pending.length, 1, 'Doppelklick darf nur eine Kontoauswahl starten.');
    assert.equal(pending[0].provider, 'google');
    assert.equal(pending[0].options.queryParams.prompt, 'select_account');
    assert.equal(pending[0].options.redirectTo, new URL('/', origin).toString());
    assert.equal(pending[0].options.skipBrowserRedirect, true);
    assert.equal(await switchButton.isDisabled(), true);
    assert.equal(await switchButton.getAttribute('aria-busy'), 'true');
    assert.equal(await page.locator('#sign-out').isDisabled(), true);
    assert.equal(await page.locator('#app-shell').evaluate(element => element.inert), true);
    await page.evaluate(() => window.__qaAuth.fail());
    await page.waitForFunction(() => !document.querySelector('[data-qa-account-switch]').disabled && window.__qaAuth.calls.length === 1);
    // The label is restored after a failed attempt, so resolve it afresh.
    await page.getByRole('button', { name: 'Konto wechseln', exact: true }).waitFor({ state: 'visible' });
    assert.equal(await page.getByRole('button', { name: 'Konto wechseln', exact: true }).isEnabled(), true);
    assert.equal(await page.locator('#account-error').isVisible(), true);
    assert.match(await page.locator('#account-error').textContent(), /weiterhin mit deinem bisherigen Konto angemeldet/);
    assert.equal(await page.locator('#app-shell').isVisible(), true);
    assert.equal(await page.locator('[data-open-subject="fr"]').count() > 0, true, 'Bibliothek muss nach fehlgeschlagener Kontoauswahl erhalten bleiben.');
    assert.equal(await page.evaluate(async () => (await (await import('/supabaseClient.js')).supabase.auth.getSession()).data.session.user.id), user.id);
    assert.equal(await page.evaluate(() => window.__qaAuth.signOutCalls), 0);

    // The real session stays in the fixture. Verify ordering and both choices
    // using a deliberately unfinished write and the mocked sign-out method.
    await page.evaluate(() => {
      window.WortwerkRepository = {
        ...window.__qaOriginalRepository,
        flushLibraryWrites: () => new Promise((resolve, reject) => { window.__qaAuth.finishWrite = { resolve, reject }; })
      };
    });
    const logout = page.locator('#sign-out');
    for (const outcome of ['cancel', 'confirm', 'saved']) {
      const before = await page.evaluate(() => window.__qaAuth.signOutCalls);
      if (!await isOpen()) await trigger.click();
      await logout.evaluate(button => { button.click(); button.click(); });
      assert.equal(await logout.getAttribute('aria-busy'), 'true');
      assert.equal(await page.evaluate(() => window.__qaAuth.signOutCalls), before, 'Die Abmeldung wartet auf die laufende Speicherung.');
      assert.equal(await page.locator('#app-shell').evaluate(element => element.inert), true);
      if (outcome === 'saved') {
        await page.evaluate(owner => window.__qaAuth.finishWrite.resolve(owner), user.id);
      } else {
        page.once('dialog', dialog => outcome === 'confirm' ? dialog.accept() : dialog.dismiss());
        await page.evaluate(() => window.__qaAuth.finishWrite.reject(new Error('Offline fixture')));
      }
      await page.waitForFunction(() => !document.querySelector('#sign-out').disabled);
      assert.equal(await page.evaluate(() => window.__qaAuth.signOutCalls), before + (outcome === 'cancel' ? 0 : 1));
      assert.equal(await page.locator('#app-shell').evaluate(element => element.inert), false);
    }
    await page.evaluate(() => { window.WortwerkRepository = window.__qaOriginalRepository; });

    await page.evaluate(async () => {
      const {supabase} = await import('/supabaseClient.js');
      supabase.auth.signOut = async () => ({error:new Error('Fixture logout failed')});
    });
    if (!await isOpen()) await trigger.click();
    await logout.click();
    await page.locator('#account-error').getByText(/Abmeldung fehlgeschlagen/).waitFor();
    assert.equal(await logout.getAttribute('aria-busy'), 'false');
    assert.equal(await logout.evaluate(button => button === document.activeElement), true);

    await page.evaluate(async backend => {
      const { supabase } = await import('/supabaseClient.js');
      supabase.auth.signInWithOAuth = async options => {
        window.__qaAuth.calls.push(options);
        const url = new URL('/auth/v1/authorize', backend);
        url.searchParams.set('provider', options.provider);
        url.searchParams.set('prompt', options.options.queryParams.prompt);
        url.searchParams.set('redirect_to', options.options.redirectTo);
        return { data: { provider: 'google', url: url.toString() }, error: null };
      };
    }, backend);
    if (!await isOpen()) await trigger.click();
    const authorize = page.waitForRequest(request => request.url().startsWith(`${backend}/auth/v1/authorize`));
    await page.getByRole('button', { name: 'Konto wechseln', exact: true }).click();
    const target = new URL((await authorize).url());
    assert.equal(target.searchParams.get('prompt'), 'select_account');
    assert.equal(target.searchParams.get('provider'), 'google');
    assert.equal(target.searchParams.get('redirect_to'), new URL('/', origin).toString());
    await page.waitForURL(`${backend}/auth/v1/authorize?*`);
    await page.goto(`${origin}/?error=access_denied&error_description=User%20cancelled`, { waitUntil: 'commit' });
    await page.getByRole('heading', { name: 'Bibliothek', exact: true }).waitFor();
    assert.equal(await page.locator('#app-shell').isVisible(), true, 'Abgebrochene Auswahl muss das bestehende Konto behalten.');
    await page.locator('#account-error').waitFor({ state: 'visible' });
    assert.match(await page.locator('#account-error').textContent(), /abgebrochen/);
    assert.equal(new URL(page.url()).search, '', 'OAuth-Fehlerparameter müssen bereinigt werden.');
    assert.equal(await page.evaluate(async () => (await (await import('/supabaseClient.js')).supabase.auth.getSession()).data.session.user.id), user.id);
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log(`PASS account-menu ${engine} ${viewport.width}x${viewport.height} ${colorScheme} ${reduced ? 'reduce' : 'normal'}`);
  } finally { await context.close(); }
}


async function verifyAccountName(browser, origin, engine, viewport, colorScheme) {
  const { page, context, errors, unexpected } = await setup(browser, origin, viewport, true, colorScheme);
  const initial = page.locator('#account-initial'), field = page.locator('#account-name');
  const status = page.locator('#account-name-status'), dialog = page.locator('#settings-dialog');
  const open = async () => {
    await page.locator('#home-create-set').waitFor();
    if (viewport.width <= 760) await page.locator('#navigation-toggle').click();
    await page.locator('#card-theme-open').click();
  };
  try {
    await open();
    await field.fill('  Mia   Muster ');
    assert.equal(await page.locator('#account-name-initial').textContent(), 'MM', 'Die Vorschau folgt beim Tippen.');
    assert.equal(await initial.textContent(), 'VC', 'Der Knopf wechselt erst nach dem Speichern.');
    await field.press('Enter');
    await status.getByText('Name gespeichert').waitFor();
    assert.equal(await dialog.evaluate(element => element.open), true, 'Enter speichert, ohne die Einstellungen zu schliessen.');
    assert.equal(await field.inputValue(), 'Mia Muster');
    assert.equal(await initial.textContent(), 'MM');
    assert.ok(await field.evaluate(element => element.getBoundingClientRect().right <= element.closest('.settings-name').getBoundingClientRect().right + 1), 'Das Namensfeld passt in den Dialog.');

    await field.fill('Lena Berg');
    await page.locator('#settings-done').click();
    await page.waitForFunction(() => document.querySelector('#account-initial').textContent === 'LB');
    assert.equal(await page.locator('#account-display-name').textContent(), 'Lena Berg', '«Fertig» speichert den Namen auch.');

    await page.reload();
    await open();
    assert.equal(await field.inputValue(), 'Lena Berg', 'Der Name bleibt nach dem Neuladen.');
    const refuse = route => route.request().method() === 'PUT' ? route.abort() : route.fallback();
    await page.route('**/auth/v1/user', refuse);
    await field.fill('Ohne Netz');
    await field.press('Enter');
    await status.getByText(/konnte nicht gespeichert werden/).waitFor();
    assert.equal(await field.inputValue(), 'Ohne Netz');
    assert.equal(await initial.textContent(), 'LB');
    await page.unroute('**/auth/v1/user', refuse);
    await field.press('Enter');
    await page.waitForFunction(() => document.querySelector('#account-initial').textContent === 'ON');

    await field.fill('');
    await field.press('Enter');
    await page.waitForFunction(() => document.querySelector('#account-initial').textContent === 'VC');
    assert.deepEqual(errors.filter(error => !/ERR_FAILED|Failed to fetch|Load failed|access control|Blocked by/i.test(String(error))), []);
    assert.deepEqual(unexpected, []);
    console.log(`PASS account name ${engine} ${viewport.width} ${colorScheme}`);
  } finally { await context.close(); }
}

async function verifyAccountRights(browser, origin, engine, viewport, colorScheme) {
  const { page, context, errors, unexpected } = await setup(browser, origin, viewport, false, colorScheme);
  page.setDefaultTimeout(10_000);
  const dialog = page.locator('.privacy-account-dialog');
  const submit = dialog.locator('#privacy-account-submit');
  const phrase = dialog.locator('#privacy-delete-text');
  const otherCache = 'wortwerk-library-v1:another-fixture:pending';
  const ownCache = `wortwerk-library-v1:${user.id}`;
  const apiCalls = [];
  let deletionStatus = 'error';
  try {
    await page.route(`${origin}/api/delete-account`, async route => {
      const req = route.request();
      assert.equal(req.headers().authorization, `Bearer ${session.access_token}`);
      if (req.method() === 'GET') return route.fulfill(json({ available: true, recentAuthenticationRequired: true }));
      assert.equal(req.method(), 'POST');
      assert.deepEqual(req.postDataJSON(), { confirmation: 'KONTO LÖSCHEN' });
      apiCalls.push(deletionStatus);
      if (deletionStatus === 'success') return route.fulfill(json({ deleted: true }));
      if (deletionStatus === 'reauth') return route.fulfill({ ...json({ error: 'Bitte erneut anmelden.', code: 'REAUTH_REQUIRED' }), status: 401 });
      return route.fulfill({ ...json({ error: 'Löschung konnte nicht bestätigt werden.', code: 'DELETE_FAILED' }), status: 503 });
    });
    await page.route(`${backend}/auth/v1/logout*`, route => route.fulfill(json(null)));

    if (viewport.width < 800) await page.locator('#navigation-toggle').click();
    await page.locator('#card-theme-open').click();
    await page.locator('#settings-dialog [data-privacy-action="delete"]').click();
    await dialog.getByRole('heading', { name: 'Konto und Daten löschen' }).waitFor();
    assert.deepEqual(apiCalls, [], 'Das Öffnen der Einstellungen oder des Dialogs darf das Konto nicht löschen.');
    await dialog.getByRole('button', { name: 'Abbrechen' }).click();
    if (await page.locator('#settings-dialog').isVisible()) await page.locator('#settings-done').click();

    await page.locator('.account-menu summary').click();
    await page.locator('.account-menu [data-privacy-action="delete"]').click();
    await dialog.getByRole('heading', { name: 'Konto und Daten löschen' }).waitFor();
    assert.equal(await submit.isDisabled(), true);
    await phrase.fill('LÖSCHEN');
    assert.equal(await submit.isDisabled(), true);
    await phrase.fill('KONTO LÖSCHEN');
    await submit.click();
    await dialog.getByRole('alert').waitFor();
    assert.match(await dialog.getByRole('alert').textContent(), /nicht bestätigt/);
    assert.ok(await page.locator('#app-shell').isVisible());
    assert.deepEqual(apiCalls, ['error']);

    deletionStatus = 'reauth';
    await submit.click();
    await dialog.locator('#privacy-reauthenticate').waitFor();
    assert.equal(await submit.isDisabled(), true);
    const authorize = page.waitForRequest(req => req.url().startsWith(`${backend}/auth/v1/authorize`));
    await dialog.locator('#privacy-reauthenticate').click();
    const redirect = new URL((await authorize).url());
    assert.equal(redirect.searchParams.get('prompt'), 'select_account');
    assert.equal(redirect.searchParams.get('max_age'), '0');
    await page.waitForURL(`${backend}/auth/v1/authorize?*`);
    // The fake OAuth provider gives control back to the same fixture account.
    await page.goto(origin, { waitUntil: 'commit' });
    await dialog.getByRole('heading', { name: 'Konto und Daten löschen' }).waitFor();
    assert.equal(await phrase.inputValue(), '');
    assert.equal(await submit.isDisabled(), true);
    assert.deepEqual(apiCalls, ['error', 'reauth'], 'OAuth-Rückkehr darf kein Konto löschen');
    await page.evaluate(([other, own]) => {
      localStorage.setItem(other, 'preserved');
      localStorage.setItem(own, JSON.stringify({ subjects: [] }));
    }, [otherCache, ownCache]);
    deletionStatus = 'success';
    await phrase.fill('KONTO LÖSCHEN');
    await submit.click();
    await dialog.getByRole('heading', { name: 'Konto gelöscht' }).waitFor();
    await dialog.getByRole('button', { name: 'Schliessen', exact: true }).last().click();
    await page.locator('#auth-screen').waitFor();
    assert.equal(await page.locator('#app-shell').isVisible(), false);
    assert.deepEqual(apiCalls, ['error', 'reauth', 'success']);
    assert.deepEqual(await page.evaluate(([other, own]) => [
      localStorage.getItem(other), localStorage.getItem(own), localStorage.getItem('sb-interaction-fixture-auth-token')
    ], [otherCache, ownCache]), ['preserved', null, null]);
    await page.reload();
    await page.locator('#auth-screen').waitFor();
    assert.equal(await page.locator('#app-shell').isVisible(), false);
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log(`PASS privacy account UI ${engine} ${viewport.width}px ${colorScheme}: 503, reauth, confirmation, logout and local cleanup`);
  } finally { await context.close(); }
}

async function verifyConcurrentEditing(browser, origin, engine) {
  const laptop = await setup(browser, origin, { width: 1280, height: 720 }, true, 'light');
  const phone = await setup(browser, origin, { width: 390, height: 740 }, true, 'dark', laptop.db);
  const cardId = 'card-00000000';
  const row = () => laptop.db.cards.get(cardId).data;
  async function openDeck(page) {
    await page.locator('#library-search').fill('Vokabeln');
    await page.locator('.library-search-result[data-open-set="vocab"]').click();
    await page.getByRole('heading', { name: 'Vokabeln', exact: true }).waitFor();
  }
  async function edit(page, value) {
    await page.locator(`[data-edit-card="${cardId}"]`).click();
    await page.locator('#form-fields [name="back"]').fill(value);
    await page.locator('#form-submit').click();
  }
  const saved = page => page.waitForFunction(() => document.querySelector('#save-status').dataset.state === 'saved');
  const panel = laptop.page.locator('#recovery-notice');
  try {
    for (const selected of ['Auf diesem Gerät', 'Online gespeichert']) {
      for (const { page } of [laptop, phone]) {
        await page.reload();
        await openDeck(page);
      }
      // Both devices really loaded the same revision. The phone commits first.
      await edit(phone.page, 'Telefon 1 ' + selected);
      await saved(phone.page);
      const completed = { known: 17, cardCount: 20 };
      laptop.db.sets.get('vocab').data.lastFullRound = completed;
      await edit(laptop.page, 'Laptop ' + selected);
      await laptop.page.getByRole('button', { name: 'Änderungen prüfen' }).click();
      await panel.getByRole('heading', { name: 'Welche Kartenfassung möchtest du behalten?' }).waitFor();
      assert.ok((await panel.textContent()).includes('Telefon 1 ' + selected));
      assert.ok((await panel.textContent()).includes('Laptop ' + selected));
      await panel.locator('label').filter({has:laptop.page.getByText(selected, {exact:true})}).getByRole('radio').check();
      // Another edit after comparison invalidates that choice.
      await edit(phone.page, 'Telefon 2 ' + selected);
      await saved(phone.page);
      Object.assign(row(), { correctCount: 4, attemptCount: 4 });
      await panel.getByRole('button', { name:'Auswahl speichern' }).click();
      await panel.getByText('Telefon 2 ' + selected, {exact:true}).waitFor();
      assert.equal(await panel.getByRole('button', { name:'Auswahl speichern' }).isDisabled(), true);
      await panel.locator('label').filter({has:laptop.page.getByText(selected, {exact:true})}).getByRole('radio').check();
      await panel.getByRole('button', { name:'Auswahl speichern' }).click();
      await saved(laptop.page);
      const expected = (selected === 'Auf diesem Gerät' ? 'Laptop ' : 'Telefon 2 ') + selected;
      assert.equal(row().back, expected);
      assert.equal(row().correctCount, 4);
      assert.deepEqual(laptop.db.sets.get('vocab').data.lastFullRound, completed);
      await laptop.page.reload();
      await openDeck(laptop.page);
      await laptop.page.locator('.flash-row .definition').getByText(expected, {exact:true}).waitFor();
    }
    for (const device of [laptop, phone]) {
      assert.deepEqual(device.errors, []);
      assert.deepEqual(device.unexpected, []);
    }
    console.log(`PASS concurrent card editing ${engine}: two devices, both text choices, stale comparison and reload.`);
  } finally { await Promise.all([phone.context.close(), laptop.context.close()]); }
}

async function verifyTabRecovery(browser, origin, engine) {
  const { page, context, db, errors, unexpected } = await setup(browser, origin, { width: 1100, height: 720 }, true, 'light');
  try {
    const second = await context.newPage();
    await second.goto(origin);
    await second.getByRole('heading', { name: 'Bibliothek', exact: true }).waitFor();
    async function stage(tab, index, text) {
      const before = db.cards.get('card-' + String(index).padStart(8, '0')).data;
      await tab.evaluate(async ({ owner, before, text }) => {
        const { createPendingRecovery } = await import('/pending-recovery.mjs');
        const storage = createPendingRecovery({ storage: localStorage });
        const record = { ...before, attemptCount: 0 };
        storage.stage(owner, null, { changes: { cards: [{ before: record, after: { ...record, back: text } }] } });
      }, { owner: user.id, before, text });
    }
    await stage(page, 0, 'Entwurf A');
    await stage(second, 1, 'Entwurf B');
    await second.close();
    await page.reload();
    const recover = page.locator('#recovery-notice [data-recover]');
    await recover.click();
    await page.waitForFunction(() => document.querySelectorAll('#recovery-notice').length === 1 &&
      Object.keys(localStorage).filter(key => key.includes(':pending:')).length === 1);
    await recover.click();
    await page.waitForFunction(() => document.querySelector('#save-status').dataset.state === 'saved' &&
      !Object.keys(localStorage).some(key => key.includes(':pending:')));
    assert.equal(db.cards.get('card-00000000').data.back, 'Entwurf A');
    assert.equal(db.cards.get('card-00000001').data.back, 'Entwurf B');
    assert.equal(await page.locator('#recovery-notice').count(), 0);
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log('PASS two-tab offline recovery', engine);
  } finally { await context.close(); }
}

let server;
try {
  server = await startServer();
  for (const engine of (process.env.QA_ENGINES || 'chromium,webkit').split(',')) {
    assert.ok(playwright[engine], `Unbekannte Browserengine: ${engine}`);
    const launch = engine === 'chromium' && process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {};
    const browser = await playwright[engine].launch(launch);
    try {
      if (!process.env.QA_ACCOUNT_SCENARIOS || process.env.QA_ACCOUNT_SCENARIOS === 'share') {
        await verifyShareSignIn(browser, server.origin, engine, false);
        await verifyShareSignIn(browser, server.origin, engine, true);
        if (process.env.QA_ACCOUNT_SCENARIOS === 'share') continue;
      }
      if (!process.env.QA_ACCOUNT_SCENARIOS || process.env.QA_ACCOUNT_SCENARIOS === 'signin') {
        await verifySignIn(browser, server.origin, engine, false);
        await verifySignIn(browser, server.origin, engine, true);
        if (process.env.QA_ACCOUNT_SCENARIOS === 'signin') continue;
      }
      if (!process.env.QA_ACCOUNT_SCENARIOS || process.env.QA_ACCOUNT_SCENARIOS === 'name') {
        await verifyAccountName(browser, server.origin, engine, { width: 1366, height: 768 }, 'dark');
        await verifyAccountName(browser, server.origin, engine, { width: 320, height: 568 }, 'light');
        if (process.env.QA_ACCOUNT_SCENARIOS === 'name') continue;
      }
      await verifyTabRecovery(browser, server.origin, engine);
      await verifyConcurrentEditing(browser, server.origin, engine);
      if (process.env.QA_ACCOUNT_SCENARIOS === 'conflicts') continue;
      for (const [width, height, scheme] of [[1366, 768, 'light'], [390, 740, 'dark']]) {
        await verifyAccountRights(browser, server.origin, engine, { width, height }, scheme);
      }
      if (process.env.QA_ACCOUNT_SCENARIOS === 'privacy') continue;
      for (const [viewport, reduced, colorScheme] of [[{ width: 1366, height: 768 }, false, 'light'], [{ width: 834, height: 650 }, false, 'dark'], [{ width: 390, height: 740 }, false, 'dark'], [{ width: 320, height: 480 }, true, 'light'], [{ width: 740, height: 320 }, true, 'dark']]) {
        await verifyAccountMenu(browser, server.origin, engine, viewport, reduced, colorScheme);
      }
    } finally { await browser.close(); }
  }
} finally {
  if (server) { server.child.kill(); await once(server.child, 'exit'); }
}
