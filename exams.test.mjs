import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { examDateStatus, examSets, createExamSetLookup, reorderedExamSetIds, isExam, sortedExams, validateExamInput, planExamSubjectChange } from './exams.mjs';
import { renderExamsPage, renderExamDetail } from './exam-view.mjs';
import { itemActions } from './item-menu.mjs';
import { toLibraryRows } from './repository-core.mjs';
const model = createRequire(import.meta.url)('./model.js');
const { normalizeLibrary } = model;

const exam = { id: 'exam', subjectId: 'fr', name: 'Verben', kind: 'exam', examDate: '2026-11-25', examSetIds: ['linked', 'direct', 'linked', 'missing', 'foreign'] };
const library = {
  subjects: [{ id: 'fr', name: 'Französisch' }, { id: 'bio', name: 'Biologie' }],
  folders: [exam, { id: 'child', subjectId: 'fr', parentId: 'exam' }, { id: 'deep', subjectId: 'fr', parentId: 'child' }, { id: 'bad-parent', subjectId: 'bio', parentId: 'exam' }],
  sets: [
    { id: 'linked', subjectId: 'fr', folderId: 'outside' },
    { id: 'direct', subjectId: 'fr', folderId: 'exam' },
    { id: 'nested', subjectId: 'fr', folderId: 'deep' },
    { id: 'unselected', subjectId: 'fr', folderId: 'outside' },
    { id: 'foreign', subjectId: 'bio', folderId: 'bad-parent' }
  ]
};
const original = structuredClone(library);
assert.equal(isExam(exam), true);
assert.equal(isExam({ kind: 'folder' }), false);
assert.equal(isExam(null), false);
assert.deepEqual(examSets(library, exam).map(set => set.id), ['linked', 'direct', 'foreign', 'nested']);
assert.equal(examSets(library, exam)[0], library.sets[0], 'links retain existing cards and learning state');
assert.deepEqual(examSets(library, { kind: 'folder', id: 'exam', subjectId: 'fr' }), []);
assert.deepEqual(examSets({}, exam), []);
assert.deepEqual(library, original, 'collecting exam material must not move or copy any original');

const grouped = createExamSetLookup({ ...library, sets: library.sets.slice().reverse() });
assert.deepEqual(grouped({ ...exam, examSetIds: [] }).map(s => s.id), ['nested', 'direct']);
assert.deepEqual(grouped({ ...exam, id: 'child', examSetIds: [] }).map(s => s.id), ['nested']);
assert.deepEqual(grouped(exam).map(s => s.id), ['linked', 'direct', 'foreign', 'nested']);
const members = examSets(library, exam);
const order = reorderedExamSetIds(members, 'nested', 'direct', 'before');
assert.deepEqual(order, ['linked', 'nested', 'direct', 'foreign']);
assert.equal(reorderedExamSetIds(members, 'nested', 'foreign', 'after'), null, 'Skip no-op drops.');
assert.equal(reorderedExamSetIds(members, 'unselected', 'linked', 'before'), null);
assert.equal(reorderedExamSetIds(members, 'linked', 'missing', 'after'), null);
const orderedExam = {...exam, examSetOrder: [...order, 'nested', 'missing', 'unselected']};
assert.deepEqual(examSets(library,orderedExam).map(item=>item.id), order, 'Ordering cannot add unrelated or duplicate decks.');
assert.deepEqual(examSets(library,{...orderedExam,examSetIds:['linked']}).map(item=>item.id), ['linked','nested','direct'], 'A removed link disappears.');
const movedOut = {...library,sets:library.sets.map(item=>item.id==='nested'?{...item,folderId:null}:item)};
assert.ok(!examSets(movedOut,orderedExam).some(item=>item.id==='nested'), 'A saved order cannot retain a contained deck moved out of the exam.');
assert.deepEqual(examSets(library,{...exam,examSetOrder:['nested']}).map(item=>item.id), ['nested', 'linked', 'direct', 'foreign'], 'New material follows previously ordered decks.');
assert.deepEqual(library, original, 'Sorting test links preserves the underlying library.');

const cyclic = structuredClone(library);
cyclic.folders[1].parentId = 'deep';
cyclic.folders[2].parentId = 'child';
assert.deepEqual(examSets(cyclic, exam).map(set => set.id), ['linked', 'direct', 'foreign'], 'parent cycles terminate and do not include an unrelated branch');
const rootCycle = structuredClone(library);
rootCycle.folders[0].parentId = 'deep';
assert.deepEqual(examSets(rootCycle, rootCycle.folders[0]).map(set => set.id), ['linked', 'direct', 'foreign', 'nested']);

