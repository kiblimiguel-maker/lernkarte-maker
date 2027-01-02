/**
 * Optional Tests-area browser regressions. Runs a local Vite fixture with all
 * external traffic mocked; Google OAuth and production accounts are never used.
 * PLAYWRIGHT_MODULE=/path/to/playwright node scripts/exams-browser.test.mjs
 * Optional: PLAYWRIGHT_CHROMIUM_EXECUTABLE, QA_ENGINES=chromium.
 */
import assert from 'node:assert/strict';
import { DONATIONS_ENABLED } from '../donation-values.mjs';
import { applyFixtureCardChanges } from './card-write-fixture.mjs';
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
const backend = process.env.QA_BACKEND_ORIGIN || 'https://exam-fixture.supabase.invalid';
const storageKey=`sb-${new URL(backend).hostname.split('.')[0]}-auth-token`;
const user = { id: '212c8ce0-d613-4864-a588-98da450ca3e3', email: 'exam-qa@example.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: { provider: 'google' }, user_metadata: {} };
const expires = Math.floor(Date.now() / 1000) + 3600;
const session = {
  user, access_token: `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ sub: user.id, exp: expires, role: 'authenticated' })).toString('base64url')}.c2ln`,
  refresh_token: 'fixture', expires_in: 3600, expires_at: expires, token_type: 'bearer'
};
const fixture = {
  subjects: [
    { id: 'fr', name: 'Französisch', color: '#7D9DBD', emoji: '🇫🇷', position: 0 },
    { id: 'bio', name: 'Biologie', color: '#86A48B', emoji: '🧬', position: 1 }
  ],
  folders: [{ id: 'unit', subjectId: 'fr', name: 'Unterricht', parentId: null, position: 0, color: '#7D9DBD' }],
  sets: [
    { id: 'vocab', subjectId: 'fr', folderId: 'unit', name: 'Vokabeln', position: 0 },
    { id: 'extra', subjectId: 'fr', folderId: null, name: 'Weitere Karten', position: 1 },
    { id: 'cell', subjectId: 'bio', folderId: null, name: 'Zellbiologie', position: 0 }
  ],
  cards: [
    { id: 'card-home', setId: 'vocab', front: 'das Haus', back: 'la maison', position: 0, correctCount: 0, incorrectCount: 0 },
    { id: 'card-word', setId: 'extra', front: 'das Wort', back: 'le mot', position: 0, correctCount: 0, incorrectCount: 0 },
    { id: 'card-cell', setId: 'cell', front: 'Zellkern', back: 'Enthält Erbinformation', position: 0, correctCount: 0, incorrectCount: 0 }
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

async function setup(browser, origin, viewport, reduced, colorScheme, library = fixture) {
  const context = await browser.newContext({ viewport, isMobile: viewport.width < 800, hasTouch: viewport.width < 800, colorScheme, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const db = Object.fromEntries(Object.entries(library).map(([table, records]) => [table, new Map(records.map(data => [data.id, toRow(structuredClone(data))]))]));
  const errors = [], unexpected = [];
  let failFolderWrite = false, failOrganisationWrite = false;
  let pendingOrganisationWrite;
  await context.addInitScript(({session,storageKey}) => {
    localStorage.setItem(storageKey, JSON.stringify(session));
    localStorage.setItem('lernkarten-appearance-v1', 'system');
  }, {session,storageKey});
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin === origin && url.pathname.startsWith('/_vercel/')) return route.fulfill({status:200,body:''});
    if (url.origin === origin) return route.continue();
    if (url.hostname === 'va.vercel-scripts.com') return route.fulfill({ status: 200, body: '' });
    if (url.origin !== backend) { unexpected.push(`${url.origin}${url.pathname}`); return route.abort(); }
    if (request.method() === 'OPTIONS') return route.fulfill(json(null));
    if (url.pathname === '/auth/v1/user') return route.fulfill(json(user));
    if (url.pathname === '/rest/v1/rpc/organise_library') {
      if (pendingOrganisationWrite) await pendingOrganisationWrite;
      if(failOrganisationWrite){failOrganisationWrite=false;return route.fulfill({...json({message:'Isolated move failure'}),status:500});}
      const {p_changes}=request.postDataJSON();
      for(const [table,changes] of Object.entries(p_changes))for(const change of changes){const current=db[table].get(change.id);const row={...current,data:{...current.data,...change}};if(change.subjectId)row.subject_id=change.subjectId;if(table==='sets')row.folder_id=change.folderId||null;db[table].set(row.id,row);}
      return route.fulfill(json(null));
    }
    if (url.pathname === '/rest/v1/rpc/save_card_changes') {
      const error = applyFixtureCardChanges(db.cards, user.id, request.postDataJSON());
      return route.fulfill({ ...json(error), status: error ? 409 : 200 });
    }
    if (url.pathname === '/rest/v1/rpc/save_library_organisation_rows') {
      const { p_table, p_rows } = request.postDataJSON();
      if (p_table === 'folders' && failFolderWrite) { failFolderWrite=false;return route.fulfill({ ...json({message:'Isolated save failure'}),status:500 }); }
      assert.ok(db[p_table], 'Unbekannte Tabelle in der isolierten Speicherung');
      for (const { row } of p_rows) db[p_table].set(row.id, row);
      return route.fulfill(json(null));
    }
    const table = url.pathname.split('/').at(-1);
    if (!db[table]) { unexpected.push(url.pathname); return route.fulfill({ ...json({ message: 'Unknown fixture endpoint' }), status: 404 }); }
    if (request.method() === 'POST') {
      if (table === 'folders' && failFolderWrite) { failFolderWrite=false;return route.fulfill({ ...json({message:'Isolated save failure'}),status:500 }); }
      const rows = request.postDataJSON();
      for (const row of Array.isArray(rows) ? rows : [rows]) db[table].set(row.id, row);
      return route.fulfill(json(null));
    }
    if (request.method() === 'DELETE') {
      const ids = (url.searchParams.get('id') || '').replace(/^in\.\(/, '').replace(/\)$/, '').split(',');
      ids.forEach(id => db[table].delete(id));
      return route.fulfill(json(null));
    }
    const idFilter = url.searchParams.get('id') || '';
    const cursor = idFilter.startsWith('gt.') ? idFilter.slice(3) : '';
    const requested = idFilter.startsWith('in.(') ? new Set(idFilter.slice(4, -1).split(',')) : null;
    const offset = Number(url.searchParams.get('offset') || 0), limit = Number(url.searchParams.get('limit') || 500);
    const rows = [...db[table].values()].filter(row => (!cursor || row.id > cursor) && (!requested || requested.has(row.id)))
      .sort((a, b) => a.id.localeCompare(b.id)).slice(offset, offset + limit);
    return route.fulfill({ ...json(rows), headers: { ...json(rows).headers, 'content-range': rows.length ? `0-${rows.length - 1}/*` : '*/*' } });
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  await page.getByRole('heading', { name: 'Bibliothek', exact: true }).waitFor();
  const pauseOrganisationWrites = () => {
    let resume;
    pendingOrganisationWrite = new Promise(resolve => {resume=resolve;});
    return () => {pendingOrganisationWrite=null;resume();};
  };
  return { page, context, errors, unexpected, db, rejectFolderOnce:()=>{failFolderWrite=true;}, rejectOrganisationOnce:()=>{failOrganisationWrite=true;}, pauseOrganisationWrites };
}

async function dragToTile(page,context,source,target,touch,fraction=.5,{beforeRelease,cancel=false}={}) {
  await source.scrollIntoViewIfNeeded();
  const point=async (element,at)=>{
    const box=await element.boundingBox();
    assert.ok(box);
    return {x:box.x+box.width*at,y:box.y+box.height*at};
  };
  const start=await point(source,.5);
  if(touch){
    const device=await context.newCDPSession(page);
    try{
      const send=(type,point)=>device.send('Input.dispatchTouchEvent',{type,touchPoints:point?[point]:[]});
      await send('touchStart',start);
      await page.locator('body.is-organising').waitFor();
      if (await target.getAttribute('id') === 'go-back') {
        const center = await point(target, fraction);
        const reachable = await target.evaluate((button, {x, y}) => button.contains(document.elementFromPoint(x, y)), center);
        if (!reachable) {
          // Hold the finger at the upper edge until the arrow clears the sticky header.
          await send('touchMove', {x: center.x, y: 3});
          await page.waitForFunction(() => window.scrollY === 0);
        }
      }
      await send('touchMove',await point(target,fraction));
      await target.and(page.locator('.drop-over')).waitFor();
      await beforeRelease?.();
      await send(cancel?'touchCancel':'touchEnd');
    }finally{await device.detach();}
  }else{
    await page.mouse.move(start.x,start.y);
    await page.mouse.down();
    await page.mouse.move(start.x+12,start.y);
    await page.locator('body.is-organising').waitFor();
    const end=await point(target,fraction);
    await page.mouse.move(end.x,end.y,{steps:4});
    await target.and(page.locator('.drop-over')).waitFor();
    await beforeRelease?.();
    if(cancel)await page.keyboard.press('Escape');
    await page.mouse.up();
  }
}

async function verifyExamPractice(browser, origin, engine) {
  const {page, context, db, errors, unexpected} = await setup(browser, origin, {width: 1366, height: 768}, true, 'dark');
  const exam = {id:'practice-exam', kind:'exam', subjectId:'fr', name:'Französischprüfung', examDate:'2027-05-10', examSetIds:['vocab','extra']};
  db.folders.set(exam.id,toRow(exam));
  for(const [key,cardThemeId,frenchSpeechSide] of [['vocab','graphite','front'],['extra','sky-mint-graphite','off']]) {
    db.sets.set(key,toRow({...db.sets.get(key).data,cardThemeId,frenchSpeechSide,lastFullRound:{known:1,cardCount:2}}));
  }
  for(const row of db.cards.values()) Object.assign(row.data,{incorrectCount:1,attemptCount:1});
  db.cards.set('known',toRow({id:'known',setId:'vocab',front:'ja',back:'oui',correctCount:1,incorrectCount:1,attemptCount:2,lastReviewedAt:'2026-11-25T10:00:00Z',nextReviewAt:'2026-11-26T10:00:00Z'}));
  const originalSession = {id:'regular-session',setId:'vocab',startedAt:'2026-11-26T09:00:00Z',cardIds:['known','card-home'],results:[true,null],index:1};
  db.study_sessions.set(originalSession.id,toRow(originalSession));
  async function openExam() {
    await page.reload();
    await page.getByRole('heading',{name:'Bibliothek',exact:true}).waitFor();
    await page.locator('[data-view="tests"]').click();
    await page.locator('[data-exam-open="practice-exam"]').click();
  }
  try {
    await openExam();
    const start = page.locator('[data-exam-practice]');
    assert.match(await start.innerText(),/\(2\)/);
    await start.click();
    const active = page.locator('.study-card-slot.is-active');
    assert.equal(await active.getAttribute('data-card-theme'),'graphite');
    assert.equal(await page.locator('#study-speech-toolbar').isVisible(),true);
    assert.match(await active.innerText(),/das Haus/);
    await page.locator('#answer-yes').click();
    assert.equal(await active.getAttribute('data-card-theme'),'sky-mint-graphite');
    assert.equal(await page.locator('#study-speech-toolbar').isVisible(),false);
    assert.match(await active.innerText(),/das Wort/);
    await page.locator('#answer-no').click();
    assert.equal(await page.locator('#score-value').innerText(),'50%');
    await page.locator('#retry-missed').click();
    assert.match(await active.innerText(),/das Wort/);
    await page.locator('#answer-yes').click();
    await page.locator('#finish-study').click();
    assert.equal(await start.isDisabled(),true);
    await page.evaluate(() => window.WortwerkRepository.flushLibraryWrites());
    assert.equal(db.study_history.size,0);
    assert.deepEqual([...db.study_sessions.values()].map(row=>row.data),[originalSession]);
    for(const key of exam.examSetIds) assert.deepEqual(db.sets.get(key).data.lastFullRound,{known:1,cardCount:2});
    assert.equal(db.sets.size,3);
    assert.equal(db.cards.get('card-cell').data.attemptCount,1);
    await openExam();
    assert.equal(await start.isDisabled(),true,'Corrected cards stay out of the practice pool after reloading.');
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log(`PASS mixed exam practice ${engine}: latest answers, source themes and speech, retry and preserved full rounds and sessions`);
  } finally { await context.close(); }
}

async function verifyExamOrder(browser,origin,engine,touch){
  const viewport=touch?{width:390,height:740}:{width:1366,height:768};
  const {page,context,db,errors,unexpected,rejectFolderOnce}=await setup(browser,origin,viewport,false,'light');
  const exam={id:'sort-exam',kind:'exam',subjectId:'fr',name:'Testreihenfolge',examDate:'2027-05-10',examSetIds:['vocab']};
  db.folders.set(exam.id,toRow(exam));
  db.sets.set('extra',toRow({...db.sets.get('extra').data,folderId:exam.id}));
  async function reopen(){
    await page.reload();
    await page.locator('[data-open-subject="fr"]').waitFor();
    if(touch)await page.locator('#navigation-toggle').click();
    await page.locator('[data-view="tests"]').click();
    await page.locator('[data-exam-open="sort-exam"]').click();
    await page.locator('.exam-detail').waitFor();
  }
  try{
    await reopen();
    const cards=page.locator('.exam-detail [data-open-set]');
    const ids=()=>cards.evaluateAll(items=>items.map(item=>item.dataset.openSet));
    const ready=()=>page.waitForFunction(()=>!document.querySelector('#content').inert);
    assert.deepEqual(await ids(),['vocab','extra']);
    const target=cards.first();
    await target.evaluate(el=>window.scrollTo(0,el.getBoundingClientRect().top+window.scrollY-100));
    await dragToTile(page,context,page.locator('[data-open-set="extra"] h2'),page.locator('[data-open-set="vocab"]'),touch,.25);
    await page.waitForFunction(()=>document.querySelector('.exam-detail [data-open-set]')?.dataset.openSet==='extra');
    await ready();
    assert.deepEqual(db.folders.get(exam.id).data.examSetOrder,['extra','vocab']);
    assert.deepEqual(db.folders.get(exam.id).data.examSetIds,['vocab']);
    assert.equal(db.sets.get('extra').folder_id,exam.id);
    assert.equal(db.sets.get('vocab').folder_id,'unit');
    assert.equal(db.sets.get('vocab').data.position,0);
    await reopen();
    assert.deepEqual(await ids(),['extra','vocab']);
    await page.locator('[data-toggle-sort]').press('Enter');
    rejectFolderOnce();
    const later=page.locator('[data-open-set="extra"] [data-sort-step="1"]');
    await later.press('Enter');
    await page.getByText('Die Reihenfolge im Test konnte nicht gespeichert werden.',{exact:false}).waitFor();
    await ready();
    assert.deepEqual(await ids(),['extra','vocab']);
    await later.press('Enter');
    await page.waitForFunction(()=>document.querySelector('.exam-detail [data-open-set]')?.dataset.openSet==='vocab');
    await ready();
    assert.deepEqual(db.folders.get(exam.id).data.examSetOrder,['vocab','extra']);
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log('PASS exam order, reload, keyboard and failed save',engine,touch?'touch':'mouse');
  }finally{await context.close();}
}

async function checkThemePreviews(page, picker, width) {
  const initial=page.viewportSize();
  await page.setViewportSize({...initial,width});
  const examples=page.locator(picker+' .card-theme-preview-example');
  assert.ok(await examples.evaluateAll(nodes=>nodes.length>0 && nodes.every(node=>
    node.clientWidth>0 && node.scrollWidth<=node.clientWidth+1 && node.scrollHeight<=node.clientHeight+1
  )), 'Preview examples fit the design picker at '+width+'px');
  await page.setViewportSize(initial);
}

async function verifyDeckWorkspace(browser, origin, engine) {
  const {page,context,db,errors,unexpected}=await setup(browser,origin,{width:1080,height:750},false,'dark');
  try {
    db.sets.set('initial',toRow({id:'initial',subjectId:'fr',folderId:'unit',name:'Lernstapel 1',position:1}));
    for(let i=1;i<=102;i++){
      const card={id:'extra-'+i,setId:'extra',front:'Begriff '+i,back:'Mot '+i,position:i,correctCount:0,incorrectCount:0};
      db.cards.set(card.id,toRow(card));
    }
    await page.reload();
    const click=selector=>page.locator(selector).first().click();
    await click('#home-create-set');
    const name=page.locator('#f-name');
    assert.equal(await name.getAttribute('placeholder'),'Lernstapel 1');
    await page.selectOption('#f-folder','unit');
    assert.equal(await name.getAttribute('placeholder'),'Lernstapel 2');
    await name.fill('Eigener Name');
    await page.selectOption('#f-subject','bio');
    assert.equal(await name.inputValue(),'Eigener Name');
    assert.equal(await name.getAttribute('placeholder'),'Lernstapel 1');
    await click('#set-design-picker summary');
    const themeIds=await page.evaluate(()=>window.WortwerkCardThemes.themes.map(theme=>theme.id));
    assert.deepEqual(await page.locator('.set-theme-radio').evaluateAll(inputs=>inputs.map(input=>input.value)),['',...themeIds]);
    assert.equal(await page.locator('.set-theme-radio:checked').inputValue(), '', 'A new deck inherits the current design');
    await page.locator('.set-theme-option').last().click();
    await checkThemePreviews(page,'#set-design-picker',481);
    const selected=await page.locator('.set-theme-radio:checked').inputValue();
    await click('#set-design-picker summary');
    assert.equal(selected,themeIds.at(-1));
    assert.equal(await page.locator('#entity-form').evaluate(form=>new FormData(form).get('cardThemeId')),selected);
    await page.keyboard.press('Escape');

    await click('[data-open-subject="fr"]');
    const tile=page.locator('[data-open-set="extra"]');
    const startColour=await tile.evaluate(node=>node.style.getPropertyValue('--set-front'));
    await click('#card-theme-open');
    if (!DONATIONS_ENABLED) assert.equal(await page.locator('#donation-reminder-enabled').count(), 0);
    await click('#theme-picker summary');
    assert.equal(await page.locator('.card-theme-radio:checked').inputValue(), 'ion-blue-drift-silver');
    assert.equal(await page.locator('.card-theme-radio').first().isChecked(), true, 'The initial design is first');
    await page.locator('.card-theme-option').last().click();
    assert.deepEqual(await page.locator('.card-theme-radio').evaluateAll(inputs=>inputs.map(input=>input.value)),themeIds);
    assert.equal(await page.locator('.card-theme-radio:checked').inputValue(), selected);
    await checkThemePreviews(page,'#theme-picker',768);
    await page.keyboard.press('Escape');
    assert.notEqual(await tile.evaluate(node=>node.style.getPropertyValue('--set-front')),startColour);

    await tile.click();
    await click('#add-card');
    await page.fill('#f-front','  ');
    await page.fill('#f-back','Test');
    await click('#form-submit');
    assert.equal(await page.locator('#f-front').evaluate(input=>input.validity.customError),true);
    await page.fill('#f-front','Begriff');
    assert.equal(await page.locator('#f-front').evaluate(input=>input.checkValidity()),true);
    await page.keyboard.press('Escape');

    const rows=page.locator('.flash-row');
    assert.equal(await rows.count(),100);
    const down=page.locator('[data-move-card="card-word"][data-direction="1"]');
    await down.press('Enter');
    assert.equal(await rows.nth(1).getAttribute('data-card-key'),'card-word');
    assert.equal(await down.evaluate(el=>document.activeElement===el),true);
    await page.locator('[data-move-card="card-word"][data-direction="-1"]').press('Enter');
    assert.equal(await rows.first().getAttribute('data-card-key'),'card-word');
    assert.equal(await down.evaluate(el=>document.activeElement===el),true);

    const search=page.locator('#card-search');
    const firstRow=await rows.first().elementHandle();
    await page.locator('#card-list-more').press('Enter');
    assert.equal(await rows.count(),103);
    assert.ok(await firstRow.evaluate(el=>el.isConnected),'Appending retains existing rows');
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.moveCard),'extra-100');
    await search.fill('Begriff');
    const match=await rows.first().elementHandle();
    await search.fill('Begriff ');
    assert.ok(await match.evaluate(el=>el.isConnected),'Identical results retain their controls');
    await page.locator('#card-list-more').press('Enter');
    assert.equal(await rows.count(),102);
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.moveCard),'extra-101');
    await search.fill('das Wort');
    assert.equal(await rows.count(),1);
    await down.press('Enter');
    await search.press('Escape');
    assert.equal(await search.inputValue(),'');
    assert.equal(await rows.nth(1).getAttribute('data-card-key'),'card-word');
    await page.locator('[data-move-card="extra-99"][data-direction="1"]').press('Enter');
    assert.equal(await rows.nth(100).getAttribute('data-card-key'),'extra-99');
    await page.locator('#save-status[data-state=saved]').waitFor();
    assert.equal(db.cards.get('extra-99').data.position,100);
    assert.equal(db.cards.get('card-word').data.position,1);

    await click('#import-this');
    await page.fill('#import-text','Buch = livre\n'.repeat(130)+'Fehlerhafte Zeile');
    await click('#import-submit');
    const edited=page.locator('#import-front-0');
    await edited.fill('Buch & Heft');
    const retained=await edited.elementHandle();
    await page.locator('#import-preview-more').press('Enter');
    assert.ok(await retained.evaluate(input=>input.isConnected),'Import pagination keeps the edited field');
    assert.equal(await edited.inputValue(),'Buch & Heft');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'import-front-100');
    assert.equal(await page.locator('#import-preview .editable-preview').count(),130);
    await click('[data-import-jump="0"]');
    assert.ok(await page.locator('#import-text').evaluate(input=>input.scrollTop>0&&input.scrollTop+input.clientHeight>=input.scrollHeight-2),
      'The selected line must be visible even after a long import');
    const selection=()=>page.locator('#import-text').evaluate(input=>input.value.slice(input.selectionStart,input.selectionEnd));
    assert.equal(await selection(),'Fehlerhafte Zeile');
    await click('#import-submit');
    assert.equal(await selection(),'Fehlerhafte Zeile');
    assert.equal(await page.locator('#import-dialog').isVisible(),true);
    await page.keyboard.press('Escape');

    await click('#import-this');
    await page.fill('#import-text','füllen | remplir | remplissi- | remplir | avoir | rempli | je remplis | tu remplis | il / elle / on remplit | nous remplissons | vous remplissez | ils / elles remplissent');
    await click('#import-submit');
    assert.equal(await page.locator('#import-preview .preview-line.bad').count(),0);
    assert.equal(await page.locator('#import-preview .french-verb-meta [role=cell] > span:last-child').first().textContent(),'rempliss-');
    await click('#import-submit');
    await page.locator('#save-status[data-state=saved]').waitFor();
    const imported=[...db.cards.values()].find(row=>row.data.front==='füllen');
    assert.ok(imported?.data.back.startsWith('@fr-verb:2 remplir | rempliss- | remplir |'));

    if (DONATIONS_ENABLED) {
      await page.route('**/api/support-readiness',route=>route.fulfill({json:{configured:true}}));
      await click('[data-view="donations"]');
      await page.fill('#donation-custom-amount','12.34');
      await page.locator('#donation-submit:enabled').waitFor();
      await page.fill('#donation-custom-amount','');
      assert.ok(await page.locator('#donation-submit').isDisabled());
      await page.locator('[data-donation-amount]').first().press('Enter');
      assert.ok(await page.locator('#donation-submit').isEnabled());
      assert.ok(await page.locator('[data-donation-amount]').first().evaluate(el=>document.activeElement===el));
    } else {
      assert.deepEqual(await page.locator('.sidebar-footer button').allTextContents(), ['Anleitung', 'Einstellungen']);
      await page.route('**/api/support-*', route => { unexpected.push('support request'); return route.abort(); });
      await page.goto(origin + '/?donation=success&session_id=old_checkout');
      await page.getByRole('heading', {name:'Bibliothek', exact:true}).waitFor();
      assert.equal(new URL(page.url()).search, '');
      assert.equal(await page.locator('.donation-welcome, #donation-submit').count(), 0);
      assert.equal(await page.evaluate(() => localStorage.getItem('wortwerk-donation-reminder-last-shown-v1')), null);
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(unexpected,[]);
    console.log('PASS deck workspace '+engine+': design, naming, whitespace, keyboard reordering, pagination, import correction and donation availability');
  } finally { await context.close(); }
}

