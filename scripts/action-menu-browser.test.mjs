/**
 * Optional browser regressions for the action menus. Runs a local Vite fixture;
 * production services are never contacted.
 * PLAYWRIGHT_MODULE=/path/to/playwright node scripts/action-menu-browser.test.mjs
 * Optional: PLAYWRIGHT_CHROMIUM_EXECUTABLE, QA_ENGINES=chromium, QA_SCREENSHOT_DIR.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdir } from 'node:fs/promises';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright'); }
catch { throw new Error('Browserprüfung benötigt ein separat installiertes Playwright. Setze PLAYWRIGHT_MODULE auf dessen Modulpfad.'); }
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const backend = process.env.QA_BACKEND_ORIGIN || 'https://menu-fixture.supabase.invalid';
const storageKey=`sb-${new URL(backend).hostname.split('.')[0]}-auth-token`;
const user = { id: '212c8ce0-d613-4864-a588-98da450ca3e3', email: 'menu-qa@example.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: { provider: 'google' }, user_metadata: {} };
const expires = Math.floor(Date.now() / 1000) + 3600;
const session = {
  user, access_token: `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ sub: user.id, exp: expires, role: 'authenticated' })).toString('base64url')}.c2ln`,
  refresh_token: 'fixture', expires_in: 3600, expires_at: expires, token_type: 'bearer'
};
const subjects = [['fr','Französisch','#7D9DBD','🇫🇷'],['bio','Biologie','#86A48B','🧬'],['en','Englisch','#C98B6B','🇬🇧'],['geo','Geografie','#B59BC9','🌍']];
const fixture = {
  subjects: subjects.map(([id,name,color,emoji],position) => ({ id, name, color, emoji, position })),
  folders: [
    { id: 'unit', subjectId: 'fr', name: 'Unité 4', parentId: null, position: 0, color: '#7D9DBD' },
    { id: 'verbs', subjectId: 'fr', name: 'Verben', parentId: null, position: 1, color: '#C98B6B' },
    { id: 'test', subjectId: 'fr', parentId: null, name: 'Vokabeltest', kind: 'exam', examDate: '2027-01-15', examSetIds: ['extra'], position: 2 }
  ],
  sets: [
    { id: 'vocab', subjectId: 'fr', folderId: null, name: 'Vokabeln', position: 0 },
    { id: 'extra', subjectId: 'fr', folderId: null, name: 'Im Restaurant', position: 1 },
    { id: 'cell', subjectId: 'bio', folderId: null, name: 'Zellbiologie', position: 0 }
  ],
  cards: [
    { id: 'card-1', setId: 'vocab', front: 'das Haus', back: 'la maison', position: 0 },
    { id: 'card-2', setId: 'extra', front: 'die Rechnung', back: "l'addition", position: 0 }
  ],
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

async function setup(browser, origin, { viewport = { width: 1280, height: 800 }, reduced = false, appearance = 'light', touch = false } = {}) {
  const engine = browser.browserType().name();
  const context = await browser.newContext({ viewport, colorScheme: appearance, hasTouch: touch, isMobile: touch && engine !== 'firefox',
    reducedMotion: reduced ? 'reduce' : 'no-preference', deviceScaleFactor: process.env.QA_SCREENSHOT_DIR ? 2 : 1 });
  const db = Object.fromEntries(Object.entries(fixture).map(([table, records]) => [table, new Map(records.map(data => [data.id, toRow(structuredClone(data))]))]));
  const errors = [];
  await context.addInitScript(({ session, storageKey }) => {
    localStorage.setItem(storageKey, JSON.stringify(session));
    localStorage.setItem('lernkarten-appearance-v1', 'system');
  }, { session, storageKey });
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin === origin && !url.pathname.startsWith('/_vercel/')) return route.continue();
    if (url.origin !== backend) return route.fulfill({ status: 200, body: '' });
    if (request.method() === 'OPTIONS') return route.fulfill(json(null));
    if (url.pathname === '/auth/v1/user') return route.fulfill(json(user));
    if (url.pathname === '/rest/v1/rpc/organise_library') {
      for (const [table, changes] of Object.entries(request.postDataJSON().p_changes)) for (const change of changes) {
        const row = db[table].get(change.id);
        db[table].set(change.id, { ...row, data: { ...row.data, ...change } });
      }
      return route.fulfill(json(null));
    }
    if (url.pathname === '/rest/v1/rpc/save_library_organisation_rows') {
      const { p_table, p_rows } = request.postDataJSON();
      for (const { row } of p_rows) db[p_table].set(row.id, row);
      return route.fulfill(json(null));
    }
    const table = url.pathname.split('/').at(-1);
    if (!db[table]) return route.fulfill(json([]));
    if (request.method() !== 'GET') return route.fulfill(json(null));
    const rows = url.searchParams.get('id')?.startsWith('gt.') || Number(url.searchParams.get('offset')) ? [] : [...db[table].values()];
    return route.fulfill({ ...json(rows), headers: { ...json(rows).headers, 'content-range': rows.length ? `0-${rows.length - 1}/*` : '*/*' } });
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  await page.getByRole('heading', { name: 'Bibliothek', exact: true }).waitFor();
  const shot = async name => {
    if (!process.env.QA_SCREENSHOT_DIR) return;
    await mkdir(process.env.QA_SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({ path: resolve(process.env.QA_SCREENSHOT_DIR, `${name}.png`) });
  };
  return { page, context, errors, db, shot };
}

