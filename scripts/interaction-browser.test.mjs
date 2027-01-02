/**
 * Optional browser regression checks; production services are never contacted.
 * Install Playwright in a separate test environment, then run:
 *   PLAYWRIGHT_MODULE=/path/to/node_modules/playwright node scripts/interaction-browser.test.mjs
 * Optional: PLAYWRIGHT_CHROMIUM_EXECUTABLE, QA_ENGINES=chromium, QA_CARD_COUNT=1813,
 * QA_SCREENS=desktop,phone,compact. Timings are observations, not device FPS guarantees.
 * Browser binaries must already be installed. No dependency is downloaded here.
 */
import assert from 'node:assert/strict';
import { frenchVerbExample, parseFrenchVerbImport } from '../french-verbs.mjs';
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
const user = { id: '212c8ce0-d613-4864-a588-98da450ca3e3', email: 'qa@example.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: { provider: 'google' }, user_metadata: {} };
const expires = Math.floor(Date.now() / 1000) + 3600;
const session = {
  user, access_token: `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ sub: user.id, exp: expires, role: 'authenticated' })).toString('base64url')}.c2ln`,
  refresh_token: 'fixture', expires_in: 3600, expires_at: expires, token_type: 'bearer'
};
const cardCount = Math.max(20, Number.parseInt(process.env.QA_CARD_COUNT || '1813', 10));
assert.ok(Number.isFinite(cardCount), 'QA_CARD_COUNT muss eine Zahl sein.');
const fixture = {
  subjects: [{ id: 'fr', name: 'Französisch', color: '#7D9DBD', emoji: '🇫🇷', position: 0 }],
  folders: [{ id: 'unit', subjectId: 'fr', name: 'Unterricht', parentId: null, position: 0, color: '#7D9DBD' }, { id: 'exam', subjectId: 'fr', parentId: null, name: 'Vokabeltest', kind: 'exam', examDate: '2027-01-15', examSetIds: ['vocab'], position: 1 }],
  sets: [{ id: 'vocab', subjectId: 'fr', folderId: 'unit', name: 'Vokabeln', position: 0 }, { id: 'extra', subjectId: 'fr', folderId: 'unit', name: 'Weitere Karten', position: 1 }],
  cards: Array.from({ length: cardCount }, (_, index) => ({ id: `card-${String(index).padStart(8, '0')}`, setId: index < 20 ? 'vocab' : 'extra', front: `Deutsch ${index}`, back: `Französisch ${index}`, ...(index === cardCount - 1 && {backExampleSentence: 'Un vêtement comme au théâtre.'}), position: index, correctCount: 0, incorrectCount: 0 })),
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

async function setup(browser, origin, viewport, reduced, cards = fixture.cards, library = fixture) {
  const compact = viewport.width < 800;
  const context = await browser.newContext({
    viewport,
    // Firefox supports small touch viewports, but not Playwright's mobile emulation.
    isMobile: compact && browser.browserType().name() !== 'firefox',
    hasTouch: compact,
    colorScheme: compact ? 'dark' : 'light',
    reducedMotion: reduced ? 'reduce' : 'no-preference'
  });
  const db = Object.fromEntries(Object.entries({ ...library, cards }).map(([table, records]) => [table, new Map(records.map(data => [data.id, toRow(structuredClone(data))]))]));
  const errors = [], unexpected = [];
  await context.addInitScript(session => {
    localStorage.setItem('sb-interaction-fixture-auth-token', JSON.stringify(session));
    localStorage.setItem('wortwerk-donation-reminder-enabled-v1', 'false');
    localStorage.setItem('lernkarten-appearance-v1', 'system');
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    window.__qaMotionPreference = { reduce: preference.matches, changes: 0 };
    preference.addEventListener('change', event => {
      window.__qaMotionPreference = { reduce: event.matches, changes: window.__qaMotionPreference.changes + 1 };
    });
    window.__qaLongTasks = [];
    if (globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask')) {
      new PerformanceObserver(list => { window.__qaLongTasks.push(...list.getEntries().map(entry => ({ start: entry.startTime, duration: entry.duration }))); }).observe({ type: 'longtask' });
    }
  }, session);
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin === origin && url.pathname === '/' && request.isNavigationRequest()) {
      const response = await route.fetch();
      // Production CSS minification expresses this custom property in seconds.
      const body = (await response.text()).replace('<head>', '<head><style>:root{--study-flip-duration:.23s!important;--study-step-duration:.16s!important}</style>');
      return route.fulfill({ response, body });
    }
    if (url.origin === origin) return route.continue();
    if (url.hostname === 'va.vercel-scripts.com') return route.fulfill({ status: 200, body: '' });
    if (url.origin !== backend) { unexpected.push(`${url.origin}${url.pathname}`); return route.abort(); }
    if (request.method() === 'OPTIONS') return route.fulfill(json(null));
    if (url.pathname === '/auth/v1/logout' && request.method() === 'POST') return route.fulfill(json({}));
    if (url.pathname === '/auth/v1/user') return route.fulfill(json(user));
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
  await page.goto(origin);
  await page.getByRole('heading', { name: 'Bibliothek', exact: true }).waitFor();
  return { page, context, errors, unexpected, db };
}

function mockStudySpeech(page) {
  return page.addInitScript(() => {
    window.spoken = [];
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { constructor(text) { this.text = text; } } });
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [{ lang:'fr-FR', localService:true }, { lang:'en-GB', localService:true }],
      speak: utterance => window.spoken.push([utterance.lang, utterance.text]),
      cancel: () => {}
    } });
  });
}

async function checkVerbFit(page, verb) {
  const copy = page.locator('.study-card-slot.is-active .study-back .study-copy');
  const overflow = await copy.evaluate(async el => {
    // Give the face's ResizeObserver a layout pass after flipping or rotating.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return {
      x: Math.max(...[el, ...el.querySelectorAll('[role="table"], [role="cell"]')].map(node => node.scrollWidth - node.clientWidth)),
      y: el.scrollHeight - el.clientHeight,
      cue: !document.querySelector('#study-scroll-more').hidden
    };
  });
  assert.ok(overflow.x <= 1 && overflow.y <= 1 && !overflow.cue,
    `${verb} passt bei ${page.viewportSize().width} × ${page.viewportSize().height} ohne Scrollen. Überlauf: ${JSON.stringify(overflow)}`);
}

async function verifyEnglishVerbs(browser, origin, engine, viewport, reduced) {
  const { page, context, errors, unexpected, db } = await setup(browser, origin, viewport, reduced, []);
  const click = selector => page.locator(selector).click();
  const saved = () => page.waitForFunction(() => document.querySelector('#save-status').dataset.state === 'saved');
  try {
    if (viewport.width <= 760) await click('#navigation-toggle');
    await click('[data-view="guide"]');
    await click('#guide-tab-english-verbs');
    const panel = page.locator('#guide-panel-english-verbs');
    assert.match(await panel.locator('.guide-prompt').inputValue(), /drive \| drove \| driven/);
    assert.match(await panel.locator('.guide-prompt').inputValue(), /she studies/);
    await panel.locator('.guide-flip').click();
    assert.match(await panel.locator('.english-verb-card').textContent(), /he has driven/);
    await click('[data-guide-import="english-verbs"]');
    assert.equal(await page.locator('#import-mode input:checked').inputValue(), 'english-verbs');
    await click('#import-mode input[value="auto"] + span');
    await page.selectOption('#import-set', 'vocab');
    await click('#import-submit');
    assert.equal(await page.locator('#import-preview .english-verb-card').count(), 1);
    await click('#import-submit');
    await saved();
    assert.equal(db.cards.size, 1);
    assert.equal([...db.cards.values()][0].data.englishSide, 'back');

    await mockStudySpeech(page);
    await page.reload();
    await click('[data-open-subject="fr"]');
    await click('[data-open-folder="unit"]');
    await click('[data-quick-edit="vocab"]');
    await click('#start-study');
    const active = page.locator('.study-card-slot.is-active');
    await active.locator('.study-card').click();
    const table = active.locator('.study-back .english-verb-card');
    assert.deepEqual(await table.locator('.english-verb-row').evaluateAll(rows => rows.map(row => row.children.length)), [2,3,3]);
    assert.deepEqual(await table.locator('.english-verb-tenses strong').allTextContents(), ['drove','drive','drives','have driven','has driven']);
    await checkVerbFit(page, 'drive');
    await click('#study-speak-term');
    await click('#study-speech-forms-summary');
    await page.getByRole('button', {name:'he has driven',exact:true}).click();
    assert.deepEqual(await page.evaluate(() => window.spoken), [['en-GB', 'drive'], ['en-GB', 'he has driven']]);
    await click('#study-mode-write');
    assert.equal(await page.locator('#study-write-prompt').textContent(), 'fahren');
    const answers = { ing:'driving', infinitive:'drive', past:'drove', participle:'driven', 'third-person':'drives', 'perfect-i':'have driven', 'perfect-he':'has driven' };
    for (const [key, answer] of Object.entries(answers)) await page.fill('#study-write-' + key, answer);
    await click('#study-write-submit');
    assert.match(await page.locator('#study-write-verdict').textContent(), /7 von 7 Formen richtig/);
    await click('#study-close');
    await saved();
    await click('#content .management-menu > .menu-trigger');
    page.once('dialog', dialog => dialog.accept());
    await click('#swap-card-sides');
    await saved();
    await click('[data-edit-card]');
    assert.equal(await page.inputValue('#f-front-past'), 'drove');
    await page.fill('#f-back', 'Auto fahren');
    await click('#form-submit');
    await saved();
    const swapped = [...db.cards.values()][0].data;
    assert.equal(swapped.englishSide, 'front');
    assert.equal(swapped.back, 'Auto fahren');
    assert.match(swapped.front, /^@en-verb:1 drive/);

    await click('#add-card');
    await page.selectOption('#f-card-type', 'english-verbs');
    await page.fill('#f-front', 'sein');
    const forms = { infinitive:'be', past:'was / were', participle:'been', ing:'being', thirdPerson:'is' };
    for (const [key, value] of Object.entries(forms)) await page.fill('#f-back-' + key, value);
    await click('#form-submit');
    await saved();
    assert.equal(db.cards.size, 2);
    const newCard = page.locator('.flash-row .english-verb-card').filter({hasText: 'being'});
    assert.match(await newCard.textContent(), /I was/);
    assert.match(await newCard.textContent(), /I am/);
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log('PASS English verbs, guide, import, reload, speech, writing, swap, edit and creation', engine, viewport.width);
  } finally { await context.close(); }
}