async function verifySubjectActions(browser, origin, engine) {
  const {page, context, errors, unexpected} = await setup(browser, origin, {width:1366,height:768}, false, 'dark');
  const tile = page.locator('[data-open-subject="fr"]');
  const menu = tile.locator('.item-menu');
  const openAction = async selector => {
    // Real mouse events exercise the focus change between mousedown and click in WebKit.
    await tile.click({button:'right'});
    await menu.locator(selector).click();
    assert.equal(await page.locator('#content h1').innerText(), 'Bibliothek');
    assert.equal(await tile.locator('.item-menu[data-menu-open]').count(), 0);
  };
  try {
    await tile.click({button:'right'});
    assert.ok(await menu.locator('> .action-menu').evaluate(panel=>panel===document.activeElement),'A pointer opens the menu without a selection.');
    await page.keyboard.press('Escape');
    assert.equal(await menu.locator('.menu-trigger:focus').count(), 1);
    assert.equal(await tile.locator('.item-menu[data-menu-open]').count(), 0);

    await openAction('[data-item-edit]');
    assert.equal(await page.locator('#form-dialog[open] #f-name').inputValue(), 'Französisch');
    await page.keyboard.press('Escape');
    await tile.click({button:'right'});
    await menu.getByRole('menuitem',{name:'Verschieben'}).click();
    await menu.locator('[data-move-item]').click();
    assert.equal(await page.locator('#move-dialog[open] #move-item-name').innerText(), 'Französisch');
    await page.keyboard.press('Escape');

    const confirmations = [];
    page.on('dialog', async dialog => {
      confirmations.push(dialog.message());
      await dialog.dismiss();
    });
    await openAction('[data-item-delete]');
    assert.equal(confirmations.length, 1);
    assert.match(confirmations[0], /Französisch/);

    await tile.press('Shift+F10');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.locator('#move-dialog[open]').waitFor();
    await page.keyboard.press('Escape');
    await tile.click();
    assert.equal(await page.locator('#content h1').innerText(), 'Französisch');
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log('PASS subject context menu, keyboard and normal navigation', engine);
  } finally { await context.close(); }
}