assert.deepEqual(examDateStatus('2026-11-24', new Date(2026, 10, 24, 23, 59)), { label: 'Heute', state: 'today', days: 0 });
assert.deepEqual(examDateStatus('2026-11-25', '2026-11-24'), { label: 'Morgen', state: 'upcoming', days: 1 });
assert.deepEqual(examDateStatus('2026-11-23', '2026-11-24'), { label: 'Gestern', state: 'past', days: -1 });
assert.equal(examDateStatus('2026-11-29', '2026-11-24').label, 'In 5 Tagen');
assert.equal(examDateStatus('2026-11-19', '2026-11-24').label, 'Vor 5 Tagen');
assert.equal(examDateStatus('2026-03-30', new Date(2026, 2, 28, 23, 30)).days, 2, 'spring DST does not shorten a calendar day');
assert.equal(examDateStatus('2026-10-26', new Date(2026, 9, 24, 23, 30)).days, 2, 'autumn DST does not lengthen a calendar day');
assert.equal(examDateStatus('2028-02-29', '2028-02-28').days, 1, 'leap day is accepted');
for (const value of ['', '2026-02-29', '2026-04-31', '2026-13-01', '2026-01-00', '0000-01-01', '24.11.2026', '2026-11-24T00:00:00Z']) assert.equal(examDateStatus(value).state, 'invalid', value);
assert.equal(examDateStatus('2026-11-24', new Date('invalid')).state, 'invalid');

const future = { ...exam, id: 'future', examDate: '2026-11-30' };
const today = { ...exam, id: 'today', examDate: '2026-11-24' };
const older = { ...exam, id: 'older', examDate: '2026-11-01' };
const yesterday = { ...exam, id: 'yesterday', examDate: '2026-11-23' };
const invalid = { ...exam, id: 'invalid', examDate: 'nonsense' };
const sorting = { folders: [older, future, yesterday, invalid, today, exam, { id: 'folder', subjectId: 'fr' }, { ...exam, id: 'bio-exam', subjectId: 'bio' }] };
assert.deepEqual(sortedExams(sorting, { subjectId: 'fr', today: '2026-11-24' }).map(item => item.id), ['today', 'exam', 'future', 'yesterday', 'older', 'invalid']);
assert.equal(sortedExams(sorting, { today: '2026-11-24' }).length, 7);
assert.deepEqual(sorting.folders.map(item => item.id), ['older', 'future', 'yesterday', 'invalid', 'today', 'exam', 'folder', 'bio-exam'], 'sorting never mutates persistent order');