async function verifyEnglishVocabulary(browser, origin, engine, viewport, reduced) {
  // An explicit import must work even without a language hint from the subject or deck.
  const library = { ...fixture, subjects: [{ ...fixture.subjects[0], name: 'Schule', emoji: '📚' }] };
  const { page, context, errors, unexpected, db } = await setup(browser, origin, viewport, reduced, [], library);
  const click = selector => page.locator(selector).click();
  const saved = () => page.waitForFunction(() => document.querySelector('#save-status').dataset.state === 'saved');
  try {
    if (viewport.width <= 760) await click('#navigation-toggle');
    await click('[data-view="guide"]');
    await click('#guide-tab-english-vocabulary');
    const panel = page.locator('#guide-panel-english-vocabulary');
    assert.match(await panel.locator('.guide-prompt').inputValue(), /Deutsch-Englisch/);
    assert.equal(await panel.locator('.guide-card-back .guide-card-copy').getAttribute('lang'), 'en');
    await click('[data-guide-import="english-vocabulary"]');
    assert.equal(await page.locator('#import-mode input:checked').inputValue(), 'english-vocabulary');
    const source = page.locator('#import-text');
    assert.match(await source.inputValue(), /the book \(\(I am reading a book\.\)\)/);
    await source.fill((await source.inputValue()) + '\nzuverlässig = reliable / dependable\njemandem helfen = to help sb.');
    await page.selectOption('#import-set', 'vocab');
    await click('#import-submit');
    assert.equal(await page.locator('[data-import-back="0"]').inputValue(), 'the book');
    assert.equal(await page.locator('[data-import-back-example="0"]').inputValue(), 'I am reading a book.');
    await click('#import-submit');
    await saved();
    assert.equal(db.cards.size, 3);
    for (const { data } of db.cards.values()) assert.equal(data.englishSide, 'back');
    await mockStudySpeech(page);
    await page.reload();
    await click('[data-open-subject="fr"]');
    await click('[data-open-folder="unit"]');
    await click('[data-quick-edit="vocab"]');
    await click('#start-study');
    const speech = page.locator('#study-speech-toolbar');
    assert.ok(await speech.isHidden());
    await click('.study-card-slot.is-active .study-card');
    await click('#study-speak-term');
    await click('#study-speak-example');
    assert.deepEqual(await page.evaluate(() => window.spoken), [['en-GB', 'the book'], ['en-GB', 'I am reading a book.']]);
    await click('#study-mode-play');
    assert.ok(await page.locator('#study-pairs-board').getByText('the book', { exact: true }).isVisible());
    await click('#study-mode-write');
    const answer = page.locator('#study-write-input');
    assert.equal(await answer.getAttribute('lang'), 'en');
    assert.equal(await page.locator('#study-write-prompt').textContent(), 'das Buch');
    const sentence = page.locator('#study-write-solution-example');
    assert.equal(await sentence.isVisible(), false, 'Der übersetzte Satz verrät die Lösung nicht vorab');
    assert.equal(await sentence.textContent(), '');
    await answer.fill('the book');
    await click('#study-write-submit');
    assert.equal(await page.locator('#study-write-verdict').innerText(), 'Richtig');
    assert.equal(await sentence.innerText(), 'I am reading a book.');
    assert.equal(await sentence.getAttribute('lang'), 'en');
    await click('#study-close');
    await saved();
    await click('#content .management-menu > .menu-trigger');
    page.once('dialog', dialog => dialog.accept());
    await click('#swap-card-sides');
    await saved();
    for (const { data } of db.cards.values()) assert.equal(data.englishSide, 'front');
    await click('#start-study');
    await click('#study-mode-cards');
    await speech.waitFor();
    assert.equal(await speech.getAttribute('data-side'), 'front');
    assert.equal(await speech.getAttribute('data-language'), 'en');
    await click('#study-close');
    await click('#content .management-menu > .menu-trigger');
    await click('#edit-set');
    await page.selectOption('#f-speech', 'en-front');
    await click('#form-submit');
    await saved();
    assert.equal(db.sets.get('vocab').data.englishSpeechSide, 'front');
    assert.equal(db.sets.get('vocab').data.frenchSpeechSide, undefined);
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log('PASS English vocabulary, import, reload, speech, pairs, writing and swap', engine, viewport.width);
  } finally { await context.close(); }
}

async function verifyImportAndLogout(page, db) {
  await page.locator('[data-quick-edit="vocab"]').click();
  await page.locator('#start-study').click();
  await page.locator('#study-close').click();
  await page.locator('#import-this').click();
  const input = page.locator('#import-text');
  const file = page.locator('#import-file');
  const submit = page.locator('#import-submit');
  const upload = name => file.setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from('Buch = livre') });
  await input.fill('Zellkern = • Enthält Erbinformation');
  await submit.click();
  const goalAnswer=page.locator('[data-import-back="0"]');
  await goalAnswer.fill('Enthält Erbinformation');
  assert.equal(await submit.isDisabled(),true);
  assert.equal(await goalAnswer.getAttribute('aria-invalid'),'true');
  assert.match(await page.locator('#import-preview .preview-head').innerText(), /Eingaben prüfen/);
  await page.locator('#import-back-0-error').getByText('Beginne jeden Stichpunkt mit «•».').waitFor();
  await goalAnswer.fill('• Enthält Erbinformation');
  assert.equal(await submit.isEnabled(),true);
  assert.equal(await goalAnswer.getAttribute('aria-invalid'),null);
  await input.fill('Entwurf = brouillon');
  await submit.click();
  await page.evaluate(() => {
    const read = File.prototype.text;
    File.prototype.text = function () {
      if (this.name === 'langsam.txt') return new Promise(resolve => { window.finishImportRead = resolve; });
      if (this.name === 'lesefehler.txt') return Promise.reject(new Error('Simulierter Lesefehler'));
      return read.call(this);
    };
  });
  await upload('langsam.txt');
  assert.equal(await submit.isDisabled(), true);
  await input.fill('Neu = nouveau');
  await page.evaluate(() => window.finishImportRead('Veraltet = périmé'));
  assert.equal(await input.inputValue(), 'Neu = nouveau');
  await submit.click();
  await upload('lesefehler.txt');
  await page.waitForFunction(() => !document.querySelector('#import-submit').disabled);
  assert.equal(await input.inputValue(), 'Neu = nouveau');
  assert.equal(await submit.textContent(), 'Lernkarten erstellen');
  await upload('wort.txt');
  await page.waitForFunction(() => document.querySelector('#import-text').value === 'Buch = livre');
  const remoteRound = {known: 7, cardCount: 20};
  Object.assign(db.sets.get('vocab').data, {name:'Auf dem Handy umbenannt', lastFullRound:remoteRound});
  await submit.evaluate(button => { button.click(); button.click(); });
  assert.equal(await page.locator('.page-subtitle').textContent(), '21 Lernkarten');
  await page.waitForFunction(() => document.querySelector('#save-status').dataset.state === 'saved');
  assert.equal(db.sets.get('vocab').data.name, 'Auf dem Handy umbenannt', 'Ein Import darf den Stapelnamen auf dem anderen Gerät nicht überschreiben.');
  assert.deepEqual(db.sets.get('vocab').data.lastFullRound, remoteRound);
  await page.locator('#import-this').click();
  await input.fill('Privater Entwurf = brouillon');
  await page.locator('#import-dialog [value="cancel"]').last().click();
  await page.locator('.account-menu > summary').click();
  await page.locator('#sign-out').click();
  await page.locator('#auth-screen').waitFor({ state: 'visible' });
  assert.equal(await input.inputValue(), '');
  for (const id of ['sidebar-subjects', 'sidebar-subject-count', 'breadcrumbs', 'account-email', 'study-title', 'card-front-0', 'card-front-1', 'import-set']) {
    assert.equal(await page.locator('#' + id).textContent(), '', 'Kontowechsel leert ' + id);
  }
}

const focused = locator => locator.evaluate(element => element === document.activeElement);

async function checkStudyViewport(page) {
  const layout = await page.locator('#study-dialog').evaluate(dialog => ({
    modal: dialog.matches(':modal'),
    // Layout metrics are independent of the opening animation.
    edges: [dialog.offsetLeft, dialog.offsetTop, dialog.offsetWidth - innerWidth, dialog.offsetHeight - innerHeight],
    toggle: Boolean(dialog.querySelector('#study-expand'))
  }));
  assert.ok(layout.modal, 'Die Lernrunde behält den Fokus im Dialog');
  assert.ok(layout.edges.every(delta => Math.abs(delta) <= 1), 'Die Lernrunde füllt den Browser aus: ' + layout.edges);
  assert.equal(layout.toggle, false, 'Kein Umschalter zwischen Fenster und Vollbild');
}

async function checkModeSwitchPosition(page) {
  const layout = await page.locator('#study-mode-switch').evaluate(control => {
    const dialog = control.closest('dialog');
    const bounds = dialog.getBoundingClientRect();
    const mode = control.getBoundingClientRect();
    const neighbours = ['#study-close', '.study-heading', '#shuffle-toggle'];
    const overlaps = neighbours.filter(selector => {
      const other = dialog.querySelector(selector).getBoundingClientRect();
      return mode.left < other.right && mode.right > other.left && mode.top < other.bottom && mode.bottom > other.top;
    });
    return {
      offset: mode.left + mode.width / 2 - (bounds.left + bounds.width / 2),
      aboveProgress: mode.bottom <= dialog.querySelector('.study-progress').getBoundingClientRect().top + 1,
      fits: control.scrollWidth <= control.clientWidth + 1 && mode.left >= bounds.left && mode.right <= bounds.right,
      overlaps
    };
  });
  assert.ok(layout.fits, 'Alle sichtbaren Lernmodi passen in den Dialog');
  assert.ok(Math.abs(layout.offset) <= 1, `Lernmodus weicht um ${layout.offset}px von der Dialogmitte ab`);
  assert.equal(layout.aboveProgress, true, 'Der Umschalter bleibt oben im Kopfbereich');
  assert.deepEqual(layout.overlaps, [], 'Der Umschalter überdeckt weder den Titel noch die Kopfaktionen');
}

async function checkModeIndicator(page, reduced) {
  await page.waitForFunction(reduce => {
    const group = document.querySelector('#study-mode-switch');
    const indicator = getComputedStyle(group, '::before');
    if (reduce) return indicator.content === 'none' || indicator.content === 'normal';
    const first = group.querySelector('button').getBoundingClientRect();
    const active = group.querySelector('[aria-pressed="true"]').getBoundingClientRect();
    const offset = indicator.transform === 'none' ? 0 : new DOMMatrix(indicator.transform).m41;
    return Math.abs(first.left + offset - active.left) < 1 &&
      Math.abs(parseFloat(indicator.width) - active.width) < 1;
  }, reduced);
}

async function checkVerbFieldPositions(page, action) {
  const { width, height } = page.viewportSize();
  const layout = await page.locator('#study-write-panel').evaluate(async panel => {
    // Measure the resting layout, not the title reveal or the incorrect input's shake.
    await Promise.allSettled(panel.getAnimations({ subtree: true })
      .filter(animation => Number.isFinite(animation.effect.getComputedTiming().endTime))
      .map(animation => animation.finished));
    const bounds = id => {
      const el = panel.querySelector('#study-write-' + id);
      // Grading splits the same box between the typed answer and its correction.
      return (el.closest('.study-verb-answer') || el).getBoundingClientRect().toJSON();
    };
    const present = Array.from({ length: 6 }, (_, index) => bounds('present-' + index));
    const [auxiliary, participle, stem, future] = ['auxiliary', 'participle', 'stem', 'future-stem'].map(bounds);
    const dialog = panel.closest('dialog');
    const frame = dialog.getBoundingClientRect();
    const prompt = bounds('prompt');
    const items = [prompt, ...present, stem, future, auxiliary, participle, bounds('submit'),
      bounds(panel.dataset.result ? 'verdict' : 'progress')];
    for (const correction of panel.querySelectorAll('.study-verb-field[data-result="incorrect"] .study-verb-feedback')) {
      items.push(correction.getBoundingClientRect());
    }
    return {
      present, auxiliary, participle, stem, future, prompt,
      button: panel.querySelector('#study-write-submit').innerText,
      fits: dialog.scrollWidth <= dialog.clientWidth + 1 &&
        items.every(item => item.width > 0 && item.left >= frame.left - 1 && item.right <= frame.right + 1),
      inView: dialog.scrollTop <= 1 && items.every(item => item.height > 0 && item.top >= frame.top - 1 && item.bottom <= frame.bottom + 1)
    };
  });
  const { present, auxiliary, participle, stem, future, prompt } = layout;
  assert.equal(layout.button, action);
  assert.ok(layout.fits, 'Alle Verbformen passen ohne horizontales Scrollen in das Lernfenster');
  assert.ok(layout.inView, `Das Formular einschliesslich «${action}» bleibt bei ${width} × ${height} ohne Scrollen sichtbar`);
  assert.ok(prompt.bottom <= present[0].top, 'Der Infinitiv steht über dem Präsens');
  assert.ok(auxiliary.right <= participle.left && Math.abs(auxiliary.top - participle.top) <= 1,
    'Das Hilfsverb steht direkt links vom Participe passé');
  assert.ok(stem.right <= future.left && Math.abs(stem.top - future.top) <= 1, 'Beide Stämme stehen nebeneinander');
  if (height <= 520) {
    assert.ok(stem.left >= present[3].right && auxiliary.top >= stem.bottom, 'Im Querformat stehen die Zusatzformen rechts vom Präsens');
  } else if (width >= 960) {
    assert.ok(stem.top >= Math.max(present[2].bottom, present[5].bottom), 'Die Zusatzformen stehen unter dem Präsens');
    assert.ok(future.right <= auxiliary.left && Math.abs(future.top - auxiliary.top) <= 1,
      'Auf dem Desktop stehen alle vier Zusatzformen in Eingabereihenfolge nebeneinander');
  } else if (width <= 480) {
    assert.ok(stem.top >= Math.max(present[2].bottom, present[5].bottom) && auxiliary.top >= Math.max(stem.bottom, future.bottom),
      'Auf dem Handy stehen Hilfsverb und Partizip unter den beiden Stämmen');
  }
  for (let person = 0; person < 3; person++) {
    const singular = present[person];
    const plural = present[person + 3];
    assert.ok(singular.right <= plural.left && Math.abs(singular.top - plural.top) <= 1, 'Singular und Plural derselben Person stehen nebeneinander');
    if (person > 0) assert.ok(singular.top >= present[person - 1].bottom, 'Die drei Personen folgen von oben nach unten');
  }
}