async function verifyFolderDrop(browser, origin, engine, touch) {
  const viewport = touch ? {width:390,height:740} : {width:1366,height:768};
  const {page, context, errors, unexpected, db} = await setup(browser, origin, viewport, false, 'light');
  try {
    assert.equal(await page.locator('[data-sidebar-folder]').count(), 0);
    await page.locator('[data-open-subject="fr"]').click();
    const source = page.locator('[data-open-set="extra"] h2');
    const target = page.locator(touch ? '[data-open-folder="unit"]' : '[data-sidebar-folder="unit"]');
    await dragToTile(page,context,source,target,touch);
    await page.waitForFunction(() => !document.querySelector('#content').inert && !document.querySelector('[data-open-set="extra"]'));
    assert.equal(db.sets.get('extra').folder_id, 'unit');
    assert.equal(db.cards.get('card-word').set_id, 'extra');
    await page.reload();
    await page.locator('[data-open-subject="fr"]').click();
    await page.locator('[data-open-folder="unit"]').click();
    assert.equal(await page.locator('[data-open-set="extra"]').count(), 1);
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log('PASS folder drop and reload', engine, touch ? 'touch' : 'mouse/sidebar');
  } finally { await context.close(); }
}

async function verifyBackDrop(browser, origin, engine, touch) {
  const viewport = touch ? {width:390,height:844} : {width:1366,height:768};
  const {page, context, db, errors, unexpected, rejectOrganisationOnce, pauseOrganisationWrites} = await setup(browser, origin, viewport, touch, 'dark');
  const tile = (type, id) => page.locator(`#content [data-open-${type}="${id}"]`);
  const heading = name => page.locator('#content').getByRole('heading', {name, exact:true, level:1});
  const back = page.locator('#go-back');
  const ready = () => page.waitForFunction(() => !document.querySelector('#content').inert && !document.querySelector('.library-drag-ghost, body.is-organising'));
  const openUnit = async () => {
    await tile('subject','fr').click();
    await tile('folder','unit').click();
  };
  try {
    db.folders.set('week',toRow({id:'week',subjectId:'fr',parentId:'unit',name:'Woche',position:0}));
    db.folders.set('lesson',toRow({id:'lesson',subjectId:'fr',parentId:'week',name:'Lektion',position:0}));
    db.sets.set('nested',toRow({id:'nested',subjectId:'fr',folderId:'lesson',name:'Begriffe',position:0}));
    await page.reload();
    await openUnit();
    const deck = tile('set','vocab').locator('h2');
    await dragToTile(page,context,deck,back,touch,.5,{cancel:true});
    await ready();
    assert.equal(await heading('Unterricht').count(),1);
    assert.equal(db.sets.get('vocab').folder_id,'unit');

    rejectOrganisationOnce();
    await dragToTile(page,context,deck,back,touch);
    await page.getByText('Die Verschiebung konnte nicht gespeichert werden.',{exact:false}).waitFor();
    await ready();
    assert.equal(await heading('Unterricht').count(),1);
    assert.equal(await deck.count(),1);
    assert.equal(db.sets.get('vocab').folder_id,'unit');

    const releaseSave = pauseOrganisationWrites();
    try {
      await dragToTile(page,context,deck,back,touch,.5,{beforeRelease:async()=>{
        // Normal folder targets spring open after a short hover. The back arrow must wait for release.
        await delay(950);
        assert.equal(await heading('Unterricht').count(),1);
        assert.equal(await back.and(page.locator('.drop-over')).count(),1);
        assert.match(await page.locator('.library-drag-status').textContent(),/Loslassen.*Französisch/);
        assert.equal(db.sets.get('vocab').folder_id,'unit');
      }});
      await heading('Französisch').waitFor({timeout:3000});
      assert.equal(await deck.count(),1,'The moved deck is visible in the parent while saving.');
    } finally { releaseSave(); }
    await ready();
    assert.equal(db.sets.get('vocab').folder_id,null);
    assert.equal(db.cards.get('card-home').set_id,'vocab');

    await tile('folder','unit').click();
    await tile('folder','week').click();
    await dragToTile(page,context,tile('folder','lesson').locator('h3'),back,touch);
    await heading('Unterricht').waitFor();
    await ready();
    assert.equal(db.folders.get('lesson').data.parentId,'unit');
    assert.equal(db.sets.get('nested').folder_id,'lesson');

    await page.reload();
    await tile('subject','fr').click();
    assert.equal(await deck.count(),1);
    await tile('folder','unit').click();
    assert.equal(await deck.count(),0);
    await tile('folder','week').click();
    assert.equal(await tile('folder','lesson').count(),0);
    await back.click();
    await tile('folder','lesson').click();
    assert.equal(await tile('set','nested').count(),1);
    assert.deepEqual(errors,[]);
    assert.deepEqual(unexpected,[]);
    console.log('PASS drop on Back', engine, touch?'touch/reduced motion':'mouse');
  } finally { await context.close(); }
}

