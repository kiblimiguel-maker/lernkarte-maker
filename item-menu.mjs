const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const actionDots='<svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>';

export function shareButton(kind,item,detail=false){
    return `<button type="button" class="library-share-button${detail?' quiet-button':''}" data-share-kind="${kind}" data-item-id="${esc(item.id)}" aria-haspopup="dialog"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3m-4 4 4-4 4 4M7 11H5a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1h-2"/></svg>Teilen</button>`;
  }

// Each grid uses the same disclosure. A link inside a test owns neither
// the source deck nor its position in the library.
export function itemActions(type, item, { inExam=false, linked=false, count }={}) {
  const id = esc(item.id);
  const button = (attribute, label, extra='') =>
    `<button type="button" ${attribute}="${id}" ${extra}>${label}</button>`;
  const edit = label => button('data-item-id', label, `data-item-edit="${type}"`);
  const move = label => button('data-item-id', label, `data-move-item="${type}"${(type==='subject'||inExam)&&count<2?' disabled':''}`);
  const remove = label => button('data-item-id', label, `class="danger-action" data-item-delete="${type}"`);
  let actions;
  if (type === 'exam') {
    actions = button('data-exam-edit','Test bearbeiten')
      + button('data-exam-change-subject','Fach wechseln …', count<2?'disabled':'')
      + button('data-exam-manage','Unterlagen verwalten')
      + shareButton(type,item)
      + button('data-exam-delete','Test löschen','class="danger-action"');
  } else if (type === 'subject') {
    actions = edit('Fach bearbeiten') + move('Verschieben …') + remove('Fach löschen');
  } else if (type === 'folder') {
    actions = move('Verschieben …') + edit('Name & Farbe ändern') + shareButton(type,item) + remove('Ordner löschen');
  } else {
    actions = move(inExam?'Im Test verschieben …':'Verschieben …')
      + edit('Bearbeiten & Design') + shareButton('set',item)
      + (inExam && linked ? button('data-unlink-set','Aus Test entfernen','class="danger-action"') : remove('Lernstapel löschen'));
  }
  return `<details class="item-menu">
    <summary aria-label="Aktionen für ${esc(item.name)}" title="Aktionen">${actionDots}</summary>
    <div class="item-menu-panel">${actions}</div>
  </details>`;
}