async function verifyDeckSizes(browser, origin, engine) {
  const { rows: [verb] } = parseFrenchVerbImport(frenchVerbExample);
  const sets = [...fixture.sets,
    { ...fixture.sets[0], id: 'mixed', name: 'Gemischt', position: 2 },
    { ...fixture.sets[0], id: 'goals', name: 'Wasserkreislauf', position: 3 }
  ];
  // Identical first two cards. Only the last card determines the size.
  const last = { front: 'der Bahnhof', back: 'la gare' };
  const endings = [
    last, { ...last, backExampleSentence: 'Nous nous retrouvons demain matin devant la gare pour prendre le premier train.' }, verb,
    { front: '• Verdunstung\n• Kondensation\n• Niederschlag\n• Versickerung', back: 'Wasserkreislauf' }
  ];
  const cards = sets.flatMap(set => [
    { front: 'das Buch', back: 'le livre' }, { front: 'der Zug', back: 'le train' }, endings[set.position]
  ].map((card, position) => ({ ...card, id: `${set.id}-${position}`, setId: set.id, position })));
  const { page, context, errors, unexpected } = await setup(browser, origin, { width: 1470, height: 900 }, true, cards, { ...fixture, sets });
  try {
    await page.locator('[data-open-subject="fr"]').click();
    await page.locator('[data-open-folder="unit"]').click();
    const active = page.locator('.study-card-slot.is-active .study-card');
    const next = page.locator('#study-next');
    const size = async () => {
      const layout = await active.evaluate(async button => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const side = button.getAttribute('aria-pressed') === 'true' ? '.study-back' : '.study-front';
        const copy = button.querySelector(`${side} .study-copy`);
        return {
          width: button.offsetWidth, height: button.offsetHeight,
          progress: document.querySelector('.study-progress').offsetWidth,
          fits: copy.scrollWidth <= copy.clientWidth + 1 && copy.scrollHeight <= copy.clientHeight + 1
        };
      });
      assert.ok(layout.fits, 'Die sichtbare Seite passt ohne Scrollen auf die Karte.');
      assert.equal(layout.width, layout.progress);
      return [layout.width, layout.height];
    };
    let previous;
    for (const set of sets) {
      await page.locator(`[data-quick-study="${set.id}"]`).click();
      const initial = await size();
      assert.ok(Math.abs(initial[0] / initial[1] - 1.62) < .01, `Ausgewogene Proportionen in ${set.name}: ${initial}`);
      if (set.id === 'goals') {
        assert.deepEqual(initial, previous, 'Auch eine umfangreiche Vorderseite bestimmt das Format.');
        await page.locator('#study-close').click();
        break;
      }
      if (previous) assert.ok(initial.every((value, i) => value > previous[i] * 1.05 && value <= previous[i] * 1.25),
        `${set.name}: ${initial} gegenüber ${previous} – Breite und Höhe sollen um je 5 bis 25 % wachsen.`);
      for (const button of [active, next, next, active, page.locator('#shuffle-toggle')]) {
        await button.click();
        assert.deepEqual(await size(), initial, `Konstante Kartengrösse in ${set.name}`);
      }
      await page.locator('#study-close').click();
      previous = initial;
    }
    // The mode switch disappears on learning goals. It must not resize
    // the card in a short phone viewport, including on resume.
    await page.setViewportSize({width: 320, height: 568});
    await page.locator('[data-quick-study="goals"]').click();
    const phone = await size();
    for (let index = 0; index < 2; index++) {
      await next.click();
      assert.deepEqual(await size(), phone);
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log('PASS deck sizes', engine);
  } finally { await context.close(); }
}

async function verifyStudyOverflow(browser, origin, engine, viewport, reduced) {
  const points = Array.from({length:32}, (_, i) => `• Punkt ${i + 1}: Pixelgrafiken bestehen aus einem Raster von Bildpunkten.`).join('\n');
  const cards = [
    {id:'long', front:'Erkläre die beiden Grafikarten.', back:points},
    {id:'short', front:'Bildpunkt', back:'Pixel'},
    {id:'long-front', front:points, back:'Bildpunkte'},
    // Four two-line points now fit at 360 × 560. The fifth still requires scrolling.
    {id:'resizable', front:'Beschreibe einen Pixel.', back:Array.from({length:5}, (_, i) => `• Merkmal ${i + 1}: Jeder Bildpunkt hat eine Position und einen Farbwert.`).join('\n')}
  ].map((card, position) => ({...card, position, setId:'vocab'}));
  const library = engine === 'webkit' ? fixture : {...fixture, subjects: [{...fixture.subjects[0], name:'Informatik', emoji:'💻'}]};
  const {page, context, errors, unexpected} = await setup(browser, origin, viewport, reduced, cards, library);
  const active = page.locator('.study-card-slot.is-active');
  const card = active.locator('.study-card');
  const front = active.locator('.study-front'), back = active.locator('.study-back');
  const copy = back.locator('.study-copy');
  const hint = page.getByRole('button', {name:/Weiter unten/i});
  try {
    await page.locator('[data-open-subject="fr"]').click();
    await page.locator('[data-open-folder="unit"]').click();
    await page.locator('[data-quick-edit="vocab"]').click();
    await page.locator('#start-study').click();
    assert.equal(await hint.isVisible(), false, 'A short question needs no scrolling hint.');
    await card.press('Space');
    await hint.waitFor({state:'visible'});
    assert.ok(await copy.evaluate(el => el.scrollHeight > el.clientHeight && el.scrollTop === 0));
    if (viewport.width <= 760) await hint.tap();
    else await hint.press('Enter');
    await page.waitForFunction(() => document.querySelector('.is-active .study-back .study-copy').scrollTop > 0);
    await copy.evaluate(el => { el.scrollTop = 0; });
    await card.press('ArrowDown');
    await page.waitForFunction(() => document.querySelector('.is-active .study-back .study-copy').scrollTop > 0);
    assert.equal(await card.getAttribute('aria-pressed'), 'true', 'Scrolling the answer keeps it facing up.');
    if (viewport.width > 800 && engine === 'chromium') {
      await copy.evaluate(el => { el.scrollTop = 0; });
      await copy.hover();
      await page.mouse.wheel(0, 120);
      await page.waitForFunction(() => document.querySelector('.is-active .study-back .study-copy').scrollTop > 0);
    }
    await copy.evaluate(el => { el.scrollTop = el.scrollHeight - el.clientHeight - 12; });
    await hint.press('Enter');
    await hint.waitFor({state:'hidden'});
    assert.ok(await copy.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop < 2));
    await copy.evaluate(el => { el.scrollTop = 0; });
    await hint.waitFor({state:'visible'});

    await page.locator('#study-next').click();
    await front.getByText('Bildpunkt', {exact:true}).waitFor();
    assert.equal(await hint.isVisible(), false);
    await card.press('Space');
    await back.getByText('Pixel', {exact:true}).waitFor();
    assert.equal(await hint.isVisible(), false, 'The next short answer does not inherit the hint.');
    await page.locator('#study-next').click();
    await hint.waitFor({state:'visible'});
    assert.equal(await front.locator('.study-copy').evaluate(el => el.scrollTop), 0, 'A reused slot starts its long front at the top.');
    if (viewport.width > 800) {
      await page.setViewportSize({width:1418, height:1000});
      await page.locator('#study-next').click();
      await card.press('Space');
      await back.getByText(/Merkmal 1/).first().waitFor();
      await hint.waitFor({state:'hidden'});
      assert.ok(await copy.evaluate(el => el.scrollHeight <= el.clientHeight + 1));
      await page.setViewportSize({width:360, height:560});
      await hint.waitFor({state:'visible'});
      await checkStudyViewport(page);
      assert.ok(await copy.evaluate(el => el.scrollHeight > el.clientHeight));
      await page.setViewportSize(viewport);
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log('PASS study overflow hint', engine, viewport.width);
  } finally { await context.close(); }
}

async function verifyVerbBack(browser, origin, engine, viewport, reduced) {
  const { rows: [reflexive] } = parseFrenchVerbImport('sich Sorgen machen | s’inquiéter | inquiét- | inquiéter | être | inquiété | je m’inquiète | tu t’inquiètes | il / elle / on s’inquiète | nous nous inquiétons | vous vous inquiétez | ils / elles s’inquiètent');
  // A stored card from before the extra field must work without a re-import.
  const cards = [{ id:'parler', setId:'vocab', position:0, front:'sprechen',
    back:'@fr-verb:1 parler | parl- | avoir | parlé | je parle | tu parles | il / elle / on parle | nous parlons | vous parlez | ils / elles parlent' },
    { id:'inquieter', setId:'vocab', position:1, front:reflexive.front, back:reflexive.back }];
  const theme = 'sky-mint-graphite';
  const library = { ...fixture, sets: [{ ...fixture.sets[0], cardThemeId:theme }] };
  const { page, context, errors, unexpected } = await setup(browser, origin, viewport, reduced, cards, library);
  try {
    await page.locator('[data-open-subject="fr"]').click();
    await page.locator('[data-open-folder="unit"]').click();
    await page.locator('[data-quick-edit="vocab"]').click();
    await page.locator('#start-study').click();
    const slot = page.locator('.study-card-slot.is-active');
    const card = slot.locator('.study-card');
    const table = slot.locator('.study-back .french-verb-card');
    assert.equal(await slot.getAttribute('data-card-theme'), theme);
    assert.equal(await slot.locator('.study-front .study-copy-main').innerText(), 'sprechen');
    await card.press('Space');
    await table.waitFor({ state:'visible' });
    assert.match(await table.locator('.french-verb-future').textContent(), /parler/);
    assert.ok(await table.locator('.french-verb-label').count() >= 7);
    await checkVerbFit(page, 'parler');

    const samples = await table.evaluate(table => {
      const { themes, applyTheme } = window.WortwerkCardThemes;
      const slot = table.closest('.study-card-slot'), original = slot.dataset.cardTheme;
      const back = table.closest('.study-back');
      // Composite CSS colours and opacity against the actual face before measuring contrast.
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently:true });
      function luminance(background, foreground) {
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, 1, 1);
        if (foreground) {
          ctx.fillStyle = foreground.color;
          ctx.globalAlpha = Number(foreground.opacity);
          ctx.fillRect(0, 0, 1, 1);
          ctx.globalAlpha = 1;
        }
        const [r,g,b] = Array.from(ctx.getImageData(0,0,1,1).data, value => value / 255)
          .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
        return .2126*r + .7152*g + .0722*b;
      }
      const results = themes.map(({id,back:palette}) => {
        applyTheme(id, slot);
        const background = getComputedStyle(back).backgroundColor;
        const surface = luminance(background);
        const contrast = [table, ...table.querySelectorAll('.french-verb-label')].map(el => {
          const ink = luminance(background, getComputedStyle(el));
          return (Math.max(surface, ink) + .05) / (Math.min(surface, ink) + .05);
        });
        const fits = [back.querySelector('.study-copy'), table, ...table.querySelectorAll('[role="cell"]')]
          .every(el => el.scrollWidth <= el.clientWidth + 1);
        return { id, fits, matches:surface === luminance(palette.surface), contrast:Math.min(...contrast) };
      });
      applyTheme(original, slot);
      return results;
    });
    for (const sample of samples) {
      assert.ok(sample.matches && sample.fits && sample.contrast >= 4.5, JSON.stringify(sample));
    }
    if (viewport.width > 800) {
      for (const [width, height] of [[1470, 741], [1920, 1080], [1280, 600], [852, 393], [568, 320]]) {
        await page.setViewportSize({ width, height });
        await checkVerbFit(page, 'parler');
        await checkStudyViewport(page);
        const layout = await slot.evaluate(el => {
          const bounds = selector => document.querySelector(selector).getBoundingClientRect();
          const card = el.getBoundingClientRect();
          const progress = bounds('.study-progress');
          const track = bounds('#study-progress-track');
          const tally = bounds('.study-tally');
          return {
            ratio: card.width / card.height,
            offset: Math.max(Math.abs(progress.left - card.left), Math.abs(progress.right - card.right)),
            gap: bounds('.study-controls').top - card.bottom,
            separated: track.top >= tally.bottom || track.right <= tally.left
          };
        });
        assert.ok(layout.offset <= 1 && layout.gap > 0 && layout.gap <= 24 && layout.separated, JSON.stringify(layout));
        if (height >= 600) assert.ok(Math.abs(layout.ratio - 1.62) < .01, JSON.stringify(layout));
      }
    }
    await card.press('Space');
    await slot.locator('.study-front').waitFor({ state:'visible' });
    assert.equal(await card.getAttribute('aria-pressed'), 'false');
    await page.locator('#study-next').click();
    await card.press('Space');
    await table.getByText('s’inquiéter', { exact:true }).waitFor();
    await checkVerbFit(page, 's’inquiéter');
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log('PASS verb card back', engine, viewport.width, samples.length, 'themes');
  } finally { await context.close(); }
}