async function verifyGuide(page,viewport,noOverflow){
  const guide=page.locator('.guide-page');
  const margins=await guide.evaluate(node=>{
    const content=node.closest('#content').getBoundingClientRect(), box=node.getBoundingClientRect();
    return [box.left-content.left,content.right-box.right];
  });
  assert.ok(margins.every(value=>value>=0&&value<=36)&&Math.abs(margins[0]-margins[1])<=1,'The guide is centred in the workspace.');
  const tabs=await guide.getByRole('tab').all();
  assert.equal(tabs.length,5);
  assert.equal(await tabs[3].getAttribute('id'),'guide-tab-english-vocabulary');
  assert.equal(await tabs[4].getAttribute('id'),'guide-tab-english-verbs');
  const panel=guide.getByRole('tabpanel');
  const openVideo = panel.locator('.guide-video');
  const player = panel.locator('#guide-video-dialog');
  const video = player.locator('video');
  assert.equal(await guide.locator('video').count(), 5);
  assert.equal(await video.getAttribute('src'), null, 'Opening the guide must not load the reel.');
  await openVideo.press('Enter');
  await player.waitFor({ state: 'visible' });
  assert.match(await video.getAttribute('src'), /lernziele.*\.mp4$/);
  if (await video.evaluate(el => el.canPlayType('video/mp4; codecs="avc1.64002a, mp4a.40.2"'))) {
    await page.waitForFunction(() => document.querySelector('#guide-video-dialog video').currentTime > 0);
  }
  const bounds = await video.boundingBox();
  assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= viewport.height + 1);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => {
    const reel = document.querySelector('#guide-video-dialog video');
    return reel.paused && !reel.hasAttribute('src');
  });
  assert.ok(await openVideo.evaluate(button => button === document.activeElement));
  await openVideo.click();
  await player.getByRole('button', {name: 'Video schliessen'}).click();
  await player.waitFor({ state: 'hidden' });
  const flip=panel.locator('.guide-flip');
  const prompt=panel.locator('.guide-prompt');
  const copy=panel.locator('[data-guide-copy]');
  const verifySide=async back=>{
    assert.equal(await flip.getAttribute('aria-pressed'),String(back));
    assert.equal(await panel.locator('.guide-card-front').getAttribute('aria-hidden')==='true',back);
    assert.equal(await panel.locator('.guide-card-back').getAttribute('aria-hidden')==='true',!back);
  };

  // Keep every clipboard operation inside this page, including the denied case.
  await page.evaluate(()=>{
    let copied='';
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
      writeText:async value=>{copied=value;},
      readText:async()=>copied
    }});
  });
  // The selection is a slider: it follows the pointer, stops at both ends,
  // settles on the nearest format and does not click the tab it ends over.
  const track=guide.locator('.guide-tabs');
  await track.scrollIntoViewIfNeeded();
  const cells=await Promise.all(tabs.map(tab=>tab.boundingBox()));
  assert.equal(new Set(cells.map(cell=>Math.round(cell.y))).size,1,'All formats share one row.');
  const middle=cells[0].y+cells[0].height/2, centre=index=>cells[index].x+cells[index].width/2;
  const slide=async(from,to,expected)=>{
    await page.mouse.move(from,middle);await page.mouse.down();
    await page.mouse.move((from+to)/2,middle,{steps:4});await page.mouse.move(to,middle,{steps:4});
    assert.equal(await track.evaluate(el=>el.classList.contains('is-sliding')),true);
    await page.mouse.up();
    assert.equal(await track.evaluate(el=>el.classList.contains('is-sliding')||!!el.style.getPropertyValue('--from')),false);
    assert.equal(await tabs[expected].getAttribute('aria-selected'),'true');
    assert.equal(await panel.getAttribute('id'),await tabs[expected].getAttribute('aria-controls'));
  };
  await slide(centre(0),centre(3)-cells[0].width*.3,3);
  await slide(centre(3),cells[0].x-30,0);
  await slide(centre(2),centre(4)+cells[4].width,4);

  for (const tab of tabs) {
    await tab.click();
    assert.equal(await panel.getAttribute('id'),await tab.getAttribute('aria-controls'));
    assert.equal(await openVideo.count(), 1);
    assert.equal(await openVideo.isVisible(), true);
    const activeDialog = panel.locator('.guide-video-dialog');
    const activeVideo = activeDialog.locator('video');
    assert.equal(await activeVideo.getAttribute('src'), null);
    await openVideo.click();
    await activeDialog.waitFor({ state: 'visible' });
    const expectedFile = ['lernziele', 'fr-vok', 'fr-verb', 'en-vok', 'en-verb'][tabs.indexOf(tab)];
    assert.ok((await activeVideo.getAttribute('src')).includes(expectedFile));
    await activeDialog.getByRole('button', { name: 'Video schliessen' }).click();
    await activeDialog.waitFor({ state: 'hidden' });
    await activeVideo.waitFor({ state: 'attached' });
    await page.waitForFunction(id => !document.querySelector('#' + id + ' video').hasAttribute('src'), await activeDialog.getAttribute('id'));
    await verifySide(false);
    const size=await flip.evaluate(el=>[el.clientWidth,el.clientHeight]);
    if(viewport.width>=1000)assert.ok(size[0]>0&&size[0]<=size[1]*2.5,'The desktop preview keeps card proportions.');
    await flip.press('Space');
    await verifySide(true);
    await flip.press('Enter');
    await verifySide(false);
    await flip.click();
    await verifySide(true);
    if (await tab.getAttribute('id') === 'guide-tab-french-verbs') {
      const table = panel.locator('.guide-card-back .french-verb-detailed');
      const layout = await table.evaluate(el => {
        const fields = [...el.querySelectorAll('.french-verb-meta > *')];
        return {
          values: fields.map(field => field.lastElementChild.textContent),
          rows: new Set(fields.map(field => field.offsetTop)).size,
          fits: [...el.querySelectorAll('[role=cell]')].every(cell => cell.scrollWidth <= cell.clientWidth + 1),
        };
      });
      assert.deepEqual(layout.values, ['cour-', 'courr', 'avoir', 'couru']);
      if (viewport.width >= 1024) assert.equal(layout.rows, 1, 'The desktop guide uses the same four columns as study mode.');
      if (viewport.width <= 390) assert.equal(layout.rows, 2, 'The phone preview keeps two readable columns.');
      assert.ok(layout.fits, 'All conjugations fit inside their cells.');
    }
    await noOverflow();
    const toggle=panel.locator('[data-guide-show]');
    assert.equal(await prompt.isVisible(),false);
    await toggle.click();
    assert.equal(await prompt.isVisible(),true);
    await noOverflow();
    await toggle.click();
    assert.equal(await prompt.isVisible(),false);
    const expected=await prompt.inputValue();
    assert.ok(expected.trim());
    await copy.click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),expected);
  }
  await tabs.at(-1).press('Home');
  assert.equal(await panel.getAttribute('id'),await tabs[0].getAttribute('aria-controls'));
  await verifySide(false);
  await page.evaluate(()=>{
    navigator.clipboard.writeText=async()=>{throw new DOMException('Copy blocked','NotAllowedError');};
  });
  await copy.click();
  await prompt.waitFor({state:'visible'});
  assert.ok(await prompt.evaluate(el=>el===document.activeElement&&el.selectionStart===0&&el.selectionEnd===el.value.length),
    'Denied clipboard access reveals and selects the full prompt for manual copying.');
  await page.evaluate(()=>{delete navigator.clipboard;});
  await noOverflow();
}