const input = { name: ' Verben-Test ', subjectId: 'fr', examDate: '2026-11-25', examNotes: ' Kapitel 1–3 ', examLinks: [{ id: 'notes', title: ' Schulunterlagen ', url: ' https://example.org/unterricht ' }], examSetIds: ['linked', 'direct', 'linked'] };
const saved = validateExamInput(input, library);
assert.equal(saved.error, null);
assert.deepEqual(saved.value, { name: 'Verben-Test', subjectId: 'fr', parentId: null, kind: 'exam', examDate: '2026-11-25', examNotes: 'Kapitel 1–3', examLinks: [{ id: 'notes', title: 'Schulunterlagen', url: 'https://example.org/unterricht' }], examSetIds: ['linked', 'direct'] });
assert.equal(input.name, ' Verben-Test ', 'validation leaves original input untouched');
assert.equal(validateExamInput({ name: 'Test', subjectId: 'fr', examDate: '2028-02-29' }, library).error, null);
assert.equal(validateExamInput({ ...input, examDate: '2000-01-01' }, library).error, null, 'past tests may be kept and edited');
assert.equal(validateExamInput({ ...input, examLinks: [{ url: 'https://example.org' }] }, library).value.examLinks[0].title, 'example.org');
for (const patch of [
  { name: '' }, { name: 'a'.repeat(101) }, { subjectId: 'absent' }, { examDate: '2026-02-29' },
  { examNotes: 'a'.repeat(20_001) }, { examNotes: {} }, { examLinks: {} }, { examSetIds: 'linked' },
  { examSetIds: ['missing'] }, { examSetIds: [null] },
  { examLinks: [{ url: 'javascript:alert(1)' }] }, { examLinks: [{ url: 'data:text/html,unsafe' }] },
  { examLinks: [{ url: '/relative-path' }] }, { examLinks: [{ url: 'https://user:secret@example.org' }] },
  { examLinks: [{ title: 'x'.repeat(101), url: 'https://example.org' }] },
  { examLinks: [{ url: 'https://example.org/' + 'x'.repeat(2048) }] },
  { examLinks: Array.from({ length: 51 }, (_, index) => ({ id: String(index), url: 'https://example.org' })) },
  { examLinks: [{ id: 'same', url: 'https://one.example' }, { id: 'same', url: 'https://two.example' }] }
]) {
  const result = validateExamInput({ ...input, ...patch }, library);
  assert.equal(result.value, null, JSON.stringify(patch).slice(0, 100));
  assert.ok(result.error);
}
assert.deepEqual(library, original, 'validation preserves linked originals and the library');
assert.equal(validateExamInput({...input,examSetIds:['foreign']},library).error,null,'own linked decks survive a subject change');
const examDetails = {
  examNotes: 'Lernziel: Ich kann die Verben konjugieren.',
  examLinks: [{id:'course',title:'Kursunterlagen',url:'https://example.org/unterricht'}],
  examSetOrder: ['nested','linked','direct']
};
const movable=normalizeLibrary({...library,folders:library.folders.filter(f=>f.id!=='bad-parent').map(f=>f.id==='exam'?{...f,...examDetails}:f),sets:library.sets.filter(s=>s.id!=='foreign'),cards:[{id:'kept',setId:'direct',front:'A',back:'B',correctCount:4}]});
const beforeMove=structuredClone(movable);
const moved=planExamSubjectChange(movable,'exam','bio',model);
assert.equal(moved.error,null);assert.equal(moved.changed,true);
assert.ok(moved.value.folders.filter(f=>['exam','child','deep'].includes(f.id)).every(f=>f.subjectId==='bio'));
assert.ok(moved.value.sets.filter(s=>['direct','nested'].includes(s.id)).every(s=>s.subjectId==='bio'));
assert.equal(moved.value.sets.find(s=>s.id==='linked').subjectId,'fr');
const movedExam=moved.value.folders.find(f=>f.id==='exam');
assert.equal(movedExam.examDate,exam.examDate);
assert.equal(movedExam.updatedAt,movable.folders.find(f=>f.id==='exam').updatedAt,'A location change must not fabricate a new content revision.');
assert.equal(movedExam.examNotes,examDetails.examNotes);
assert.deepEqual(movedExam.examLinks,examDetails.examLinks);
assert.deepEqual(examSets(moved.value,movedExam).map(s=>s.id),examDetails.examSetOrder);
assert.deepEqual(moved.value.cards,movable.cards);assert.deepEqual(movable,beforeMove,'planning does not mutate live or pending data');
assert.equal(planExamSubjectChange(movable,'exam','fr',model).changed,false);
assert.ok(planExamSubjectChange(movable,'exam','missing',model).error);
assert.ok(planExamSubjectChange(movable,'missing','bio',model).error);
assert.ok(planExamSubjectChange(movable,'exam','bio',{}).error);
const savedExam={id:'saved',...saved.value,position:2};
const stored=normalizeLibrary({...library,folders:[savedExam],cards:[]});
const rows=toLibraryRows('folders',stored,'owner');
assert.equal(rows[0].user_id,'owner');assert.equal(rows[0].subject_id,'fr');
const loaded=normalizeLibrary({...library,folders:rows.map(row=>JSON.parse(JSON.stringify(row.data))),cards:[]});
assert.deepEqual(loaded.folders[0].examLinks,saved.value.examLinks);
assert.deepEqual(loaded.folders[0].examSetIds,saved.value.examSetIds);
assert.equal(loaded.folders[0].examDate,'2026-11-25');
assert.equal(loaded.folders[0].kind,'exam','existing folder persistence keeps the test subtype');
const unsafe={...savedExam,name:'<img src=x onerror=alert(1)>',examNotes:'<script>unsafe</script>',examLinks:[{url:'javascript:alert(1)'},{url:'https://user:secret@example.org'}]};
const detail=renderExamDetail({exam:unsafe,subject:library.subjects[0]});
assert.ok(detail.includes('&lt;script&gt;unsafe&lt;/script&gt;'));
assert.ok(!detail.includes('href="javascript:'));assert.ok(!detail.includes('user:secret'));
assert.ok(!detail.includes('<img src=x'));
assert.ok(!detail.includes('exam-links-title'), 'Unsafe links do not leave an empty section');
const materials = (examNotes, examLinks = []) => renderExamDetail({exam: {...exam, examNotes, examLinks}});
assert.doesNotMatch(materials('  \n '), /exam-material-panel/);
assert.match(materials(''), /data-exam-materials/, 'The regular editor stays available on empty tests');
const onlyLinks = materials('', [{title:'Blatt',url:'https://example.org/blatt'}]);
assert.doesNotMatch(onlyLinks, /exam-notes-title/);
assert.match(onlyLinks, /<strong>Blatt<\/strong>/);
const outline = materials('Französisch\r\n\r\nGrammaire\r\n• être & avoir\r\n• Futur simple\r\n\r\n<Vocabulaire>\r\n- <script>Test<\/script>');
assert.doesNotMatch(outline, /exam-links-title|<script>|<Vocabulaire>/);
assert.match(outline, /<h3>Grammaire<\/h3>/);
assert.match(outline, /<li>être &amp; avoir<\/li>/);
assert.match(outline, /<h3>&lt;Vocabulaire&gt;<\/h3>/);
assert.equal((outline.match(/<li>/g) || []).length, 3);
assert.match(materials('Kapitel 2\n– Details\nS. 18–32'), /Kapitel 2\n– Details\nS. 18–32/, 'Mixed free text stays intact');
const page = renderExamsPage({library, exams:[unsafe], subjects:library.subjects});
assert.ok(page.includes('aria-label="Aktionen für &lt;img src=x') && !page.includes('<img src=x'));
for (const action of ['edit','change-subject','manage','delete']) assert.ok(page.includes(`data-exam-${action}="saved"`));
assert.ok(page.includes('data-share-kind="exam"'));

