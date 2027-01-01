import { legalConfig, legalPages, contactEmail, contactCategories } from './legal-config.mjs';
import { publicLegalNotice } from './legal-public-notices.mjs';

const publishedDocuments = typeof __PUBLISHED_LEGAL_DOCUMENTS__ === 'undefined' ? {} : __PUBLISHED_LEGAL_DOCUMENTS__;
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const renderSections = sections => sections.map(section =>
  `<section class="legal-section"><h3>${esc(section.title)}</h3>${section.paragraphs.map(text => `<p>${esc(text)}</p>`).join('')}${
    section.links?.filter(link => link.url.startsWith('https://')).map(link =>
      `<p><a class="legal-mail" href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">${esc(link.title)}</a></p>`
    ).join('') ?? ''
  }</section>`
).join('');
const reportCategory = 'Inhalt melden';
const privacyCategories = new Set(['Datenschutzanfragen', 'Auskunft über meine Daten', 'Kontolöschung anfragen']);

export function readLegalPage(hash = '') {
  const page = new URLSearchParams(String(hash).replace(/^#/, '')).get('legal');
  return Object.hasOwn(legalPages, page) ? page : null;
}

export function legalRouteHash(page, hash = '') {
  const original=String(hash).replace(/^#/,'');
  const parts=original?original.split('&').filter(part=>{
    try{return decodeURIComponent(part.split('=')[0].replace(/\+/g,' '))!=='legal';}catch{return true;}
  }):[];
  if (page!==null) {
    if(!Object.hasOwn(legalPages,page))throw new TypeError('Unbekannter rechtlicher Bereich');
    parts.push(`legal=${encodeURIComponent(page)}`);
  }
  const result = parts.join('&');
  return result ? `#${result}` : '';
}

function reportLink(hash, config) {
  const token = new URLSearchParams(hash.slice(1)).get('share');
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return '';
  const url = new URL(config.website);
  url.search = '';
  url.hash = new URLSearchParams({ share: token }).toString();
  return url.href;
}

export function contactMailto(email, category, message = '', config = legalConfig) {
  const safe = contactEmail(email);
  if (!safe || !contactCategories.includes(category) || typeof message !== 'string') return '';
  return `mailto:${safe.split('@').map(encodeURIComponent).join('@')}?subject=${encodeURIComponent(`${config.appName} – ${category}`)}&body=${encodeURIComponent(message)}`;
}

const dateLabel = value => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('de-CH',{dateStyle:'medium',timeStyle:'short'}).format(date) : '';
};