async function verifyExams(browser,origin,engine,viewport,reduced,colorScheme){
  const {page,context,errors,unexpected,db,rejectFolderOnce,rejectOrganisationOnce}=await setup(browser,origin,viewport,reduced,colorScheme);
  const navigate=async view=>{
    if(viewport.width<=760)await page.locator('#navigation-toggle').click();
    await page.locator(`[data-view="${view}"]`).click();
  };
  const testsNav=()=>navigate('tests');
  const noOverflow=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  const colours=element=>[getComputedStyle(element).backgroundColor,getComputedStyle(element).color];
  const checkExamColour=async (id,badge=page.locator('.exam-detail-heading .exam-symbol'))=>{
    const tile=page.locator(`[data-sidebar-subject="${id}"]`).locator('..');
    const actual=await badge.evaluate(colours);
    assert.deepEqual(actual,await tile.evaluate(colours),'Tests use the exact subject surface and contrast colour.');
    // These fixture colours are displayed unmodified on the subject tiles.
    const hex=db.subjects.get(id).data.color;
    if(hex){
      const rgb=hex.slice(1).match(/../g).map(pair=>parseInt(pair,16));
      assert.equal(actual[0],`rgb(${rgb.join(', ')})`,'Subject colours remain solid in both appearance modes.');
    }
  };
  const screenshot=async name=>{if(process.env.QA_SCREENSHOT_DIR){await mkdir(process.env.QA_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:resolve(process.env.QA_SCREENSHOT_DIR,`exams-${engine}-${viewport.width}-${name}.png`),fullPage:true,animations:'disabled'});}};
  try{
    assert.equal(await page.locator('[data-view="recent"]').count(),0);
    // In the two-column phone layout a menu is wider than its subject tile.
    for(const menu of await page.locator('.subject-grid .item-menu').all()){
      await menu.locator('.menu-trigger').click();
      const bounds=await menu.locator('> .action-menu').boundingBox();
      assert.ok(bounds.x>=0&&bounds.x+bounds.width<=viewport.width,'Both edges of the subject menu must be visible.');
      await menu.locator('.menu-trigger').click();
    }
    await navigate('guide');
    await verifyGuide(page,viewport,noOverflow);
    await testsNav();await page.locator('[data-exam-create]').first().click();
    // A native close event may arrive after the same dialog has reopened.
    await page.evaluate(async()=>{
      const dialog=document.querySelector('#exam-dialog');
      const closed=new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
      dialog.querySelector('[data-exam-cancel]').click();
      document.querySelector('[data-exam-create]').click();
      await closed;
    });
    assert.equal(await page.locator('#exam-name').inputValue(),'','New tests start without a suggested name.');
    const subjectBounds=await page.locator('#exam-subject').boundingBox();
    const dateBounds=await page.locator('#exam-date').boundingBox();
    assert.ok(subjectBounds&&subjectBounds.height>=40,'The subject selector keeps a full-sized touch target, including WebKit.');
    assert.ok(dateBounds&&dateBounds.height>=40&&Math.abs(subjectBounds.height-dateBounds.height)<=4,'Subject and date controls use consistent heights.');
    await screenshot('create');
    await page.locator('#exam-subject').selectOption('bio');
    assert.equal(await page.locator('#exam-name').inputValue(),'','Changing subject must not fill a test name.');
    await page.locator('#exam-subject').selectOption('fr');
    await page.locator('#exam-name').fill('Verben-Test');
    assert.equal(await page.locator('#exam-date').getAttribute('type'),'text','The visible date field supports ordinary keyboard entry.');
    await page.locator('#exam-date').fill('31.02.2027');
    await page.locator('#exam-save').click();
    assert.equal(await page.locator('#exam-dialog').evaluate(dialog=>dialog.open),true);
    assert.equal([...db.folders.values()].some(row=>row.data.kind==='exam'),false,'An impossible date must not be stored.');
    assert.equal(await page.locator('#exam-date').evaluate(input=>input.checkValidity()),false);
    await page.locator('#exam-date').fill('');
    await page.locator('#exam-date').click({position:{x:12,y:20}});
    assert.equal(await page.evaluate(()=>document.activeElement.id),'exam-date','Clicking the text portion must focus keyboard entry.');
    await page.locator('#exam-date').pressSequentially('15.01.2027');
    await page.locator('#exam-date').press('Tab');
    assert.equal(await page.locator('#exam-date').inputValue(),'15.01.2027');
    assert.equal(await page.locator('#exam-date-picker').inputValue(),'2027-01-15');
    await page.locator('input[name="examSetIds"][value="vocab"]').check();
    assert.equal(await page.locator('input[name="examSetIds"][value="cell"]').count(),0,'Other subjects are not selectable.');
    await page.locator('#exam-notes').fill('Kapitel 1–3\nUnregelmässige Verben üben.');
    await page.locator('#exam-add-link').click();
    assert.ok(await page.locator('[data-exam-link-url]').evaluate(input=>{
      const editor=input.closest('.dialog-body').getBoundingClientRect();
      return input.getBoundingClientRect().bottom<=editor.bottom+1;
    }), 'Die neue Webadresse bleibt über den festen Dialogaktionen sichtbar');
    await page.locator('[data-exam-link-title]').fill('Schulunterlagen');
    await page.locator('[data-exam-link-url]').fill('https://example.org/unterricht');
    rejectFolderOnce();
    await page.locator('#exam-save').press('Enter');
    await page.locator('#exam-error:not([hidden])').waitFor();
    assert.equal(await page.evaluate(()=>document.activeElement.id),'exam-save','Nach einem Speicherfehler bleibt der erneute Versuch erreichbar.');
    assert.equal(await page.locator('#exam-dialog .save-announcement').textContent(), '');
    const draft=await page.evaluate(()=>window.WortwerkRepository.getPendingRecovery());
    assert.equal(draft.changes.folders.find(({after})=>after.name==='Verben-Test').after.examNotes,
      'Kapitel 1–3\nUnregelmässige Verben üben.', 'Rollback must not replace unsaved form data with the old version.');
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    assert.equal(await page.locator('#exam-name').inputValue(),'Verben-Test');
    assert.equal(await page.locator('#exam-dialog').evaluate(dialog=>dialog.open),true);
    assert.equal(await page.locator('#exam-form').evaluate(form=>form.inert),false);
    await page.locator('#exam-save').click();
    await page.locator('#exam-title').waitFor();
    const exam=[...db.folders.values()].find(row=>row.data.kind==='exam');
    assert.ok(exam);assert.equal(exam.user_id,user.id);assert.equal(exam.subject_id,'fr');
    await checkExamColour('fr');
    assert.deepEqual(exam.data.examSetIds,['vocab']);
    assert.equal(exam.data.examDate,'2027-01-15');
    assert.equal(db.sets.get('vocab').folder_id,'unit','Associating material never moves the original.');
    assert.equal(await page.locator('[data-open-set="vocab"]').count(),1);
    assert.equal(await page.locator('.exam-notes').textContent(),'Kapitel 1–3\nUnregelmässige Verben üben.');
    assert.equal(await page.locator('.exam-links a').getAttribute('href'),'https://example.org/unterricht');
    await noOverflow();
    const subjectNav=async()=>{if(viewport.width<=760)await page.locator('#navigation-toggle').click();await page.locator('[data-sidebar-subject="fr"]').click();};
    await subjectNav();await page.locator('#add-folder').click();await page.locator('#f-name').fill('Grammatik');
    await page.locator('#form-submit').click();await page.locator('#form-dialog').waitFor({state:'hidden'});await subjectNav();
    await page.locator('[data-toggle-sort]').click();
    assert.equal(await page.locator('.folder-grid > .folder-card').count(),2,'Exam containers do not replace ordinary folders.');
    assert.equal(await page.locator('.folder-grid > .folder-card').first().locator('.sort-position').textContent(),'1 / 2');
    await page.locator('.folder-grid > .folder-card').first().locator('[data-sort-step="1"]').click();
    await page.waitForFunction(()=>document.querySelector('.folder-grid > .folder-card h3')?.textContent==='Grammatik');
    assert.equal(db.folders.get(exam.id).data.kind,'exam');
    assert.equal(db.folders.get(exam.id).data.examDate,'2027-01-15','Folder reordering preserves test metadata.');
    await page.reload();await page.getByRole('heading',{name:'Bibliothek',exact:true}).waitFor();
    await testsNav();await screenshot('list');
    const originalTile=page.locator(`[data-exam-open="${exam.id}"]`);
    await checkExamColour('fr',originalTile.locator('.exam-card-subject'));
    await originalTile.click();
    assert.equal(await page.locator('#exam-title').textContent(),'Verben-Test');
    await page.locator('[data-exam-materials]').click();
    assert.equal(await page.locator('#exam-subject').isDisabled(),false);
    assert.equal(await page.locator('#exam-name').inputValue(),'Verben-Test','Editing retains the saved test name.');
    assert.equal(await page.locator('#exam-date').inputValue(),'15.01.2027','Reloaded dates use the local entry format.');
    await page.locator('#exam-name').fill('Verben – aktualisiert');
    await page.locator('#exam-date').fill('31.02.2027');
    await page.locator('#exam-save').click();
    assert.equal(db.folders.get(exam.id).data.examDate,'2027-01-15','Invalid editing must not silently reuse a previously valid date.');
    const calendarBounds=await page.locator('#exam-date-picker').boundingBox();
    assert.ok(calendarBounds&&calendarBounds.width>=40&&calendarBounds.width<=52&&calendarBounds.height>=40,'Calendar keeps a dedicated touch target without covering the typing field.');
    assert.equal(await page.locator('#exam-date-picker').getAttribute('aria-label'),'Datum im Kalender auswählen');
    await page.locator('#exam-date-picker').fill('2027-01-16');
    assert.equal(await page.locator('#exam-date').inputValue(),'16.01.2027','Calendar changes synchronize the typed date.');
    assert.equal(await page.locator('#exam-date').evaluate(input=>input.checkValidity()),true,'Calendar selection clears the manual-date error.');
    await page.locator('input[name="examSetIds"][value="extra"]').check();
    await page.locator('#exam-save').click();await page.locator('#exam-dialog').waitFor({state:'hidden'});await page.locator('#exam-title').waitFor();
    assert.equal(db.folders.get(exam.id).data.examDate,'2027-01-16');
    assert.deepEqual(db.folders.get(exam.id).data.examSetIds,['vocab','extra']);
    await page.locator('[data-quick-study="vocab"]').click();
    await page.locator('#study-dialog[open]').waitFor();
    await page.locator('.study-card-slot.is-active .study-card').click();
    await page.locator('#answer-yes').click();
    await page.locator('#finish-study').click();
    assert.equal(await page.locator('#exam-title').textContent(),'Verben – aktualisiert');
    await page.locator('[data-quick-edit="vocab"]').click();
    await page.getByRole('heading',{name:'Vokabeln',exact:true}).waitFor();
    await page.locator('#go-back').click();
    assert.equal(await page.locator('#exam-title').textContent(),'Verben – aktualisiert');
    await page.locator('[data-exam-new-set]').click();
    assert.equal(await page.locator('#f-folder').inputValue(),exam.id);
    await page.locator('#f-name').fill('Testkarten');await page.locator('#form-submit').click();
    await page.getByRole('heading',{name:'Testkarten',exact:true}).waitFor();
    const created=[...db.sets.values()].find(row=>row.data.name==='Testkarten');
    assert.ok(created);assert.equal(created.folder_id,exam.id);
    await page.locator('#add-card').click();await page.locator('#f-front').fill('gehen');await page.locator('#f-back').fill('aller');
    await page.locator('#form-submit').click();await page.locator('#form-dialog').waitFor({state:'hidden'});
    await page.locator('#go-back').click();await page.locator('#exam-title').waitFor();
    await screenshot('detail');
    await page.locator('[data-exam-materials]').click();
    await page.locator('#exam-subject').selectOption('bio');
    await page.locator('#exam-name').fill('Verben – Fachwechsel');
    assert.equal(await page.locator('input[name="examSetIds"][value="vocab"]').isChecked(),true,'Changing subject keeps selected links.');
    rejectOrganisationOnce();await page.locator('#exam-save').click();await page.locator('#exam-error:not([hidden])').waitFor();
    assert.equal(db.folders.get(exam.id).subject_id,'fr','Failed move retains original location.');
    assert.equal(db.sets.get(created.id).subject_id,'fr');
    rejectFolderOnce();await page.locator('#exam-save').click();
    await page.waitForFunction(()=>document.querySelector('#exam-error').textContent.includes('Das Fach wurde gewechselt.'));
    assert.equal(db.folders.get(exam.id).subject_id,'bio','Successful organisation is retained if later metadata save fails.');
    assert.equal(db.sets.get(created.id).subject_id,'bio');
    assert.equal(db.sets.get('vocab').subject_id,'fr','A referenced deck is not moved.');
    await page.locator('[data-exam-cancel]').last().click();await page.locator('#exam-dialog').waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.querySelector('.exam-detail .page-context').textContent.includes('Biologie'));
    await checkExamColour('bio');
    // The move succeeded but the name did not. Closing the form must retain
    // the draft until the user restores it or explicitly keeps the server copy.
    const recovery=page.locator('#recovery-notice');
    await recovery.waitFor();
    assert.equal(await page.locator('#content').evaluate(content=>content.inert),true);
    const keepServer=viewport.width===390;
    await recovery.locator(keepServer?'[data-keep-server]':'[data-recover]').click();
    await recovery.waitFor({state:'detached'});
    await page.waitForFunction(()=>!document.querySelector('#content').inert && !window.WortwerkRepository.getPendingRecovery());
    assert.equal(db.folders.get(exam.id).data.name,keepServer?'Verben – aktualisiert':'Verben – Fachwechsel');
    if(keepServer){
      await page.locator('[data-exam-materials]').click();await page.locator('#exam-name').fill('Verben – Fachwechsel');
      await page.locator('#exam-save').click();await page.locator('#exam-dialog').waitFor({state:'hidden'});
    }
    assert.equal(await page.locator('[data-open-set="vocab"]').count(),1,'Linked material remains visible across subjects.');
    assert.equal(await page.locator(`[data-open-set="${created.id}"]`).count(),1,'Owned material remains visible.');
    const token='a'.repeat(64),frozenExam=structuredClone(db.folders.get(exam.id).data);
    const frozenSubject=structuredClone(db.subjects.get(frozenExam.subjectId).data);
    const subjectScenario=viewport.width===390?'new':viewport.width===320?'alternate':'existing';
    const selectedSubjectId={new:null,alternate:'fr',existing:'local-bio'}[subjectScenario];
    const importedSubjectId=selectedSubjectId||'new-bio';
    const linkedIds=new Set(frozenExam.examSetIds),sharedSets=[...db.sets.values()].filter(row=>linkedIds.has(row.id)||row.folder_id===exam.id).map(row=>structuredClone(row));
    const sharedSetIds=new Set(sharedSets.map(row=>row.id)),sharedCards=[...db.cards.values()].filter(row=>sharedSetIds.has(row.set_id)).map(row=>structuredClone(row));
    await page.route('**/rest/v1/rpc/create_library_share',async route=>{
      const args=route.request().postDataJSON();assert.equal(args.p_kind,'exam');assert.equal(args.p_id,exam.id);assert.equal(args.p_expected_user,user.id);
      return route.fulfill(json(token));
    });
    await page.route('**/rest/v1/rpc/preview_library_share',async route=>route.fulfill(json({kind:'exam',snapshot:true,title:frozenExam.name,subjectName:frozenSubject.name,examDate:frozenExam.examDate,folderCount:0,setCount:sharedSets.length,cardCount:sharedCards.length})));
    await page.route('**/rest/v1/rpc/import_library_share',async route=>{
      const args=route.request().postDataJSON();assert.equal(args.p_subject_id,selectedSubjectId);assert.equal(args.p_expected_user,user.id);
      const copyId='shared-exam-copy';
      if(!db.folders.has(copyId)){
        if(!args.p_subject_id) db.subjects.set(importedSubjectId,toRow({...frozenSubject,id:importedSubjectId}));
        const copied={...frozenExam,id:copyId,subjectId:importedSubjectId,parentId:null,examSetIds:[]};db.folders.set(copyId,toRow(copied));
        for(const source of sharedSets){const copiedSet={...source.data,id:`copy-${source.id}`,subjectId:importedSubjectId,folderId:copyId};db.sets.set(copiedSet.id,toRow(copiedSet));}
        for(const source of sharedCards){const copiedCard={...source.data,id:`copy-${source.id}`,setId:`copy-${source.set_id}`,correctCount:0,incorrectCount:0};db.cards.set(copiedCard.id,toRow(copiedCard));}
      }
      return route.fulfill(json({status:'imported',kind:'exam',id:copyId,subjectId:importedSubjectId}));
    });
    await page.locator('[data-share-kind="exam"]').click();await page.locator('#share-create').click();
    await page.locator('#share-link-field').waitFor({state:'visible'});
    assert.ok((await page.locator('#share-url').inputValue()).includes(`#share=${token}`));
    assert.match(await page.locator('#share-explanation').textContent(),/Lernziele/);
    await screenshot('share-link');
    await page.locator('#share-close').click();
    await page.locator('[data-exam-back]').click();
    await page.locator('[data-exam-subject-filter]').selectOption('fr');
    assert.equal(await page.locator('[data-exam-open]').count(),0);
    await page.locator('[data-exam-subject-filter]').selectOption('bio');
    await page.locator(`[data-exam-open="${exam.id}"]`).click();
    const manage=page.locator('.management-menu > .menu-trigger');
    await manage.press('Enter');
    await manage.press('End');
    assert.ok(await page.locator('.management-menu .action-menu button:enabled').last().evaluate(button=>button===document.activeElement));
    await page.keyboard.press('Tab');
    assert.equal(await manage.evaluate(trigger=>trigger.getAttribute('aria-expanded')),'false','Das Menü schliesst beim Verlassen per Tab.');
    await manage.click();
    page.once('dialog',dialog=>dialog.accept());
    await page.locator(`[data-exam-delete="${exam.id}"]`).click();
    await page.getByRole('heading',{name:'Tests',exact:true}).waitFor();
    assert.equal(db.folders.has(exam.id),false);
    assert.equal(db.sets.get('vocab').folder_id,'unit');
    assert.equal(db.sets.get(created.id).folder_id,null,'New test stacks return to the subject when a test is removed.');
    assert.equal(db.cards.size,4,'Deleting a test retains all original and newly created cards.');
    assert.equal(db.sets.size,4);
    await page.reload();await page.getByRole('heading',{name:'Bibliothek',exact:true}).waitFor();await testsNav();
    assert.equal(await page.locator('[data-exam-open]').count(),0);
    assert.equal(await page.locator('#shared-library-subject option').count(),0,'The hidden import form contains no personal subject names.');
    const addedSubject={id:'later',name:'Neues Fach',position:2};
    db.subjects.set(addedSubject.id,toRow(addedSubject));
    db.subjects.set('bio',toRow({...frozenSubject,name:'Naturwissenschaften'}));
    if(subjectScenario!=='new') db.subjects.set('local-bio',toRow({...frozenSubject,id:'local-bio',color:'#29466F'}));
    await page.evaluate(()=>window.WortwerkReloadLibrary());
    await page.locator('[data-exam-subject-filter]').selectOption('later');
    await page.evaluate(token=>{window.location.hash=`share=${token}`;},token);
    await page.locator('#shared-library-destination').waitFor({state:'visible'});
    assert.equal(await page.locator('#shared-library-subject option[value="later"]').textContent(),'Neues Fach','The dialog uses current destinations after a library refresh.');
    assert.equal(await page.locator('#shared-library-kind').textContent(),`Geteilter Test · ${frozenSubject.name}`);
    assert.equal(await page.locator('#shared-library-action').textContent(),'Zu meinen Tests hinzufügen');
    assert.ok((await page.locator('#shared-library-subject').boundingBox()).height>=40,'Recipient subject selection keeps a full-sized touch target.');
    const destination=page.locator('#shared-library-subject');
    assert.match(await destination.locator('option:checked').textContent(),/Biologie/);
    assert.equal(await destination.inputValue(),subjectScenario==='new'?'':'local-bio');
    if(subjectScenario==='alternate') await destination.selectOption('fr');
    await screenshot('share-import');
    await page.locator('#shared-library-action').click();
    await page.waitForFunction(()=>document.querySelector('#shared-library-action').textContent==='Test öffnen');
    await page.locator('#shared-library-action').click();await page.locator('#shared-library-dialog').waitFor({state:'hidden'});
    assert.equal(await page.locator('#shared-library-subject option').count(),0,'Closing the share removes its destinations.');
    assert.equal(await page.locator('#exam-title').textContent(),frozenExam.name,'Sent link imports after original deletion.');
    const verifySharedMaterials=async()=>{
      assert.equal(await page.locator('.exam-detail time').getAttribute('datetime'),frozenExam.examDate);
      assert.equal(await page.locator('.exam-notes').textContent(),frozenExam.examNotes);
      assert.equal(await page.locator('.exam-links a').getAttribute('href'),frozenExam.examLinks[0].url);
      assert.equal(await page.locator('.exam-links a strong').textContent(),frozenExam.examLinks[0].title);
      for(const set of sharedSets) assert.equal(await page.locator(`.exam-detail [data-open-set="copy-${set.id}"]`).count(),1);
    };
    await verifySharedMaterials();
    assert.equal(db.folders.get('shared-exam-copy').subject_id,importedSubjectId);
    await page.locator('[data-exam-back]').click();
    assert.equal(await page.locator('[data-exam-subject-filter]').inputValue(),importedSubjectId);
    const importedTile=page.locator('[data-exam-open="shared-exam-copy"]');
    assert.equal(await importedTile.locator('.exam-card-subject').textContent(),db.subjects.get(importedSubjectId).data.name);
    await checkExamColour(importedSubjectId,importedTile.locator('.exam-card-subject'));
    await screenshot('shared-copy');
    await importedTile.click();await page.locator('[data-exam-materials]').click();
    await page.locator('#exam-subject').selectOption('later');await page.locator('#exam-save').click();
    await page.locator('#exam-dialog').waitFor({state:'hidden'});await page.locator('[data-exam-back]').click();
    assert.equal(await page.locator('[data-exam-subject-filter]').inputValue(),'later');
    assert.equal(await importedTile.locator('.exam-card-subject').textContent(),addedSubject.name);
    await checkExamColour(addedSubject.id,importedTile.locator('.exam-card-subject'));
    await page.reload();await page.getByRole('heading',{name:'Bibliothek',exact:true}).waitFor();await testsNav();
    await importedTile.click();await verifySharedMaterials();
    assert.equal(db.folders.get('shared-exam-copy').subject_id,'later');
    for(const set of sharedSets) assert.equal(db.sets.get(`copy-${set.id}`).subject_id,'later');
    for(const card of sharedCards) assert.equal(db.cards.get(`copy-${card.id}`).data.back,card.data.back);
    for(const table of Object.keys(db))db[table].clear();
    await page.reload();await page.getByRole('heading',{name:'Bibliothek',exact:true}).waitFor();await testsNav();
    await page.locator('[data-exam-create]').first().click();
    assert.equal(await page.locator('#form-dialog').evaluate(dialog=>dialog.open),true,'An empty library offers subject creation first.');
    await page.locator('#f-name').fill('Mathematik');await page.locator('#form-submit').click();
    await page.getByRole('heading',{name:'Mathematik',exact:true}).waitFor();await testsNav();
    await page.locator('[data-exam-create]').first().click();
    assert.equal(await page.locator('#exam-name').inputValue(),'');
    await page.locator('#exam-name').fill('Geometrie');
    await page.locator('#exam-date').fill(viewport.width===1366?'01022027':'01.02.2027');
    await page.locator('#exam-date').press('Tab');
    assert.equal(await page.locator('#exam-date').inputValue(),'01.02.2027','Compact numeric entry normalizes to the readable local date.');
    await page.locator('#exam-save').click();
    await page.locator('#exam-title').waitFor();
    assert.equal(await page.locator('#exam-title').textContent(),'Geometrie');
    await noOverflow();assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log(`PASS exams ${engine} ${viewport.width}x${viewport.height} ${colorScheme} ${reduced?'reduce':'normal'}`);
  }finally{await context.close();}
}

