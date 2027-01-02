import { escapeText as esc } from './view-helpers.mjs';

export const actionDots='<svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>';

export function shareButton(kind,item,detail=false){
    return `<button type="button" class="library-share-button${detail?' quiet-button':''}" data-share-kind="${kind}" data-item-id="${esc(item.id)}" aria-haspopup="dialog"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3m-4 4 4-4 4 4M7 11H5a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1h-2"/></svg>Teilen</button>`;
  }

// One stroke width and one optical size, so every label starts on the same line.
const menuIcons = {
  edit: 'm4 20 .9-4L15.8 5.1a1.8 1.8 0 0 1 2.5 0l.6.6a1.8 1.8 0 0 1 0 2.5L8 19.1 4 20Zm10-13 3 3',
  move: 'M3.5 17.5v-11A1.5 1.5 0 0 1 5 5h3.9l2.1 2.5h8A1.5 1.5 0 0 1 20.5 9v8.500A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.500ZM8.5 13.200h6.500m-2.5-2.5 2.5 2.5-2.5 2.5',
  reorder: 'M8 19V5M4.5 8.5 8 5l3.5 3.500M16 5v14m-3.5-3.500L16 19l3.5-3.5',
  share: 'M12 15V3m-4 4 4-4 4 4M7 11H5a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1h-2',
  delete: 'M4.5 7h15M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2M6.5 7l.8 11.600a1.5 1.5 0 0 0 1.5 1.400h6.400a1.5 1.5 0 0 0 1.5-1.400L17.5 7m-7.2 4v5m3.4-5v5',
  materials: 'm12 4 8 4-8 4-8-4 8-4ZM4 12l8 4 8-4M4 16l8 4 8-4',
  subject: 'M19 16.500V4H7a2 2 0 0 0-2 2v12.250M19 16.500H6.750a1.75 1.75 0 0 0 0 3.500H19v-3.500Z',
  swap: 'M4 8.500h15m-3.5-3.500L19 8.5 15.5 12M20 15.500H5M8.5 12 5 15.5 8.5 19',
  unlink: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm-3.5 8h7',
  first: 'M20 12H8.500m4.5-4.500L8.5 12l4.5 4.500M4.5 6v12',
  previous: 'M19.5 12h-15M9 7.5 4.5 12 9 16.5',
  next: 'M4.5 12h15M15 7.500l4.5 4.5-4.5 4.5',
  last: 'M4 12h11.500M11 7.500l4.5 4.5-4.5 4.500M19.5 6v12',
  position: 'M4 7h16M4 12h16M4 17h10'
};
const menuIcon = name => `<svg class="menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${menuIcons[name]}"/></svg>`;
const submenuChevron = '<svg class="menu-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 4 4 4-4 4"/></svg>';

export const menuSeparator = '<div class="menu-separator" role="separator"></div>';

export function menuItem(icon, label, attributes = '', danger = false, trailing = '') {
  const symbol = menuIcons[icon] ? menuIcon(icon) : icon;
  return `<button type="button" role="menuitem" tabindex="-1" class="menu-item${danger ? ' danger-action' : ''}" ${attributes}>${symbol}<span class="menu-label">${label}</span>${trailing}</button>`;
}

const menuPanel = (label, items) =>
  `<div class="action-menu" role="menu" aria-label="${esc(label)}" tabindex="-1" popover="manual">${items}</div>`;

// Puts a submenu in place of a plain action, or refreshes it on a later opening.
export function attachSubmenu(action, { icon, label, items }) {
  let group = action.closest('.menu-group');
  if (!group) {
    group = document.createElement('div');
    group.className = 'menu-group';
    group.setAttribute('role', 'none');
    action.replaceWith(group);
  }
  group.innerHTML = menuItem(icon, esc(label), 'aria-haspopup="menu" aria-expanded="false"', false, submenuChevron)
    + menuPanel(label, items);
}

export function managementMenu(items) {
  return `<div class="management-menu"><button type="button" class="menu-trigger" title="Verwalten" aria-haspopup="menu" aria-expanded="false"><span class="management-label">Verwalten</span> <span class="management-chevron" aria-hidden="true"></span></button>${menuPanel('Verwalten', items)}</div>`;
}

// Each grid uses the same menu. A link inside a test owns neither
// the source deck nor its position in the library.
export function itemActions(type, item, { inExam=false, linked=false, count }={}) {
  const id = esc(item.id);
  const entry = (icon, label, attribute, extra='') => menuItem(icon, label, `${attribute}="${id}"${extra && ` ${extra}`}`);
  const edit = label => entry('edit', label, 'data-item-id', `data-item-edit="${type}"`);
  const positions = type==='subject'||inExam;
  const move = label => entry(positions?'reorder':'move', label, 'data-item-id', `data-move-item="${type}"${positions&&count<2?' disabled':''}`);
  const share = kind => entry('share', 'Teilen', 'data-item-id', `data-share-kind="${kind}" aria-haspopup="dialog"`);
  const remove = (label, attribute='data-item-id', extra=`data-item-delete="${type}"`, icon='delete') =>
    menuSeparator + menuItem(icon, label, `${attribute}="${id}" ${extra}`, true);
  let actions;
  if (type === 'exam') {
    actions = entry('edit','Test bearbeiten','data-exam-edit')
      + entry('subject','Fach wechseln …','data-exam-change-subject',count<2?'disabled':'')
      + entry('materials','Unterlagen verwalten','data-exam-manage')
      + share(type)
      + remove('Test löschen','data-exam-delete','');
  } else if (type === 'subject') {
    actions = edit('Fach bearbeiten') + move('Verschieben …') + remove('Fach löschen');
  } else if (type === 'folder') {
    actions = edit('Name & Farbe ändern') + move('Verschieben …') + share(type) + remove('Ordner löschen');
  } else {
    actions = edit('Bearbeiten & Design') + move(inExam?'Im Test verschieben …':'Verschieben …') + share('set')
      + (inExam && linked ? remove('Aus Test entfernen','data-unlink-set','','unlink') : remove('Lernstapel löschen'));
  }
  const label = `Aktionen für ${item.name}`;
  return `<div class="item-menu">
    <button type="button" class="menu-trigger" aria-label="${esc(label)}" title="Aktionen" aria-haspopup="menu" aria-expanded="false">${actionDots}</button>
    ${menuPanel(label, actions)}
  </div>`;
}
