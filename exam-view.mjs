import './presentation.js';
import { itemActions } from './item-menu.mjs';
import { examDateStatus, createExamSetLookup } from './exams.mjs';

import { actionIcon, escapeText } from './view-helpers.mjs';

const { subjectCardStyle } = globalThis.WortwerkPresentation;

export function examIcon(size = 20) {
  const dimension = Number.isFinite(size) ? Math.max(12, Math.min(64, size)) : 20;
  return `<svg viewBox="0 0 24 24" width="${dimension}" height="${dimension}" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M9 4H6a2 2 0 0 0-2 2v14h16V6a2 2 0 0 0-2-2h-3"/>
    <rect x="9" y="2" width="6" height="4" rx="1.5"/>
    <path d="m8 13 2.5 2.5L16 10"/>
  </svg>`;
}

const calendarIcon = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4m8-4v4M4 10h16"/></svg>';
const clockIcon = '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="7.6"/><path d="M10 5.8V10l2.8 1.8"/></svg>';
const stackIcon = '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><rect x="2" y="8" width="16" height="10" rx="2"/><path d="M4 5h12M6 2h8"/></svg>';
const linkIcon = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m10 13 4-4m-6 7-2 2a3.5 3.5 0 0 1-5-5l4-4a3.5 3.5 0 0 1 5 0m4-1 2-2a3.5 3.5 0 0 1 5 5l-4 4a3.5 3.5 0 0 1-5 0" transform="translate(1 0)"/></svg>';
const notesIcon = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10l-6 6v-4a2 2 0 0 1 2-2h4M8 8h8m-8 4h5"/></svg>';