async function verifyExamMaterials(browser, origin, engine) {
  const examNotes = 'Französisch\n\nGrammaire\n• Futur simple\n• Si und Quand\n\nVocabulaire\n• Leçon 3';
  const library = structuredClone(fixture);
  library.folders.push({ id: 'outline', kind: 'exam', subjectId: 'fr', name: 'Leçon 3',
    examDate: '2027-01-08', examNotes, examLinks: [], examSetIds: ['vocab'] });
  const { page, context, errors, unexpected, db } = await setup(browser, origin, {width: 1470, height: 741}, true, 'dark', library);
  try {
    await page.locator('[data-view="tests"]').click();
    await page.locator('[data-exam-open="outline"]').click();
    const panel = page.locator('.exam-material-panel');
    assert.equal(await panel.locator('#exam-links-title').count(), 0);
    assert.ok(await panel.evaluate(el => el.offsetWidth === el.closest('.exam-detail').clientWidth));
    const topics = panel.locator('.exam-note-topic');
    assert.deepEqual(await topics.locator('h3').allTextContents(), ['Grammaire', 'Vocabulaire']);
    assert.equal(await topics.locator('li').count(), 3);
    assert.ok(await topics.evaluateAll(([a,b]) => a.offsetTop === b.offsetTop));
    await page.setViewportSize({width: 320, height: 568});
    assert.ok(await topics.evaluateAll(([a,b]) => a.offsetTop < b.offsetTop));
    await panel.getByRole('button', {name: 'Notizen & Lernziele bearbeiten'}).click();
    await page.locator('#exam-notes:focus').waitFor();
    assert.equal(await page.locator('#exam-notes').inputValue(), examNotes);
    await page.locator('#exam-add-link').click();
    await page.locator('[data-exam-link-url]').fill('https://example.org/lektion');
    await page.locator('#exam-save').click();
    await panel.locator('.exam-links a').waitFor();
    assert.equal(db.folders.get('outline').data.examNotes, examNotes);
    await panel.getByRole('button', {name: 'Links bearbeiten'}).press('Enter');
    await page.locator('[data-exam-link-title]:focus').waitFor();
    await page.locator('[data-exam-link-remove]').click();
    await page.locator('#exam-save').click();
    await panel.locator('#exam-links-title').waitFor({ state: 'detached' });
    assert.equal(await topics.count(), 2);
    assert.deepEqual(db.folders.get('outline').data.examLinks, []);
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log('PASS', engine, 'exam notes layout, quick editing and last link removal');
  } finally {
    await context.close();
  }
}