const previewLibrary = {subjects:[{id:'bio', name:'BIO', color:'#238B42'}], folders:[], sets:[]};
const renderPreview = (examDate, extra = {}) => renderExamsPage({
  library: previewLibrary,
  exams: [{kind:'exam', id:'exam-grid-bio', subjectId:'bio', name:'Zellbiologie', examDate, ...extra}],
  today: '2026-12-12'
});
const decemberExam = renderPreview('2026-12-14');
assert.match(decemberExam, /In 2 Tagen/);
assert.ok(decemberExam.includes('<time datetime="2026-12-14">Montag, 14. Dezember 2026</time>'));
assert.match(decemberExam, /Noch keine Unterlagen/);
assert.match(renderPreview('2026-12-14', {examNotes:'Wiederholen'}), /1 Unterlage</);
assert.match(renderPreview('2026-12-12'), /data-state="today"/);
assert.match(renderPreview('2026-12-19'), /data-soon/);
assert.doesNotMatch(renderPreview('2026-12-20'), /data-soon/);
assert.doesNotMatch(renderPreview('2026-12-11'), /data-soon/);
assert.doesNotMatch(renderPreview(''), /<time\b/);

assert.match(itemActions('exam',exam,{count:1}), /data-exam-change-subject="exam" disabled/);
const linkedActions = itemActions('set',library.sets[0],{inExam:true,linked:true,count:2});
assert.match(linkedActions, /data-unlink-set="linked"/);
assert.match(linkedActions, /data-move-item="set"/);
assert.doesNotMatch(linkedActions, /disabled|data-item-delete/);
const storedActions = itemActions('set',library.sets[1],{inExam:true,count:1});
assert.match(storedActions, /data-move-item="set" disabled/);
assert.match(storedActions, /data-item-delete="set"/);
assert.doesNotMatch(storedActions, /data-unlink-set/);
assert.doesNotMatch(itemActions('set',library.sets[0],{count:1}), /disabled|data-unlink-set/, 'A lone library deck can still move to another folder.');
for (const color of ['#91BB63', '#FFFFFF', '#000000']) {
  const markup=renderExamsPage({library,exams:[savedExam],subjects:[{id:savedExam.subjectId,name:'Fach',color}]});
  assert.ok(markup.includes(`--subject-surface:${color};--subject-ink:${color==='#000000'?'#FFFFFF':'#000000'}`));
}
for (const color of [undefined, '#fff; background: url(https://invalid.example)', '"><img src=x onerror=alert(1)>']) {
  const markup=renderExamsPage({library,exams:[savedExam],subjects:[{id:savedExam.subjectId,name:'Fach',color}]});
  assert.ok(markup.includes('--subject-surface:#C7433D;--subject-ink:#FFFFFF'));
  assert.ok(!markup.includes('<img src=x')&&!markup.includes('url(https://invalid.example)'),'malformed subject colours cannot inject HTML or CSS');
}
console.log('Exam model checks passed: valid dates, local calendar boundaries, safe links, independent material references, nested/cyclic folders and stable sorting.');