const menu = page => page.locator('[data-menu-open] > .action-menu');
const submenu = page => page.locator('[data-menu-open] .menu-group > .action-menu[data-state="open"]');
const settled = locator => locator.evaluate(async panel => { await Promise.allSettled(panel.getAnimations().map(animation => animation.finished)); });
const noMenu = page => page.waitForFunction(() => !document.querySelector('.action-menu[data-state]'));
const activeLabel = page => page.evaluate(() => document.activeElement.querySelector('.menu-label')?.textContent ?? null);

async function verifyPointer(browser, origin, appearance) {
  const engine = browser.browserType().name();
  const { page, context, errors, db, shot } = await setup(browser, origin, { appearance });
  try {
    const tile = page.locator('[data-open-subject="fr"]');
    const box = await tile.boundingBox();
    const point = { x: Math.round(box.x + 60), y: Math.round(box.y + 70) };
    await page.mouse.click(point.x, point.y, { button: 'right' });
    await settled(menu(page));
    let bounds = await menu(page).boundingBox();
    assert.ok(Math.abs(bounds.x - point.x) <= 1 && Math.abs(bounds.y - point.y) <= 1, 'The menu opens at the pointer.');
    assert.equal(await menu(page).locator('> .menu-separator').count(), 1);
    await shot(`${engine}-${appearance}-fach`);

    // Another context click moves the menu, a plain click only dismisses it.
    await page.mouse.click(point.x + 20, point.y + 180 > 790 ? point.y : point.y - 40, { button: 'right' });
    await settled(menu(page));
    assert.ok(Math.abs((await menu(page).boundingBox()).x - point.x - 20) <= 1);
    await page.mouse.click(box.x + 20, box.y + box.height - 12);
    await noMenu(page);
    assert.equal(await page.locator('#content h1').innerText(), 'Bibliothek', 'Dismissing a menu does not open the tile.');

    // Hover opens the submenu. A diagonal path towards it keeps it open.
    await page.mouse.click(point.x, point.y, { button: 'right' });
    const row = menu(page).getByRole('menuitem', { name: 'Verschieben' });
    const rowBox = await row.boundingBox();
    await page.mouse.move(rowBox.x + 60, rowBox.y + rowBox.height / 2);
    await submenu(page).waitFor();
    await settled(submenu(page));
    const subBox = await submenu(page).boundingBox();
    assert.ok(subBox.x >= rowBox.x + rowBox.width - 10, 'The submenu sits beside its row.');
    await page.mouse.move(subBox.x + 30, subBox.y + subBox.height - 12, { steps: 12 });
    await delay(260);
    assert.equal(await activeLabel(page), 'Position wählen …');
    await shot(`${engine}-${appearance}-untermenue`);
    const deleteBox = await menu(page).locator('> .danger-action').boundingBox();
    await page.mouse.move(deleteBox.x + 20, deleteBox.y + 12, { steps: 4 });
    await delay(320);
    assert.equal(await submenu(page).count(), 0, 'Resting on another row folds the submenu away.');
    assert.equal(await activeLabel(page), 'Fach löschen');
    await row.click();
    await submenu(page).getByRole('menuitem', { name: 'Ans Ende' }).click();
    await page.waitForFunction(() => document.querySelector('.subject-card:last-of-type')?.dataset.openSubject === 'fr');
    await page.waitForFunction(() => !document.querySelector('#content').inert);
    assert.equal([...db.subjects.values()].sort((a, b) => a.data.position - b.data.position).at(-1).id, 'fr');

    // Decks: a quick move into a folder of the same subject.
    await page.locator('[data-open-subject="fr"]').click();
    const deck = page.locator('[data-open-set="vocab"]');
    await deck.click({ button: 'right', position: { x: 120, y: 30 } });
    await menu(page).getByRole('menuitem', { name: 'Verschieben' }).click();
    assert.deepEqual(await submenu(page).locator('.menu-label').allTextContents(), ['Unité 4', 'Verben', 'Anderer Speicherort …']);
    await settled(submenu(page));
    await shot(`${engine}-${appearance}-lernstapel`);
    await submenu(page).getByRole('menuitem', { name: 'Verben' }).click();
    await page.waitForFunction(() => !document.querySelector('#content').inert && !document.querySelector('[data-open-set="vocab"]'));
    assert.equal(db.sets.get('vocab').data.folderId, 'verbs');

    await page.locator('[data-view="tests"]').first().click();
    await page.locator('.exam-card').click({ button: 'right', position: { x: 90, y: 60 } });
    assert.equal(await menu(page).locator('> .menu-item').count(), 5);
    await settled(menu(page));
    await shot(`${engine}-${appearance}-test`);
    await page.keyboard.press('Escape');
    await page.locator('[data-exam-open]').click();
    const manage = page.locator('.management-menu > .menu-trigger');
    await manage.click();
    await settled(menu(page));
    bounds = await menu(page).boundingBox();
    const button = await manage.boundingBox();
    assert.ok(bounds.y >= button.y + button.height && Math.abs(bounds.x + bounds.width - button.x - button.width) <= 1, 'A menu button anchors its menu.');
    await manage.click();
    await noMenu(page);
    assert.deepEqual(errors, []);
    console.log('PASS pointer, submenus and quick moves', engine, appearance);
  } finally { await context.close(); }
}