export function createLegalUI({ analytics = null, statisticsProvider = 'google', config = legalConfig, win = window, doc = document } = {}) {
  const statisticsName = statisticsProvider === 'vercel' ? 'Vercel Web Analytics' : 'Google Analytics 4';
  const statisticsPurpose = statisticsProvider === 'vercel'
    ? 'für freiwillige Statistiken zur Anzahl allgemeiner Aufrufe der App'
    : 'für freiwillige Besucherstatistiken und Funktionsnutzung';
  const dialog = doc.createElement('dialog');
  dialog.className = 'dialog wide legal-dialog';
  dialog.id = 'legal-dialog';
  dialog.setAttribute('aria-labelledby','legal-dialog-title');
  dialog.innerHTML = '<form><div class="dialog-head"><div><h2 id="legal-dialog-title" tabindex="-1"></h2><div class="legal-cookie-status" role="status" aria-atomic="true"></div></div><button type="button" class="icon-button" data-legal-close aria-label="Schliessen"><svg class="close-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button></div><div class="dialog-body legal-body" tabindex="0"></div><div class="dialog-actions legal-actions"></div></form>';
  doc.body.append(dialog);
  const body = dialog.querySelector('.legal-body'), footer = dialog.querySelector('.legal-actions'), title = dialog.querySelector('h2');
  const cookieStatus = dialog.querySelector('.legal-cookie-status');
  body.addEventListener('change', () => { cookieStatus.textContent = ''; });
  const banner = doc.createElement('aside');
  banner.className = 'consent-banner';
  banner.setAttribute('aria-labelledby','consent-banner-title');
  banner.hidden = true;
  const optionalStatistics = statisticsProvider === 'vercel'
    ? 'zählt Vercel Web Analytics allgemeine App-Aufrufe'
    : 'erfasst Google Analytics 4 allgemeine Aufrufe und die Nutzung von Funktionen';
  banner.innerHTML = `
    <div class="consent-banner-choice">
      <div class="consent-banner-copy">
        <h2 id="consent-banner-title">Deine Privatsphäre</h2>
        <p>Für deine Anmeldung und Einstellungen verwendet Lernkarten Maker lokalen Speicher. Mit deiner Erlaubnis ${optionalStatistics}.</p>
      </div>
      <div class="consent-banner-actions">
        <button type="button" class="quiet-button" data-consent-choice="necessary">Nur notwendige</button>
        <button type="button" class="quiet-button" data-consent-choice="accepted">Statistik erlauben</button>
      </div>
      <div class="consent-banner-links">
        <a class="consent-privacy-link" href="#legal=privacy" data-legal-page="privacy">Datenschutzerklärung</a>
        <button type="button" data-cookie-settings>Cookie-Einstellungen</button>
      </div>
    </div>
    <div class="consent-notice" hidden>
      <p id="consent-notice-title">Nur notwendige Technologien sind aktiv.</p>
      <button type="button" class="text-button" data-cookie-settings>Auswahl ändern</button>
      <button type="button" class="icon-button" data-dismiss-cookie-notice aria-label="Hinweis schliessen"><svg class="close-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button>
    </div>
    <p class="legal-error" data-legal-error data-banner-error role="alert" hidden></p>`;
  const authScreen = doc.getElementById('auth-screen');
  const loginPanel = authScreen?.querySelector('.auth-login');
  function placeBanner() {
    const inline = loginPanel && !authScreen.hidden;
    const parent = inline ? loginPanel : doc.body;
    if (banner.parentNode === parent) return;
    parent.insertBefore(banner, inline ? loginPanel.querySelector('.auth-preview') : null);
    bannerSpace();
  }
  const authVisibility = loginPanel ? new win.MutationObserver(placeBanner) : null;
  authVisibility?.observe(authScreen, { attributes: true, attributeFilter: ['hidden'] });
  placeBanner();
  let page = null, busy = false, destroyed = false, opener = null;
  let renderedCookieState;
  const available = () => analytics?.isAvailable?.() === true;
  const consent = () => analytics?.readConsent?.() || null;
  const setFooter = content => { footer.innerHTML = content; };
  const closeButton = '<button type="button" class="quiet-button" data-legal-close>Schliessen</button>';
  const showError = (message, target = body) => {
    let element = target.querySelector('[data-legal-error]');
    if (!element) { element=doc.createElement('p');element.className='legal-error';element.dataset.legalError='';element.setAttribute('role','alert');target.append(element); }
    element.textContent=message; element.hidden=false;
  };
  function bannerSpace() {
    const floating = !banner.hidden && banner.parentNode === doc.body;
    const height=floating ? Math.ceil(banner.getBoundingClientRect().height)+16 : 0;
    doc.documentElement.style.setProperty('--consent-banner-space',`${height}px`);
    doc.body.toggleAttribute('data-consent-banner',floating);
  }
  const observer = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(bannerSpace) : null;
  observer?.observe(banner);
  function syncConsent() {
    if (destroyed) return;
    const mode = analytics?.bannerMode?.();
    const notice = mode === 'notice';
    banner.classList.toggle('consent-banner--notice', notice);
    banner.querySelector('.consent-banner-choice').hidden = notice;
    banner.querySelector('.consent-notice').hidden = !notice;
    banner.setAttribute('aria-labelledby', notice ? 'consent-notice-title' : 'consent-banner-title');
    banner.hidden = !mode;
    if (!mode) banner.querySelector('[data-banner-error]').hidden = true;
    bannerSpace();
    if (page === 'cookies' && !busy) renderCookies(true);
  }

  function setRoute(next) {
    const url=new URL(win.location.href);
    const oldURL=url.href;
    url.hash=legalRouteHash(next,url.hash);
    win.history.replaceState(win.history.state,'',url);
    syncRoute();
    if(oldURL!==url.href)win.dispatchEvent(new win.HashChangeEvent('hashchange',{oldURL,newURL:url.href}));
  }
  function open(next) {
    if (!Object.hasOwn(legalPages,next)) return false;
    if (!dialog.open) opener=doc.activeElement;
    if (page===next) render();
    else setRoute(next);
    return true;
  }
  function close() { if(!busy)setRoute(null); }
  function syncRoute() {
    const next=readLegalPage(win.location.hash);
    if(next===page)return;
    page=next;
    if(!page){
      syncConsent();
      dialog.close();
      if (opener?.isConnected && opener.getClientRects().length) opener.focus({preventScroll:true});
      else if (banner.contains(opener)) {
        const target = authScreen && !authScreen.hidden ? '#google-sign-in' : '#navigation-toggle';
        doc.querySelector(target)?.focus({preventScroll:true});
      }
      opener = null;
      return;
    }
    if(!dialog.open)opener=doc.activeElement;
    render();
    if(!dialog.open)dialog.showModal();
    title.focus({preventScroll:true});
  }
  function renderDocument() {
    const document = publishedDocuments[page];
    setFooter(closeButton);
    if (!document) {
      const notice = publicLegalNotice(page, config);
      body.innerHTML = `<div class="legal-notice"><h3>${esc(notice.title)}</h3><p>${esc(notice.status)}</p></div>
        ${renderSections(notice.sections)}
        ${notice.email ? `<p class="legal-contact-address"><a class="legal-mail" href="mailto:${esc(notice.email)}">${esc(notice.email)}</a></p>` : ''}`;
      return;
    }
    body.innerHTML=`<p class="legal-version">Stand ${esc(document.date)} · Version ${esc(document.version)}</p>${renderSections(document.sections)}`;
  }
  function renderCookies(onlyIfChanged = false, savedChoice = null) {
    const ready=available(), current=consent();
    const state = [ready, current?.choice, current?.updatedAt].join('|');
    if (onlyIfChanged && state === renderedCookieState) return;
    renderedCookieState = state;
    // A withdrawal may only clear an old grant. Confirm storage only after reading back the choice.
    cookieStatus.textContent = savedChoice && current?.choice === savedChoice ? 'Auswahl gespeichert' : '';
    body.innerHTML=`<p class="legal-intro">Du entscheidest über freiwillige Nutzungsstatistiken. Deine Lernfunktionen bleiben auch ohne Analyse verfügbar.</p><section class="cookie-category"><div><h3>Notwendige Technologien</h3><p>Anmeldung, Sicherheit, Benutzersitzung, App-Einstellungen, Cookie-Auswahl und technisch notwendige Funktionen.</p></div><span class="cookie-required">Immer aktiv</span></section><section class="cookie-category"><label for="legal-analytics-enabled"><h3>Statistik und Analyse</h3><p>${statisticsName} ${statisticsPurpose}. Deine Lerninhalte bleiben ausserhalb der Messung.</p></label><input id="legal-analytics-enabled" type="checkbox" ${ready&&current?.choice==='accepted'?'checked':''} ${ready?'':'disabled data-permanent-disabled="true"'} aria-describedby="legal-analytics-note"></section><p class="field-hint" id="legal-analytics-note">${ready?'Standardmässig deaktiviert. Du kannst deine Auswahl jederzeit ändern.':'Optionale Analyse ist in dieser Umgebung nicht verfügbar.'}</p>${current?`<p class="legal-version">Letzte Auswahl: ${esc(dateLabel(current.updatedAt))}</p>`:''}`;
    // Keep the focussed action in place while the stored choice refreshes.
    if (!footer.querySelector('[data-consent-choice]') || Boolean(footer.querySelector('[data-cookie-save]')) !== ready) {
      setFooter(`${closeButton}<button type="button" class="quiet-button" data-consent-choice="necessary">Nur notwendige</button>${ready?'<button type="button" class="quiet-button" data-cookie-save>Auswahl speichern</button>':''}`);
    }
  }
  function renderContact() {
    const reporting = page === 'report';
    const support = contactEmail(config.supportEmail) || contactEmail(config.operator?.email);
    const privacy = contactEmail(config.privacyEmail) || support;
    if (!support) {
      body.innerHTML = '<div class="legal-notice"><h3>Kontaktadresse noch nicht eingerichtet</h3><p>Sobald der Betreiber eine E-Mail-Adresse hinterlegt hat, kannst du eine Nachricht vorbereiten.</p></div>';
      setFooter(closeButton);
      return;
    }

    const share = reporting ? reportLink(win.location.hash, config) : '';
    body.innerHTML = reporting
      ? `<p class="legal-intro">Welchen geteilten Inhalt sollen wir prüfen und warum?</p>${share ? `<p>Dein E-Mail-Entwurf enthält diesen Freigabelink. Du kannst ihn vor dem Senden entfernen.</p><p>${esc(share)}</p>` : '<p>Füge deiner Nachricht den betreffenden Freigabelink bei, wenn du ihn hast.</p>'}`
      : `<label class="field-label" for="legal-contact-category">Thema deiner Nachricht</label>
        <select id="legal-contact-category">${contactCategories.map(category => `<option>${esc(category)}</option>`).join('')}</select>`;
    body.insertAdjacentHTML('beforeend', `
      <p class="legal-contact-address"><a class="legal-mail"></a></p>
      <p class="field-hint" data-contact-hint></p>
      <p class="field-hint">Dein E-Mail-Programm öffnet einen Entwurf. Du prüfst und versendest ihn selbst.</p>`);
    setFooter(`${closeButton}<a class="quiet-button" data-contact-send>E-Mail vorbereiten</a>`);

    const categorySelect = body.querySelector('#legal-contact-category');
    const addressLink = body.querySelector('.legal-mail');
    const hint = body.querySelector('[data-contact-hint]');
    const action = footer.querySelector('[data-contact-send]');
    const updateEmail = () => {
      const category = reporting ? reportCategory : categorySelect.value;
      const requestingPrivacy = privacyCategories.has(category);
      const address = requestingPrivacy ? privacy : support;
      const message = share ? `Freigabelink: ${share}\r\n\r\n` : '';
      addressLink.textContent = address;
      addressLink.href = `mailto:${address}`;
      action.href = contactMailto(address, category, message, config);
      hint.textContent = requestingPrivacy
        ? 'Beschreibe zunächst dein Anliegen. Sende keine Passwörter, Zugangscodes oder Ausweiskopien per E-Mail. Falls nötig klären wir mit dir, wie wir deine Identität sicher prüfen können.'
        : 'Nenne nur die Angaben, die wir für dein Anliegen brauchen.';
    };
    categorySelect?.addEventListener('change', updateEmail);
    updateEmail();
  }
  function render() {
    cookieStatus.textContent = '';
    title.textContent=legalPages[page]||'Rechtliches';
    if(['privacy','terms','imprint'].includes(page))renderDocument();
    else if(page==='cookies')renderCookies();
    else if(page==='contact'||page==='report')renderContact();
    body.scrollTop=0;
  }
  async function choose(value, errorTarget = body) {
    if(busy)return;
    if(value==='accepted'&&!available())return;
    busy=true;
    cookieStatus.textContent = '';
    try{
      const saved = value === 'necessary' && typeof analytics?.revoke === 'function'
        ? await analytics.revoke()
        : await analytics?.consent?.(value);
      if (saved === false) throw new Error('Auswahl nicht gespeichert');
      syncConsent();
      if(page==='cookies')renderCookies(false, saved===true ? value : null);
    }catch{
      if (page === 'cookies' && errorTarget === body) renderCookies();
      showError(value === 'necessary'
        ? 'Die Analyse ist in diesem Tab gestoppt. Dein Browser hat den dauerhaften Widerruf blockiert. Erlaube die Speicherung für diese Website und wähle erneut «Nur notwendige».'
        : 'Deine Zustimmung konnte nicht gespeichert werden. Prüfe die Browser-Einstellungen und versuche es erneut.',errorTarget);
      if (page === 'cookies') body.querySelector('[data-legal-error]')?.scrollIntoView({block:'nearest'});
    }
    finally{busy=false;}
  }
  dialog.querySelector('form').addEventListener('submit',event=>event.preventDefault());
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  const click=event=>{
    const target=event.target.closest('button');if(!target)return;
    if(target.hasAttribute('data-legal-close'))close();
    else if(target.hasAttribute('data-dismiss-cookie-notice'))analytics?.dismissNotice?.();
    else if(target.dataset.consentChoice)void choose(target.dataset.consentChoice,target.closest('.consent-banner')||body);
    else if(target.hasAttribute('data-cookie-settings'))open('cookies');
    else if(target.hasAttribute('data-cookie-save'))void choose(body.querySelector('#legal-analytics-enabled').checked?'accepted':'necessary');
  };
  dialog.addEventListener('click',click);banner.addEventListener('click',click);
  const externalClick=event=>{const button=event.target.closest('[data-legal-page]');if(button&&Object.hasOwn(legalPages,button.dataset.legalPage)){event.preventDefault();open(button.dataset.legalPage);}};
  doc.addEventListener('click',externalClick);
  win.addEventListener('hashchange',syncRoute);
  const unsubscribe=analytics?.subscribe?.(syncConsent);
  syncConsent();syncRoute();
  return {
    open,close,
    destroy(){destroyed=true;unsubscribe?.();observer?.disconnect();authVisibility?.disconnect();win.removeEventListener('hashchange',syncRoute);doc.removeEventListener('click',externalClick);dialog.remove();banner.remove();doc.body.removeAttribute('data-consent-banner');doc.documentElement.style.removeProperty('--consent-banner-space');}
  };
}