async function verifyClearCards(browser, origin, engine) {
  const library = structuredClone(fixture);
  for (let i = 1; i <= 500; i++) {
    library.cards.push({ id: 'more-' + String(i).padStart(3, '0'), setId: 'vocab', front: 'Karte ' + i, back: 'Mot ' + i, position: i });
  }
  library.sets[0].lastFullRound = { known: 93, cardCount: 501 };
  library.study_sessions.push({ id: 'open', setId: 'vocab', cardIds: ['card-home', 'more-001'], results: [true, null], index: 1 });
  const { page, context, db, errors, unexpected } = await setup(browser, origin, { width: 1207, height: 741 }, true, 'dark', library);
  const openDeck = async () => {
    await page.locator('[data-open-subject="fr"]').click();
    await page.locator('[data-open-folder="unit"]').click();
    await page.locator('[data-open-set="vocab"]').click();
  };
  try {
    await openDeck();
    const search = page.locator('#card-search'), clear = page.locator('#clear-cards');
    const dialog = page.locator('#clear-cards-dialog');
    assert.equal(await page.locator('.flash-row').count(), 100);
    await search.fill('das Haus');
    assert.equal(await page.locator('.flash-row').count(), 1);
    await clear.press('Enter');
    await dialog.waitFor();
    assert.match(await dialog.innerText(), /Vokabeln/);
    assert.match(await dialog.innerText(), /501/);
    assert.match(await dialog.innerText(), /ausserhalb deiner Suche/);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'clear-cards-cancel');
    await page.keyboard.press('Enter');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await search.inputValue(), 'das Haus');
    assert.equal(db.cards.size, library.cards.length);

    // Another tab edits a card in the second batch. The first batch and
    // resume point must be restored without overwriting the remote change.
    await clear.click();
    db.cards.get('more-500').data.front = 'Geändert';
    await page.locator('#clear-cards-confirm').click();
    await dialog.locator('[role="alert"]').waitFor();
    assert.equal(await page.locator('#clear-cards-confirm').isDisabled(), true);
    assert.equal(db.cards.get('more-500').data.front, 'Geändert');
    assert.equal(db.cards.size, library.cards.length);
    assert.equal(db.study_sessions.has('open'), true);
    assert.deepEqual(db.sets.get('vocab').data.lastFullRound, library.sets[0].lastFullRound);
    await page.keyboard.press('Escape');
    await page.reload();
    await openDeck();
    await search.fill('das Haus');
    await clear.click();
    await page.locator('#clear-cards-confirm').click();
    await page.getByText('Noch keine Lernkarten', { exact: true }).waitFor();
    await page.evaluate(() => window.WortwerkRepository.flushLibraryWrites());
    assert.equal(await clear.isVisible(), false);
    assert.deepEqual([...db.cards.keys()].sort(), ['card-cell', 'card-word']);
    assert.equal(db.sets.get('vocab').folder_id, 'unit');
    assert.equal(db.sets.get('vocab').data.lastFullRound, null);
    assert.equal(db.study_sessions.has('open'), false);

    await page.locator('#add-card').click();
    await page.fill('#f-front', 'der Baum');
    await page.fill('#f-back', 'l’arbre');
    await page.click('#form-submit');
    await page.locator('.flash-row').waitFor();
    assert.equal(await search.inputValue(), '', 'A new card must not be hidden by the old filter');
    await page.evaluate(() => window.WortwerkRepository.flushLibraryWrites());
    await page.reload();
    await openDeck();
    assert.equal(await page.locator('.flash-row').count(), 1);
    assert.match(await page.locator('.flash-row').innerText(), /der Baum/);
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log('PASS', engine, 'clear filtered deck, cancel, preserve other decks, refill and reload');
  } finally {
    await context.close();
  }
}