async function verifyWrittenStudy(browser, origin, engine, viewport, reduced) {
  const verbs = parseFrenchVerbImport([
    'nehmen | prendre | pren- | avoir | pris | je prends | tu prends | il / elle / on prend | nous prenons | vous prenez | ils / elles prennent',
    'man muss | falloir | fall- | avoir | fallu | — | — | il faut | — | — | —'
  ].join('\n'));
  assert.deepEqual(verbs.errors, []);
  const [fullVerb, partialVerb] = verbs.rows;
  const vocabularyAnswers = [
    ['échanger avec quelqu’un', 'sich mit jdm. austauschen', 'sich mit jemandem austauschen', true],
    ['chercher quelque chose', 'etwas suchen', 'etw. suchen', true],
    ['dehors', 'draussen; im Freien', 'draussen', true],
    ['dehors', 'draussen; im Freien', 'im Freien', true],
    ['dehors', 'draussen; im Freien', 'im', false],
    ['dehors', 'draussen, im Freien', 'draussen', true],
    ['dehors', 'draussen, im Freien', 'im Freien', true],
    ['dehors', 'draussen, im Freien', 'im', false],
    ['dehors', 'draussen/im Freien', 'draussen', true],
    ['dehors', 'draussen/im Freien', 'im Freien', true],
    ['dehors', 'draussen/im Freien', 'im', false],
    ['Wen ...?', 'Qui est-ce que ... ?', 'Qui est-ce que...?', true],
    ['Wen ...?', 'Qui est-ce que ... ?', 'Qui est-ce que… ?', true],
    ['Wen ...?', 'Qui est-ce que … ?', 'Qui est-ce que', true],
    ['Wen ...?', 'Qui est-ce que ... ?', 'Qui est-ce qui...?', false],
    ['jemandem etwas geben', 'donner qch à qn', "donner quelque chose à quelqu'un", true],
    ['jemandem etwas zeigen', 'montrer quelque chose à quelqu’un', 'montrer qch à qn', true],
    ['jemanden anrufen', 'ring (sb)', 'ring somebody', true],
    ['jemanden anrufen', 'ring (sb)', 'ring sb', true],
    ['jemanden anrufen', 'ring (sb)', 'bring sb', false],
    ['Blutdruck', '(high / low) blood pressure', 'high low blood pressure', true],
    ['fühlen', 'to feel', 'feel', false],
    ['Inserat / Werbung / Werbespot', 'advert / advertisement / ad', 'ad advert /advertisement', true]
  ];
  const cards = [
    { id: 'verb', setId: 'vocab', position: 0, front: 'kleiden', back: 'vêtir', backExampleSentence: 'Il faut vêtir les enfants.' },
    { id: 'noun', setId: 'vocab', position: 1, front: 'das Haus', back: 'la maison' },
    { id: 'first', setId: 'extra', position: 0, front: 'rot', back: '• rouge' },
    { id: 'plain', setId: 'extra', position: 1, front: 'rot', back: 'rouge' },
    { id: 'goal', setId: 'extra', position: 2, front: 'Zwei Primärfarben nennen', back: '• Rot\n• Blau' },
    { id: 'last', setId: 'extra', position: 3, front: 'grün', back: 'vert' },
    { id: 'full-verb', setId: 'extra', position: 4, front: fullVerb.front, back: fullVerb.back },
    { id: 'swapped-verb', setId: 'extra', position: 5, front: partialVerb.back, back: partialVerb.front },
    ...vocabularyAnswers.map(([front, back], index) => ({id:'variant-'+index, setId:'extra', position:6+index, front, back}))
  ];
  const { page, context, errors, unexpected } = await setup(browser, origin, viewport, reduced, cards);
  try {
    await page.locator('[data-open-subject="fr"]').click();
    await page.locator('[data-open-folder="unit"]').click();
    await page.locator('[data-quick-edit="vocab"]').click();
    await page.locator('#start-study').click();

    await checkStudyViewport(page);
    await checkModeSwitchPosition(page);

    const writing = page.locator('#study-mode-write');
    const modes = page.locator('#study-mode-switch');
    const initialCard = await page.locator('#study-progress-label').innerText();
    await modes.locator('[aria-pressed="true"]').focus();
    await page.keyboard.press('ArrowRight');
    assert.ok(await focused(writing));
    await page.keyboard.press('End');
    assert.ok(await focused(page.locator('#study-mode-play')));
    await page.keyboard.press('Home');
    assert.ok(await focused(page.locator('#study-mode-cards')));
    assert.equal(await page.locator('#study-progress-label').innerText(), initialCard);
    assert.equal(await writing.getAttribute('aria-pressed'), 'false');
    const input = page.locator('#study-write-input');
    const prompt = page.locator('#study-write-prompt');
    const feedback = page.locator('#study-write-feedback');
    const solution = page.locator('#study-write-solution');
    const verdict = page.locator('#study-write-verdict');
    const submit = page.locator('#study-write-submit');
    if (viewport.width < 800) await writing.tap();
    else await writing.press('Space');
    await checkModeIndicator(page, reduced);
    await checkStudyViewport(page);
    assert.equal(await prompt.innerText(), 'kleiden');
    assert.equal(await feedback.isVisible(), false);
    assert.equal(await page.locator('#answer-yes').isVisible(), false);
    await input.press('Enter');
    assert.equal(await page.locator('#missed-count').textContent(), '0', 'Ein leeres Feld zählt nicht als Versuch');

    await page.locator('#study-mode-cards').click();
    const card = page.locator('.study-card-slot.is-active .study-card');
    await card.click();
    assert.equal(await card.getAttribute('aria-pressed'), 'true');
    await writing.click();
    assert.equal(await solution.isVisible(), false);
    await input.fill('  VÊTIR  ');
    const compositionAccepted = await input.evaluate(field => {
      const key = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true });
      const accepted = field.dispatchEvent(key);
      field.form.requestSubmit();
      field.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
      return accepted;
    });
    assert.equal(compositionAccepted, true);
    assert.equal(await feedback.isVisible(), false, 'Die Zeichenauswahl der Tastatur bewertet keine Antwort');
    await page.keyboard.down('Enter');
    await verdict.waitFor({ state: 'visible' });
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    assert.match(await verdict.textContent(), /richtig/i);
    assert.match(await solution.innerText(), /vêtir/);
    assert.equal(await prompt.innerText(), 'kleiden', 'Gehaltenes Enter lässt die Lösung sichtbar');
    assert.equal(await page.locator('#known-count').textContent(), '1');
    const track = page.locator('#study-progress-track');
    const checkProgress = async fraction => {
      await page.waitForFunction(fraction => {
        const width = id => document.getElementById(id).getBoundingClientRect().width;
        const total = width('study-progress-track');
        return total > 0 && Math.abs(width('study-progress-bar') - total * fraction) < 1;
      }, fraction);
      assert.equal(await track.locator(':scope > *').count(), 1, 'Ein gemeinsamer Fortschrittsbalken');
      assert.ok(await track.locator('#study-progress-bar').evaluate(bar => {
        const [r,g,b] = getComputedStyle(bar).backgroundColor.match(/\d+/g).map(Number);
        return b > g && b > r;
      }), 'Bewertete Karten erscheinen unabhängig vom Ergebnis blau');
    };
    await checkProgress(.5);

    await page.keyboard.press('Enter');
    assert.equal(await prompt.innerText(), 'das Haus');
    assert.equal(await input.inputValue(), '');
    assert.equal(await feedback.isVisible(), false);
    await input.pressSequentially('m n');
    assert.equal(await input.inputValue(), 'm n', 'Bewertungstasten schreiben ins Antwortfeld');
    assert.equal(await page.locator('#missed-count').textContent(), '0');
    if (viewport.width < 800) await submit.tap();
    else await input.press('Enter');
    await verdict.waitFor({ state: 'visible' });
    assert.match(await verdict.textContent(), /falsch|nicht richtig|noch üben/i);
    assert.match(await solution.innerText(), /la maison/);
    assert.equal(await page.locator('#study-write-solution-example-row').isVisible(), false, 'Ohne Beispielsatz bleibt keine leere Zeile');
    assert.equal(await page.locator('#missed-count').textContent(), '1');
    assert.ok(await focused(input), 'Nach einem Fehler lässt sich die Lösung sofort abschreiben');
    assert.equal(await input.evaluate(el => !el.readOnly && el.value.slice(el.selectionStart, el.selectionEnd)), 'm n',
      'Die falsche Antwort ist markiert und wird beim Tippen ersetzt');
    assert.equal(await submit.innerText(), 'Prüfen');
    await input.pressSequentially('la maizon');
    await input.press('Enter');
    assert.equal(await verdict.innerText(), 'Noch nicht richtig');
    assert.ok(await focused(input), 'Abschreiben geht weiter, bis die Antwort stimmt');
    assert.match(await solution.innerText(), /la maison/);
    assert.equal(await page.locator('#missed-count').textContent(), '1', 'Weitere Versuche zählen nicht');
    assert.equal(await page.locator('#study-complete').isVisible(), false, 'Auch die letzte Lösung ist vor dem Abschluss lesbar');
    assert.equal(await track.getAttribute('aria-valuetext'), '2 von 2 bewertet, 1 gewusst, 1 noch üben');
    await checkProgress(1);
    assert.equal(await page.evaluate(() => document.querySelector('#study-dialog').scrollWidth > document.querySelector('#study-dialog').clientWidth), false);
    await page.locator('#study-mode-play').click();
    await page.locator('#study-pairs-board').waitFor();
    await checkModeIndicator(page, reduced);
    await writing.click();
    assert.match(await verdict.textContent(), /noch nicht richtig/i, 'Die letzte Schreibantwort bleibt nach dem Spielen erhalten');
    await input.fill('');
    await input.press('Enter');
    assert.equal(await submit.innerText(), 'Prüfen', 'Ein leeres Feld beendet das Abschreiben nicht');
    await input.fill('la maison');
    await input.press('Enter');
    assert.match(await verdict.innerText(), /^Jetzt richtig$/);
    assert.equal(await submit.innerText(), 'Ergebnis anzeigen');
    assert.ok(await focused(submit));
    assert.equal(await page.locator('#known-count').textContent(), '1', 'Die abgeschriebene Karte gilt nicht als gewusst');
    assert.equal(await page.locator('#missed-count').textContent(), '1');
    await page.keyboard.press('Enter');
    assert.match(await page.locator('#create-missed-set-complete').innerText(), /\(1 Karte\)/);
    assert.equal(await page.locator('#result-known').textContent(), '1');
    assert.equal(await page.locator('#result-missed').textContent(), '1');
    await page.locator('#finish-study').click();
    await page.waitForFunction(() => document.querySelector('#save-status').dataset.state === 'saved');
    await page.reload();
    await page.locator('[data-open-subject="fr"]').click();
    await page.locator('[data-open-folder="unit"]').click();
    const tile = page.locator('[data-open-set="vocab"]');
    assert.equal(await tile.getByRole('meter').getAttribute('aria-valuenow'), '50');

    await page.locator('[data-quick-study="extra"]').click();
    const modeSwitch = page.locator('#study-mode-switch');
    const play = page.locator('#study-mode-play');
    assert.equal(await modeSwitch.isVisible(), false, 'Auch ein einzelner Antwortstichpunkt ist eine Lernzielkarte');
    assert.equal(await play.isVisible(), false);
    assert.equal(await input.isVisible(), false);
    await card.click();
    await page.locator('#answer-yes').click();
    await writing.click();
    await input.fill('rouge');
    await input.press('Enter');
    assert.equal(await verdict.innerText(), 'Richtig');
    await submit.click();
    assert.equal(await modeSwitch.isVisible(), false, 'Lernzielkarten blenden die Moduswahl auch nach Schreiben aus');
    assert.equal(await play.isVisible(), false);
    assert.equal(await input.isVisible(), false);
    await card.click();
    await page.locator('#answer-yes').click();
    await input.waitFor({state:'visible'});
    assert.equal(await modeSwitch.isVisible(), true);
    assert.equal(await prompt.innerText(), 'grün', 'Nach der Lernzielkarte geht es im Schreibmodus weiter');
    await input.fill('vert');
    await input.press('Enter');
    await submit.click();

    const verbFields = page.locator('#study-write-verb-fields');
    const answers = [
      ['present-0', 'prends'], ['present-1', 'tu prends'], ['present-2', 'prend'],
      ['present-3', 'nous prenons'], ['present-4', 'prenez'], ['present-5', 'ils prennent'],
      ['stem', 'pren'], ['future-stem', 'prendr-'], ['auxiliary', 'avoir']
    ];
    const participle = page.locator('#study-write-participle');
    assert.equal(await modeSwitch.isVisible(), true);
    assert.equal(await play.isVisible(), false, 'Bei konjugierten Verben steht nur der Schreibmodus zur Wahl');
    assert.equal(await input.isVisible(), false);
    assert.equal(await verbFields.locator('input:visible').count(), 10, 'Sechs Präsensformen, beide Stämme, Hilfsverb und Partizip sind gefragt');
    await checkVerbFieldPositions(page, 'Prüfen');
    const firstPerson = page.locator('#study-write-present-0');
    assert.ok(await firstPerson.evaluate(el => el === document.activeElement), 'Die Eingabe beginnt bei je');
    for (const [suffix] of [...answers.slice(1), ['participle']]) {
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'study-write-' + suffix,
        'Tab folgt der Konjugationsreihenfolge bis zum Participe passé');
    }
    await firstPerson.focus();
    for (const [suffix, answer] of answers) {
      const field = page.locator('#study-write-' + suffix);
      assert.ok(await field.evaluate(el => el === document.activeElement), 'Enter führt zum nächsten Feld');
      await field.fill(answer);
      await field.press('Enter');
    }
    assert.ok(await participle.evaluate(el => el === document.activeElement));
    assert.equal(await feedback.isVisible(), false, 'Erst nach der letzten Eingabe wird bewertet');
    assert.ok(await submit.isDisabled());
    // Capture brief effects at insertion, independent of frame timing or test latency.
    const bursts = await feedback.evaluateHandle(node => {
      const seen = [];
      const observer = new MutationObserver(records => {
        for (const record of records) for (const child of record.addedNodes) {
          if (child.matches?.('.completion-burst')) {
            seen.push([child.getAttribute('aria-hidden'), getComputedStyle(child).pointerEvents]);
          }
        }
      });
      observer.observe(node, { childList: true, subtree: true });
      return { seen, observer };
    });
    await participle.fill('prendu');
    await participle.press('Enter');
    assert.match(await verdict.innerText(), /^9 von 10 Formen richtig/);
    await checkVerbFieldPositions(page, 'Prüfen');
    if (viewport.width === 390) {
      for (const size of [{ width: 852, height: 393 }, { width: 375, height: 667 }, viewport]) {
        await page.setViewportSize(size);
        await checkVerbFieldPositions(page, 'Prüfen');
      }
    }
    assert.deepEqual(await bursts.evaluate(state => state.seen), [], 'Kein Konfetti bei einem Fehler');
    assert.ok(await verdict.evaluate(node => {
      const dialog = node.closest('dialog').getBoundingClientRect(), box = node.getBoundingClientRect();
      return box.top >= dialog.top && box.bottom <= dialog.bottom;
    }), 'Die Auswertung ist nach der letzten Verbform im sichtbaren Bereich');
    assert.equal(await verbFields.locator('.study-verb-field[data-result="correct"]').count(), 9);
    const missedField = verbFields.locator('.study-verb-field[data-result="incorrect"]');
    assert.equal(await missedField.count(), 1);
    assert.match(await missedField.locator('.study-verb-feedback').innerText(), /\bpris\b/u);
    assert.equal(await page.locator('#known-count').innerText(), '4');
    assert.equal(await page.locator('#missed-count').innerText(), '1', 'Die ganze Verbtabelle zählt als eine Karte');
    assert.ok(await focused(participle), 'Der Fokus steht auf der falschen Form');
    assert.equal(await verbFields.locator('input:not([readonly])').count(), 1, 'Nur falsche Formen werden abgeschrieben');
    await participle.fill('priss');
    await participle.press('Enter');
    assert.equal(await missedField.count(), 1);
    assert.match(await missedField.locator('.study-verb-feedback').innerText(), /\bpris\b/u);
    await participle.fill('pris');
    await participle.press('Enter');
    assert.equal(await missedField.count(), 0);
    assert.match(await verdict.innerText(), /^Jetzt richtig$/);
    await checkVerbFieldPositions(page, 'Weiter');
    assert.equal(await page.locator('#known-count').innerText(), '4');
    assert.equal(await page.locator('#missed-count').innerText(), '1', 'Der erste Versuch zählt auch bei Verben');
    assert.deepEqual(await bursts.evaluate(state => state.seen), [], 'Kein Konfetti nach dem Abschreiben');
    await submit.click();

    assert.equal(await modeSwitch.isVisible(), true, 'Eine vertauschte Verbtabelle bleibt als solche erkennbar');
    assert.equal(await play.isVisible(), false);
    assert.equal(await verbFields.locator('input:visible').count(), 5, 'Bei falloir wird nur die vorhandene Präsensform abgefragt');
    await page.locator('#study-write-present-2').fill('il faut');
    await page.locator('#study-write-stem').fill('fall-');
    await page.locator('#study-write-future-stem').fill('faudr');
    await page.locator('#study-write-auxiliary').fill('avoir');
    await participle.fill('fallu');
    await submit.click();
    assert.ok(await submit.evaluate(el => el === document.activeElement && !el.disabled), 'Weiter hat sofort den Fokus');
    assert.equal(await verdict.innerText(), '5 von 5 Formen richtig');
    assert.equal(await verbFields.locator('.study-verb-field[data-result="correct"]').count(), 5);
    assert.equal(await page.locator('#known-count').innerText(), '5');
    await page.keyboard.press('Enter');
    assert.equal(await prompt.innerText(), vocabularyAnswers[0][0], 'Enter wechselt sofort zur nächsten Karte');
    assert.equal(await feedback.locator('.completion-burst').count(), 0, 'Die nächste Karte startet ohne Konfetti');
    assert.deepEqual(await bursts.evaluate(({ seen, observer }) => {
      observer.disconnect();
      return seen;
    }), reduced ? [] : [['true', 'none']], 'Nur bei voller Punktzahl und erlaubter Bewegung erscheint einmal nicht interaktives Konfetti');
    await bursts.dispose();

    let revisited = false;
    for (const [question, storedSolution, answer, correct] of vocabularyAnswers) {
      assert.equal(await prompt.innerText(), question);
      await input.fill(answer);
      await input.press('Enter');
      assert.equal(await verdict.innerText(), correct ? 'Richtig' : 'Falsch', `«${answer}» für «${storedSolution}»`);
      assert.equal(await solution.innerText(), storedSolution, 'Die Lösung behält die Schreibweise der Karte.');
      if (!correct) {
        await input.fill(storedSolution);
        await input.press('Enter');
        assert.match(await verdict.innerText(), /^Jetzt richtig$/, `Die Lösung «${storedSolution}» lässt sich abschreiben`);
      }
      if (!correct && !revisited) {
        revisited = true;
        const missed = await page.locator('#missed-count').innerText();
        await submit.press('Enter');
        await page.locator('#study-mode-cards').click();
        await page.locator('#study-prev').click();
        await writing.click();
        assert.equal(await prompt.innerText(), question);
        await input.fill(storedSolution);
        await input.press('Enter');
        assert.equal(await verdict.innerText(), 'Richtig');
        assert.equal(await page.locator('#missed-count').innerText(), missed, 'Auch nach dem Zurückblättern zählt der erste Versuch');
      }
      await submit.press('Enter');
    }
    assert.equal(await page.locator('#result-known').innerText(), String(5 + vocabularyAnswers.filter(([, , , correct]) => correct).length));
    assert.equal(await page.locator('#result-missed').innerText(), String(1 + vocabularyAnswers.filter(([, , , correct]) => !correct).length));
    await page.locator('#finish-study').click();
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log(`PASS written study ${engine} ${viewport.width}x${viewport.height}`);
  } finally { await context.close(); }
}