async function verifyEdges(browser, origin) {
  const engine = browser.browserType().name();
  const viewport = { width: 1000, height: 420 };
  const { page, context, errors } = await setup(browser, origin, { viewport });
  try {
    for (const tile of await page.locator('.subject-card').all()) {
      await tile.scrollIntoViewIfNeeded();
      const box = await tile.boundingBox();
      for (const [x, y] of [[4, 4], [box.width - 4, 4], [4, box.height - 4], [box.width - 4, box.height - 4]]) {
        const at = { x: box.x + x, y: Math.max(70, Math.min(viewport.height - 3, box.y + y)) };
        if (!await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('.subject-card')), at)) continue;
        await page.mouse.click(at.x, at.y, { button: 'right' });
        await settled(menu(page));
        await menu(page).getByRole('menuitem', { name: 'Verschieben' }).click();
        await settled(submenu(page));
        for (const panel of [menu(page), submenu(page)]) {
          const bounds = await panel.boundingBox();
          assert.ok(bounds.x >= 7 && bounds.y >= 7 && bounds.x + bounds.width <= viewport.width - 7 && bounds.y + bounds.height <= viewport.height - 7,
            `A menu stays on screen: ${JSON.stringify(bounds)}`);
        }
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
        await noMenu(page);
      }
    }
    assert.deepEqual(errors, []);
    console.log('PASS screen edges', engine);
  } finally { await context.close(); }
}