async function verifyResponsiveWorkspace(browser, origin, engine) {
  const library = structuredClone(fixture);
  for (const record of [library.subjects[0], library.folders[0], library.sets[0]]) {
    record.name = 'Informationsverarbeitungstechnologien'.repeat(2);
  }
  const { page, context, errors, unexpected } = await setup(browser, origin, { width: 320, height: 568 }, true, 'dark', library);
  try {
    const checkWidth = async () => {
      const clipped = await page.evaluate(() => {
        const containers = document.querySelectorAll('html, dialog[open], dialog[open] :is(.dialog-body, .dialog-actions)');
        return [...containers].filter(el => el.scrollWidth > el.clientWidth + 2).map(el => el.id || el.className || el.tagName);
      });
      assert.deepEqual(clipped, [], 'Long names must fit the workspace and editor at phone width');
    };
    for (const selector of ['[data-open-subject="fr"]', '[data-open-folder="unit"]', '[data-open-set="vocab"]']) {
      await page.locator(selector).click();
      await checkWidth();
    }
    for (const selector of ['#add-card', '#import-this']) {
      await page.locator(selector).click();
      await page.locator('dialog[open]').waitFor();
      await checkWidth();
      await page.keyboard.press('Escape');
      await page.locator('dialog[open]').waitFor({ state: 'hidden' });
    }

    // A desktop preference must survive the drawer opening in a short landscape window.
    const resize = async (width, height, label) => {
      await page.setViewportSize({ width, height });
      await page.locator(`#navigation-toggle[aria-label="${label}"]`).waitFor();
    };
    await resize(834, 1194, 'Seitenleiste ausblenden');
    assert.ok(await page.locator('#card-search').evaluate(el => parseFloat(getComputedStyle(el).fontSize) >= 16));
    await page.locator('#navigation-toggle').click();
    await resize(844, 390, 'Navigation öffnen');
    await page.locator('#navigation-toggle').click();
    await page.waitForFunction(() => {
      const nav = document.querySelector('#app-navigation');
      const rect = nav.getBoundingClientRect();
      return nav.getAttribute('aria-modal') === 'true' && !nav.inert && rect.left >= -1 && rect.width > 0 && rect.width < innerWidth;
    });
    await resize(834, 1194, 'Seitenleiste einblenden');
    assert.ok(await page.locator('#app-navigation').evaluate(el => el.inert && !el.hasAttribute('aria-modal')));
    assert.ok(await page.locator('#card-search').isVisible());
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log('PASS', engine, 'phone editors, long labels, tablet controls and landscape navigation');
  } finally {
    await context.close();
  }
}

let server;
try{
  server=process.env.QA_BASE_URL?{origin:new URL(process.env.QA_BASE_URL).origin}:await startServer();
  for(const engine of (process.env.QA_ENGINES||'chromium,webkit').split(',')){
    assert.ok(playwright[engine]);
    const browser=await playwright[engine].launch(engine==='chromium'&&process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{});
    const profiles=[[{width:1366,height:768},false,'dark'],[{width:390,height:740},false,'light'],[{width:320,height:568},true,'dark']];
    try{
      await verifyExamMaterials(browser,server.origin,engine);
      await verifyDeckWorkspace(browser,server.origin,engine);
      await verifyClearCards(browser,server.origin,engine);
      await verifyResponsiveWorkspace(browser,server.origin,engine);
      await verifySubjectActions(browser,server.origin,engine);
      await verifyExamPractice(browser,server.origin,engine);
      await verifyExamOrder(browser,server.origin,engine,false);
      if(engine==='chromium')await verifyExamOrder(browser,server.origin,engine,true);
      await verifyFolderDrop(browser,server.origin,engine,false);
      if(engine==='chromium')await verifyFolderDrop(browser,server.origin,engine,true);
      await verifyBackDrop(browser,server.origin,engine,false);
      if(engine==='chromium')await verifyBackDrop(browser,server.origin,engine,true);
      for(const [viewport,reduced,colorScheme] of process.env.QA_SMOKE?profiles.slice(0,2):profiles)await verifyExams(browser,server.origin,engine,viewport,reduced,colorScheme);}
    finally{await browser.close();}
  }
}finally{if(server?.child){server.child.kill();await once(server.child,'exit');}}