async function checkPairColours(board, themesByWord) {
  const tiles = await board.locator('button:visible').evaluateAll((buttons, expected) => {
    const probe = document.createElement('span').style;
    function rgb(value) { probe.color = value; return probe.color; }
    return buttons.map(button => {
      const word = button.textContent;
      const face = window.WortwerkCardThemes.getTheme(expected[word])[button.dataset.side];
      const style = getComputedStyle(button);
      const selected = button.getAttribute('aria-pressed') === 'true';
      return { word, surface: style.backgroundColor, text: style.color,
        expectedSurface: rgb(selected ? face.text : face.surface), expectedText: rgb(selected ? face.surface : face.text) };
    });
  }, themesByWord);
  assert.ok(tiles.length > 0);
  for (const tile of tiles) {
    assert.ok(Object.hasOwn(themesByWord, tile.word), tile.word);
    assert.equal(tile.surface, tile.expectedSurface, 'Kartenfarbe des Ursprungsstapels für ' + tile.word);
    assert.equal(tile.text, tile.expectedText, 'Kontrastfarbe der Kartenseite für ' + tile.word);
  }
}

async function verifyPairs(browser, origin, engine, viewport, reduced) {
  const deckTheme = 'ultra-violet-soft-apricot';
  const vocabulary = [{ ...fixture.cards[0], correctCount: 4, incorrectCount: 1 },
    { ...fixture.cards[1], incorrectCount: 1 }, ...fixture.cards.slice(2, 10)];
  const other = { ...fixture.cards[10], setId: 'extra', incorrectCount: 1 };
  const { rows: [verb] } = parseFrenchVerbImport('nehmen | prendre | pren- | avoir | pris | je prends | tu prends | il prend | nous prenons | vous prenez | ils prennent');
  const cards = [...vocabulary, other,
    { id: 'goal', setId: 'vocab', position: 10, front: 'Zwei Farben nennen', back: '• Rot\n• Blau' },
    { id: 'conjugation', setId: 'vocab', position: 11, front: verb.front, back: verb.back }
  ];
  const library = {
    ...fixture,
    sets: fixture.sets.map(set => set.id === 'vocab' ? { ...set, cardThemeId: deckTheme } : set),
    folders: fixture.folders.map(folder => folder.kind === 'exam' ? { ...folder, examSetIds: ['vocab', 'extra'] } : folder)
  };
  const themesByWord = Object.fromEntries(vocabulary.flatMap(card => [[card.front, deckTheme], [card.back, deckTheme]]));
  const { page, context, errors, unexpected, db } = await setup(browser, origin, viewport, reduced, cards, library);
  try {
    await page.locator('[data-open-subject="fr"]').click();
    await page.locator('[data-open-folder="unit"]').click();
    const open = page.locator('[data-quick-study="vocab"]');
    await open.click();
    const play = page.locator('#study-mode-play');
    const board = page.locator('#study-pairs-board');
    const panel = page.locator('#study-pairs-panel');
    const lives = page.locator('#study-pairs-lives');
    const timer = page.locator('#study-pairs-time');
    const round = page.locator('#study-pairs-round');
    const restart = page.locator('#study-pairs-restart');
    const choices = () => board.locator('button[data-side="front"]:visible').allTextContents();
    const answers = new Map(vocabulary.map(card => [card.front, card.back]));
    const tapWord = text => board.getByText(text, { exact: true }).click();
    const solved = new Set();

    if (viewport.width < 800) await play.tap();
    else await play.press('Space');
    await board.waitFor();
    await checkStudyViewport(page);
    const first = await choices();
    await checkPairColours(board, themesByWord);
    assert.equal(first.length, 9);
    assert.equal(await board.locator('button:visible').count(), 18, 'Neun offene Paare');
    assert.deepEqual((await board.locator('button[data-side="back"]').allTextContents()).sort(), first.map(word => answers.get(word)).sort());
    assert.equal(await lives.innerText(), '3');
    assert.equal(await page.locator('#answer-yes').isVisible(), false);
    assert.ok(await panel.evaluate(el => {
      const dialog = el.closest('dialog');
      return dialog.scrollWidth <= dialog.clientWidth + 1;
    }), 'Auch ein volles Spielbrett passt in die Breite des Dialogs');
    if (viewport.width === 320) {
      await page.setViewportSize({ width: viewport.height, height: viewport.width });
      await checkStudyViewport(page);
      const fitsLandscape = await board.evaluate(el => {
        const dialog = el.closest('dialog').getBoundingClientRect();
        return [...el.querySelectorAll('button')].every(tile => {
          const rect = tile.getBoundingClientRect();
          return rect.top >= dialog.top && rect.bottom <= dialog.bottom &&
            rect.left >= dialog.left && rect.right <= dialog.right &&
            rect.width >= 24 && rect.height >= 24;
        });
      });
      assert.ok(fitsLandscape, 'Im kleinen Querformat sind alle 18 Kärtchen ohne Scrollen erreichbar');
      await page.setViewportSize(viewport);
      assert.deepEqual(await choices(), first, 'Drehen erhält die laufende Runde und Kartenreihenfolge');
    }
    await page.keyboard.press('m');
    await page.keyboard.press('ArrowRight');
    const firstTile = board.getByRole('button', { name: first[0] + ', Vorderseite', exact: true });
    const tileGeometry = () => firstTile.evaluate(el => [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight]);
    const initialGeometry = await tileGeometry();
    const idleShadow = await firstTile.evaluate(el => getComputedStyle(el).boxShadow);
    if (viewport.width < 800) await firstTile.tap();
    else await firstTile.click();
    const selected = board.locator('[aria-pressed="true"]');
    assert.equal(await selected.textContent(), first[0]);
    await board.getByRole('button', { name: first[1] + ', Vorderseite', exact: true }).focus();
    const marks = board.locator('.pairs-selection-mark:visible');
    const feedback = page.locator('#study-pairs-feedback');
    assert.equal(await marks.count(), 1, 'Genau eine Karte trägt die sichtbare Eckmarkierung');
    assert.equal(await marks.evaluate(mark => getComputedStyle(mark).animationName), reduced ? 'none' : 'pairs-mark-in');
    assert.ok(await selected.locator('.pairs-selection-mark').evaluate(mark =>
      (mark.matches('svg') || mark.querySelector('svg')) && mark.closest('[aria-hidden="true"]') !== null));
    assert.ok(await selected.evaluate(el => el !== document.activeElement), 'Die Markierung bleibt bei Fokuswechsel erhalten');
    assert.ok((await feedback.innerText()).includes(first[0]), 'Die Rückmeldung nennt das ausgewählte Wort');
    await checkPairColours(board, themesByWord);
    assert.deepEqual(await tileGeometry(), initialGeometry, 'Die Auswahl verschiebt oder vergrössert die Karte nicht');
    // Hold Space across the end of touch feedback, including on compact screens.
    await firstTile.press('Space', { delay: 65 });
    assert.equal(await selected.count(), 0, 'Erneutes Aktivieren wählt die Karte ab');
    assert.equal(await marks.count(), 0);
    await checkPairColours(board, themesByWord);
    assert.equal(await firstTile.evaluate(el => getComputedStyle(el).boxShadow), idleShadow, 'Der Auswahlrahmen verschwindet beim Abwählen');
    await firstTile.press('Enter');
    assert.equal(await selected.textContent(), first[0], 'Enter markiert die Karte auch ohne Maus');
    await page.locator('#study-mode-write').click();
    await page.locator('#study-write-input').waitFor();
    assert.equal(await panel.isVisible(), false);
    await play.click();
    assert.equal(await selected.textContent(), first[0]);
    assert.equal(await marks.count(), 1, 'Die wiederaufgenommene Partie kennzeichnet die Auswahl');
    assert.ok((await feedback.innerText()).includes(first[0]), 'Auch nach der Rückkehr ist klar, welches Wort ausgewählt ist');
    await checkPairColours(board, themesByWord);
    await tapWord(answers.get(first[1]));
    assert.equal(await selected.count(), 0, 'Nach einem falschen Paar ist keine Karte mehr ausgewählt');
    assert.equal(await marks.count(), 0);
    assert.equal(await board.locator('.is-wrong').evaluateAll(tiles =>
      tiles.filter(el => getComputedStyle(el).borderTopStyle === 'dashed').length), 2, 'Beide falschen Kärtchen erhalten einen gestrichelten Rand');
    assert.equal(await lives.innerText(), '2', 'Ein falsches Paar kostet genau ein Leben');
    await page.locator('#study-mode-write').click();
    await page.locator('#study-write-input').waitFor();
    assert.equal(await panel.isVisible(), false);
    await play.click();
    assert.equal(await lives.innerText(), '2', 'Der Moduswechsel erhält die Partie');
    assert.deepEqual(await choices(), first);

    async function solveRound(words) {
      for (const word of words) {
        assert.ok(answers.has(word) && !solved.has(word), 'Jedes Vokabelpaar wird genau einmal gespielt');
        await tapWord(word);
        await tapWord(answers.get(word));
        assert.equal(await marks.count(), 0, 'Nach einem Treffer verschwindet die Markierung');
        solved.add(word);
      }
    }
    await solveRound(first);
    await panel.getByText('Runde 2', { exact: true }).waitFor();
    assert.equal(await board.locator('button:visible').count(), 2, 'Nur das letzte offene Paar wird neu ausgelegt');
    assert.equal(await lives.innerText(), '2');
    await page.waitForFunction(() => document.querySelector('#study-pairs-time').textContent !== '0:00');
    await solveRound(await choices());
    await page.locator('#study-pairs-panel[data-status="won"]').waitFor();
    assert.equal(solved.size, vocabulary.length);
    assert.equal(await restart.isVisible(), true);
    assert.equal(await page.locator('#study-pairs-result').evaluate(el => getComputedStyle(el).animationName), reduced ? 'none' : 'feedback-in');
    if (viewport.width >= 800) {
      const finishedAt = await timer.textContent();
      await delay(1100);
      assert.equal(await timer.textContent(), finishedAt, 'Die Zeit bleibt nach dem letzten Treffer stehen');
    }

    await restart.click();
    assert.equal(await lives.innerText(), '3');
    assert.equal(await round.innerText(), 'Runde 1');
    const [a, b] = await choices();
    for (const remaining of [2, 1, 0]) {
      await tapWord(a);
      await tapWord(answers.get(b));
      assert.equal(await lives.textContent(), String(remaining));
    }
    await page.locator('#study-pairs-panel[data-status="lost"]').waitFor();
    assert.equal(await restart.isVisible(), true);
    await page.locator('#study-mode-cards').click();
    assert.equal(await page.locator('#known-count').innerText(), '0');
    assert.equal(await page.locator('#missed-count').innerText(), '0');
    assert.match(await page.locator('.study-card-slot.is-active .study-front').innerText(), /Deutsch 0/);
    await page.locator('#study-close').click();
    await open.click();
    await play.click();
    assert.equal(await lives.innerText(), '3', 'Eine neue Lernsitzung beginnt mit allen Leben');
    await page.locator('#study-close').click();
    await page.waitForFunction(() => document.querySelector('#save-status').dataset.state === 'saved');
    assert.equal(db.study_history.size, 0, 'Die Paarejagd erzeugt keinen bewerteten Lerndurchgang');
    for (const card of vocabulary) assert.deepEqual(db.cards.get(card.id).data, card);
    if (viewport.width <= 760) await page.locator('#navigation-toggle').click();
    await page.locator('[data-view="tests"]').click();
    await page.locator('[data-exam-open="exam"]').click();
    await page.locator('[data-exam-practice]').click();
    await play.click();
    assert.equal(await board.locator('button:visible').count(), 4, 'Die Testrunde mischt zwei Stapel');
    await checkPairColours(board, { ...themesByWord, [other.front]: 'ion-blue-drift-silver', [other.back]: 'ion-blue-drift-silver' });
    await page.locator('#study-close').click();
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log(`PASS pairs game ${engine} ${viewport.width}x${viewport.height}`);
  } finally { await context.close(); }
}