async function verifyKeyboard(browser, origin, reduced) {
  const engine = browser.browserType().name();
  const { page, context, errors, shot } = await setup(browser, origin, { reduced, appearance: 'dark' });
  try {
    const tile = page.locator('[data-open-subject="bio"]');
    await tile.press('Shift+F10');
    assert.equal(await activeLabel(page), 'Fach bearbeiten');
    await page.keyboard.press('ArrowUp');
    assert.equal(await activeLabel(page), 'Fach löschen');
    await page.keyboard.press('Home');
    await page.keyboard.press('v');
    assert.equal(await activeLabel(page), 'Verschieben');
    await page.keyboard.press('ArrowRight');
    assert.equal(await activeLabel(page), 'An den Anfang');
    await settled(submenu(page));
    await shot(`${engine}-tastatur`);
    await page.keyboard.press('ArrowLeft');
    assert.equal(await activeLabel(page), 'Verschieben');
    await page.keyboard.press('Enter');
    assert.equal(await activeLabel(page), 'An den Anfang');
    await page.keyboard.press('Escape');
    assert.equal(await activeLabel(page), 'Verschieben', 'Escape closes one level at a time.');
    const closing = await page.evaluate(async () => {
      const panel = document.querySelector('[data-menu-open] > .action-menu');
      panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      const durations = panel.getAnimations().map(animation => animation.effect.getTiming().duration);
      await new Promise(resolve => setTimeout(resolve, 0));
      return { durations, state: panel.dataset.state ?? null };
    });
    if (reduced) assert.deepEqual(closing, { durations: [], state: null }, 'Reduced motion closes the menu at once.');
    else assert.ok(closing.durations.length && closing.durations.every(value => value >= 130 && value <= 200), JSON.stringify(closing));
    await noMenu(page);
    assert.ok(await tile.locator('.menu-trigger').evaluate(node => node === document.activeElement));
    await tile.press('Shift+F10');
    await page.keyboard.press('Tab');
    await noMenu(page);

    // A reopened menu survives the end of the earlier closing transition.
    const trigger = tile.locator('.menu-trigger');
    await trigger.click(); await trigger.click(); await trigger.click();
    await delay(300);
    assert.equal(await menu(page).getAttribute('data-state'), 'open');
    assert.equal(await menu(page).evaluate(panel => getComputedStyle(panel).opacity), '1');
    assert.deepEqual(errors, []);
    console.log('PASS keyboard and interrupted motion', engine, reduced ? 'reduced' : 'normal');
  } finally { await context.close(); }
}

async function verifyTouch(browser, origin, appearance) {
  const viewport = { width: 390, height: 740 };
  const { page, context, errors, shot } = await setup(browser, origin, { viewport, touch: true, appearance });
  try {
    const device = await context.newCDPSession(page);
    const box = await page.locator('[data-open-subject="bio"]').boundingBox();
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    await delay(450);
    await device.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await settled(menu(page));
    await delay(50);
    for (const item of await menu(page).locator('> .menu-item, > .menu-group > .menu-item').all()) assert.ok((await item.boundingBox()).height >= 44, 'Touch rows are at least 44px high.');
    const row = menu(page).getByRole('menuitem', { name: 'Verschieben' });
    await row.tap();
    await submenu(page).waitFor();
    await settled(submenu(page));
    const bounds = await submenu(page).boundingBox(), rowBox = await row.boundingBox();
    assert.ok(bounds.x >= 7 && bounds.x + bounds.width <= viewport.width - 7);
    assert.ok(bounds.y >= rowBox.y + rowBox.height - 1 || bounds.y + bounds.height <= rowBox.y + 1, 'The opening row stays visible.');
    await shot(`touch-${appearance}`);
    await row.tap();
    await page.waitForFunction(() => !document.querySelector('.menu-group > .action-menu[data-state]'));
    await page.touchscreen.tap(box.x + 20, box.y + 20);
    await noMenu(page);
    assert.equal(await page.locator('#content h1').innerText(), 'Bibliothek');
    assert.deepEqual(errors, []);
    console.log('PASS touch', appearance);
  } finally { await context.close(); }
}

const server = await startServer();
try {
  for (const engine of (process.env.QA_ENGINES || 'chromium,webkit').split(',')) {
    const browser = await playwright[engine].launch(engine === 'chromium' && process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {});
    try {
      for (const appearance of ['light', 'dark']) await verifyPointer(browser, server.origin, appearance);
      await verifyEdges(browser, server.origin);
      for (const reduced of [false, true]) await verifyKeyboard(browser, server.origin, reduced);
      if (engine === 'chromium') for (const appearance of ['light', 'dark']) await verifyTouch(browser, server.origin, appearance);
    } finally { await browser.close(); }
  }
} finally { server.child.kill(); }