const fullDate = new Intl.DateTimeFormat('de-CH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
function dateText(value, status) {
  if (status.state === 'invalid') return status.label;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  date.setFullYear(year, month - 1, day);
  date.setHours(12, 0, 0, 0);
  return fullDate.format(date);
}

function statusMarkup(status) {
  const soon = status.days > 0 && status.days <= 7;
  return `<span class="exam-date-badge" data-state="${status.state}"${soon ? ' data-soon' : ''}>${clockIcon}${escapeText(status.label)}</span>`;
}

function safeLinks(exam) {
  return (Array.isArray(exam.examLinks) ? exam.examLinks : []).flatMap(link => {
    if (!link || typeof link !== 'object') return [];
    try {
      const url = new URL(link.url);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return [];
      return [{ url: url.href, host: url.hostname, title: String(link.title || '').trim() || url.hostname }];
    } catch { return []; }
  });
}

function materialLink({ url, title, host }) {
  return `<li>
    <a href="${escapeText(url)}" target="_blank" rel="noopener noreferrer">
      <span><strong>${escapeText(title)}</strong>${title === host ? '' : `<small>${escapeText(host)}</small>`}</span>
      <span class="sr-only">Öffnet in neuem Tab</span>
      <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 15 15 5M5 5h10v10"/></svg>
    </a>
  </li>`;
}

// Only group unambiguous lists for display. Editing and sharing use the original text.
function renderExamNotes(notes) {
  const bullet = /^[•◦▪‣–*-][ \t]+(?=\S)/u;
  const blocks = notes.split(/\r?\n(?:[ \t]*\r?\n)+/).map(text => {
    const lines = text.split(/\r?\n/).map(line => line.trim());
    const title = bullet.test(lines[0]) ? '' : lines.shift();
    if (!lines.length || !lines.every(line => bullet.test(line))) return { text };
    return { title, items: lines.map(line => line.replace(bullet, '')) };
  });
  if (!blocks.some(block => block.items)) return `<p class="exam-notes">${escapeText(notes)}</p>`;

  const sections = blocks.map(({ text, title, items }, index) => {
    if (!items) {
      const intro = index === 0 && !text.includes('\n') && text.length <= 90;
      return `<p class="${intro ? 'exam-note-intro' : 'exam-note-text'}">${escapeText(text)}</p>`;
    }
    const heading = title ? `<h3>${escapeText(title)}</h3>` : '';
    return `<div class="exam-note-topic">${heading}<ul>${items.map(item => `<li>${escapeText(item)}</li>`).join('')}</ul></div>`;
  });
  return `<div class="exam-notes exam-note-groups">${sections.join('')}</div>`;
}

function examMaterials(exam) {
  const notes = String(exam.examNotes || '').trim();
  const links = safeLinks(exam);
  if (!notes && !links.length) return '';
  const heading = (key, icon, label, count = '') => `<div class="exam-material-title">
    <h2 id="exam-${key}-title">${icon} ${label}${count}</h2>
    <button type="button" class="text-button" data-edit-material="${key}" aria-label="${label} bearbeiten">
      ${actionIcon('m15 5 4 4M4 16 17 3a2.83 2.83 0 0 1 4 4L8 20l-5 1Z')}<span>Bearbeiten</span>
    </button>
  </div>`;
  return `<div class="exam-material-grid exam-material-panel">
    ${notes ? `<section aria-labelledby="exam-notes-title">
      ${heading('notes', notesIcon, 'Notizen & Lernziele')}
      ${renderExamNotes(notes)}
    </section>` : ''}
    ${links.length ? `<section aria-labelledby="exam-links-title">
      ${heading('links', linkIcon, 'Links', `<span class="count-label">${links.length}</span>`)}
      <ul class="exam-links">${links.map(materialLink).join('')}</ul>
    </section>` : ''}
  </div>`;
}

function examCard(sets, exam, subjects, status) {
  const subject = subjects.get(exam.subjectId);
  const subjectName = escapeText(subject?.name || 'Ohne Fach');
  const date = escapeText(dateText(exam.examDate, status));
  const links = safeLinks(exam);
  const extra = links.length + (String(exam.examNotes || '').trim() ? 1 : 0);
  const materials = [];
  if (sets.length) materials.push(`${sets.length} Lernstapel`);
  if (extra) materials.push(`${extra} ${sets.length ? 'weitere ' : ''}${extra === 1 ? 'Unterlage' : 'Unterlagen'}`);
  const summary = materials.join(' · ') || 'Noch keine Unterlagen';
  const dateLine = status.state === 'invalid' ? '' :
    `<span class="exam-card-date">${calendarIcon}<time datetime="${escapeText(exam.examDate)}">${date}</time></span>`;
  return `<article class="exam-card" ${subject ? `style="${subject.style}"` : ''}>
    <button type="button" class="exam-card-open" data-exam-open="${escapeText(exam.id)}" aria-label="${escapeText(exam.name)} öffnen" aria-description="${subjectName}, ${date}, ${summary}">
      <span class="exam-card-top">
        <span class="exam-card-subject">${subjectName}</span>
        ${statusMarkup(status)}
      </span>
      <span class="exam-card-title">${escapeText(exam.name)}</span>
      ${dateLine}
      <span class="exam-card-footer"><span class="exam-card-summary">${stackIcon}${summary}</span></span>
    </button>
    ${itemActions('exam',exam,{count:subjects.size})}
  </article>`;
}

export function renderExamsPage({ library, exams = [], subjects = library.subjects, subjectId = '', today = new Date() }) {
  const bySubject = new Map(subjects.map(({ id, name, color }, index) =>
    [id, { name, style: subjectCardStyle(color, index) }]));
  const current = exams.filter(exam => !subjectId || exam.subjectId === subjectId);
  const forthcoming = [], past = [];
  const lookup = createExamSetLookup(library);
  for (const exam of current) {
    const status = examDateStatus(exam.examDate, today);
    const group = status.state === 'past' ? past : forthcoming;
    group.push(examCard(lookup(exam), exam, bySubject, status));
  }
  const section = (title, cards, className = '') => cards.length ? `
    <section class="library-section ${className}">
      <div class="section-head"><h2>${title}<span class="count-label">${cards.length}</span></h2></div>
      <div class="exam-grid">${cards.join('')}</div>
    </section>` : '';
  return `<section class="exams-page" aria-labelledby="exams-title">
    <header class="page-heading exam-heading">
      <h1 class="page-title" id="exams-title">Tests</h1>
      ${subjects.length ? `<div class="exam-filter"${subjectId ? ' data-filtered' : ''}>
        <label class="sr-only" for="exam-subject-filter">Fach</label>
        <svg class="exam-filter-icon" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M2 5h16M5 10h10M8 15h4"/></svg>
        <select id="exam-subject-filter" data-exam-subject-filter>
          <option value="">Alle Fächer</option>
          ${subjects.map(subject => `<option value="${escapeText(subject.id)}"${subjectId === subject.id ? ' selected' : ''}>${escapeText(subject.name)}</option>`).join('')}
        </select>
        <svg class="exam-filter-chevron" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
        <span class="sr-only" role="status">${current.length} ${current.length === 1 ? 'Test' : 'Tests'}</span>
      </div>` : ''}
      <button type="button" class="primary-button" data-exam-create><span class="create-plus" aria-hidden="true">＋</span> ${subjects.length?'Test anlegen':'Fach anlegen'}</button>
    </header>
    ${!current.length ? `<section class="empty-state exam-empty"><span class="exam-symbol" aria-hidden="true">${examIcon(26)}</span><h2>${exams.length ? 'Noch keine Tests in diesem Fach' : 'Noch keine Tests'}</h2><p>${subjects.length?'Lege einen Test mit Fach und Datum an. Ergänze Lernstapel, Notizen und Links.':'Lege zuerst ein Fach an. Danach kannst du einen Test hinzufügen.'}</p><button type="button" class="quiet-button" data-exam-create>${subjects.length?'Test anlegen':'Fach anlegen'}</button></section>` : section('Bevorstehende Tests', forthcoming) + section('Vergangene Tests', past, 'exam-past-section')}
  </section>`;
}

export function renderExamDetail({ exam, subject, missedCount = 0, orderingMarkup = '', setsMarkup = '', sets = [], today = new Date(), materialsMarkup = '' }) {
  const status = examDateStatus(exam.examDate, today);
  return `<section class="exam-detail" aria-labelledby="exam-title">
    <header class="subpage-heading exam-detail-heading">
      <button type="button" class="back-button" data-exam-back aria-label="Zurück zu Tests" title="Zurück zu Tests"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m13 6-6 6 6 6M7 12h12"/></svg></button>
      <div class="subject-heading">
        <span class="exam-symbol">${examIcon(30)}</span>
        <div>
          <div class="page-context">Test · ${escapeText(subject?.name || 'Ohne Fach')}</div>
          <h1 class="page-title" id="exam-title">${escapeText(exam.name)}</h1>
        </div>
        <div class="exam-detail-status">
          ${status.state === 'invalid' ? '' : `<time datetime="${escapeText(exam.examDate)}">${escapeText(dateText(exam.examDate, status))}</time>`}
          ${statusMarkup(status)}
        </div>
      </div>
      <div class="library-detail-actions">${sets.length ? `<button type="button" class="primary-button" data-exam-practice ${missedCount ? '' : 'disabled'} title="Zuletzt falsch beantwortete Karten aus den Lernstapeln dieses Tests">Unsichere Karten üben (${missedCount})</button>` : ''}<button type="button" class="quiet-button" data-share-kind="exam" data-item-id="${escapeText(exam.id)}" aria-haspopup="dialog">${linkIcon} Teilen</button><details class="management-menu"><summary>Verwalten <span class="management-chevron" aria-hidden="true"></span></summary><div class="management-menu-panel"><button type="button" data-exam-edit="${escapeText(exam.id)}">Test bearbeiten</button><button type="button" class="danger-action" data-exam-delete="${escapeText(exam.id)}">Test löschen</button></div></details></div>
    </header>
    <section class="library-section" aria-labelledby="exam-study-title"><div class="section-head exam-material-heading"><h2 id="exam-study-title">Lernstapel<span class="count-label">${sets.length}</span></h2><div class="section-actions">${orderingMarkup}<button type="button" class="quiet-button" data-exam-materials>Unterlagen verwalten</button><button type="button" class="primary-button" data-exam-new-set><span class="create-plus" aria-hidden="true">＋</span> Lernstapel erstellen</button></div></div>
      ${setsMarkup ? `<div class="set-grid">${setsMarkup}</div>` : '<div class="empty-state exam-sets-empty"><h2>Noch keine Lernstapel</h2><p>Wähle unter «Unterlagen verwalten» vorhandene Stapel aus oder erstelle einen neuen.</p></div>'}
    </section>
    ${examMaterials(exam)}
    ${materialsMarkup}
  </section>`;
}