async function verifySidebarNavigation(browser, origin, engine, viewport, reduced) {
  const library = structuredClone({...fixture, cards: fixture.cards.slice(0, 1)});
  library.folders.find(item => item.kind === 'exam').examDate = new Date().toLocaleDateString('sv-SE');
  const lesson = 'Leçon 1 (p. 178–184) · Vocabulaire et exercices';
  library.folders.push({id:'lesson', name:lesson, subjectId:'fr', parentId:'unit', position:0});
  const {page, context, errors, unexpected} = await setup(browser, origin, viewport, reduced, library.cards, library);
  const toggle = page.locator('#navigation-toggle'), sidebar = page.locator('#app-navigation');
  const mobile = viewport.width <= 760;
  const openDrawer = async () => {
    await toggle.press('Enter');
    assert.equal(await sidebar.getAttribute('aria-modal'), 'true');
    assert.ok(await focused(page.locator('#navigation-close')));
  };
  try {
    const movingAnchors = await page.evaluate(() => {
      const moving = selector => document.querySelector(selector).getAnimations().some(
        animation => animation.effect.getKeyframes().some(frame => frame.translate || frame.scale)
      );
      document.querySelector('[data-open-subject="fr"]').click();
      const incoming = moving('.subject-heading .subject-icon');
      document.querySelector('#go-back').click();
      return [incoming, moving('[data-open-subject="fr"] .subject-icon')];
    });
    assert.deepEqual(movingAnchors, [false, false], 'Navigation does not move or scale linked icons across the page.');
    if (mobile) {
      await openDrawer();
      const folderToggle = sidebar.locator('[data-sidebar-toggle="fr"]');
      // Measure the reachable target once the drawer has settled, without opening the folder.
      await folderToggle.tap({trial:true});
      const disclosure = await folderToggle.boundingBox();
      assert.ok(disclosure.width >= 44 && disclosure.height >= 44, 'The folder disclosure is a full-sized touch target.');
      await page.keyboard.press('Escape');
      assert.ok(await focused(toggle), 'Cancelling returns to the menu button.');
      await openDrawer();
    }
    const tile = page.locator('[data-open-subject="fr"]');
    const row = sidebar.locator('.sidebar-subject-row').filter({has: page.locator('[data-sidebar-subject="fr"]')});
    const colours = element => element.evaluate(node => {
      const style = getComputedStyle(node);
      return [style.backgroundColor, style.color];
    });
    assert.deepEqual(await colours(row), await colours(tile), 'The subject bar uses the exact library tile colours.');
    const subjectButton = row.locator('[data-sidebar-subject="fr"]');
    await subjectButton.press('Enter');
    await page.getByRole('heading', {level:1, name:'Französisch', exact:true}).waitFor();
    if (mobile) await openDrawer();
    assert.equal(await subjectButton.getAttribute('aria-current'), 'page');
    assert.equal(await row.evaluate(el => getComputedStyle(el).outlineStyle), 'none', 'No permanent frame around the current subject.');
    await subjectButton.focus();
    assert.ok(await subjectButton.evaluate(el => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none'), 'Keyboard focus is still visible.');
    await sidebar.locator('[data-sidebar-toggle="fr"]').press('Enter');
    await sidebar.locator('[data-view="tests"]').press('Enter');
    const title = page.getByRole('heading', {level:1, name:'Tests', exact:true});
    await title.waitFor();
    assert.ok(await focused(title), 'Choosing Tests moves keyboard focus to that page.');
    const today = page.locator('.exam-card .exam-date-badge[data-state="today"]');
    assert.equal((await today.innerText()).trim(), 'Heute');
    assert.ok(await today.evaluate(el => {
      const style = getComputedStyle(el);
      const [r, g, b] = style.backgroundColor.match(/\d+/g).map(Number);
      return r > 2 * g && r > 2 * b && style.boxShadow !== 'none';
    }), 'Today has its own red highlight.');
    if (mobile) await openDrawer();
    await sidebar.locator('[data-sidebar-toggle="fr"]').press('Enter');
    const branch = sidebar.locator('.sidebar-folder-list').filter({has: page.locator('[data-sidebar-folder="unit"]')});
    await branch.waitFor({state:'visible'});
    assert.equal(await branch.evaluate(list => getComputedStyle(list).borderLeftColor), (await colours(row))[0]);
    assert.ok(await row.locator('.subject-icon').isVisible());
    assert.equal(await sidebar.locator('#sidebar-subject-count').innerText(), String(library.subjects.length));
    const nested = branch.getByRole('button', {name:lesson, exact:true});
    assert.equal(await nested.getAttribute('title'), lesson);
    assert.ok(await nested.evaluate(el => {
      const label = el.querySelector('span');
      return el.scrollWidth <= el.clientWidth && label.getBoundingClientRect().height > parseFloat(getComputedStyle(el).lineHeight);
    }), 'Long folder titles use two lines within the sidebar.');
    assert.equal(await nested.locator('bdi').evaluate(range => range.getClientRects().length), 1, 'A page range stays on a single line.');
    await sidebar.locator('[data-sidebar-folder="unit"]').press('Enter');
    const folderTitle = page.getByRole('heading', {level:1, name:'Unterricht', exact:true});
    await folderTitle.waitFor();
    assert.ok(await focused(folderTitle), 'Opening a folder moves keyboard focus into its content.');
    if (!mobile) {
      await sidebar.locator('[data-sidebar-subject="fr"]').focus();
      await page.setViewportSize({width:600, height:740});
      await page.waitForFunction(() => document.querySelector('#app-navigation').inert);
      assert.ok(await focused(toggle), 'A collapsing sidebar hands focus to its visible opener.');
      await openDrawer();
      await page.setViewportSize(viewport);
      await page.waitForFunction(() => !document.querySelector('#app-navigation').hasAttribute('aria-modal'));
      assert.ok(await focused(toggle), 'Expanding the layout keeps focus when the mobile close button disappears.');
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log('PASS sidebar navigation', engine, viewport.width);
  } finally { await context.close(); }
}

async function verifyStudy(browser, origin, engine, viewport, reduced) {
  const { page, context, errors, unexpected, db } = await setup(browser, origin, viewport, reduced);
  try {
    if (cardCount > 100) {
      await page.locator('#library-search').fill('Deutsch');
      const matches = page.locator('details[data-search-card]');
      await matches.first().locator('summary').press('Enter');
      const firstPreview = matches.first().getByRole('button', {name:'Lernstapel öffnen'});
      await firstPreview.waitFor();
      const retained = await matches.nth(2).elementHandle();
      await page.locator('#library-search-more').press('Enter');
      assert.ok(await retained.evaluate(item => item.isConnected), 'Closed matches are retained as well');
      assert.ok(await firstPreview.isVisible(), 'Loading more matches preserves the expanded card.');
      assert.ok(await matches.nth(100).locator('summary').evaluate(node => node === document.activeElement), 'Keyboard focus moves to the first newly listed card.');
    }
    await page.locator('#library-search').fill('vetement theatre');
    const hit = page.locator('[data-search-card]');
    const hitSet = cardCount > 20 ? 'Weitere Karten' : 'Vokabeln';
    assert.equal(await hit.count(), 1);
    assert.match(await hit.innerText(), new RegExp(`Französisch / Unterricht / ${hitSet}`));
    assert.deepEqual(await hit.locator('.library-match-example mark').allTextContents(), ['vêtement', 'théâtre']);
    const search = page.locator('#library-search');
    await search.press('ArrowDown');
    assert.ok(await focused(hit.locator('summary')));
    await page.keyboard.press('ArrowUp');
    assert.ok(await focused(search));
    assert.equal(await search.inputValue(), 'vetement theatre');
    await hit.locator('summary').press('Enter');
    await hit.getByRole('button', { name: 'Lernstapel öffnen' }).waitFor();
    assert.ok((await hit.locator('dd').last().innerText()).includes('Un vêtement comme au théâtre.'));
    await hit.getByRole('button', { name: 'Lernstapel öffnen' }).click();
    await page.getByRole('heading', {name:hitSet,exact:true}).waitFor();
    for (const destination of ['Unterricht','Französisch','Bibliothek']) {
      await page.locator('#go-back').click();
      await page.getByRole('heading',{name:destination,exact:true}).waitFor();
      if (destination === 'Französisch') assert.equal(await page.locator('[data-open-folder="unit"] .folder-card-copy p').innerText(), '2 Lernstapel');
    }
    const sidebarToggle = page.locator('[data-sidebar-toggle="fr"]');
    if (viewport.width <= 760) await page.locator('#navigation-toggle').click();
    assert.equal(await page.locator('[data-sidebar-folder]').count(), 0);
    await sidebarToggle.press('Enter');
    assert.equal(await sidebarToggle.getAttribute('aria-expanded'), 'true');
    assert.equal(await page.locator('[data-sidebar-folder]').count(), 2);
    await sidebarToggle.press('Enter');
    assert.equal(await sidebarToggle.getAttribute('aria-expanded'), 'false');
    const branch = page.locator('#' + await sidebarToggle.getAttribute('aria-controls'));
    assert.ok(await branch.evaluate(list => list.inert), 'Closing folders immediately removes them from keyboard navigation.');
    await branch.locator('[data-sidebar-folder]').first().waitFor({state:'detached', timeout:2000});
    assert.equal(await page.locator('[data-sidebar-folder]').count(), 0);
    if (viewport.width <= 760) await page.keyboard.press('Escape');
    const navigation = await page.evaluate(() => {
      const samples = [];
      for (let round = 0; round < 12; round++) {
        for (const [selector, title] of [['[data-open-subject="fr"]', 'Französisch'], ['[data-open-folder="unit"]', 'Unterricht'], ['[data-quick-edit="vocab"]', 'Vokabeln'], ['#go-back', 'Unterricht'], ['#go-back', 'Französisch'], ['#go-back', 'Bibliothek']]) {
          const time = performance.now();
          document.querySelector(selector).click();
          if (document.querySelector('#content h1').textContent !== title) throw new Error('Navigation zeigte eine veraltete Ansicht.');
          samples.push(performance.now() - time);
        }
      }
      samples.sort((a, b) => a - b);
      return { p50: samples[Math.floor(samples.length / 2)], p95: samples[Math.floor(samples.length * .95)] };
    });
    await page.evaluate(() => {
      document.querySelector('[data-open-subject="fr"]').click();
      document.querySelector('[data-open-folder="unit"]').click();
      document.querySelector('[data-quick-edit="vocab"]').click();
    });
    assert.equal(await page.locator('.learning-progress-copy p').textContent(), 'Noch kein Ergebnis');
    const originalDeck = db.sets.get('vocab');
    const beginMs = await page.evaluate(() => { const time = performance.now(); document.querySelector('#start-study').click(); return performance.now() - time; });
    await page.evaluate(() => window.WortwerkRepository.flushLibraryWrites());
    assert.equal(db.sets.get('vocab'), originalDeck, 'Starting a round must not rewrite deck metadata.');
    assert.equal(await page.locator('html').getAttribute('data-card-theme'), 'ion-blue-drift-silver');
    const card = page.locator('.study-card-slot.is-active .study-card');
    for (const back of [true, false]) {
      if (!back) await card.press('Space');
      else if (viewport.width < 800) await card.tap();
      else await card.click();
      await page.locator(`.study-card-slot.is-active .study-card[aria-pressed="${back}"]`).waitFor();
      const flip = await card.evaluate(async button => {
        const faces = [...button.querySelectorAll('.study-face')];
        const animations = faces.flatMap(face => face.getAnimations());
        const visible = () => faces.map(face => getComputedStyle(face).visibility === 'visible');
        if (!animations.length) return { duration: 0, end: visible() };
        const duration = animations[0].effect.getTiming().duration;
        for (const animation of animations) animation.pause();
        await Promise.all(animations.map(animation => animation.ready));
        const samples = [.3, .7].map(fraction => {
          for (const animation of animations) animation.currentTime = duration * fraction;
          const face = faces.find(face => getComputedStyle(face).visibility === 'visible');
          const bounds = face.getBoundingClientRect();
          const clear = bounds.top >= document.querySelector('#study-progress-track').getBoundingClientRect().bottom
            && bounds.bottom <= document.querySelector('.study-controls').getBoundingClientRect().top;
          return { visible: visible(), tilt: Math.abs(new DOMMatrix(getComputedStyle(face).transform).m13), clear };
        });
        for (const animation of animations) animation.finish();
        return { duration, samples, end: visible() };
      });
      assert.equal(flip.duration, reduced ? 0 : 230, 'Full flip duration with production CSS units');
      if (!reduced) {
        assert.deepEqual(flip.samples.map(sample => sample.visible), [[back, !back], [!back, back]]);
        assert.ok(flip.samples.every(sample => sample.tilt > .1), 'Both halves rotate in 3D');
        assert.ok(flip.samples.every(sample => sample.clear), 'Drehung lässt Fortschritt und Bewertungstasten frei');
      }
      assert.deepEqual(flip.end, [!back, back], 'Only the correct face remains visible');
      assert.equal(await card.getAttribute('aria-pressed'), String(back));
    }
    if (!reduced) {
      const interrupted = await page.evaluate(async () => {
        const stage = document.querySelector('#study-stage');
        const active = () => stage.querySelector('.is-active .study-card');
        const interrupt = async element => {
          const [animation] = element.getAnimations();
          const finished = animation.finished;
          animation.cancel();
          await Promise.allSettled([finished]);
        };
        active().click();
        for (const face of active().querySelectorAll('.study-face')) {
          const [turn] = face.getAnimations();
          turn.pause();
          turn.currentTime = turn.effect.getTiming().duration * .3;
        }
        document.querySelector('#study-next').click();
        const leaving = stage.querySelector('.is-leaving .study-card-swipe-layer');
        const outgoingOpacity = getComputedStyle(leaving.querySelector('button')).opacity;
        const front = getComputedStyle(leaving.querySelector('.study-front'));
        const heldAngle = front.visibility === 'visible' && Math.abs(new DOMMatrix(front.transform).m13) > .1;
        const covered = getComputedStyle(active().querySelector('.study-card-inner')).opacity === '0';
        // Even if only the exit effect is interrupted, the group must settle.
        await interrupt(leaving);
        const settled = !stage.querySelector('.is-leaving') && !stage.getAnimations({ subtree: true }).length;
        const prepared = stage.querySelector('.is-stack .study-copy-main')?.textContent;
        document.querySelector('#study-prev').click();
        active().click();
        const revealed = !stage.querySelector('.is-leaving') && active().getAttribute('aria-pressed') === 'true';
        const faces = [...active().querySelectorAll('.study-face')];
        await interrupt(faces[1]);
        const visible = faces.map(face => getComputedStyle(face).visibility === 'visible');
        active().click();
        return { outgoingOpacity, heldAngle, covered, settled, prepared, revealed, visible };
      });
      assert.deepEqual(interrupted, {
        outgoingOpacity: '1', heldAngle: true, covered: true,
        settled: true, prepared: 'Deutsch 2', revealed: true, visible: [false, true]
      }, 'Abgebrochene Wechsel und Drehungen zeigen sofort die aktuelle Kartenseite');
    }
    const quick = await page.evaluate(() => {
      const active = () => document.querySelector('.study-card-slot.is-active .study-card');
      const read = () => ({ count: document.querySelectorAll('.study-card-slot.is-active').length, front: document.querySelector('.study-card-slot.is-active .study-copy-main').textContent, pressed: active().getAttribute('aria-pressed') });
      const exitLayer = () => document.querySelector('.is-leaving .study-card-swipe-layer');
      const exitDuration = () => exitLayer()?.getAnimations()[0]?.effect.getTiming().duration ?? 0;
      const ratingTilt = () => {
        const layer = exitLayer();
        if (!layer) return null;
        const [exit] = layer.getAnimations();
        exit.pause();
        exit.currentTime = exit.effect.getTiming().duration * .3;
        const style = getComputedStyle(layer);
        const matrix = new DOMMatrix(style.transform);
        const opacity = Number(style.opacity);
        const feedback = getComputedStyle(layer.querySelector('.study-feedback.is-visible'));
        const colors = [feedback.backgroundColor, feedback.color];
        exit.play();
        return { roll: Math.atan2(matrix.b, matrix.a) * 180 / Math.PI, depth: matrix.m13, slide: matrix.e / layer.offsetWidth, opacity, colors };
      };
      active().focus();
      for (let index = 0; index < 15; index++) active().click();
      const flips = read();
      document.querySelector('#study-next').click();
      const next = read();
      const forwardDuration = exitDuration();
      if (active() !== document.activeElement) throw new Error('Kartenfokus ging beim Wechsel verloren.');
      for (let index = 0; index < 8; index++) { document.querySelector('#study-next').click(); document.querySelector('#study-prev').click(); }
      document.querySelector('#study-prev').click();
      const back = read(), backDuration = exitDuration(), time = performance.now();
      document.querySelector('#answer-yes').click();
      const ratingDuration = exitDuration();
      const scoreMs = performance.now() - time;
      const rightTilt = ratingTilt();
      document.querySelector('#answer-yes').click();
      document.querySelector('#answer-no').click();
      return { flips, next, back, forwardDuration, backDuration, ratingDuration, rightTilt, leftTilt: ratingTilt(), scoreMs, current: read(), known: document.querySelector('#known-count').textContent, missed: document.querySelector('#missed-count').textContent, reviewed: document.querySelector('#study-progress-track').getAttribute('aria-valuenow') };
    });
    assert.equal(quick.flips.pressed, 'true');
    assert.equal(quick.flips.count, 1);
    assert.equal(quick.next.front, 'Deutsch 1');
    assert.equal(quick.next.pressed, 'false');
    assert.equal(quick.back.front, 'Deutsch 0');
    assert.deepEqual([quick.forwardDuration, quick.backDuration, quick.ratingDuration], reduced ? [0, 0, 0] : [160, 160, 700]);
    for (const [tilt, direction] of [[quick.rightTilt, 1], [quick.leftTilt, -1]]) {
      if (reduced) { assert.equal(tilt, null); continue; }
      const palette = direction === 1
        ? ['rgb(205, 246, 227)', 'rgb(5, 103, 73)']
        : ['rgb(255, 224, 228)', 'rgb(170, 35, 62)'];
      assert.deepEqual(tilt.colors, palette, 'Bewertungskarten behalten in beiden Modi die hellen Farben');
      assert.ok(tilt.roll * direction > 1 && tilt.roll * direction < 2, 'Die Bewertung kippt sanft in Wischrichtung');
      assert.ok(tilt.depth * direction > .02 && tilt.slide * direction > 0 && tilt.slide * direction < .2,
        'Die Karte neigt sich räumlich, solange sie noch fast vollständig sichtbar ist');
      assert.equal(tilt.opacity, 1);
    }
    assert.equal(quick.current.front, 'Deutsch 3');
    assert.equal(quick.known, '2');
    assert.equal(quick.missed, '1');
    assert.equal(quick.reviewed, '3');
    await page.keyboard.press(' ');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.locator('.study-card-slot.is-active .study-copy-main').first().textContent(), 'Deutsch 3');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // Emulation can resolve before the browser dispatches its media change event.
    await page.waitForFunction(() => window.__qaMotionPreference.reduce);
    assert.deepEqual(await page.locator('#study-stage').evaluate(element => element.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').map(animation => animation.constructor.name)), []);
    if (!reduced) {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.waitForFunction(() => !window.__qaMotionPreference.reduce);
    }
    const frames = await page.evaluate(() => new Promise(resolve => {
      const frameTimes = [], handlerTimes = [], started = performance.now();
      let previous, frame = 0, forward = true;
      const tick = now => {
        if (previous !== undefined) frameTimes.push(now - previous);
        previous = now;
        const time = performance.now();
        if (frame % 2 === 0) document.querySelector('.study-card-slot.is-active .study-card').click();
        if (frame % 8 === 0) {
          document.querySelector(forward ? '#study-next' : '#study-prev').click();
          forward = !forward;
        }
        handlerTimes.push(performance.now() - time);
        if (++frame < 48) return requestAnimationFrame(tick);
        const stats = values => { values.sort((a, b) => a - b); return { p50: values[Math.floor(values.length / 2)], p95: values[Math.floor(values.length * .95)], max: values.at(-1) }; };
        resolve({ frameIntervalsMs: stats(frameTimes), handlerMs: stats(handlerTimes), longTasks: window.__qaLongTasks.filter(entry => entry.start >= started).length, longTaskObserver: Boolean(globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask')) });
      };
      requestAnimationFrame(tick);
    }));
    assert.equal(await page.locator('.study-card-slot.is-active .study-copy-main').first().textContent(), 'Deutsch 3');
    const shuffle = page.locator('#shuffle-toggle');
    await page.mouse.move(0, 0);
    const restingBackground = await shuffle.evaluate(element => getComputedStyle(element).backgroundColor);
    if (viewport.width < 800) await shuffle.tap();
    else {
      await shuffle.press('Enter');
      assert.equal(await shuffle.evaluate(element => element.matches(':focus-visible')), true);
    }
    await page.mouse.move(0, 0);
    assert.equal(await shuffle.getAttribute('aria-pressed'), null);
    await page.waitForFunction(color => getComputedStyle(document.querySelector('#shuffle-toggle')).backgroundColor === color, restingBackground);
    assert.equal(await page.locator('#known-count').textContent(), '2');
    assert.equal(await page.locator('#missed-count').textContent(), '1');
    const mixedPosition = async () => [
      await page.locator('#study-progress-label').textContent(),
      await page.locator('#study-progress-track').getAttribute('aria-valuenow')
    ];
    assert.deepEqual(await mixedPosition(), ['Karte 4 von 20', '3'], 'Beim Mischen bleibt die Position in der Runde');
    await page.locator('#study-mode-write').click();
    await shuffle.click();
    assert.deepEqual(await mixedPosition(), ['Karte 4 von 20', '3'], 'Auch beim Schreiben bleibt die Position');
    await page.locator('#study-mode-cards').click();
    await page.evaluate(() => { for (let index = 0; index < 30 && document.querySelector('#study-complete').hidden; index++) document.querySelector('#answer-yes').click(); });
    assert.equal(await page.locator('#study-complete').getAttribute('hidden'), null);
    assert.equal(await page.locator('#result-unrated').textContent(), '0');
    assert.equal(await page.locator('#result-known').textContent(), '19', 'Die schon beantworteten Karten kommen nach dem Mischen nicht nochmals');
    assert.equal(await page.locator('#result-missed').textContent(), '1');
    await checkStudyViewport(page);
    await page.locator('#finish-study').click();
    assert.equal(await page.locator('#study-dialog').evaluate(dialog => dialog.open), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'start-study');
    assert.equal(await page.locator('.learning-progress-copy').getByRole('meter').getAttribute('aria-valuenow'), '95');
    await page.locator('#start-study').click();
    await page.evaluate(() => { document.querySelector('#answer-no').click(); for (let index = 0; index < 30 && document.querySelector('#study-complete').hidden; index++) document.querySelector('#answer-yes').click(); });
    assert.equal(await page.locator('#result-missed').textContent(), '1');
    await page.locator('#retry-missed').click();
    assert.equal(await page.locator('#known-count').textContent(), '0');
    assert.equal(await page.locator('#missed-count').textContent(), '0');
    assert.equal(await page.locator('#study-progress-label').textContent(), 'Karte 1 von 1');
    await page.locator('#answer-yes').click();
    assert.equal(await page.locator('#result-known').textContent(), '1');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#study-dialog').evaluate(dialog => dialog.open), false);
    await page.locator('#go-back').click();
    const tile = page.locator('[data-open-set="vocab"]');
    assert.equal(await tile.getByRole('meter').getAttribute('aria-valuenow'), '95', '19 von 20 Karten im letzten ganzen Durchgang, auch nach Wiederholung der einen falschen Karte');
    await tile.locator('[data-quick-study]').click();
    await page.locator('#answer-no').click();
    await page.locator('#study-close').click();
    assert.equal(await tile.getByRole('meter').getAttribute('aria-valuenow'), '95', 'Eine angefangene Runde ersetzt den letzten Abschluss nicht');
    await page.waitForFunction(() => document.querySelector('#save-status').dataset.state === 'saved');
    await page.reload();
    await page.getByRole('heading', { name: 'Bibliothek', exact: true }).waitFor();
    if (viewport.width <= 760) await page.locator('#navigation-toggle').click();
    await page.locator('[data-view="tests"]').click();
    await page.locator('[data-exam-open="exam"]').click();
    assert.equal(await tile.getByRole('meter').getAttribute('aria-valuenow'), '95', 'Ergebnis im Test nach dem Neuladen');
    await verifyImportAndLogout(page, db);
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'Horizontales Überlaufen');
    console.log(`PASS study ${engine} ${viewport.width}x${viewport.height} ${reduced ? 'reduce' : 'normal'} ${JSON.stringify({ cards: cardCount, navigationHandlerMs: navigation, beginMs, scoreMs: quick.scoreMs, frames })}`);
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
      const screens = { desktop: [{ width: 1418, height: 697 }, false], phone: [{ width: 390, height: 740 }, false], compact: [{ width: 320, height: 568 }, true] };
      for (const name of (process.env.QA_SCREENS || 'desktop,phone,compact').split(',')) {
        assert.ok(screens[name], `Unbekannte Bildschirmgrösse: ${name}`);
        const [viewport, reduced] = screens[name];
        if (name === 'desktop') await verifyDeckSizes(browser, server.origin, engine);
        await verifyEnglishVerbs(browser, server.origin, engine, viewport, reduced);
        await verifyEnglishVocabulary(browser, server.origin, engine, viewport, reduced);
        await verifyStudyOverflow(browser, server.origin, engine, viewport, reduced);
        await verifyVerbBack(browser, server.origin, engine, viewport, reduced);
        await verifyWrittenStudy(browser, server.origin, engine, viewport, reduced);
        await verifySidebarNavigation(browser, server.origin, engine, viewport, reduced);
        await verifyPairs(browser, server.origin, engine, viewport, reduced);
        await verifyStudy(browser, server.origin, engine, viewport, reduced);
      }
    } finally { await browser.close(); }
  }
} finally {
  if (server) { server.child.kill(); await once(server.child, 'exit'); }
}
