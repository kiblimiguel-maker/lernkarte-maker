import * as repository from './repository.js';
import './parser.js';
import './presentation.js';
import './card-themes.js';
import './model.js';
import { supabase } from './supabaseClient.js';
import { showCardVersions } from './card-conflict-view.mjs';
import { getAnalytics } from './analytics.mjs';
import { createCardList } from './card-list-view.mjs';
import { escapeText as esc, searchIcon, bindSearchEscape, actionIcon } from './view-helpers.mjs';
import { cardsByDeck, recordsById, recordsBySubject, searchLibrary, createSearchPreview } from './library-view.mjs';
import { actionDots, itemActions, shareButton } from './item-menu.mjs';
import { bindLibraryDrag } from './library-drag.mjs';
import { bindStudyMotion } from './study-motion.mjs';
import { isStudyPassage, studyDeckLayout } from './study-layout.mjs';
import { bindStudyScroll } from './study-scroll.mjs';
import { studyKeyboardAction } from './study-keyboard.mjs';
import { bindStudyWriting } from './study-writing-view.mjs';
import { bindStudyPairs } from './study-pairs-view.mjs';
import { vocabularyPair } from './study-pairs.mjs';
import { createStudySpeech, englishSpeechForms, frenchSpeechForms, resolveSpeech, speechPreference, speechSettings } from './study-speech.mjs';
import { getAppAppearance } from './appearance.mjs';
import { createLibraryShare, libraryShareUrl } from './library-sharing.mjs';
import { englishImportExamples, learningGoalPrompt, learningGoalImportExample } from './import-guide.mjs';
import { renderImportGuide, bindImportGuide } from './import-guide-view.mjs';
import { detectLearningGoalImport, formatLearningGoalBullets, parseLearningGoalBullets, parseLearningGoalImport } from './learning-goals.mjs';
import { detectImportFormat, formatFrenchVerbSide, frenchVerbExample, frenchVerbFormLabels, parseFrenchVerbImport, parseFrenchVerbSide, validateFrenchVerbSide } from './french-verbs.mjs';
import { englishVerbExample, englishVerbFields, englishVerbTenses, formatEnglishVerbSide, parseEnglishVerbImport, parseEnglishVerbSide, validateEnglishVerbSide } from './english-verbs.mjs';
import { englishVerbCardMarkup } from './english-verb-card.mjs';
import { frenchVerbCardMarkup } from './french-verb-card.mjs';
import { DONATIONS_ENABLED, DONATION_PRESETS_CENTS, formatDonationAmount, markDonationWelcomeShown, parseDonationAmountCents, shouldShowDonationWelcome, setDonationReminderEnabled, isDonationReminderEnabled } from './donation-values.mjs';
import { isExam, sortedExams, examSets, createExamSetLookup, reorderedExamSetIds, validateExamInput, planExamSubjectChange } from './exams.mjs';
import { examIcon, renderExamsPage, renderExamDetail } from './exam-view.mjs';
import { bindExamDateInput, formatExamDateInput } from './exam-date.mjs';
import './guide.css';
import './study.css';
import './english-verb-writing.css';
import './exam-view.css';
import './workspace.css';
import './mobile.css';
import './desktop.css';
import { fillMeter, revealPage, switchPanel, toggleBranch } from './transitions.mjs';
import { allowsMotion, motion, play, celebrate, dismissToast, dissolveSearch, shake, stopMotion, swapText, updateCount } from './motion.mjs';

(() => {
  'use strict';
  const defaultFolderColor = '#7D9DBD';
  const folderPalette = [
    ['#B97575', 'Rot'], ['#C99A76', 'Orange'], ['#D9BD79', 'Gelb'], ['#86A48B', 'Grün'],
    ['#7EA9A5', 'Türkis'], [defaultFolderColor, 'Blau'], ['#617A9B', 'Dunkelblau'], ['#A094B9', 'Violett'],
    ['#C99FAC', 'Rosa'], ['#A58B78', 'Braun'], ['#D8CCBA', 'Beige'], ['#92969B', 'Grau'],
    ['#668571', 'Dunkelgrün'], ['#B2C69B', 'Hellgrün'], ['#A9C9DC', 'Hellblau'], ['#414346', 'Schwarz'],
    ['#F5F3EF', 'Weiss']
  ];
  const { subjectPalette, subjectCardStyle, safeColor } = window.WortwerkPresentation;
  const subjectColors = subjectPalette.map(([hex])=>hex);
  const cardThemes = window.WortwerkCardThemes;
  const appAppearance = getAppAppearance();
  let activeCardThemeId = cardThemes.readThemeId();
  cardThemes.applyTheme(activeCardThemeId);
  const emojiChoices = [
    ['📚','lernen buch bücher bildung','Lernen'],['📖','buch lesen','Lernen'],['✏️','stift schreiben','Lernen'],['📝','notizen schreiben','Lernen'],['🎓','abschluss schule','Lernen'],['💡','idee wissen','Lernen'],['🧠','gehirn wissen','Lernen'],['🔬','wissenschaft labor','Lernen'],['🧪','chemie labor','Lernen'],['🧮','mathe rechnen','Lernen'],['💻','computer informatik','Lernen'],['🌍','welt erde geografie','Lernen'],
    ['📈','Liniendiagramm kurve statistik wirtschaft','Lernen'],['📊','Balkendiagramm säulendiagramm grafik statistik','Lernen'],['⚛️','Atom physik chemie wissenschaft','Lernen'],['🔢','Zahlen ziffern mathematik rechnen','Lernen'],['🧬','DNA dns genetik biologie','Lernen'],
    ['🇬🇧','england flagge englisch sprache','Sprachen'],['🇫🇷','frankreich flagge französisch sprache','Sprachen'],['🇪🇸','spanien flagge spanisch sprache','Sprachen'],['🇮🇹','italien flagge italienisch sprache','Sprachen'],['🇩🇪','deutschland flagge deutsch sprache','Sprachen'],['🗣️','sprechen sprache','Sprachen'],['💬','dialog sprache','Sprachen'],['🔤','buchstaben alphabet','Sprachen'],['📜','geschichte dokument','Sprachen'],['✍️','schreiben text','Sprachen'],
    ['😀','lächeln gesicht froh','Menschen'],['😎','cool gesicht','Menschen'],['🤓','brille klug','Menschen'],['👩‍🏫','lehrerin schule','Menschen'],['👨‍🏫','lehrer schule','Menschen'],['🧑‍🎓','schüler studium','Menschen'],['❤️','herz liebe','Menschen'],['⭐️','stern','Menschen'],['🏆','pokal erfolg','Menschen'],['🎯','ziel fokus','Menschen'],
    ['☠️','Totenkopf schädel skelett anatomie pirat','Menschen'],['🫀','Herzorgan herz kreislauf anatomie biologie','Menschen'],['🫁','Lunge lungen atmung anatomie biologie','Menschen'],
    ['🌱','pflanze wachsen natur','Natur'],['🌿','blatt natur','Natur'],['☘️','Kleeblatt klee pflanze glück','Natur'],['🌸','blume natur','Natur'],['🌞','sonne natur','Natur'],['🌙','mond nacht','Natur'],['🌈','regenbogen natur','Natur'],['🌊','meer wasser','Natur'],['🔥','feuer energie','Natur'],['🦋','schmetterling tier','Natur'],['🐝','biene tier','Natur'],['🐈','katze tier','Natur'],['🦉','eule tier','Natur'],
    ['⚽️','fussball fußball sport','Aktivitäten'],['🏀','basketball sport','Aktivitäten'],['🎨','kunst malen','Aktivitäten'],['🎵','musik noten','Aktivitäten'],['🎸','gitarre musik','Aktivitäten'],['🎭','theater kunst','Aktivitäten'],['♟️','schach spiel','Aktivitäten'],['🚀','rakete weltraum','Aktivitäten'],['✈️','flugzeug reisen','Aktivitäten'],['🏛️','gebäude geschichte','Aktivitäten'],['⌛️','Sanduhr zeit stunde','Aktivitäten'],['🔑','schlüssel','Aktivitäten']
  ];
  const icons = ['📚','🌐','📐','🏛️','🧪','🎨'];
  const $ = (s, root=document) => root.querySelector(s);
  function openFormDialog(dialog){
    dialog.showModal();
    $('.dialog-body',dialog).scrollTop=0;
    if(dialog.id==='form-dialog'&&matchMedia('(pointer: fine)').matches){
      dialog.querySelector('#f-name, #form-fields textarea, .verb-edit input')?.focus({preventScroll:true});
    }
  }

  const id = () => crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const initial = () => ({subjects:[],folders:[],sets:[],cards:[],recent:[],studySessions:{},studyHistory:[]});
  if (!DONATIONS_ENABLED) {
    $('.sidebar-footer [data-view="donations"]').remove();
    $('.settings-reminder').remove();
  }
  let donationReturn = (() => {
    const url = new URL(window.location.href);
    const type = url.searchParams.get('donation') || url.searchParams.get('support');
    if (type !== 'success' && type !== 'cancelled') return null;
    const sessionId = url.searchParams.get('session_id') || '';
    url.searchParams.delete('donation');
    url.searchParams.delete('support');
    url.searchParams.delete('session_id');
    window.history.replaceState(window.history.state, document.title, `${url.pathname}${url.search}${url.hash}`);
    // Clean old checkout links even while donations are paused.
    return DONATIONS_ENABLED ? { type, sessionId } : null;
  })();
  let donationPayment = donationReturn?.type === 'success' ? { status: 'checking' } : null;
  let donationStatusChecking = null;
  let donationAmountCents = 1000;
  let donationSubmitting = false;
  let donationCheckoutAvailable = null;
  let donationReadinessFailed = false;
  let donationReadinessRequest = null;
  let donationCheckoutRequestId = null;
  let donationGreetingDismissed = false;
  let workspaceAccountVersion = 0;
  let data = initial(), activeSubject = null, activeFolder = null, activeSet = null, view = donationReturn ? 'donations' : 'library';
  let activeExamId = null, examReturnId = null, examSubjectFilter = '', examContext = null, examSaving = false;
  let examDateInput = null;
  let librarySorting = false, librarySortSaving = false, entitySaving = false, libraryLoading = false;
  let libraryLoadFailed = false;
  let cardsBySet=new Map(),recoveryAwaitingChoice=false;
  const cardList=createCardList({cardSideMarkup,save,editCard,deleteCard,openClearCards});
  let librarySearchScope='',librarySearchQuery='',librarySearchLimit=100;
  // Sidebar disclosure is independent from the current library location.
  const expandedSidebarSubjects = new Set();
  let formContext = null, importRows = [], importChecked = false, importHasErrors = false, importErrors=[],importPreviewLimit=100, session = null;
  const analytics = getAnalytics();
  function analyticsTicket() {
    if (!analytics.isAvailable()) return null;
    const choice = analytics.readConsent();
    return choice?.choice === 'accepted' ? `${choice.version}:${choice.updatedAt}` : null;
  }
  function trackSuccessful(ticket, name, parameters) {
    if (ticket && ticket === analyticsTicket()) analytics.track(name, parameters);
  }
  function trackSaved(pending, owner, ticket, name, parameters) {
    if (!ticket) return;
    pending.then(() => {
      if (data === owner) trackSuccessful(ticket, name, parameters);
    }).catch(() => {});
  }
  function trackCurrentPage() {
    if (new URLSearchParams(location.hash.slice(1)).has('legal')) return;
    if (session) analytics.navigate('study');
    else if (['tests', 'guide', 'donations'].includes(view)) analytics.navigate(view);
    else analytics.navigate(activeSet ? 'deck' : activeFolder ? 'folder' : activeSubject ? 'subject' : 'library');
  }
  window.LernkartenRestoreAnalyticsPage = trackCurrentPage;
  function save(options){
    const pending=window.WortwerkRepository.saveLibrary(data,undefined,options);
    pending.catch(()=>{}); // A rejected background save is surfaced by library-save-error.
    return pending;
  }
  const subject = key => recordsById(data.subjects).get(key);
  const folder = key => recordsById(data.folders).get(key);
  const setById = key => recordsById(data.sets).get(key);
  const setCards = key => (cardsByDeck(data.cards).get(key) || []).slice().sort((a,b)=>(a.position??0)-(b.position??0));
  const countSetCards = key => cardsBySet.get(key)?.length ?? 0;
  const subjectSets = key => recordsBySubject(data.sets).get(key) || [];
  const subjectFolders = key => recordsBySubject(data.folders).get(key) || [];
  function cardSideContent(card,side){
    const text=String(card?.[side]??'');
    const savedExample=String(card?.[`${side}ExampleSentence`]??'').trim();
    const verb=parseEnglishVerbSide(text)||parseFrenchVerbSide(text);
    if(verb)return{term:verb.infinitive,exampleSentence:savedExample,verb};
    const bullets=parseLearningGoalBullets(text);
    if(bullets||savedExample)return{term:text,exampleSentence:savedExample,bullets};
    return window.WortwerkParser.parseExampleSide(text)||{term:text,exampleSentence:''};
  }
  function verbCardMarkup(card,side,verb){
    const meaning=cardSideContent(card,side==='front'?'back':'front').term;
    return verb.language==='en'?englishVerbCardMarkup(verb,meaning):frenchVerbCardMarkup(verb,meaning,side);
  }
  function bulletMarkup(items,inline=false){
    const list=inline?'span':'ul',item=inline?'span':'li';
    return `<${list} class="card-bullet-list"${inline?' role="list"':''}>${items.map(text=>`<${item}${inline?' role="listitem"':''}>${esc(text)}</${item}>`).join('')}</${list}>`;
  }
  function cardSideMarkup(card,side){
    const content=cardSideContent(card,side);
    const main=content.verb?verbCardMarkup(card,side,content.verb)
      :content.bullets?bulletMarkup(content.bullets):`<span class="card-content-main">${card.englishSide?esc(content.term):genderMarkup(content.term)}</span>`;
    return main+(content.exampleSentence?`<span class="card-example">(${esc(content.exampleSentence)})</span>`:'');
  }
  function genderMarkup(value){return window.WortwerkPresentation.genderSegments(value).map(segment=>`<span${segment.gender?` class="gender-${segment.gender==='m'?'masculine':'feminine'}"`:''}>${esc(segment.text)}</span>`).join('')}
  function describeCardSide(card,side){
    const content=cardSideContent(card,side);
    if(content.verb){
      const {infinitive,stem,futureStem,auxiliary,participle,forms}=content.verb;
      const meaning=cardSideContent(card,side==='front'?'back':'front').term;
      const description=content.verb.language==='en'?[
        meaning, ...englishVerbFields.map(([key,label])=>content.verb[key]&&label+' '+content.verb[key]),
        ...englishVerbTenses(content.verb).filter(({forms})=>forms.length).map(({label,forms})=>label+' '+forms.map(pair=>pair.join(' ')).join(', ')),
        content.exampleSentence,
      ]:[
        meaning,infinitive,stem&&`Imparfait-Stamm ${stem}`,side==='back'&&futureStem&&`Futur-simple-Stamm ${futureStem}`,
        auxiliary&&`Hilfsverb ${auxiliary}`,participle&&`Partizip ${participle}`,
        ...forms.filter(({pronoun})=>pronoun).map(({pronoun,form,separator})=>pronoun+separator+form),
        content.exampleSentence&&`Beispielsatz: ${content.exampleSentence}`,
      ];
      return `${side==='back'?'Rückseite':'Vorderseite'}: ${description.filter(Boolean).join('. ')}`;
    }
    const spokenTerm=content.bullets?.join('; ')||content.term;
    return `${side==='back'?'Rückseite':'Vorderseite'}: ${spokenTerm}${content.exampleSentence?`. Beispielsatz: ${content.exampleSentence}`:''}`;
  }
  function englishSide(card){
    const deck=setById(card.setId);
    const target=deckSpeech(deck,{englishSide:card.englishSide},true);
    return target?.language==='en'?target.side:null;
  }
  function populateStudyCard(slot,card){
    const english=englishSide(card);
    for(const side of ['front','back']){
      const {term,exampleSentence,verb,bullets}=cardSideContent(card,side);
      const copy=slot[`${side}Text`],example=slot[`${side}ExampleText`];
      copy.style.removeProperty('font-size');
      copy.classList.toggle('is-verb-card',Boolean(verb));
      copy.classList.toggle('is-bullet-card',Boolean(bullets));
      copy.classList.toggle('is-passage',!verb&&!bullets&&isStudyPassage(term));
      if(english===side){copy.lang='en';example.lang='en'}
      else{copy.removeAttribute('lang');example.removeAttribute('lang')}
      copy.innerHTML=verb?verbCardMarkup(card,side,verb):bullets?bulletMarkup(bullets,true):english?esc(term):genderMarkup(term);
      example.textContent=exampleSentence?`(${exampleSentence})`:'';
      example.hidden=!exampleSentence;
    }
  }
  const notification=document.createElement('div');
  const notificationIcon=document.createElement('span');
  const notificationText=document.createElement('span');
  notification.className='toast';
  notificationIcon.className='toast-icon';
  notificationIcon.setAttribute('aria-hidden','true');
  notificationText.setAttribute('role','status');
  notification.append(notificationIcon,notificationText);
  const canShowNotification=typeof notification.showPopover==='function';
  if(canShowNotification)notification.setAttribute('popover','manual');
  let notificationTimer;
  function clearNotification(){
    clearTimeout(notificationTimer);
    stopMotion(notification);
    if(canShowNotification&&notification.matches(':popover-open'))notification.hidePopover();
    notification.remove();
    notificationText.textContent='';
  }
  function toast(message,tone='notice'){
    if($('#form-dialog').open){
      const inline=$('#form-save-error');
      inline.textContent=message;
      inline.hidden=false;
      shake(inline);
      return;
    }
    const host=document.activeElement?.closest('dialog[open]')||$('dialog[open]')||document.body;
    if(notification.parentElement!==host){clearNotification();host.append(notification);}
    stopMotion(notification);
    notification.dataset.tone=tone;
    notificationIcon.textContent=tone==='success'?'✓':tone==='error'?'!':'i';
    if(canShowNotification&&!notification.matches(':popover-open'))notification.showPopover();
    swapText(notificationText,message);
    clearTimeout(notificationTimer);
    notificationTimer=setTimeout(()=>dismissToast(notification,clearNotification),tone==='error'?3800:2600);
  }
  document.addEventListener('close',event=>{
    if(event.target===notification.parentElement&&!event.target.open)clearNotification();
  },true);
  function cardThemePreview(theme){
    return `<span class="card-theme-preview" aria-hidden="true">${['front','back'].map(side=>{const color=theme[side];return `<span class="card-theme-preview-face" style="--preview-surface:${color.surface};--preview-text:${color.text};--preview-muted:${color.muted};--preview-border:${color.border};--preview-gender-m:${color['gender-masculine']};--preview-gender-f:${color['gender-feminine']}"><span class="card-theme-preview-label">${side==='front'?'Vorderseite':'Rückseite'}</span><span class="card-theme-preview-term"><span class="gender-${side==='front'?'masculine':'feminine'}">${side==='front'?'un':'une'}</span> ${side==='front'?'livre':'maison'}</span><span class="card-theme-preview-example">(${side==='front'?'un livre ancien':'une maison calme'})</span></span>`}).join('')}</span>`;
  }
  function showThemePreview(summary,theme){
    summary.style.setProperty('--set-front',theme.front.surface);
    summary.style.setProperty('--set-back',theme.back.surface);
  }
  function updateThemeSummary(){
    const theme=cardThemes.getTheme(activeCardThemeId);
    showThemePreview($('#theme-picker summary'),theme);
    swapText($('#theme-current'),theme.name);
  }
  $('#theme-picker').addEventListener('toggle',event=>{
    if(event.target.open&&!$('#card-theme-options').childElementCount)renderCardThemeOptions();
  });
  function renderCardThemeOptions(){
    $('#card-theme-options').innerHTML=cardThemes.themes.map(theme=>`<label class="card-theme-option${theme.id===activeCardThemeId?' is-selected':''}"><input class="card-theme-radio" type="radio" name="card-theme" value="${esc(theme.id)}"${theme.id===activeCardThemeId?' checked':''}><span class="card-theme-option-copy"><span class="card-theme-option-heading"><strong>${esc(theme.name)}</strong><span class="card-theme-selected-label" aria-live="polite">${theme.id===activeCardThemeId?'Ausgewählt':''}</span></span><small>${esc(theme.description)}</small>${cardThemePreview(theme)}</span></label>`).join('');
  }
  function applySelectedCardTheme(themeId){
    const result=cardThemes.saveTheme(themeId);
    activeCardThemeId=cardThemes.applyTheme(result.theme.id);
    updateThemeSummary();
    document.querySelectorAll('.card-theme-option').forEach(option=>{
      const selected=option.querySelector('.card-theme-radio').value===activeCardThemeId;
      option.classList.toggle('is-selected',selected);
      option.querySelector('.card-theme-selected-label').textContent=selected?'Ausgewählt':'';
    });
    if(!result.persisted)toast('Farbschema für diesen Besuch übernommen. Der Browser konnte es nicht speichern.');
    // Only decks inheriting this theme need a new cover. Keep search, focus and scroll intact.
    $('#content').querySelectorAll('.set-card[data-inherit-theme]').forEach(tile=>{
      tile.style.setProperty('--set-front',result.theme.front.surface);
      tile.style.setProperty('--set-back',result.theme.back.surface);
    });
  }
  let renderedLocation = '';
  function render({focusDestination=false}={}){
    const location=view==='donations'?'donations':`${view}:${activeSubject||''}:${activeFolder||''}:${activeSet||''}:${view==='tests'?activeExamId||'':''}`;
    const changedLocation=location!==renderedLocation;
    if (changedLocation) trackCurrentPage();
    const navigating=changedLocation&&Boolean(renderedLocation);
    const animatePage=navigating&&!libraryLoading&&!librarySorting&&!document.body.classList.contains('is-organising');
    const restorePageFocus=navigating&&$('#app-shell').contains(document.activeElement);
    if(renderedLocation==='donations'&&changedLocation&&donationSubmitting)donationCheckoutRequestId=null;
    renderedLocation=location;
    cardsBySet=cardsByDeck(data.cards);
    if((view!=='library'&&!(view==='tests'&&isExam(folder(activeExamId))))||activeSet)librarySorting=false;
    renderNav();
    $('#content').classList.toggle('is-sorting',librarySorting);syncLibraryInteractivity();
    if(DONATIONS_ENABLED&&view==='donations'){
      activeSubject=null;activeFolder=null;activeSet=null;renderDonations();
    }else if(view==='guide'){
      renderGuide();
    }else if(libraryLoadFailed){
      renderLibraryLoadError();
    }else if(view==='tests'){
      renderTests();
    }else if(activeSet&&setById(activeSet)){
      renderSet();
    }else if(activeFolder&&folder(activeFolder)){
      renderFolder();renderLibrarySearch();
    }else if(activeSubject&&subject(activeSubject)){
      renderSubject();renderLibrarySearch();
    }else{
      renderLibrary();
      if(DONATIONS_ENABLED&&view==='library')renderDonationWelcome();
      renderLibrarySearch();
    }
    if(changedLocation){
      window.scrollTo({top:0,left:0,behavior:'instant'});
      if(animatePage)revealPage($('#content'));
    }
    if((focusDestination||(restorePageFocus&&document.activeElement===document.body))&&!$('dialog[open]')){
      const heading=$('#content h1, #content .empty-state h2');
      if(heading){
        heading.tabIndex=-1;
        heading.focus({preventScroll:true});
      }
    }
  }
  function renderLibraryLoadError(){
    $('#content').innerHTML='<section class="empty-state"><h2>Bibliothek konnte nicht geladen werden</h2><p>Prüfe deine Internetverbindung und lade die Bibliothek erneut.</p><button type="button" class="quiet-button" id="retry-library-load">Erneut laden</button></section>';
    $('#retry-library-load').onclick=async event=>{
      const retry=event.currentTarget;
      if(libraryLoading)return;
      retry.disabled=true;
      swapText(retry,'Bibliothek wird geladen …');
      const loaded=await window.WortwerkReloadLibrary();
      if(!loaded)$('#retry-library-load')?.focus({preventScroll:true});
    };
  }
  function syncLibraryInteractivity(){
    const content=$('#content');
    content.inert=libraryLoading||librarySortSaving||examSaving||recoveryAwaitingChoice;
    content.setAttribute('aria-busy',String(libraryLoading||librarySortSaving||examSaving));
  }
  $('.main-navigation [data-view="tests"]').insertAdjacentHTML('afterbegin',examIcon());
  const viewButtons=document.querySelectorAll('.app-sidebar [data-view]');
  viewButtons.forEach(button=>button.addEventListener('click',event=>{
    event.preventDefault();
    closeNavigation({restoreFocus:false});
    librarySorting=false;
    activeSubject=null;activeFolder=null;activeSet=null;activeExamId=null;examReturnId=null;
    view=button.dataset.view;
    if(view!=='donations'){donationReturn=null;donationPayment=null}
    render({focusDestination:true});
  }));
  let sidebarMarkup=null;
  function renderNav(){
    const atLibraryRoot=!activeSubject&&!activeFolder&&!activeSet;
    viewButtons.forEach(button=>{
      const navigationView=examReturnId&&activeSet?'tests':view;
      const current=button.dataset.view===navigationView&&(navigationView!=='library'||atLibraryRoot);
      if(current)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
    });
    const folderBranches=new Map();
    for(const item of data.folders){
      if(!folderBranches.has(item.subjectId))folderBranches.set(item.subjectId,new Map());
      const branch=folderBranches.get(item.subjectId),parentId=item.parentId||null;
      if(!branch.has(parentId))branch.set(parentId,[]);
      branch.get(parentId).push(item);
    }
    $('#sidebar-subject-count').textContent=data.subjects.length;
    const markup=data.subjects.map((item,index)=>{
      const branch=folderBranches.get(item.id),expanded=Boolean(branch)&&expandedSidebarSubjects.has(item.id),listId=`sidebar-folders-${index}`;
      const isCurrent=view==='library'&&activeSubject===item.id&&!activeFolder&&!activeSet;
      const currentBranch=view==='library'&&activeSubject===item.id;
      const name=esc(item.name);
      return `<div class="sidebar-subject-group" style="${subjectCardStyle(item.color,index)}">
        <div class="sidebar-subject-row${currentBranch?' is-current-branch':''}">
          <button class="sidebar-subject-open" type="button" data-sidebar-subject="${esc(item.id)}" ${dropAttributes(item.id,null)} ${isCurrent?'aria-current="page"':''}>
            ${subjectSymbol(item,icons[index%icons.length])}<span class="subject-label" title="${name}">${name}</span>
          </button>
          ${branch?`<button class="sidebar-subject-toggle" type="button" data-sidebar-toggle="${esc(item.id)}" aria-expanded="${expanded}" aria-controls="${listId}" aria-label="Ordner in ${name} ${expanded?'einklappen':'anzeigen'}" title="Ordner ${expanded?'einklappen':'anzeigen'}">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>`:''}
        </div>
        ${branch?`<div class="sidebar-folder-list" id="${listId}"${expanded?'':' hidden'}>${expanded?sidebarFolders(item.id,branch):''}</div>`:''}
      </div>`;
    }).join('')||'<p class="sidebar-empty">Deine Fächer erscheinen hier.</p>';
    const sidebar=$('#sidebar-subjects');
    if(sidebarMarkup!==markup){
      sidebar.innerHTML=markup;
      sidebarMarkup=markup;
    }
    sidebar.onclick=event=>{
      const button=event.target.closest('button');
      if(!button)return;
      if(button.hasAttribute('data-sidebar-toggle')){
        sidebarMarkup=null; // Disclosure changes the cached markup in place.
        const subjectId=button.dataset.sidebarToggle,expanded=!expandedSidebarSubjects.has(subjectId);
        const list=document.getElementById(button.getAttribute('aria-controls'));
        if(expanded){
          expandedSidebarSubjects.add(subjectId);
          if(!list.childElementCount)list.innerHTML=sidebarFolders(subjectId,folderBranches.get(subjectId));
        }else{
          expandedSidebarSubjects.delete(subjectId);
        }
        toggleBranch(list,expanded);
        button.setAttribute('aria-expanded',String(expanded));
        const action=expanded?'einklappen':'anzeigen';
        button.setAttribute('aria-label',`Ordner in ${subject(subjectId)?.name??''} ${action}`);
        button.title=`Ordner ${action}`;
        return;
      }
      closeNavigation({restoreFocus:false});
      if(button.hasAttribute('data-sidebar-folder')){
        const item=folder(button.dataset.sidebarFolder);
        if(!item)return;
        if(isExam(item)){openExam(item.id);return}
        activeFolder=item.id;activeSubject=item.subjectId;
      }else{
        const subjectId=button.dataset.sidebarSubject;
        const alreadyHere=view==='library'&&activeSubject===subjectId&&!activeFolder&&!activeSet;
        if(alreadyHere&&expandedSidebarSubjects.has(subjectId))expandedSidebarSubjects.delete(subjectId);
        else expandedSidebarSubjects.add(subjectId);
        activeSubject=subjectId;activeFolder=null;
      }
      librarySorting=false;view='library';activeExamId=null;examReturnId=null;activeSet=null;render({focusDestination:true});
    };
    crumbs(view==='guide'?['Anleitung']:view==='tests'?[{label:'Tests',level:'tests'}]:view==='donations'?['Bibliothek','Spenden']:['Bibliothek']);
  }

  function openExam(key){
    const item=folder(key);if(!isExam(item))return;
    closeNavigation({restoreFocus:false});view='tests';activeExamId=key;examReturnId=null;activeSubject=item.subjectId;activeFolder=null;activeSet=null;librarySorting=false;render({focusDestination:true});
  }
  function renderTests(){
    const item=folder(activeExamId);
    if(activeExamId&&!isExam(item))activeExamId=null;
    if(activeExamId){
      // Keep the opened test visible when returning to a filtered overview.
      if(examSubjectFilter)examSubjectFilter=item.subjectId;
      const lookup=createExamSetLookup(data);
      const sets=lookup(item);
      const missedCards=sets.flatMap(set=>(cardsBySet.get(set.id)||[]).filter(window.WortwerkModel.lastAnswerWasMissed));
      const contained=new Set(lookup({...item,examSetIds:[]}).map(set=>set.id));
      const setsMarkup=sets.map((set,index)=>setCard(set,index,sets,!contained.has(set.id))).join('');
      const subjectIndex=data.subjects.findIndex(entry=>entry.id===item.subjectId);
      const examSubject=data.subjects[subjectIndex];
      $('#content').innerHTML=renderExamDetail({exam:item,missedCount:missedCards.length,subject:examSubject,sets,setsMarkup,orderingMarkup:sets.length>1?sortingButton():''});
      const detail=$('.exam-detail');
      if(examSubject)$('.exam-symbol',detail).style.cssText=subjectCardStyle(examSubject.color,subjectIndex);
      detail.dataset.dropSubject=item.subjectId;
      detail.dataset.dropFolder=item.id;
      crumbs([{label:'Tests',level:'tests'},{label:item.name,level:'exam',id:item.id}]);
      $('[data-exam-back]').onclick=()=>{activeExamId=null;activeSubject=null;activeFolder=null;activeSet=null;render()};
      $('[data-exam-practice]')?.addEventListener('click',()=>beginStudy(null,{exam:item,cards:missedCards}));
      $('[data-exam-materials]').onclick=()=>openExamForm(item.id,'sets');
      detail.querySelectorAll('[data-edit-material]').forEach(button=>{
        button.onclick=()=>openExamForm(item.id,button.dataset.editMaterial);
      });
      $('[data-exam-new-set]').onclick=()=>{activeSubject=item.subjectId;activeFolder=item.id;examReturnId=item.id;formContext={type:'set',defaultSubjectId:item.subjectId,defaultFolderId:item.id};fillForm('set');openFormDialog($('#form-dialog'))};
    }else{
      activeSubject=null;activeFolder=null;activeSet=null;
      if(!subject(examSubjectFilter))examSubjectFilter='';
      $('#content').innerHTML=renderExamsPage({library:data,exams:sortedExams(data),subjects:data.subjects,subjectId:examSubjectFilter});
      $('[data-exam-subject-filter]')?.addEventListener('change',event=>{
        examSubjectFilter=event.target.value;
        render();
        $('[data-exam-subject-filter]')?.focus({preventScroll:true});
        if(allowsMotion())$('#content').querySelectorAll('.exam-grid, .empty-state').forEach(group=>{
          play(group,[{opacity:.5,translate:'0 4px'},{opacity:1,translate:'0 0'}],185);
        });
      });
    }
    bindExamActions();
  }
  function bindExamActions(root=$('#content')){
    root.querySelectorAll('[data-exam-open]').forEach(button=>button.onclick=()=>openExam(button.dataset.examOpen));
    root.querySelectorAll('[data-exam-create]').forEach(button=>button.onclick=()=>openExamForm());
    root.querySelectorAll('[data-exam-edit]').forEach(button=>button.onclick=()=>openExamForm(button.dataset.examEdit));
    root.querySelectorAll('[data-exam-change-subject]').forEach(button=>button.onclick=()=>{
      openExamForm(button.dataset.examChangeSubject);
      if(examDialog.open)$('#exam-subject').focus();
    });
    root.querySelectorAll('[data-exam-manage]').forEach(button=>button.onclick=()=>openExamForm(button.dataset.examManage,'sets'));
    root.querySelectorAll('[data-unlink-set]').forEach(button=>button.onclick=()=>unlinkExamSet(button.dataset.unlinkSet));
    root.querySelectorAll('[data-exam-delete]').forEach(button=>button.onclick=()=>deleteExam(button.dataset.examDelete));
  }
  const examDialog=document.createElement('dialog');
  examDialog.id='exam-dialog';examDialog.className='dialog wide';examDialog.setAttribute('aria-labelledby','exam-form-title');
  examDialog.innerHTML='<span class="sr-only save-announcement" role="status"></span><form id="exam-form"><div class="dialog-head"><div><h2 id="exam-form-title">Test anlegen</h2></div><button type="button" class="icon-button" data-exam-cancel aria-label="Schliessen"><svg class="close-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button></div><div class="dialog-body" id="exam-form-fields"></div><div class="dialog-actions"><p class="exam-form-error" id="exam-error" role="alert" hidden></p><button type="button" class="quiet-button" data-exam-cancel>Abbrechen</button><button type="submit" class="primary-button" id="exam-save">Test speichern</button></div></form>';
  document.body.append(examDialog);
  function examLinkFields(link={id:id(),title:'',url:''}){
    return `<div class="exam-link-editor" data-exam-link="${esc(link.id)}"><label><span>Titel <span class="optional-label">(optional)</span></span><input type="text" data-exam-link-title maxlength="100" value="${esc(link.title)}" placeholder="z. B. Unterrichtsunterlagen"></label><label>Webadresse<input type="url" data-exam-link-url maxlength="2048" value="${esc(link.url)}" placeholder="https://…"></label><button type="button" class="icon-button" data-exam-link-remove aria-label="Link entfernen" title="Link entfernen"><svg class="close-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button></div>`;
  }
  function renderExamSetChoices(subjectId,selected=[]){
    const ids=new Set(selected),current=folder(examContext?.id);
    const contained=new Set(isExam(current)?examSets(data,{...current,examSetIds:[]}).map(set=>set.id):[]);
    const sets=data.sets.filter(set=>set.subjectId===subjectId||ids.has(set.id)||contained.has(set.id));
    $('#exam-set-choices').innerHTML=sets.length?sets.map(set=>`<label class="exam-set-choice"><input type="checkbox" name="examSetIds" value="${esc(set.id)}" ${ids.has(set.id)||contained.has(set.id)?'checked':''} ${contained.has(set.id)?'disabled':''}><span><strong>${esc(set.name)}</strong><small>${contained.has(set.id)?'In diesem Test gespeichert':esc(`${subject(set.subjectId)?.name||'Fach'} · ${folder(set.folderId)?.name||'Direkt im Fach'}`)} · ${countSetCards(set.id)} ${countSetCards(set.id)===1?'Karte':'Karten'}</small></span></label>`).join(''):'<p class="field-hint">Hier gibt es noch keine Lernstapel. Nach dem Speichern kannst du einen anlegen.</p>';
    updateExamSelection();
  }
  function updateExamSelection(){
    const choices=$('#exam-set-choices');
    const total=choices.querySelectorAll('input').length;
    const count=choices.querySelectorAll('input:checked').length;
    $('#exam-choice-count').textContent=total?`${count} von ${total} ausgewählt`:'';
  }
  function openExamForm(key=null,section='name'){
    if(examSaving||libraryLoading||recoveryAwaitingChoice)return;
    if(!data.subjects.length){view='library';activeExamId=null;examReturnId=null;activeSubject=null;activeFolder=null;activeSet=null;render();openEntity('subject');return}
    const item=key?folder(key):null;if(key&&!isExam(item))return;
    const subjectId=item?.subjectId||examSubjectFilter||activeSubject||data.subjects[0].id;
    examContext={id:item?.id||id(),owner:data};
    $('#exam-form-title').textContent=item?'Test bearbeiten':'Test anlegen';
    $('#exam-error').hidden=true;$('#exam-error').textContent='';
    const subjects=data.subjects.map(entry=>`<option value="${esc(entry.id)}" ${entry.id===subjectId?'selected':''}>${esc(entry.name)}</option>`).join('');
    examDateInput?.dispose();
    $('#exam-form-fields').innerHTML=`<label class="field-label" for="exam-name">Name des Tests</label><input id="exam-name" name="name" maxlength="100" required value="${esc(item?.name||'')}" placeholder="z. B. Verben und Zeiten"><div class="exam-form-grid"><div><label class="field-label" for="exam-subject">Fach</label><select id="exam-subject" required>${subjects}</select></div><div><label class="field-label" for="exam-date">Testdatum</label><div class="exam-date-control"><input id="exam-date" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" maxlength="16" required aria-describedby="exam-date-hint" placeholder="TT.MM.JJJJ" value="${esc(formatExamDateInput(item?.examDate||''))}"><label class="exam-date-calendar" title="Datum im Kalender auswählen"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4m8-4v4M4 10h16"/></svg><input id="exam-date-picker" type="date" aria-label="Datum im Kalender auswählen" value="${esc(item?.examDate||'')}"></label></div><p class="field-hint" id="exam-date-hint">Datum eintippen oder im Kalender wählen.</p></div></div><section id="exam-material-fields" class="exam-form-materials"><h3>Lernunterlagen</h3><fieldset class="exam-choice-fieldset"><legend class="field-label">Lernstapel <span id="exam-choice-count" class="count-label" role="status"></span></legend><p class="field-hint">Beim Fachwechsel ziehen Stapel aus dem Test mit. Verknüpfte Stapel bleiben an ihrem Platz.</p><div id="exam-set-choices" class="exam-set-choices"></div></fieldset><label class="field-label" for="exam-notes">Notizen & Lernziele <span class="optional-label">(optional)</span></label><textarea id="exam-notes" rows="5" maxlength="20000" placeholder="Welche Themen und Lernziele gehören zum Test?">${esc(item?.examNotes||'')}</textarea><div class="exam-form-links-heading"><h3>Links zu Unterlagen</h3><button type="button" class="quiet-button" id="exam-add-link"><span class="create-plus" aria-hidden="true">＋</span> Link hinzufügen</button></div><div id="exam-link-fields">${(Array.isArray(item?.examLinks)?item.examLinks:[]).map(examLinkFields).join('')}</div></section>`;
    renderExamSetChoices(subjectId,item?.examSetIds||[]);
    $('#exam-set-choices').onchange=updateExamSelection;
    examDateInput=bindExamDateInput(examDialog);
    $('#exam-subject').onchange=event=>renderExamSetChoices(event.target.value,[...$('#exam-set-choices').querySelectorAll('input:checked:not(:disabled)')].map(input=>input.value));
    $('#exam-add-link').onclick=()=>{
      const links=$('#exam-link-fields');
      if(links.children.length>=50){
        $('#exam-error').textContent='Pro Test sind höchstens 50 Links möglich.';
        $('#exam-error').hidden=false;
        return;
      }
      links.insertAdjacentHTML('beforeend',examLinkFields());
      const added=links.lastElementChild;
      added.querySelector('input').focus({preventScroll:true});
      added.scrollIntoView({block:'nearest'});
      play(added,[{opacity:.5,translate:'0 -5px'},{opacity:1,translate:'0 0'}],195);
    };
    $('#exam-link-fields').onclick=event=>{
      const remove=event.target.closest('[data-exam-link-remove]');
      if(!remove)return;
      const row=remove.closest('[data-exam-link]');
      const neighbour=row.nextElementSibling||row.previousElementSibling;
      row.remove();
      const next=neighbour?.querySelector('input')||$('#exam-add-link');
      next.focus({preventScroll:true});
      next.scrollIntoView({block:'nearest'});
    };
    openFormDialog(examDialog);
    if(section==='sets'){
      const body=$('.dialog-body',examDialog);
      body.scrollTop=$('#exam-material-fields').getBoundingClientRect().top-body.getBoundingClientRect().top+body.scrollTop;
      ($('#exam-set-choices input:enabled')||$('#exam-notes')).focus({preventScroll:true});
    }else if(section==='notes'||section==='links'){
      const field=section==='notes'?$('#exam-notes'):$('#exam-link-fields input')||$('#exam-add-link');
      field.focus({preventScroll:true});
      field.scrollIntoView({block:'center'});
    }else $('#exam-name').focus();
  }
  // The editor is temporarily inert. Keep the live announcement outside it
  // and restore keyboard focus only if this same dialog is still open.
  function beginDialogSave(button){
    const form=button.form, dialog=form.closest('dialog');
    const status=dialog.querySelector('.save-announcement');
    const focused=form.contains(document.activeElement)?document.activeElement:button;
    const error=form.querySelector('.dialog-actions [role="alert"]');
    error.hidden=true;
    error.textContent='';
    status.textContent='Wird gespeichert …';
    form.setAttribute('aria-busy','true');
    form.inert=true;
    return ()=>{
      form.inert=false;
      form.removeAttribute('aria-busy');
      status.textContent='';
      if(dialog.open&&!dialog.inert&&!form.contains(document.activeElement)){
        (focused.isConnected&&!focused.disabled?focused:button).focus({preventScroll:true});
      }
    };
  }
  $('#exam-form').addEventListener('submit',async event=>{
    event.preventDefault();if(examSaving||!examContext)return;
    if(examContext.owner!==data){$('#exam-error').textContent='Deine Bibliothek wurde neu geladen. Schliesse den Dialog und öffne den Test erneut.';$('#exam-error').hidden=false;return}
    if(!examDateInput?.validate()){$('#exam-form').reportValidity();return}
    const links=[...$('#exam-link-fields').children].map(row=>({id:row.dataset.examLink,title:$('[data-exam-link-title]',row).value,url:$('[data-exam-link-url]',row).value})).filter(link=>link.title.trim()||link.url.trim());
    const selected=[...$('#exam-set-choices').querySelectorAll('input:checked:not(:disabled)')].map(input=>input.value),selectedIds=new Set(selected);
    const previousIds=Array.isArray(folder(examContext.id)?.examSetIds)?folder(examContext.id).examSetIds:[];
    const orderedIds=[...previousIds.filter(key=>selectedIds.has(key)),...selected.filter(key=>!previousIds.includes(key))];
    const result=validateExamInput({name:$('#exam-name').value,subjectId:$('#exam-subject').value,examDate:examDateInput.read(),examNotes:$('#exam-notes').value,examLinks:links,examSetIds:orderedIds},data);
    if(result.error){
      const error=$('#exam-error');
      error.textContent=result.error;
      error.hidden=false;
      shake(error);
      return;
    }
    const owner=data,existing=folder(examContext.id),key=examContext.id,now=new Date().toISOString();
    let previous=data.folders,moved=false;
    examSaving=true;
    const endSave=beginDialogSave($('#exam-save'));
    syncLibraryInteractivity();
    try{
      if(existing&&existing.subjectId!==result.value.subjectId){
        const plan=planExamSubjectChange(data,key,result.value.subjectId,window.WortwerkModel);
        if(plan.error)throw new Error(plan.error);
        await window.WortwerkRepository.saveLibraryOrganisation(data,plan.value);
        if(data!==owner)return;
        data.folders=plan.value.folders;data.sets=plan.value.sets;previous=data.folders;moved=true;examContext.subjectMoved=true;
      }
      const current=folder(key),record={...current,...result.value,id:key,color:current?.color||defaultFolderColor,createdAt:current?.createdAt||now,updatedAt:now};
      if (Array.isArray(record.examSetOrder)) record.examSetOrder=examSets(data,record).map(set=>set.id);
      record.position=current?.position??window.WortwerkModel.nextLibraryPosition(data,'folder',record);
      data.folders=current?data.folders.map(item=>item.id===key?record:item):[...data.folders,record];
      await save();if(data!==owner)return;examContext.subjectMoved=false;examDialog.close();openExam(key);toast('Test gespeichert.','success');
    }
    catch(error){if(data!==owner)return;data.folders=previous;$('#exam-error').textContent=moved?'Das Fach wurde gewechselt. Die übrigen Änderungen sind noch offen. Versuche erneut zu speichern.':error?.code==='40001'?'Der Eintrag wurde auf einem anderen Gerät geändert. Schliesse den Dialog und prüfe die Änderungen.':'Deine Eingaben sind noch im Formular. Versuche erneut zu speichern.';$('#exam-error').hidden=false}
    finally{
      if(data===owner){
        examSaving=false;
        endSave();
        syncLibraryInteractivity();
      }
    }
  });
  examDialog.querySelectorAll('[data-exam-cancel]').forEach(button=>button.onclick=()=>{if(!examSaving)examDialog.close()});
  examDialog.addEventListener('cancel',event=>{if(examSaving)event.preventDefault()});
  examDialog.addEventListener('close',()=>{
    if(examDialog.open)return;
    const moved=examContext?.subjectMoved;
    examContext=null;
    examDateInput?.dispose();
    examDateInput=null;
    if(moved){activeSubject=folder(activeExamId)?.subjectId||activeSubject;render()}
    if(saveFailed&&!recoveryAwaitingChoice)offerPendingRecovery();
  });
  async function deleteExam(key){
    const item=folder(key);if(!isExam(item)||examSaving)return;
    if(!confirm(`Test „${item.name}“ entfernen? Alle Lernstapel und Lernkarten bleiben in deiner Bibliothek erhalten.`))return;
    const owner=data,previousFolders=data.folders,previousSets=data.sets;
    Object.assign(data,libraryModel.withoutLibraryFolder(data,item));
    examSaving=true;syncLibraryInteractivity();
    try{await save();if(data!==owner)return;if(activeExamId===key){activeExamId=null;activeSubject=null;activeSet=null;activeFolder=null}if(examReturnId===key)examReturnId=null;render();toast('Test entfernt. Lernstapel bleiben erhalten.','success')}
    catch{if(data!==owner)return;data.folders=previousFolders;data.sets=previousSets;window.WortwerkRepository.stagePendingRecovery?.(data);toast('Test konnte nicht gelöscht werden. Versuche es erneut.','error')}
    finally{if(data===owner){examSaving=false;syncLibraryInteractivity()}}
  }

  function renderGuide(){
    const content=$('#content');
    const example=window.WortwerkParser.parseImport(learningGoalImportExample).rows[0];
    content.innerHTML=renderImportGuide({
      cardSideMarkup,learningGoalPrompt,
      learningGoalExample:{...example,source:learningGoalImportExample},
    });
    bindImportGuide(content,{
      showCopyConfirmation,
      onImport:(source,format)=>openImport(activeSet,{source,format}),
    });
  }
  function showCopyConfirmation(status,message){
    const confirmation=document.createElement('span');
    confirmation.className='copy-confirmation';
    const check=document.createElement('span');
    check.className='copy-confirmation-check';
    check.setAttribute('aria-hidden','true');
    confirmation.append(check,message);
    status.replaceChildren(confirmation);
  }
  const mobileNavigation=window.matchMedia('(max-width:760px), (max-width:960px) and (max-height:500px)');
  let sidebarCollapsed=false;try{sidebarCollapsed=localStorage.getItem('lernkarten-sidebar-collapsed')==='true'}catch{}
  const sidebar=$('#app-navigation'),navigationToggle=$('#navigation-toggle');
  function syncNavigation(){
    // Rotation must not carry the hidden desktop sidebar into the open drawer.
    $('#app-shell').classList.toggle('sidebar-collapsed',!mobileNavigation.matches&&sidebarCollapsed);
    const open=mobileNavigation.matches&&$('#app-shell').classList.contains('navigation-open');
    sidebar.inert=mobileNavigation.matches?!open:sidebarCollapsed;
    $('.main-area').inert=open;
    $('#navigation-scrim').hidden=!open;
    navigationToggle.setAttribute('aria-expanded',String(!sidebar.inert));
    navigationToggle.setAttribute('aria-label',mobileNavigation.matches?'Navigation öffnen':sidebarCollapsed?'Seitenleiste einblenden':'Seitenleiste ausblenden');
    if(open){sidebar.setAttribute('role','dialog');sidebar.setAttribute('aria-modal','true')}
    else{sidebar.removeAttribute('role');sidebar.removeAttribute('aria-modal')}
  }
  function closeNavigation({restoreFocus=true}={}){
    const wasOpen=$('#app-shell').classList.contains('navigation-open');
    $('#app-shell').classList.remove('navigation-open');
    syncNavigation();
    if(wasOpen&&restoreFocus)navigationToggle.focus({preventScroll:true});
  }
  navigationToggle.onclick=()=>{
    if(mobileNavigation.matches){
      $('#app-shell').classList.add('navigation-open');
      syncNavigation();
      $('#navigation-close').focus();
      return;
    }
    sidebarCollapsed=!sidebarCollapsed;
    try{localStorage.setItem('lernkarten-sidebar-collapsed',String(sidebarCollapsed))}catch{}
    syncNavigation();
  };
  $('#navigation-scrim').onclick=closeNavigation;$('#navigation-close').onclick=closeNavigation;
  mobileNavigation.addEventListener('change',()=>{
    const focused=document.activeElement;
    const wasOpen=$('#app-shell').classList.contains('navigation-open');
    if(!mobileNavigation.matches)$('#app-shell').classList.remove('navigation-open');
    syncNavigation();
    if((sidebar.inert&&sidebar.contains(focused))||(!mobileNavigation.matches&&wasOpen&&(focused===$('#navigation-close')||focused===document.body))){
      navigationToggle.focus({preventScroll:true});
    }
  });syncNavigation();
  const accountMenu=$('.account-menu');
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'){
      closeNavigation();
      if(accountMenu.open){
        const restoreFocus=accountMenu.contains(document.activeElement);
        accountMenu.open=false;
        if(restoreFocus)$('summary',accountMenu).focus({preventScroll:true});
      }
    }
    if(event.key==='Tab'&&$('#app-shell').classList.contains('navigation-open')&&mobileNavigation.matches){const controls=[...$('#app-navigation').querySelectorAll('a,button')].filter(element=>!element.disabled&&element.getClientRects().length),first=controls[0],last=controls[controls.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}}
  });
  function renderDonations(){
    const resultMarkup=donationReturn?.type==='cancelled'
      ? '<div class="donation-result is-neutral" role="status">Der Checkout wurde abgebrochen. Du kannst jederzeit ohne Spende zur App zurückkehren.</div>'
      : donationReturn?.type==='success'
        ? donationPayment?.status==='paid'
          ? `<div class="donation-result is-success" role="status"><strong>Vielen Dank für deine Spende!</strong><span>Deine Spende über ${esc(formatDonationAmount(donationPayment.amountCents))} hilft dabei, Lernkarten Maker weiterzuentwickeln.</span></div>`
          : donationPayment?.status==='pending'
            ? '<div class="donation-result" role="status">Stripe verarbeitet die Spende noch. Der Betrag erscheint hier nach der Bestätigung.</div>'
            : donationPayment?.status==='unavailable'
              ? '<div class="donation-result" role="status">Der Zahlungsstatus ist gerade nicht verfügbar. Der Betrag erscheint nach der Bestätigung durch Stripe.</div>'
            : donationPayment?.status==='failed'||donationPayment?.status==='expired'
              ? '<div class="donation-result is-neutral" role="status">Die Zahlung wurde nicht abgeschlossen.</div>'
              : '<div class="donation-result" role="status" aria-live="polite">Zahlungsstatus wird bei Stripe geprüft …</div>'
        : '';
    const selected=donationAmountCents;
    const customValue=selected&&!DONATION_PRESETS_CENTS.includes(selected)?(selected/100).toFixed(2):'';
    $('#content').innerHTML=`<section class="donation-page" aria-labelledby="donation-title">
      <div class="donation-heading">
        <div class="eyebrow">Freiwillig und einmalig</div>
        <h1 class="page-title" id="donation-title">Lernkarten Maker unterstützen</h1>
        <p class="page-subtitle">Deine Spende hilft, die App weiterzuentwickeln.</p>
      </div>
      <div class="donation-layout">
        <section class="donation-panel" aria-labelledby="donation-amount-title">
          <fieldset class="donation-amount-group">
            <legend id="donation-amount-title">Betrag wählen</legend>
            <div class="donation-amount-options">
              ${DONATION_PRESETS_CENTS.map(cents=>`<button class="donation-amount-option" type="button" data-donation-amount="${cents}" aria-pressed="${selected===cents}">${esc(formatDonationAmount(cents))}</button>`).join('')}
            </div>
          </fieldset>
          <label class="field-label donation-custom-label" for="donation-custom-amount">Oder eigener Betrag</label>
          <div class="donation-custom-input">
            <span aria-hidden="true">CHF</span>
            <input id="donation-custom-amount" type="text" inputmode="decimal" autocomplete="off" placeholder="z. B. 12.50" value="${customValue}" aria-describedby="donation-custom-hint">
          </div>
          <p class="field-hint" id="donation-custom-hint">CHF 0.50 bis CHF 999’999.99</p>
          <button class="primary-button donation-submit" id="donation-submit" type="button" disabled></button>
          <p class="donation-setup-note donation-result is-neutral" id="donation-setup-note" role="status" hidden></p>
          <p class="donation-assurance">Stripe verarbeitet die Zahlung. Lernkarten Maker speichert keine Kartennummern.</p>
          ${resultMarkup}
          ${donationReturn?.type==='success'&&['pending','unavailable'].includes(donationPayment?.status)?'<button class="text-button donation-recheck" id="donation-recheck" type="button">Zahlungsstatus erneut prüfen</button>':''}
          <p class="donation-error" id="donation-error" role="alert" hidden></p>
        </section>
        <aside class="donation-note">
          <svg class="donation-note-mark" aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"><path d="M20.5 5.5a5 5 0 0 0-7 0L12 7l-1.5-1.5a5 5 0 0 0-7 7L12 21l8.5-8.5a5 5 0 0 0 0-7Z"/></svg>
          <h2>Kostenlos lernen</h2>
          <p>Alle Lernfunktionen stehen dir auch ohne Spende zur Verfügung.</p>
          <button class="text-button" type="button" id="donation-library">Zur Bibliothek</button>
        </aside>
      </div>
    </section>`;
    const custom=$('#donation-custom-amount');
    const presets=document.querySelectorAll('[data-donation-amount]');
    const selectAmount=cents=>{
      donationAmountCents=cents;
      donationCheckoutRequestId=null;
      presets.forEach(option=>option.setAttribute('aria-pressed',String(Number(option.dataset.donationAmount)===cents)));
      custom.removeAttribute('aria-invalid');
      $('#donation-error').hidden=true;
      updateDonationButton();
    };
    presets.forEach(button=>button.addEventListener('click',()=>{
      custom.value='';
      selectAmount(Number(button.dataset.donationAmount));
    }));
    custom.addEventListener('input',()=>selectAmount(parseDonationAmountCents(custom.value)));
    custom.addEventListener('blur',()=>{
      if(custom.value.trim()&&donationAmountCents===null)custom.setAttribute('aria-invalid','true');
    });
    $('#donation-submit')?.addEventListener('click',startDonationCheckout);
    $('#donation-library')?.addEventListener('click',()=>{donationReturn=null;donationPayment=null;view='library';render()});
    $('#donation-recheck')?.addEventListener('click',refreshDonationPaymentStatus);
    updateDonationButton();
    if(!donationReadinessFailed)checkDonationReadiness();
    if(donationReturn?.type==='success'&&donationPayment?.status==='checking'&&!donationStatusChecking)refreshDonationPaymentStatus();
  }
  function renderDonationWelcome(){
    if(donationGreetingDismissed||!shouldShowDonationWelcome())return;
    markDonationWelcomeShown();
    const welcome=document.createElement('section');
    welcome.className='donation-welcome';welcome.setAttribute('aria-labelledby','donation-welcome-title');
    welcome.innerHTML=`<div class="donation-welcome-copy"><h2 id="donation-welcome-title">Lernkarten Maker unterstützen</h2><p>Lernkarten Maker bleibt kostenlos. Mit einer freiwilligen Spende hilfst du bei der Weiterentwicklung.</p></div><div class="donation-welcome-actions"><button type="button" class="quiet-button" data-donation-welcome="donate">Jetzt spenden</button><button type="button" class="text-button" data-donation-welcome="continue">Nicht jetzt</button></div><button type="button" class="icon-button donation-welcome-close" data-donation-welcome="continue" aria-label="Begrüssung schliessen" title="Schliessen"><svg class="close-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button>`;
    const heading=$('#content .page-heading');if(heading)heading.after(welcome);else $('#content').prepend(welcome);
    welcome.querySelectorAll('[data-donation-welcome]').forEach(button=>button.addEventListener('click',()=>{
      donationGreetingDismissed=true;
      if(button.dataset.donationWelcome==='donate'){view='donations';activeSubject=null;activeFolder=null;activeSet=null}
      else welcome.remove();
      render();
    }));
  }
  function updateDonationButton(){
    const button=$('#donation-submit');if(!button)return;
    const valid=Number.isSafeInteger(donationAmountCents)&&donationAmountCents>=50&&donationAmountCents<=99_999_999;
    const available=donationCheckoutAvailable===true;
    const retry=donationReadinessFailed&&!donationReadinessRequest;
    button.disabled=donationSubmitting||!(retry||valid&&available);
    button.setAttribute('aria-busy',String(donationSubmitting||Boolean(donationReadinessRequest)));
    button.textContent=donationSubmitting?'Weiter zu Stripe …':retry?'Erneut prüfen':!available?(donationCheckoutAvailable===false?'Spenden derzeit nicht verfügbar':'Spendenfunktion wird geprüft …'):valid?`Sicher spenden · ${formatDonationAmount(donationAmountCents)}`:'Gültigen Betrag wählen';
    const note=$('#donation-setup-note');
    if(note){note.hidden=!retry;note.textContent=retry?'Die Zahlungsanbindung ist gerade nicht erreichbar.':''}
  }
  function checkDonationReadiness(){
    if(donationCheckoutAvailable!==null)return Promise.resolve(donationCheckoutAvailable);
    if(donationReadinessRequest)return donationReadinessRequest;
    donationReadinessFailed=false;
    donationReadinessRequest=(async()=>{
      try{
        const response=await fetch('/api/support-readiness',{cache:'no-store'});
        if(!response.ok)throw new Error('Spendenstatus nicht verfügbar');
        const payload=await response.json();
        if(typeof payload?.configured!=='boolean')throw new Error('Ungültiger Spendenstatus');
        donationCheckoutAvailable=payload.configured;
      }catch{
        donationReadinessFailed=true;
      }finally{
        donationReadinessRequest=null;
      }
      if(view==='donations')updateDonationButton();
      return donationCheckoutAvailable;
    })();
    updateDonationButton();
    return donationReadinessRequest;
  }
  async function startDonationCheckout(){
    if(donationReadinessFailed){void checkDonationReadiness();return}
    if(donationSubmitting||donationCheckoutAvailable!==true||!Number.isSafeInteger(donationAmountCents)||donationAmountCents<50||donationAmountCents>99_999_999)return;
    const owner=workspaceAccountVersion,amountCents=donationAmountCents;
    const requestId=donationCheckoutRequestId ||= id();
    const current=()=>owner===workspaceAccountVersion&&view==='donations'&&donationCheckoutRequestId===requestId;
    const error=$('#donation-error');error.hidden=true;error.textContent='';
    donationSubmitting=true;updateDonationButton();
    let redirecting=false;
    try{
      const {data:{session},error:sessionError}=await supabase.auth.getSession();
      if(!current())return;
      if(sessionError||!session?.access_token)throw new Error('Melde dich an, um eine Spende zu geben.');
      const response=await fetch('/api/support-checkout',{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${session.access_token}`},body:JSON.stringify({amountCents,requestId})});
      const payload=await response.json().catch(()=>({}));
      if(!current())return;
      if(!response.ok)throw new Error(payload.error||'Die Zahlung konnte nicht gestartet werden. Versuche es später erneut.');
      if(typeof payload.url!=='string')throw new Error('Stripe konnte keine Checkout-Adresse zurückgeben. Bitte versuche es später erneut.');
      const checkoutUrl=new URL(payload.url);
      if(checkoutUrl.origin!=='https://checkout.stripe.com')throw new Error('Stripe hat keine gültige Checkout-Adresse zurückgegeben.');
      window.location.assign(checkoutUrl.toString());
      redirecting=true;
    }catch(cause){
      const message=current()&&$('#donation-error');
      if(message){message.textContent=cause.message||'Die Zahlung konnte nicht gestartet werden. Versuche es später erneut.';message.hidden=false;}
    }finally{
      if(!redirecting&&owner===workspaceAccountVersion){donationSubmitting=false;updateDonationButton()}
    }
  }
  async function refreshDonationPaymentStatus(){
    const request=donationReturn;
    if(view!=='donations'||request?.type!=='success'||donationStatusChecking===request)return;
    if(!request.sessionId){donationPayment={status:'failed'};renderDonations();return}
    donationStatusChecking=request;
    const current=()=>view==='donations'&&donationReturn===request;
    donationPayment={status:'checking'};renderDonations();
    let payment;
    try{
      const {data:{session},error:sessionError}=await supabase.auth.getSession();
      if(!current())return;
      if(sessionError||!session?.access_token)throw new Error('Sitzung fehlt');
      const response=await fetch(`/api/support-status?session_id=${encodeURIComponent(request.sessionId)}`,{headers:{'Authorization':`Bearer ${session.access_token}`}});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok||!['paid','pending','failed','expired'].includes(payload.status))throw new Error('Der Spendenstatus konnte nicht geprüft werden.');
      payment={status:payload.status,amountCents:payload.amountCents};
    }catch{
      payment={status:'unavailable'};
    }finally{
      if(donationStatusChecking===request)donationStatusChecking=null;
      if(current()&&payment){donationPayment=payment;renderDonations()}
    }
  }
  function subjectSymbol(item,fallback='📚'){
    const icon=item.emoji||item.icon||fallback;
    const flag=icon==='🇫🇷'?'<svg class="subject-flag" viewBox="0 0 36 26" aria-hidden="true"><path fill="#0055A4" d="M0 0h12v26H0z"/><path fill="#FFF" d="M12 0h12v26H12z"/><path fill="#EF4135" d="M24 0h12v26H24z"/></svg>':`<span class="subject-glyph">${esc(icon)}</span>`;
    return `<span class="subject-icon" aria-hidden="true">${flag}</span>`;
  }
  function subjectCardContents(item,fallbackIcon,actions=false){
    const sets=item.id?subjectSets(item.id):[];
    const count=sets.reduce((sum,set)=>sum+countSetCards(set.id),0);
    return `<div class="subject-card-top">${subjectSymbol(item,fallbackIcon)}${actions?itemActions('subject',item,{count:data.subjects.length}):'<span class="subject-preview-dots" aria-hidden="true">'+actionDots+'</span>'}</div><div class="subject-card-copy"><h2>${esc(item.name)}</h2><p>${sets.length} Lernstapel · ${count} ${count===1?'Karte':'Karten'}</p></div>`;
  }
  function folderSymbol(){
    return '<svg viewBox="0 0 64 52" fill="none" aria-hidden="true"><path d="M4 13a6 6 0 0 1 6-6h15l6 6h23a6 6 0 0 1 6 6v25a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V13Z" fill="currentColor"/><path d="M4 20a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v24a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V20Z" fill="currentColor" stroke="white" stroke-opacity=".22"/><path d="M10 18h44" stroke="white" stroke-opacity=".28" stroke-linecap="round"/></svg>';
  }
  function dropAttributes(subjectId,folderId){return `data-drop-subject="${esc(subjectId)}" data-drop-folder="${esc(folderId||'')}"`}
  function sidebarFolders(subjectId,branch){
    const pending=(branch.get(null)??[]).map(item=>({item,depth:0})).reverse();
    const seen=new Set(),markup=[];
    while(pending.length){
      const {item,depth,hasSibling}=pending.pop();
      if(seen.has(item.id))continue;
      seen.add(item.id);
      const exam=isExam(item),name=esc(item.name);
      // Keep short page ranges together in wrapped lesson names.
      const label=name.replace(/\b\d{1,4}[-–]\d{1,4}\b/g,'<bdi>$&</bdi>');
      const current=activeFolder===item.id||(view==='tests'&&activeExamId===item.id);
      markup.push(`<button class="sidebar-folder" type="button" title="${name}"
        ${depth?'data-nested':''} ${hasSibling?'data-branch-continues':''} ${exam?'data-sidebar-exam':''}
        data-sidebar-folder="${esc(item.id)}" ${dropAttributes(subjectId,item.id)}
        style="--folder-depth:${Math.min(depth,6)};--dot:${safeColor(item.color,defaultFolderColor)}" ${current?'aria-current="page"':''}>
        ${exam?examIcon():folderSymbol()}<span>${label}</span>
      </button>`);
      const children=branch.get(item.id)??[];
      for(let i=children.length-1;i>=0;i--)pending.push({item:children[i],depth:depth+1,hasSibling:i<children.length-1});
    }
    return markup.join('');
  }
  function libraryDetailActions(kind,item,markup){
    return `<div class="library-detail-actions">${shareButton(kind,item,true)}${managementActions(markup)}</div>`;
  }
  document.addEventListener('click',event=>{
    if(accountMenu.open&&!accountMenu.contains(event.target))accountMenu.open=false;
    document.querySelectorAll(':is(.management-menu,.item-menu,.study-speech-forms)[open]').forEach(menu=>{
      if(!menu.contains(event.target))menu.open=false;
    });
    const move=event.target.closest('[data-move-item]');
    if(move){event.preventDefault();event.stopPropagation();const menu=move.closest('details');if(menu?.open)closeLibraryMenu(menu);openMoveDialog(move.dataset.moveItem,move.dataset.itemId);return}
    const remove=event.target.closest('[data-item-delete]');
    if(remove){
      event.preventDefault();
      const menu=remove.closest('details');
      if(menu?.open)closeLibraryMenu(menu);
      const {itemDelete,itemId}=remove.dataset;
      if(itemDelete==='subject')deleteSubject(itemId);
      else if(itemDelete==='folder')deleteFolder(itemId);
      else if(itemDelete==='set')deleteSet(itemId);
      return;
    }
    const edit=event.target.closest('[data-item-edit]');
    if(edit){event.preventDefault();event.stopPropagation();const menu=edit.closest('details');if(menu?.open)closeLibraryMenu(menu);editEntity(edit.dataset.itemEdit,edit.dataset.itemId);return}
    const share=event.target.closest('[data-share-kind]');
    if(share){
      const menu=share.closest('details');
      const opener=menu?.querySelector('summary')||share;
      if(menu)menu.open=false;
      openShareDialog(share.dataset.shareKind,share.dataset.itemId,opener);
      return;
    }
  });
  function closeLibraryMenu(menu){
    menu.open=false;
    menu.querySelector('summary').focus({preventScroll:true});
  }
  const openActionMenus=':is(.management-menu, .item-menu)[open]';
  function positionActionMenu(menu){
    const trigger=menu.querySelector('summary').getBoundingClientRect();
    const panel=menu.querySelector(':is(.management-menu-panel, .item-menu-panel)');
    const viewport=window.visualViewport;
    const top=viewport?.offsetTop??0;
    const bottom=top+(viewport?.height??window.innerHeight);
    const visibleTop=Math.max(top,$('.topbar').getBoundingClientRect().bottom);
    // Keep the full menu on screen even when it is wider than the first tile.
    // offsetWidth is unaffected by the opening scale animation.
    const left=viewport?.offsetLeft??0;
    const right=left+(viewport?.width??window.innerWidth);
    const menuRight=Math.max(left+12+panel.offsetWidth,Math.min(trigger.right,right-12));
    panel.style.right=(trigger.right-menuRight)+'px';
    // A context click can target the lower half of a partly scrolled tile.
    const shift=Math.max(visibleTop+2-trigger.bottom,Math.min(0,bottom-2-trigger.top));
    panel.style.marginBlockStart=shift>0?shift+'px':'';
    panel.style.marginBlockEnd=shift<0?-shift+'px':'';
    const above=trigger.top+shift-visibleTop-14;
    const below=bottom-trigger.bottom-shift-14;
    const opensUp=panel.scrollHeight+2>below&&above>below;
    menu.classList.toggle('opens-up',opensUp);
    menu.style.setProperty('--action-menu-space',`${Math.max(48,Math.floor(opensUp?above:below))}px`);
  }
  function openActionMenu(menu){
    accountMenu.open=false;
    document.querySelectorAll(openActionMenus).forEach(item=>{if(item!==menu)item.open=false});
    menu.open=true;
    // Read the uncollapsed menu during activation, before it can paint offscreen.
    positionActionMenu(menu);
  }
  window.addEventListener('resize',()=>{
    const menu=$(openActionMenus,$('#content'));
    if(menu)positionActionMenu(menu);
  },{passive:true});
  $('#content').addEventListener('mousedown',event=>{
    // WebKit otherwise focuses the tile and closes its menu before the button receives the click.
    if(event.button===0&&event.target.closest(`${openActionMenus} button`))event.preventDefault();
  });
  $('#content').addEventListener('click',event=>{
    const summary=event.target.closest(':is(.management-menu,.item-menu) > summary');
    if(!event.defaultPrevented&&summary&&!summary.parentElement.open){
      event.preventDefault();
      openActionMenu(summary.parentElement);
    }
    // Restore focus before opening an editor, a confirmation or a share sheet.
    const action=event.target.closest(':is(.management-menu-panel,.item-menu-panel) button:enabled');
    if(action)closeLibraryMenu(action.closest('details'));
  },{capture:true});
  function openTileActions(tile){
    const menu=tile?.querySelector('.item-menu');
    if(!menu?.isConnected||librarySorting||librarySortSaving||$('#content').inert||$('dialog[open]')||document.body.classList.contains('is-organising'))return false;
    openActionMenu(menu);
    menu.querySelector('button:enabled')?.focus({preventScroll:true});
    return true;
  }
  $('#content').addEventListener('contextmenu',event=>{
    if(openTileActions(event.target.closest('[data-sort-id],.exam-card')))event.preventDefault();
  });
  $('#content').addEventListener('keydown',event=>{
    if(event.key==='ContextMenu'||(event.shiftKey&&event.key==='F10')){
      if(openTileActions(event.target.closest('[data-sort-id],.exam-card')))event.preventDefault();
      return;
    }
    const menu=event.target.closest(openActionMenus);
    if(!menu)return;
    if(event.key==='Escape'){
      event.preventDefault();
      closeLibraryMenu(menu);
    }else navigateMenu(event,menu);
  });
  function navigateMenu(event,menu){
    if(event.altKey||event.ctrlKey||event.metaKey||event.defaultPrevented)return;
    if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
    const actions=[...menu.querySelectorAll('button:enabled')].filter(item=>item.getClientRects().length);
    if(!actions.length)return;
    event.preventDefault();
    const index=actions.indexOf(event.target);
    const next=event.key==='Home'?0:event.key==='End'?actions.length-1:
      event.key==='ArrowDown'?(index+1)%actions.length:index<=0?actions.length-1:index-1;
    actions[next].focus();
  }
  accountMenu.addEventListener('keydown',event=>{
    if(accountMenu.open)navigateMenu(event,accountMenu);
  });
  $('#content').addEventListener('focusout',event=>{
    const menu=event.target.closest(openActionMenus);
    if(menu&&event.relatedTarget&&!menu.contains(event.relatedTarget))menu.open=false;
  });

  let shareContext=null;
  const shareDialog=$('#share-dialog');
  const shareCreate=$('#share-create');
  const shareCopy=$('#share-copy');
  const shareNative=$('#share-native');
  const shareUrlField=$('#share-url');
  const shareStatus=$('#share-status');
  const shareError=$('#share-error');
  function setShareError(message=''){
    shareError.textContent=message;
    shareError.hidden=!message;
  }
  function openShareDialog(kind,itemId,opener){
    if(librarySortSaving||shareDialog.open)return;
    const item=kind==='folder'||kind==='exam'?folder(itemId):setById(itemId);
    if(!item)return;
    shareContext={kind,itemId,name:item.name,owner:data,opener};
    $('#share-title').textContent=kind==='exam'?'Test teilen':kind==='folder'?'Ordner teilen':'Lernstapel teilen';
    $('#share-item-name').textContent=item.name;
    $('#share-explanation').textContent=kind==='exam'?'Der Link teilt den ganzen Test mit Fach, Datum, Lernzielen, Notizen, Links und Lernstapeln. Andere können ihn unter «Tests» speichern und das Fach wechseln. Der Link behält den Stand von heute, auch wenn du den Test später änderst oder löschst.':kind==='folder'
      ? 'Wer den Link hat, sieht eine Vorschau und kann den Ordner mit allen Unterordnern und Lernstapeln kopieren.'
      : 'Wer den Link hat, sieht eine Vorschau und kann den Lernstapel in die eigene Bibliothek kopieren.';
    shareUrlField.value='';
    $('#share-link-field').hidden=true;
    shareCopy.hidden=true;
    shareNative.hidden=true;
    shareCreate.hidden=false;
    shareCreate.disabled=false;
    shareCreate.textContent='Link erstellen';
    shareCreate.removeAttribute('aria-busy');
    shareStatus.textContent='';
    setShareError();
    openFormDialog(shareDialog);
    shareCreate.focus();
  }
  function isCurrentShare(context){
    return context&&shareDialog.open&&shareContext===context&&context.owner===data;
  }
  $('#share-close').addEventListener('click',()=>shareDialog.close());
  shareDialog.addEventListener('close',()=>{
    if(shareDialog.open)return;
    const context=shareContext;
    shareContext=null;
    shareUrlField.value='';
    $('#share-item-name').textContent='';
    shareStatus.textContent='';
    setShareError();
    if(context?.owner===data&&context.opener?.isConnected)context.opener.focus();
  });
  shareDialog.querySelector('form').addEventListener('submit',async event=>{
    event.preventDefault();
    const context=shareContext;
    if(!isCurrentShare(context)||shareCreate.disabled||shareCreate.hidden)return;
    shareCreate.disabled=true;
    shareCreate.setAttribute('aria-busy','true');
    swapText(shareCreate,'Link wird vorbereitet …');
    setShareError();
    try{
      let userId;
      try{
        userId=await window.WortwerkRepository.flushLibraryWrites();
      }catch{
        if(isCurrentShare(context))setShareError('Speichere deine Änderungen und versuche es erneut.');
        return;
      }
      if(!isCurrentShare(context))return;
      const analyticsConsent=analyticsTicket();
      const token=await createLibraryShare(context.kind,context.itemId,userId);
      if(!isCurrentShare(context))return;
      trackSuccessful(analyticsConsent,'share_created',{entity_type:context.kind==='set'?'deck':context.kind==='exam'?'test':'folder'});
      shareUrlField.value=libraryShareUrl(token);
      $('#share-link-field').hidden=false;
      shareUrlField.setSelectionRange(0,0);
      shareUrlField.scrollLeft=0;
      shareCreate.hidden=true;
      shareCopy.hidden=false;
      shareNative.hidden=typeof navigator.share!=='function';
      shareCopy.focus();
    }catch(error){
      if(!isCurrentShare(context))return;
      if(error?.code==='P0002')setShareError('Dieser Inhalt ist in deiner Bibliothek nicht mehr verfügbar.');
      else if(error?.code==='42501')setShareError('Melde dich erneut an, um diesen Inhalt zu teilen.');
      else setShareError('Der Link konnte nicht erstellt werden. Prüfe deine Verbindung und versuche es erneut.');
    }finally{
      if(isCurrentShare(context)){
        shareCreate.disabled=false;
        shareCreate.removeAttribute('aria-busy');
        swapText(shareCreate,'Link erstellen');
      }
    }
  });
  shareCopy.addEventListener('click',async()=>{
    const context=shareContext;
    if(!isCurrentShare(context)||!shareUrlField.value)return;
    try{
      await navigator.clipboard.writeText(shareUrlField.value);
      if(!isCurrentShare(context))return;
      showCopyConfirmation(shareStatus,'Link kopiert.');
    }catch{
      if(!isCurrentShare(context))return;
      shareUrlField.focus();
      shareUrlField.select();
      shareStatus.textContent='Der Link ist markiert. Du kannst ihn manuell kopieren.';
    }
  });
  shareNative.addEventListener('click',async()=>{
    const context=shareContext;
    if(!isCurrentShare(context)||!shareUrlField.value)return;
    try{
      await navigator.share({title:context.name,url:shareUrlField.value});
    }catch(error){
      if(isCurrentShare(context)&&error.name!=='AbortError')shareStatus.textContent='Verwende „Link kopieren“, um den Link weiterzugeben.';
    }
  });

  let moveContext=null;
  const moveDialog=$('#move-dialog');
  const libraryModel=window.WortwerkModel;
  const libraryItem=(type,key)=>({subject,folder,set:setById})[type]?.(key);
  const parentId=(type,item)=>(type==='folder'?item.parentId:item.folderId)||null;
  const locationSnapshot=()=>({activeSubject,activeFolder,activeSet,view,librarySorting,scrollY:window.scrollY});
  function openMoveDialog(type,itemId){
    if(librarySortSaving)return;
    const item=libraryItem(type,itemId);if(!item)return;
    moveContext={type,id:itemId,owner:data,destinations:new Map()};
    $('#move-item-name').textContent=item.name;
    const examId=type==='set'&&view==='tests'?activeExamId:null;
    const reorder=type==='subject'||Boolean(examId);
    $('#move-title').textContent=examId?'Im Test verschieben':reorder?'Fach verschieben':'Verschieben';
    $('label[for="move-destination"]').textContent=reorder?'Neue Position':'Neuer Speicherort';
    $('#move-submit').textContent=reorder?'Verschieben':'Hierher verschieben';
    $('#move-help').textContent=examId?'Nur die Reihenfolge in diesem Test ändert sich.':'Inhalte und Lernfortschritt bleiben erhalten.';
    if(reorder){
      const items=examId?examSets(data,folder(examId)):data.subjects;
      const current=items.indexOf(item);
      $('#move-origin').textContent=`Position ${current+1} von ${items.length}`;
      $('#move-destination').innerHTML=items.map((target,index)=>{
        if(index===current)return `<option value="" selected>${index+1} · Aktuelle Position</option>`;
        const earlier=index<current;
        moveContext.destinations.set(target.id,{type,id:itemId,examId,targetId:target.id,placement:earlier?'before':'after'});
        return `<option value="${esc(target.id)}">${index+1} · ${earlier?'Vor':'Nach'} ${esc(target.name)}</option>`;
      }).join('');
      updateMoveDestination();
      openFormDialog(moveDialog);
      return;
    }
    const currentId=parentId(type,item);
    $('#move-origin').textContent=`Aktuell: ${subject(item.subjectId)?.name||'Fach'}${currentId?' / '+folderLabel(folder(currentId)):' · direkt im Fach'}`;
    const canMoveTo=libraryModel.createMoveDestinationCheck(data,type,itemId);
    $('#move-destination').innerHTML=data.subjects.map(destination=>{
      const entries=[{id:null,name:'Direkt im Fach'},...subjectFolders(destination.id).map(entry=>({id:entry.id,name:folderLabel(entry)}))];
      const options=entries.map(entry=>{
        const current=destination.id===item.subjectId&&entry.id===currentId;
        const move={type,id:itemId,subjectId:destination.id,folderId:entry.id};
        if(!current&&!canMoveTo(destination.id,entry.id))return '';
        const key=entry.id||`subject:${destination.id}`;
        moveContext.destinations.set(key,move);
        return `<option value="${esc(key)}"${current?' selected':''}>${esc(entry.name)}${current?' (aktueller Speicherort)':''}</option>`;
      }).join('');
      return options?`<optgroup label="${esc(destination.name)}">${options}</optgroup>`:'';
    }).join('');
    updateMoveDestination();openFormDialog(moveDialog);
  }
  function updateMoveDestination(){
    const move=moveContext?.destinations.get($('#move-destination').value);
    $('#move-submit').disabled=!move||(!move.targetId&&!libraryModel.canMoveLibraryItem(data,move));
  }
  $('#move-destination').addEventListener('change',updateMoveDestination);
  moveDialog.querySelectorAll('[data-cancel-move]').forEach(button=>button.onclick=()=>moveDialog.close());
  moveDialog.addEventListener('close',()=>{if(!moveDialog.open)moveContext=null});
  $('#move-form').addEventListener('submit',event=>{
    event.preventDefault();if(!moveContext||moveContext.owner!==data||$('#move-submit').disabled)return;
    const move=moveContext.destinations.get($('#move-destination').value);
    if(!move)return;
    moveDialog.close();
    if(move.examId)void reorderExamSet(move.examId,move);
    else if(move.type==='subject')void reorderItem(move.type,move.id,move.targetId,move.placement);
    else performLibraryMove(move);
  });
  function performLibraryMove(options,{visual,landing,origin,showParent=false}={}){
    const item=libraryItem(options.type,options.id);if(!item){visual?.finish(null);return Promise.resolve(false)}
    const destination=options.folderId?folder(options.folderId)?.name:subject(options.subjectId||item.subjectId)?.name;
    return persistOrganisation(()=>{
      const changed=libraryModel.moveLibraryItem(data,options);
      if(changed&&showParent){
        selectDragDestination(options);
      }else if(changed&&activeSet===options.id&&options.type==='set'){
        activeSubject=options.subjectId||item.subjectId;
        activeFolder=options.folderId;
      }
      return changed;
    },options.targetId?'Reihenfolge gespeichert.':`„${item.name}“ nach „${destination}“ verschoben.`,null,visual,landing,origin);
  }

  function dragSource(tile){
    if(librarySortSaving||libraryLoading||recoveryAwaitingChoice||entitySaving||examSaving||$('dialog[open]'))return null;
    // A drag may consume the subsequent click that normally dismisses a menu.
    const openMenu=$('#content .item-menu[open]');
    if(openMenu)openMenu.open=false;
    const onHold=librarySorting?null:()=>openTileActions(tile);
    // Tests are ordered by date. A single deck has no reorder destination.
    if(tile.matches('.exam-card'))return onHold?{menuOnly:true,onHold}:null;
    const {sortType:type,sortId:id}=tile.dataset;
    if (view==='tests' && type==='set' && activeExamId) {
      const indices=new Map(examSets(data,folder(activeExamId)).map((set,index)=>[set.id,index]));
      if(!indices.has(id))return null;
      if(indices.size<2)return onHold?{menuOnly:true,onHold}:null;
      return {type,id,index:indices.get(id),owner:data,examId:activeExamId,indices,onHold,hint:'Ziehe den Stapel an eine neue Position in diesem Test.'};
    }
    if (view!=='library') return null;
    const item=libraryItem(type,id);
    if(!item)return null;
    const index=type==='subject'?data.subjects.findIndex(entry=>entry.id===id):null;
    const hint=type==='subject'?'Ziehe das Fach an die gewünschte Position.':undefined;
    return {type,id,index,owner:data,origin:locationSnapshot(),valid:new Map(),onHold,hint};
  }
  function dragTile(type,id){
    return $(`#content [data-sort-type="${type}"][data-sort-id="${CSS.escape(id)}"]`);
  }
  function canDragMove(source,move){
    if(source.owner!==data)return false;
    const key=JSON.stringify(move);
    if(!source.valid.has(key))source.valid.set(key,libraryModel.canMoveLibraryItem(data,move));
    return source.valid.get(key);
  }
  function destinationMove(source,element){
    if(!element||source.type==='subject')return null;
    const {dropSubject:subjectId,dropFolder:folderId}=element.dataset;
    const move={type:source.type,id:source.id,subjectId,folderId:folderId||null};
    return canDragMove(source,move)?move:null;
  }
  function visibleDragTargets(source){
    if(source.examId||source.type==='subject')return [];
    const width=window.innerWidth,height=window.innerHeight;
    return [...document.querySelectorAll('[data-drop-folder]')].filter(element=>{
      const bounds=element.getBoundingClientRect();
      return bounds.width&&bounds.height&&bounds.bottom>0&&bounds.top<height&&bounds.right>0&&bounds.left<width&&destinationMove(source,element);
    });
  }
  function dragDestinationBar(source){
    if(source.examId||source.type==='subject'||(!mobileNavigation.matches&&!sidebarCollapsed))return null;
    const bar=document.createElement('div');
    bar.className='library-drag-destinations';
    bar.setAttribute('aria-label','Ablageziele');
    bar.innerHTML=data.subjects.map(item=>{
      const move={type:source.type,id:source.id,subjectId:item.id,folderId:null};
      if(!canDragMove(source,move))return '';
      return `<span ${dropAttributes(item.id,null)}>${esc(item.name)}</span>`;
    }).join('');
    if(!bar.children.length)return null;
    document.body.append(bar);
    return bar;
  }
  function resolveDragTarget(source,hit,x,y){
    if(source.examId && (view!=='tests'||activeExamId!==source.examId||source.owner!==data))return null;
    const tile=hit?.closest('#content [data-sort-id]');
    if(tile?.dataset.sortId===source.id&&tile.dataset.sortType===source.type)return null;
    if(tile?.dataset.sortType===source.type){
      const target=libraryItem(source.type,tile.dataset.sortId);
      if(!target)return null;
      const rect=tile.getBoundingClientRect();
      const columns=getComputedStyle(tile.parentElement).gridTemplateColumns.split(' ').length;
      const fraction=columns>1?(x-rect.left)/rect.width:(y-rect.top)/rect.height;
      // The centre of a folder nests. Its edges insert beside it.
      const inside=source.type==='folder'&&fraction>.27&&fraction<.73;
      if(!inside){
        const placement=fraction<.5?'before':'after';
        const move={type:source.type,id:source.id,targetId:target.id,placement};
        const scoped=source.examId||source.type==='subject';
        if(!scoped)Object.assign(move,{subjectId:target.subjectId,folderId:parentId(source.type,target)});
        let valid;
        if(scoped){
          const targetIndex=source.examId?source.indices.get(target.id):data.subjects.indexOf(target);
          valid=targetIndex>=0 && source.index!==targetIndex-Number(source.index<targetIndex)+Number(placement==='after');
        }else valid=canDragMove(source,move);
        if(valid)return {element:tile,move,placement,label:`${placement==='before'?'Vor':'Nach'} „${target.name}“ einordnen`};
        return null;
      }
    }
    if(source.examId)return null;
    const element=hit?.closest('[data-drop-folder]');
    const move=destinationMove(source,element);
    if(!move)return null;
    const label=(move.folderId?folder(move.folderId):subject(move.subjectId))?.name;
    if(element.id==='go-back'){
      return {element,move,showParent:true,label:`Loslassen, um in „${label}“ abzulegen`};
    }
    const alreadyHere=activeSubject===move.subjectId&&activeFolder===move.folderId;
    return {element,move,open:!alreadyHere,key:JSON.stringify([move.subjectId,move.folderId]),label:`In „${label}“ verschieben`};
  }
  function selectDragDestination({subjectId,folderId}){
    activeSubject=subjectId;activeFolder=folderId;activeSet=null;librarySorting=false;
    expandedSidebarSubjects.add(activeSubject);
  }
  function navigateDrag(source,{move}){
    if(source.owner!==data)return false;
    selectDragDestination(move);
    render();
    return true;
  }
  function cancelDragNavigation(source){
    if(source.owner!==data)return null;
    ({activeSubject,activeFolder,activeSet,view,librarySorting}=source.origin);
    render();
    window.scrollTo({top:source.origin.scrollY,behavior:'instant'});
    return dragTile(source.type,source.id);
  }
  const clearOrganisationPointer=bindLibraryDrag({
    identify:dragSource,targets:visibleDragTargets,resolve:resolveDragTarget,destinations:dragDestinationBar,
    navigate:navigateDrag,cancelNavigation:cancelDragNavigation,
    drop(source,target,visual){
      if(source.owner!==data){visual.finish(null);return}
      const {move,element,showParent}=target;
      if(source.examId){
        if(view==='tests' && activeExamId===source.examId)void reorderExamSet(source.examId,move,visual);
        else visual.finish(null);
        return;
      }
      const landing=()=>{
        const moved=dragTile(source.type,source.id);
        if(moved){
          if(showParent)moved.scrollIntoView({block:'nearest',behavior:'instant'});
          return moved;
        }
        if(element.isConnected&&element.getClientRects().length)return element;
        const destination=[...document.querySelectorAll('[data-drop-folder]')].filter(item=>item.getClientRects().length&&item.dataset.dropSubject===move.subjectId&&item.dataset.dropFolder===(move.folderId||''));
        return destination.find(item=>item.classList.contains('folder-card'))||destination.find(item=>item.closest('#content'))||destination[0];
      };
      if(source.type==='subject')reorderItem(move.type,move.id,move.targetId,move.placement,visual,landing);
      else performLibraryMove(move,{visual,landing,origin:source.origin,showParent});
    }
  });

  function appearanceFields(type,color,preview){
    const isSubject=type==='subject';
    const palette=isSubject?subjectPalette:folderPalette;
    const swatches=palette.map(([hex,name])=>{
      const selected=hex.toLowerCase()===color.toLowerCase();
      return `<button type="button" class="appearance-preset${selected?' selected':''}" data-color="${hex}" aria-label="${name}" aria-pressed="${selected}" title="${name}" style="--swatch:${hex}"><span class="appearance-preset-chip" aria-hidden="true"></span><span>${name}</span></button>`;
    }).join('');
    return `<fieldset class="appearance-field"><legend>${isSubject?'Fachfarbe':'Ordnerfarbe'}</legend><input type="hidden" id="f-color" name="color" value="${color}">${preview}<div class="color-palette" role="group" aria-label="${isSubject?'Farbstift-Schachtel':'Schulordner-Farbpalette'}">${swatches}</div><div class="custom-colour"><label for="colour-picker">Eigene Farbe</label><input type="color" id="colour-picker" value="${color}" aria-label="Eigene Farbe wählen"><label class="sr-only" for="colour-hex">Farbcode</label><input type="text" id="colour-hex" value="${color}" pattern="#[0-9a-fA-F]{6}" maxlength="7" required aria-label="Farbcode" spellcheck="false" autocomplete="off"></div></fieldset>`;
  }
  function bindColourPicker(){
    const input=$('#f-color'),picker=$('#colour-picker'),hex=$('#colour-hex');
    const subjectPreview=$('#subject-card-preview'),folderPreview=$('#folder-colour-preview');
    const swatches=document.querySelectorAll('#form-fields [data-color]');
    const choose=(color,fromHex=false)=>{
      if(!/^#[0-9a-f]{6}$/i.test(color))return;
      input.value=color;picker.value=color;if(!fromHex)hex.value=color.toUpperCase();
      if(subjectPreview)subjectPreview.style.cssText=subjectCardStyle(color);
      folderPreview?.style.setProperty('--dot',color);
      swatches.forEach(button=>{const selected=button.dataset.color.toLowerCase()===color.toLowerCase();button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',String(selected))});
    };
    swatches.forEach(button=>button.onclick=()=>choose(button.dataset.color));
    picker.addEventListener('input',()=>choose(picker.value));hex.addEventListener('input',()=>choose(hex.value,true));
    if(folderPreview){
      const name=$('#f-name'),previewName=$('#folder-preview-name');
      name.addEventListener('input',()=>{previewName.textContent=name.value.trim()||'Ordnername'});
    }
  }
  function setDesignFields(themeId){
    const selected=cardThemes.themes.some(theme=>theme.id===themeId)?themeId:'';
    const inherited=cardThemes.getTheme(activeCardThemeId),options=[{id:'',name:'Aus Einstellungen übernehmen',caption:`Aktuell: ${inherited.name}`,theme:inherited},...cardThemes.themes.map(theme=>({id:theme.id,name:theme.name,caption:theme.description,theme}))];
    return `<details id="set-design-picker" class="theme-picker">
      <summary>
        <span class="set-cover" aria-hidden="true"><span></span><span></span></span>
        <span><strong>Kartendesign</strong><small class="set-design-current"></small></span>
        <span class="management-chevron" aria-hidden="true"></span>
      </summary>
      <fieldset class="set-design-fields"><legend class="sr-only">Kartendesign für diesen Stapel</legend><div class="set-theme-grid" id="f-card-theme">${options.map((option,index)=>`<label class="set-theme-option${option.id===selected?' is-selected':''}${option.id===''?' set-theme-inherit':''}"><input class="set-theme-radio" type="radio" name="cardThemeId" value="${esc(option.id)}"${option.id===selected?' checked':''} aria-describedby="set-theme-caption-${index}"><span class="set-theme-copy"><span class="set-theme-title"><strong>${esc(option.name)}</strong><span class="set-theme-selected-label">${option.id===selected?'Ausgewählt':''}</span></span><small class="set-theme-caption" id="set-theme-caption-${index}">${esc(option.caption)}</small>${cardThemePreview(option.theme)}</span></label>`).join('')}</div></fieldset></details>`;
  }
  function bindSetDesign(){
    const picker=$('#set-design-picker');
    function describeSelection(){
      const selected=$('.set-theme-radio:checked',picker);
      const theme=cardThemes.getTheme(selected.value||activeCardThemeId);
      showThemePreview($('summary',picker),theme);
      swapText($('.set-design-current',picker),selected.value?theme.name:`Standard · ${theme.name}`);
    }
    describeSelection();
    $('#f-card-theme').addEventListener('change',event=>{
      if(!event.target.matches('.set-theme-radio'))return;
      describeSelection();
      document.querySelectorAll('.set-theme-option').forEach(option=>{const selected=option.querySelector('.set-theme-radio').checked;option.classList.toggle('is-selected',selected);option.querySelector('.set-theme-selected-label').textContent=selected?'Ausgewählt':''});
    });
  }

  function refreshLibraryOrder(){
    const {subjects,folders,sets}=data;
    const ordered=window.WortwerkModel.normalizeLibrary({subjects,folders,sets});
    Object.assign(data,{subjects:ordered.subjects,folders:ordered.folders,sets:ordered.sets});
  }
  function folderPath(folderId){
    const path=[],seen=new Set();
    for(let current=folder(folderId);current&&!seen.has(current.id);current=folder(current.parentId)){
      seen.add(current.id);
      path.push(current);
    }
    return path.reverse();
  }
  function folderLabel(item){return folderPath(item?.id).map(part=>part.name).join(' / ')}
  function crumbs(parts){
    const entries=parts.map((part,index)=>typeof part==='string'?{label:part,...(index===0?{level:'library'}:index===1?{level:'subject',id:activeSubject}:{})}:part);
    $('#breadcrumbs').innerHTML=entries.map((part,index)=>`<span>${index===entries.length-1?`<b aria-current="location" title="${esc(part.label)}" ${part.level==='folder'?dropAttributes(folder(part.id)?.subjectId,part.id):''}>${esc(part.label)}</b>`:`<button class="breadcrumb-link" title="${esc(part.label)}" data-crumb="${index}" ${part.level==='subject'?dropAttributes(part.id,null):part.level==='folder'?dropAttributes(folder(part.id)?.subjectId,part.id):''}>${esc(part.label)}</button>`}</span>`).join('');
    $('#breadcrumbs').querySelectorAll('[data-crumb]').forEach(button=>button.onclick=()=>{const part=entries[Number(button.dataset.crumb)];if(part.level==='exam'||(part.level==='folder'&&isExam(folder(part.id)))){openExam(part.id);return}librarySorting=false;activeSet=null;activeExamId=null;examReturnId=null;if(part.level==='tests'){view='tests';activeSubject=null;activeFolder=null}else{view='library';if(part.level==='library'){activeSubject=null;activeFolder=null}else if(part.level==='subject'){activeSubject=part.id;activeFolder=null}else if(part.level==='folder'){activeFolder=part.id;activeSubject=folder(part.id)?.subjectId||activeSubject}}render()});
  }
  function libraryCrumbs(item,tail){return [{label:'Bibliothek',level:'library'},{label:subject(item.subjectId)?.name||'Fach',level:'subject',id:item.subjectId},...folderPath(item.folderId||item.parentId).map(part=>({label:part.name,level:'folder',id:part.id})),{label:item.name,...(tail?{}:{level:'folder',id:item.id})}]}
  function managementActions(markup){return `<details class="management-menu"><summary title="Verwalten"><span class="management-label">Verwalten</span> <span class="management-chevron" aria-hidden="true"></span></summary><div class="management-menu-panel">${markup}</div></details>`}
  function sortingButton(){return `<button type="button" class="quiet-button sort-toggle" data-toggle-sort aria-pressed="${librarySorting}" ${librarySortSaving?'disabled':''}>${librarySorting?'<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 10 4 4 8-8"/></svg> Fertig':'<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16V4m-3 3 3-3 3 3m5-3v12m-3-3 3 3 3-3"/></svg> Reihenfolge'}</button>`}
  function visibleSortSiblings(type,key){if(view==='tests'&&type==='set')return examSets(data,folder(activeExamId));return window.WortwerkModel.getLibrarySiblings(data,type,key).filter(item=>type!=='folder'||!isExam(item))}
  function sortControls(type,item,index,total){if(!librarySorting)return '';if(index===undefined){const siblings=visibleSortSiblings(type,item.id);index=siblings.findIndex(record=>record.id===item.id);total=siblings.length;}return `<div class="sort-controls"><button type="button" class="sort-handle" data-sort-handle aria-label="${esc(item.name)} ziehen zum Sortieren" title="Ziehen zum Sortieren" ${librarySortSaving?'disabled':''}>⠿</button><span class="sort-position">${index+1} / ${total}</span><button type="button" data-sort-step="-1" aria-label="${esc(item.name)} früher anordnen" title="Früher anordnen" ${index===0||librarySortSaving?'disabled':''}>←</button><button type="button" data-sort-step="1" aria-label="${esc(item.name)} später anordnen" title="Später anordnen" ${index===total-1||librarySortSaving?'disabled':''}>→</button></div>`}
  function sortAttributes(type,item){return `data-sort-type="${type}" data-sort-id="${esc(item.id)}"`}
  async function persistOrganisation(change,message,focusId,visual,landing,origin){
    if(librarySortSaving||recoveryAwaitingChoice||entitySaving){visual?.finish();return false}
    const owner=data;
    const before={subjects:data.subjects,folders:data.folders,sets:data.sets};
    const location=origin||locationSnapshot();
    let saved=false;
    Object.assign(data,structuredClone(before));
    if(!change()){Object.assign(data,before);visual?.finish();return false}
    const after={subjects:data.subjects,folders:data.folders,sets:data.sets};
    librarySortSaving=true;render();
    visual?.finish(landing?.()||null);
    try{
      await window.WortwerkRepository.saveLibraryOrganisation(before,after);
      if(data!==owner)return false;
      saved=true;toast(message,'success');return true;
    }catch(error){
      if(data!==owner)return false;
      Object.assign(data,before);
      ({activeSubject,activeFolder,activeSet,view,librarySorting}=location);
      if(error?.code==='40001'){
        toast('Die Reihenfolge oder Ablage wurde inzwischen geändert. Deine Bibliothek wird neu geladen.');
        const reloadVersion=libraryLoadVersion+1;
        await window.WortwerkReloadLibrary();
        if(libraryLoadVersion!==reloadVersion)return false;
        librarySortSaving=false;
        $('#content').inert=recoveryAwaitingChoice;
        $('#content').setAttribute('aria-busy','false');
        if(data!==owner)render();
        return false;
      }else {
        toast('Die Verschiebung konnte nicht gespeichert werden. Prüfe deine Verbindung und versuche es erneut.','error');
      }
      return false;
    }finally{
      if(data===owner&&librarySortSaving){
        librarySortSaving=false;
        if(saved&&visual&&!librarySorting){
          $('#content').inert=recoveryAwaitingChoice;
          $('#content').setAttribute('aria-busy','false');
          $('#content [data-toggle-sort]')?.removeAttribute('disabled');
        }else {
          render();
          if(!saved)window.scrollTo({top:location.scrollY,behavior:'instant'});
        }
        if(focusId){
          const tile=[...document.querySelectorAll('[data-sort-id]')].find(el=>el.dataset.sortId===focusId);
          (tile?.querySelector('[data-sort-handle]')||tile)?.focus();
        }
      }
    }
  }
  async function reorderExamSet(examId,{id,targetId,placement},visual){
    const exam=folder(examId);
    if(!isExam(exam)||librarySortSaving||examSaving||entitySaving||recoveryAwaitingChoice){visual?.finish();return}
    const order=reorderedExamSetIds(examSets(data,exam),id,targetId,placement);
    if(!order){visual?.finish();return}
    return saveExamSets(exam,{examSetOrder:order},id,visual);
  }
  function unlinkExamSet(id){
    const exam=folder(activeExamId),set=setById(id);
    if(!set||!isExam(exam)||librarySortSaving||examSaving||entitySaving||recoveryAwaitingChoice)return;
    if(!exam.examSetIds?.includes(id)||examSets(data,{...exam,examSetIds:[]}).includes(set))return;
    if(!confirm(`„${set.name}“ aus „${exam.name}“ entfernen? Der Lernstapel und alle Karten bleiben in deiner Bibliothek.`))return;
    const examSetIds=exam.examSetIds.filter(key=>key!==id);
    const examSetOrder=examSets(data,{...exam,examSetIds}).map(item=>item.id);
    return saveExamSets(exam,{examSetIds,examSetOrder},id);
  }
  async function saveExamSets(exam,changes,id,visual){
    const owner=data,examId=exam.id;
    const updated={...exam,...changes,updatedAt:new Date().toISOString()};
    data.folders=data.folders.map(item=>item===exam?updated:item);
    librarySortSaving=true;
    render();
    visual?.finish(dragTile('set',id));
    let saved=false;
    try{
      await save();
      saved=true;
      if(data===owner)toast(changes.examSetIds?'Aus dem Test entfernt. Der Lernstapel bleibt erhalten.':'Reihenfolge im Test gespeichert.','success');
    }catch{
      if(data!==owner)return;
      data.folders=data.folders.map(item=>item===updated?exam:item);
      window.WortwerkRepository.stagePendingRecovery?.(data);
      toast(changes.examSetIds?'Die Verknüpfung konnte nicht entfernt werden.':'Die Reihenfolge im Test konnte nicht gespeichert werden. Bitte versuche es erneut.','error');
    }finally{
      if(data===owner){
        librarySortSaving=false;
        syncLibraryInteractivity();
        if(view==='tests'&&activeExamId===examId){
          if(!saved||librarySorting)render();
          else $('#content [data-toggle-sort]')?.removeAttribute('disabled');
          if(!visual){
            const tile=dragTile('set',id);
            (tile?.querySelector('[data-sort-handle]')||tile||$('[data-exam-materials]'))?.focus({preventScroll:true});
          }
        }
      }
    }
  }
  function reorderItem(type,itemId,targetId,placement,visual,landing){
    return persistOrganisation(()=>libraryModel.reorderLibraryItems(data,{type,id:itemId,targetId,placement}),'Reihenfolge gespeichert.',visual?null:itemId,visual,landing);
  }
  $('#content').addEventListener('click',event=>{
    if(event.target.closest('[data-toggle-sort]')){librarySorting=!librarySorting;render();document.querySelector('[data-toggle-sort]')?.focus();return}
    const step=event.target.closest('[data-sort-step]');if(!step)return;
    const tile=step.closest('[data-sort-id]'),{sortType:type,sortId:itemId}=tile.dataset,siblings=visibleSortSiblings(type,itemId),index=siblings.findIndex(item=>item.id===itemId),direction=Number(step.dataset.sortStep),target=siblings[index+direction];
    if(!target)return;
    const placement=direction>0?'after':'before';
    if(view==='tests')void reorderExamSet(activeExamId,{id:itemId,targetId:target.id,placement});
    else reorderItem(type,itemId,target.id,placement);
  });
  function renderLibrarySearch(){
    if(activeSet||view==='donations'||librarySorting||!data.subjects.length)return;
    const scope=`${view}:${activeSubject||''}:${activeFolder||''}`;
    if(librarySearchScope!==scope){librarySearchScope=scope;librarySearchQuery='';librarySearchLimit=100}
    const heading=$('.page-heading, .subpage-heading');if(!heading)return;
    const toolbar=document.createElement('div');toolbar.className='library-search-toolbar';
    const location=activeFolder?folder(activeFolder)?.name:activeSubject?subject(activeSubject)?.name:'Bibliothek';
    toolbar.innerHTML=`<div class="library-search">${searchIcon}<input id="library-search" type="search" aria-label="${esc(location)} durchsuchen" autocomplete="off" placeholder="${activeSubject?'Karten und Stapel suchen':'Bibliothek durchsuchen'}" value="${esc(librarySearchQuery)}"><button class="icon-button library-search-clear" type="button" aria-label="Suche zurücksetzen" title="Suche zurücksetzen" hidden><svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" aria-hidden="true"><path d="m5 5 10 10m0-10L5 15"/></svg></button></div><span class="library-search-summary" role="status"></span>`;
    heading.after(toolbar);
    // One tool row: find on the left, create on the right.
    const actions=$('.library-folder-actions');
    if(actions)toolbar.append(actions);
    const results=document.createElement('div');results.className='library-search-results';results.hidden=true;toolbar.after(results);
    results.addEventListener('toggle', showCardMatch, true);
    const search=$('#library-search');
    function updateSearch(){
      dissolveSearch(search,librarySearchQuery);
      librarySearchQuery=search.value;
      librarySearchLimit=100;
      refreshLibrarySearch();
    }
    search.addEventListener('input',updateSearch);
    bindSearchEscape(search);
    search.addEventListener('keydown',event=>{
      if(event.key!=='ArrowDown'||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
      const first=results.querySelector('.library-search-result');
      if(first){ event.preventDefault(); first.focus(); }
    });
    results.addEventListener('keydown',event=>{
      if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
      if(event.key==='Escape'){ event.preventDefault(); search.focus(); return; }
      if(!['ArrowDown','ArrowUp'].includes(event.key)||!event.target.matches('.library-search-result'))return;
      const items=[...results.querySelectorAll('.library-search-result')];
      const index=items.indexOf(event.target)+(event.key==='ArrowDown'?1:-1);
      event.preventDefault();
      (index<0?search:items[index]||$('#library-search-more'))?.focus();
    });
    $('.library-search-clear').onclick=()=>{search.value='';updateSearch();search.focus()};
    refreshLibrarySearch();
  }
  function cardSearchResults(entries, highlight) {
    if (!entries.length) return '';
    return entries.map(({item, path}) => {
      const examples = [];
      const preview = side => {
        const content = cardSideContent(item, side);
        const example = content.exampleSentence && highlight(content.exampleSentence, 100, true);
        if (example) examples.push(example);
        return highlight((content.bullets || [content.term]).join(' · ').trim(), 140);
      };
      return `<details class="library-card-match" data-search-card="${esc(item.id)}" data-search-set="${esc(item.setId)}">
        <summary class="library-search-result"><span class="library-search-result-copy"><strong>${preview('front')}</strong><span class="library-card-answer">${preview('back')}</span>${examples.map(text=>`<span class="library-match-example">${text}</span>`).join('')}<small>${esc(path)}</small></span><span class="management-chevron" aria-hidden="true"></span></summary>
        <div class="library-card-preview"></div>
      </details>`;
    }).join('');
  }

  function showCardMatch(event) {
    const match = event.target;
    if (!match.matches?.('details[data-search-card][open]')) return;
    const preview = match.querySelector('.library-card-preview');
    if (preview.hasChildNodes()) return;
    const card = cardsBySet.get(match.dataset.searchSet)?.find(item => item.id === match.dataset.searchCard);
    if (!card) return;
    preview.innerHTML = `<dl><div><dt>Vorderseite</dt><dd>${cardSideMarkup(card,'front')}</dd></div>
      <div><dt>Rückseite</dt><dd>${cardSideMarkup(card,'back')}</dd></div></dl>
      <button type="button" class="quiet-button">Lernstapel öffnen</button>`;
    preview.querySelector('button').onclick = () => openLibrarySet(card.setId);
  }
  function refreshLibrarySearch(append=false){
    const toolbar=$('.library-search-toolbar'),results=$('.library-search-results');if(!toolbar||!results)return;
    const searching=Boolean(librarySearchQuery.trim());
    for(const child of $('#content').children){
      if(child===toolbar||child===results||child.matches('.page-heading, .subpage-heading'))continue;
      if(searching&&!child.hidden){child.dataset.librarySearchHidden='true';child.hidden=true}
      else if(!searching&&child.dataset.librarySearchHidden){delete child.dataset.librarySearchHidden;child.hidden=false}
    }
    results.hidden=!searching;$('.library-search-clear').hidden=!searching;
    const actions=$('.library-folder-actions',toolbar);if(actions)actions.hidden=searching;
    if(!searching){results.innerHTML='';$('.library-search-summary').textContent=activeFolder?'Mit Unterordnern':activeSubject?'Im ganzen Fach':'';return}
    const found=searchLibrary(data,librarySearchQuery,{subjectId:activeSubject,folderId:activeFolder,limit:librarySearchLimit});
    const count=found.subjects.length+found.folders.length+found.sets.length+found.cards.length;
    $('.library-search-summary').textContent=`${count<found.total?`${count} von `:''}${found.total} Treffer`;
    const highlight=createSearchPreview(librarySearchQuery,esc);
    const group=(entries,type,label)=>entries.length?`<section class="library-search-group"><h2>${label}<span class="count-label">${entries.length}</span></h2>${entries.map(({item,path})=>`<button type="button" class="library-search-result" data-open-${type}="${esc(item.id)}"><span class="library-search-result-icon" style="--dot:${safeColor(item.color)}" aria-hidden="true">${type==='folder'?(isExam(item)?examIcon():folderSymbol()):type==='subject'?'▤':'<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M6 18H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><rect x="8" y="6" width="13" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>'}</span><span class="library-search-result-copy"><strong>${highlight(item.name)}</strong><small>${highlight(path)}</small></span><span class="library-search-result-kind">${type==='set'?`${countSetCards(item.id)} ${countSetCards(item.id)===1?'Karte':'Karten'}`:type==='subject'?'Fach':isExam(item)?'Test':'Ordner'}</span><span aria-hidden="true">→</span></button>`).join('')}</section>`:'';
    const more=count<found.total;
    const current=append&&results.querySelector('[data-card-results]');
    if(current){
      const offset=current.childElementCount-1; // The first child is the group heading.
      const previous=current.lastElementChild;
      current.insertAdjacentHTML('beforeend',cardSearchResults(found.cards.slice(offset),highlight));
      current.querySelector('.count-label').textContent=found.cards.length;
      if(!more)$('#library-search-more').remove();
      previous.nextElementSibling?.querySelector('summary')?.focus();
      return;
    }
    const cards=found.cards.length
      ? `<section class="library-search-group" data-card-results><h2>Lernkarten <span class="count-label">${found.cards.length}</span></h2>${cardSearchResults(found.cards,highlight)}</section>`
      : '';
    results.innerHTML=group(found.subjects,'subject','Fächer')+group(found.folders,'folder','Ordner')+
      group(found.sets,'set','Lernstapel')+cards+
      (!found.total?'<div class="library-search-empty"><h2>Keine Treffer</h2><p>Suche nach einem anderen Begriff, Fach oder Ordner.</p></div>':'')+
      (more?'<button class="quiet-button" type="button" id="library-search-more">Weitere 100 Ergebnisse anzeigen</button>':'');
    $('#library-search-more')?.addEventListener('click', () => {
      librarySearchLimit+=100;
      refreshLibrarySearch(true);
    });
    if(append)results.querySelectorAll('.library-search-result')[librarySearchLimit-100]?.focus();
  }
  function renderLibrary(){
    activeSubject=null;activeFolder=null;activeSet=null;
    const subjectCards=data.subjects.map((item,index)=>`<article class="subject-card" ${sortAttributes('subject',item)} tabindex="0" data-open-subject="${esc(item.id)}" style="${subjectCardStyle(item.color,index)}">${subjectCardContents(item,icons[index%icons.length],true)}${sortControls('subject',item)}</article>`).join('');
    $('#content').innerHTML=`<div class="page-heading library-heading"><div><h1 class="page-title">Bibliothek</h1><p class="page-subtitle">${data.subjects.length?`${data.subjects.length} ${data.subjects.length===1?'Fach':'Fächer'} · ${data.sets.length} Lernstapel · ${data.cards.length} ${data.cards.length===1?'Karte':'Karten'}`:'Dein Platz für Fächer und Lernstapel'}</p></div><div class="page-primary-actions"><button class="quiet-button" id="home-add-subject"><span class="create-plus" aria-hidden="true">＋</span> Fach anlegen</button><button class="primary-button" id="home-create-set"><span class="create-plus" aria-hidden="true">＋</span> Lernstapel erstellen</button></div></div>${data.subjects.length?`<section class="library-section"><div class="section-head"><h2>Fächer</h2>${data.subjects.length>1?sortingButton():''}</div>${librarySorting?'<p class="sort-instructions">Halte eine Kachel gedrückt und ziehe sie. Mit den Pfeilen kannst du sie ebenfalls verschieben.</p>':''}<div class="subject-grid">${subjectCards}</div></section>`:empty('Deine Bibliothek ist leer','Lege dein erstes Fach an. Dort sammelst du deine Lernstapel.')}`;
    $('#home-add-subject')?.addEventListener('click',()=>openEntity('subject'));
    $('#home-create-set')?.addEventListener('click',()=>openEntity('set'));
  }
  function empty(title,copy,showLibraryLink=false){
    return `<div class="empty-state"><span class="empty-stack" aria-hidden="true"><span></span><span></span></span><h2>${title}</h2><p>${copy}</p>${showLibraryLink?'<button type="button" class="quiet-button" id="empty-to-library">Zur Bibliothek</button>':''}</div>`;
  }
  function libraryProgressBar(round){
    if(!round)return '<div class="library-progress" aria-hidden="true"><span></span></div>';
    return `<div class="library-progress" role="meter" aria-label="Letzter vollständiger Durchgang" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${round.percentage}" aria-valuetext="${round.known} von ${round.cardCount} gewusst"><span style="transform:scaleX(${round.percentage/100})"></span></div>`;
  }
  // Point out the row or tile that a dialog just created or changed.
  function markChanged(key){
    if(!key)return;
    const value=CSS.escape(key);
    const row=$(`#content .flash-row[data-card-key="${value}"]`);
    const tile=row||$(`#content :is([data-open-set="${value}"],[data-open-folder="${value}"],[data-open-subject="${value}"])`);
    if(!tile)return;
    if(row)play(row,[{backgroundColor:'var(--accent-subtle)',boxShadow:'0 0 0 8px var(--accent-subtle)'},{backgroundColor:'var(--accent-subtle)',boxShadow:'0 0 0 8px var(--accent-subtle)',offset:.45},{backgroundColor:'transparent',boxShadow:'0 0 0 8px transparent'}],motion.changed);
    else play(tile,[{outline:'2px solid var(--accent)',outlineOffset:'2px'},{outline:'2px solid var(--accent)',outlineOffset:'2px',offset:.45},{outline:'2px solid transparent',outlineOffset:'5px'}],motion.changed);
  }
  function renderProgressChange(setId){
    if(!setId)return render();
    const container=activeSet===setId?'.study-banner':`.set-card[data-open-set="${CSS.escape(setId)}"]`;
    const selector=container+' .library-progress';
    const previous=Number($(selector)?.getAttribute('aria-valuenow')||0);
    render();
    fillMeter($(selector),previous);
  }
  function setCard(set,index,group,linked=false){
    const parent=folder(set.folderId),sub=subject(set.subjectId),theme=cardThemes.getTheme(cardThemes.resolveSetThemeId(set,activeCardThemeId));
    const total=countSetCards(set.id),round=window.WortwerkModel.getLastFullRound(set);
    return `<article class="set-card" ${sortAttributes('set',set)} tabindex="0" data-open-set="${esc(set.id)}" ${theme.id===set.cardThemeId?'':'data-inherit-theme'} style="--set-front:${theme.front.surface};--set-back:${theme.back.surface}">
      <div class="set-card-top">
        <span class="set-cover" data-organise-handle aria-hidden="true"><span></span><span></span></span>
        <div class="set-card-heading">
          ${view==='tests'?`<div class="set-card-meta">${esc([sub?.name,parent?.name].filter(Boolean).join(' / ')||'Fach')}</div>`:''}
          <h2>${esc(set.name)}</h2>
        </div>
        ${itemActions('set',set,{inExam:view==='tests',linked,count:group?.length})}
      </div>
      <div class="set-card-bottom">
        <div class="set-card-stats">
          <span>${total} ${total===1?'Karte':'Karten'}</span>
          <span class="set-card-progress-text" title="Letzter vollständiger Durchgang">${round?`${round.percentage}&nbsp;% gewusst`:'Noch kein Ergebnis'}</span>
          ${libraryProgressBar(round)}
        </div>
        <span class="set-actions"><button type="button" class="quiet-button" data-quick-study="${esc(set.id)}" ${total?'':'disabled'}>${studyActionLabel(set.id)}</button><button type="button" class="quiet-button" data-quick-edit="${esc(set.id)}">Öffnen</button></span>
      </div>
      ${sortControls('set',set,view==='tests'?index:undefined,group?.length)}
    </article>`;
  }
  // Library grids, exam decks and search results share one activation path.
  // Nested menus, quick actions and native buttons retain their own semantics.
  const tileSelector='[data-open-subject],[data-open-folder],[data-open-set]';
  $('#content').addEventListener('click',event=>{
    if(event.defaultPrevented)return;
    const control=event.target.closest('button,details');
    if(control?.hasAttribute('data-quick-study'))return beginStudy(control.dataset.quickStudy);
    if(control?.hasAttribute('data-quick-edit'))return openLibrarySet(control.dataset.quickEdit);
    const tile=event.target.closest(tileSelector);
    if(tile&&(!control||control===tile))openTile(tile);
  });
  $('#content').addEventListener('keydown',event=>{
    const tile=event.target;
    if(event.defaultPrevented||event.isComposing||!['Enter',' '].includes(event.key)||
       !tile.matches(tileSelector)||tile.matches('button'))return;
    event.preventDefault();
    if(!event.repeat)openTile(tile);
  });
  function openTile(tile){
    if(librarySorting)return;
    const {openSet,openSubject,openFolder}=tile.dataset;
    if(openSet)return openLibrarySet(openSet);
    const item=openFolder?folder(openFolder):null;
    if(isExam(item))return openExam(item.id);
    activeSubject=openSubject||item?.subjectId||null;
    activeFolder=item?.id||null;
    if(openSubject||tile.classList.contains('library-search-result'))expandedSidebarSubjects.add(activeSubject);
    activeExamId=null;
    examReturnId=null;
    activeSet=null;
    view='library';
    render();
  }
  function openLibrarySet(key){
    const item=setById(key);if(!item)return;
    examReturnId=view==='tests'?activeExamId:(isExam(folder(item.folderId))?item.folderId:null);
    activeSet=key;activeSubject=item.subjectId;activeFolder=item.folderId||null;view='library';render();
  }
  function folderGrid(visible, folders, sets) {
    if (!visible.length) return '';
    const totals = new Map(visible.map(item => [item.id, { sets: 0, folders: 0 }]));
    for (const item of sets) {
      const parent = totals.get(item.folderId);
      if (parent) parent.sets++;
    }
    for (const item of folders) {
      const parent = totals.get(item.parentId);
      if (parent) parent.folders++;
    }
    return `<div class="folder-grid">${visible.map(item => folderCard(item, totals.get(item.id))).join('')}</div>`;
  }
  function folderCard(item, { sets: count, folders: children }){
    return `<article class="folder-card" ${sortAttributes('folder',item)} ${dropAttributes(item.subjectId,item.id)} tabindex="0" data-open-folder="${esc(item.id)}" style="--dot:${safeColor(item.color,defaultFolderColor)}"><span class="folder-icon" data-organise-handle aria-hidden="true">${folderSymbol()}</span><div class="folder-card-copy"><h3>${esc(item.name)}</h3><p>${count} Lernstapel${children?` · ${children} Unterordner`:''}</p></div>${itemActions('folder',item)}${sortControls('folder',item)}</article>`;
  }
  function backButton(label,dropSubject,dropFolder){
    const destination=esc(label?`Zurück zu ${label}`:'Zurück');
    return `<button type="button" class="back-button" id="go-back" ${dropSubject?dropAttributes(dropSubject,dropFolder):''} aria-label="${destination}" title="${destination}"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m13 6-6 6 6 6M7 12h12"/></svg></button>`;
  }
  function renderSubject(){
    const item=subject(activeSubject);if(!item){activeSubject=null;return renderLibrary()}
    crumbs(['Bibliothek',item.name]);
    const allFolders=subjectFolders(item.id),allSets=subjectSets(item.id);
    const folders=allFolders.filter(child=>!child.parentId&&!isExam(child)),looseSets=allSets.filter(set=>!set.folderId);
    const cardCount=allSets.reduce((sum,set)=>sum+countSetCards(set.id),0);
    const folderSection=folderGrid(folders,allFolders,allSets);
    const looseSection=looseSets.length?`<section class="library-section"><div class="section-head"><h2>Lernstapel <span class="count-label">${looseSets.length}</span></h2></div><div class="set-grid">${looseSets.map(setCard).join('')}</div></section>`:'';
    $('#content').innerHTML=`<div class="subpage-heading">${backButton('Bibliothek')}<div class="subject-heading" ${dropAttributes(item.id,null)}>${subjectSymbol(item)}<div><h1 class="page-title">${esc(item.name)}</h1><p class="page-subtitle">${allSets.length} Lernstapel · ${cardCount} ${cardCount===1?'Karte':'Karten'}</p></div></div>${managementActions('<button id="edit-subject">Fach bearbeiten</button><button class="danger-action" id="delete-subject">Fach löschen</button>')}</div><div class="section-actions library-folder-actions">${sortingButton()}<button class="quiet-button" id="add-folder"><span class="create-plus" aria-hidden="true">＋</span> Ordner anlegen</button><button class="primary-button" id="subject-new-set"><span class="create-plus" aria-hidden="true">＋</span> Lernstapel erstellen</button></div><section class="library-section"><div class="section-head"><h2>Ordner <span class="count-label">${folders.length}</span></h2></div>${folderSection||'<p class="section-note">Mit Ordnern kannst du Lernstapel nach Thema gruppieren.</p>'}</section>${looseSection}`;
    $('#go-back').onclick=()=>{librarySorting=false;activeSubject=null;activeFolder=null;render()};$('#edit-subject').onclick=()=>editEntity('subject',item.id);$('#delete-subject').onclick=()=>deleteSubject(item.id);$('#add-folder').onclick=()=>openEntity('folder');$('#subject-new-set').onclick=()=>openEntity('set');
  }
  function renderFolder(){
    const item=folder(activeFolder);if(!item){activeFolder=null;return renderSubject()}
    if(isExam(item)){openExam(item.id);return}
    const parent=subject(item.subjectId);if(!parent){activeFolder=null;return renderLibrary()}
    const allSets=subjectSets(parent.id),allFolders=subjectFolders(parent.id);
    const sets=allSets.filter(set=>set.folderId===item.id),children=allFolders.filter(child=>child.parentId===item.id);crumbs(libraryCrumbs(item));
    const subfolders=children.length?`<section class="library-section"><div class="section-head"><h2>Unterordner <span class="count-label">${children.length}</span></h2></div>${folderGrid(children,allFolders,allSets)}</section>`:'';
    const stacks=sets.length?`<section class="library-section"><div class="section-head"><h2>Lernstapel <span class="count-label">${sets.length}</span></h2></div><div class="set-grid">${sets.map(setCard).join('')}</div></section>`:'';
    $('#content').innerHTML=`<div class="subpage-heading">${backButton(folder(item.parentId)?.name||parent.name,item.subjectId,item.parentId||null)}<div class="subject-heading library-folder-heading" ${dropAttributes(item.subjectId,item.id)} style="--dot:${safeColor(item.color,defaultFolderColor)}"><span class="subject-icon" aria-hidden="true">${folderSymbol()}</span><div><div class="page-context is-in-path">Ordner</div><h1 class="page-title">${esc(item.name)}</h1><p class="page-subtitle">${children.length?`${children.length} Unterordner · `:''}${sets.length} Lernstapel</p></div></div>${libraryDetailActions('folder',item,`<button id="edit-folder-current">Ordner bearbeiten</button><button data-move-item="folder" data-item-id="${esc(item.id)}">Ordner verschieben …</button><button class="danger-action" id="delete-folder-current">Ordner löschen</button>`)}</div><div class="section-actions library-folder-actions">${sortingButton()}<button class="quiet-button" id="add-subfolder"><span class="create-plus" aria-hidden="true">＋</span> Unterordner</button><button class="primary-button" id="folder-new-set"><span class="create-plus" aria-hidden="true">＋</span> Lernstapel erstellen</button></div>${subfolders}${stacks}${!children.length&&!sets.length?`<div ${dropAttributes(item.subjectId,item.id)}>${empty('Dieser Ordner ist leer','Lege einen Lernstapel oder einen Unterordner an.')}</div>`:''}`;
    $('#go-back').onclick=()=>{librarySorting=false;activeFolder=item.parentId||null;render()};$('#edit-folder-current').onclick=()=>editEntity('folder',item.id);$('#delete-folder-current').onclick=()=>deleteFolder(item.id);$('#folder-new-set').onclick=()=>openEntity('set');$('#add-subfolder').onclick=()=>openEntity('folder');
  }
  function renderSet(){
    const item=setById(activeSet);if(!item){activeSet=null;return render()}
    const parent=subject(item.subjectId),parentFolder=folder(item.folderId),cards=setCards(item.id);
    crumbs(libraryCrumbs(item,true));
    const previous=parentFolder?.name||parent?.name;
    const returnExam=folder(examReturnId);
    if(isExam(returnExam))crumbs([{label:'Tests',level:'tests'},{label:returnExam.name,level:'exam',id:returnExam.id},{label:item.name}]);
    const round=window.WortwerkModel.getLastFullRound(item);
    const progress=window.WortwerkModel.getSetProgress(cards);
    const studyLabel=studyActionLabel(item.id);
    $('#content').innerHTML=`<div class="subpage-heading">${backButton(previous,item.subjectId,item.folderId||null)}<div><div class="page-context${isExam(returnExam)?'':' is-in-path'}">${esc(parentFolder?.name||parent?.name||'Lernstapel')}</div><h1 class="page-title">${esc(item.name)}</h1><p class="page-subtitle">${cards.length} ${cards.length===1?'Lernkarte':'Lernkarten'}</p></div>${libraryDetailActions('set',item,`<button id="edit-set">Lernstapel bearbeiten</button><button data-move-item="set" data-item-id="${esc(item.id)}">Lernstapel verschieben …</button><button id="swap-card-sides" ${cards.length?'':'disabled'}>Vorder- und Rückseiten tauschen</button><button class="danger-action" id="delete-set">Lernstapel löschen</button>`)}</div>${cards.length?studySummary(round,progress,studyLabel):''}<section class="library-section"><div class="section-head"><h2>Lernkarten <span class="count-label">${cards.length}</span></h2><div class="section-actions"><button class="quiet-button" id="import-this">Karten importieren</button><button class="${cards.length?'quiet-button':'primary-button'}" id="add-card"><span class="create-plus" aria-hidden="true">＋</span> Karte erstellen</button></div></div>${cards.length?cardList.render(item.id,cards):empty('Noch keine Lernkarten','Erstelle deine erste Karte oder importiere mehrere Begriffe aus Text.')}</section>`;
    $('#go-back').onclick=()=>{librarySorting=false;activeSet=null;activeFolder=item.folderId||null;render()};$('#edit-set').onclick=()=>editEntity('set',item.id);$('#delete-set').onclick=()=>deleteSet(item.id);$('#start-study')?.addEventListener('click',()=>beginStudy(item.id));$('#reset-progress')?.addEventListener('click',()=>openResetProgress(item.id));$('#swap-card-sides').onclick=()=>swapSetSides(item.id);$('#add-card').onclick=()=>openEntity('card');$('#import-this').onclick=()=>openImport(item.id);
    if(cards.length)cardList.bind($('#content'),cards);
    if(isExam(returnExam)){
      $('#go-back').setAttribute('aria-label',`Zurück zu ${returnExam.name}`);
      $('#go-back').title=`Zurück zu ${returnExam.name}`;
      $('#go-back').onclick=()=>openExam(returnExam.id);
    }
  }
  function studySummary(round,progress,studyLabel){
    const result=round
      ? `<strong>${round.percentage} %</strong> ${round.known} von ${round.cardCount} gewusst`
      : 'Noch kein Ergebnis';
    return `<section class="study-banner" aria-labelledby="learning-progress-title">
      <div class="learning-progress-copy">
        <h2 id="learning-progress-title">Letzter vollständiger Durchgang</h2>
        <p>${result}</p>
        ${libraryProgressBar(round)}
        <small class="study-progress-caption"><span>Alle Lernrunden</span> <b>${progress.secure}</b> sicher · <b>${progress.practice}</b> zu üben · <b>${progress.new}</b> neu</small>
      </div>
      <div class="study-banner-actions">
        <button class="primary-button" id="start-study">${actionIcon('M6 4 20 12 6 20Z')}${studyLabel}</button>
        <button class="icon-button" id="reset-progress" title="Lernfortschritt zurücksetzen" aria-label="Lernfortschritt zurücksetzen">${actionIcon('M3 4v6h6M3.4 10a9 9 0 1 1 1.4 7')}</button>
      </div>
    </section>`;
  }
  function openEntity(type){formContext={type};fillForm(type);openFormDialog($('#form-dialog'))}
  function editEntity(type,key){formContext={type,key};fillForm(type, type==='subject'?subject(key):type==='folder'?folder(key):setById(key));openFormDialog($('#form-dialog'))}
  function englishVerbFieldsMarkup(side,label,verb){
    return `<fieldset class="verb-edit" ${verb?'':'hidden disabled'}>
      <legend>${label} · Englisches Verb</legend>
      <div class="verb-edit-grid">${englishVerbFields.map(([name,caption])=>`
        <label class="verb-edit-field"><span>${caption}</span>
          <input id="f-${side}-${name}" name="${side}-${name}" lang="en" value="${esc(verb?verb[name]||'—':'')}" required>
        </label>`).join('')}
      </div>
    </fieldset>`;
  }
  function verbSideFields(side,label,verb){
    if(verb.language==='en')return englishVerbFieldsMarkup(side,label,verb);
    const field=(name,caption,value,required=true)=>`<label class="verb-edit-field" for="f-${side}-${name}">
      <span>${caption}</span><input id="f-${side}-${name}" name="${side}-${name}" value="${esc(value)}" ${required?'required':''}>
    </label>`;
    return `<fieldset class="verb-edit">
      <legend>${label} · Französisches Verb</legend>
      <div class="verb-edit-grid">
        ${field('infinitive','Infinitiv',verb.infinitive)}
        ${field('stem','Imparfait-Stamm (optional)',verb.stem,false)}
        ${field('futureStem','Futur-simple-Stamm (optional)',verb.futureStem,false)}
        <label class="verb-edit-field" for="f-${side}-auxiliary"><span>Hilfsverb</span>
          <select id="f-${side}-auxiliary" name="${side}-auxiliary">
            <option value="">Leer lassen</option>
            ${['avoir','être','avoir / être'].map(value=>`<option${verb.auxiliary===value?' selected':''}>${value}</option>`).join('')}
          </select>
        </label>
        ${field('participle','Partizip Perfekt',verb.participle,false)}
      </div>
      <div class="field-hint">Gib die Präsensformen mit Pronomen ein. Die App ergänzt fehlende Stämme, wenn sie diese ableiten kann.</div>
      <div class="verb-edit-grid verb-edit-forms">
        ${verb.forms.map(({pronoun,separator,form},index)=>field(`form-${index}`,frenchVerbFormLabels[index],pronoun+separator+form,false)).join('')}
      </div>
    </fieldset>`;
  }
  function cardSideFields(card,side,label,placeholder){
    const {term,exampleSentence,verb}=cardSideContent(card,side);
    const fields=verb?verbSideFields(side,label,verb):`<label class="field-label" for="f-${side}">${label}</label><textarea id="f-${side}" name="${side}" rows="3" maxlength="${side==='front'?2000:3000}" required placeholder="${placeholder}">${esc(term)}</textarea>`;
    const alternateFields=!card&&side==='back'?englishVerbFieldsMarkup(side,label):'';
    return `<div class="card-side-fields">${fields}${alternateFields}<label class="field-label" for="f-${side}-example">Beispielsatz <span class="optional-label">(optional)</span></label><textarea id="f-${side}-example" name="${side}ExampleSentence" rows="2" maxlength="3000" aria-label="Beispielsatz auf der ${label}" placeholder="Ein Satz mit dem Begriff">${esc(exampleSentence)}</textarea></div>`;
  }
  function bindCardType(){
    const select=$('#f-card-type'),text=$('#f-back'),fields=$('#form-fields .verb-edit');
    select.addEventListener('change',()=>{
      const english=select.value==='english-verbs';
      fields.disabled=fields.hidden=!english;
      text.disabled=text.hidden=english;
      $('label[for="f-back"]').hidden=english;
      $('label[for="f-front"]').textContent=english?'Deutsch':'Vorderseite';
      $('#f-front').placeholder=english?'fahren':'Begriff, Frage oder Wort';
      $('#form-fields .field-hint').hidden=english;
    });
  }
  function fillForm(type,entity){
    const dialog=$('#form-dialog');
    dialog.dataset.editor=type;
    dialog.classList.toggle('has-set-design',type==='set');dialog.classList.toggle('has-subject-appearance',type==='subject');dialog.classList.toggle('has-folder-appearance',type==='folder');$('#form-save-error').hidden=true;$('#form-save-error').textContent='';const title=entity?`${{subject:'Fach',folder:'Ordner',set:'Lernstapel',card:'Lernkarte'}[type]} bearbeiten`:({subject:'Fach anlegen',folder:'Ordner anlegen',set:'Lernstapel erstellen',card:'Lernkarte erstellen'})[type];$('#form-title').textContent=title;$('#form-eyebrow').textContent=type==='card'?setById(activeSet)?.name||'Lernstapel':'Bibliothek';$('#form-submit').textContent=entity?'Speichern':'Erstellen';let fields='';const input=(name,label,value='',placeholder='',required=true)=>`<label class="field-label" for="f-${name}">${label}</label><input id="f-${name}" name="${name}" autocomplete="off" value="${esc(value)}" placeholder="${esc(placeholder)}" maxlength="100" ${required?'required':''}>`;
    if(type==='subject'){
      const subjectIndex=entity?data.subjects.indexOf(entity):data.subjects.length;
      const selectedEmoji=entity?.emoji||entity?.icon||(entity?icons[subjectIndex%icons.length]:'📚');
      const color=safeColor(entity?.color,subjectColors[subjectIndex%subjectColors.length]);
      const subjectPreview=`<div class="subject-colour-preview"><div class="subject-preview-label">Kachelvorschau</div><div id="subject-card-preview" class="subject-card subject-card-preview" style="${subjectCardStyle(color)}" aria-hidden="true">${subjectCardContents({id:entity?.id,name:entity?.name||'Fachname',emoji:selectedEmoji})}</div><small class="subject-preview-label">Sehr kräftige eigene Farben erscheinen auf der Kachel dezenter.</small></div>`;
      fields=input('name','Fachname',entity?.name,'z. B. Französisch')+appearanceFields(type,color,subjectPreview)+`<span class="field-label" id="emoji-label">Symbol</span><input type="hidden" id="f-emoji" name="emoji" value="${esc(selectedEmoji)}"><label class="emoji-entry-wrap"><span class="emoji-current" id="emoji-current" aria-hidden="true">${esc(selectedEmoji)}</span><input id="emoji-entry" type="text" value="${esc(selectedEmoji)}" maxlength="20" aria-label="Eigenes Emoji eingeben" autocomplete="off"></label><label class="emoji-search-label"><span class="sr-only">Emoji suchen</span><input id="emoji-search" type="search" placeholder="Emoji suchen …" autocomplete="off"></label><div class="emoji-grid" role="group" aria-labelledby="emoji-label">${emojiChoices.map(([emoji,keywords,category])=>`<button type="button" class="emoji-option ${emoji===selectedEmoji?'selected':''}" data-emoji="${esc(emoji)}" data-search="${esc((keywords+' '+category).toLocaleLowerCase('de'))}" aria-label="${esc(keywords.split(' ')[0])}" aria-pressed="${emoji===selectedEmoji}">${emoji}</button>`).join('')}</div>`;
    }
    if(type==='folder'){
      const color=safeColor(entity?.color,defaultFolderColor);
      const preview=`<div id="folder-colour-preview" class="folder-colour-preview" style="--dot:${color}" aria-hidden="true"><span class="folder-icon">${folderSymbol()}</span><span><small>Vorschau</small><strong id="folder-preview-name">${esc(entity?.name||'Ordnername')}</strong></span></div>`;
      fields=input('name','Ordnername',entity?.name||'','z. B. Kapitel 1')+appearanceFields(type,color,preview)+`<div class="field-hint">Die Ordnerfarbe ist unabhängig vom Fach und den Designs deiner Lernstapel.</div>`;
    }
    if(type==='set'){
      const contextSubject=formContext?.defaultSubjectId||activeSubject||data.subjects[0]?.id||'';
      const subjectId=entity?.subjectId||contextSubject;
      const subjectChoice=!entity?`<label class="field-label" for="f-subject">Fach</label><select id="f-subject" name="subjectId"><option value="">${data.subjects.length?'Standardfach':'Fach wird bei Bedarf angelegt'}</option>${data.subjects.map(item=>`<option value="${esc(item.id)}" ${item.id===contextSubject?'selected':''}>${esc(item.name)}</option>`).join('')}</select>`:'';
      const folderId=entity?entity.folderId||'':(formContext?.defaultFolderId&&folder(formContext.defaultFolderId)?.subjectId===subjectId?formContext.defaultFolderId:activeFolder&&folder(activeFolder)?.subjectId===subjectId?activeFolder:'');
      fields=input('name',entity?'Name des Lernstapels':'Name des Lernstapels <span class="optional-label">(optional)</span>',entity?.name,window.WortwerkModel.nextSetName(data.sets,subjectId||'__default__',folderId||null),Boolean(entity))+`${entity?'':'<div class="field-hint">Leer lassen, um den Vorschlag zu übernehmen.</div>'}<div class="set-location">${subjectChoice?`<div>${subjectChoice}</div>`:''}<div><label class="field-label" for="f-folder">Ordner</label><select id="f-folder" name="folderId"><option value="">Ohne Ordner</option>${subjectFolders(subjectId).map(f=>`<option value="${esc(f.id)}" ${folderId===f.id?'selected':''}>${esc(folderLabel(f))}</option>`).join('')}</select></div></div>`
    }
    if(type==='set'){
      const speech=speechPreference(entity||(formContext?.copyCards?.length?setById(session?.setId):null));
      const speechOptions=[
        ['auto','Automatisch'],['en-back','Englisch · Rückseite'],['en-front','Englisch · Vorderseite'],
        ['back','Französisch · Rückseite'],['front','Französisch · Vorderseite'],['off','Aus'],
      ];
      fields+=`<label class="field-label" for="f-speech">Aussprache</label><select id="f-speech" name="speech" aria-describedby="f-speech-hint">${speechOptions.map(([id,label])=>`<option value="${id}" ${speech===id?'selected':''}>${label}</option>`).join('')}</select><p class="field-hint" id="f-speech-hint">Die App erkennt Englisch und Französisch am Importformat, am Fach oder am Stapelnamen. Sie verwendet nur Stimmen auf deinem Gerät.</p>`;
      fields+=setDesignFields(entity?.cardThemeId||'');
    }
    if(type==='card'){
      const typePicker=entity?'':`<label class="card-type-picker field-label">Kartentyp
        <select id="f-card-type"><option value="text">Textkarte</option><option value="english-verbs">Englisches Verb</option></select>
      </label>`;
      fields=typePicker+cardSideFields(entity,'front','Vorderseite','Begriff, Frage oder Wort')+
        cardSideFields(entity,'back','Rückseite','Übersetzung, Antwort oder Erklärung')+
        '<div class="field-hint">Beginne jeden Stichpunkt auf einer neuen Zeile mit «•».</div>';
    }
    $('#form-fields').innerHTML=fields;
    if(type==='card'&&!entity)bindCardType();
    if(type==='subject'||type==='folder')bindColourPicker();if(type==='subject')bindSubjectAppearance();if(type==='set'){bindSetSubject();bindSetDesign()}$('#form-submit').onclick=e=>{e.preventDefault();submitEntity()};$('#entity-form').onsubmit=e=>{e.preventDefault();submitEntity()}}
  function bindSetSubject(){
    const selector=$('#f-subject'),location=$('#f-folder'),name=$('#f-name');
    if(!selector)return;
    const defaultId=formContext.defaultSubjectId||activeSubject||data.subjects[0]?.id||'';
    const suggestName=()=>{
      name.placeholder=window.WortwerkModel.nextSetName(data.sets,selector.value||defaultId||'__default__',location.value||null);
    };
    selector.addEventListener('change',()=>{
      const folders=subjectFolders(selector.value||defaultId);
      location.innerHTML=`<option value="">Ohne Ordner</option>${folders.map(item=>`<option value="${esc(item.id)}">${esc(folderLabel(item))}</option>`).join('')}`;
      suggestName();
    });
    location.addEventListener('change',suggestName);
  }
  function bindSubjectAppearance(){
    const emojiInput=$('#f-emoji'),emojiEntry=$('#emoji-entry'),current=$('#emoji-current'),grid=$('.emoji-grid');
    const preview=$('#subject-card-preview'),name=$('#f-name');
    name.addEventListener('input',()=>{$('h2',preview).textContent=name.value.trim()||'Fachname'});
    const chooseEmoji=value=>{
      const emoji=value.trim()||'📚';
      emojiInput.value=emoji;current.textContent=emoji;
      $('.subject-icon',preview).outerHTML=subjectSymbol({emoji});
      grid.querySelectorAll('[data-emoji]').forEach(button=>{
        const selected=button.dataset.emoji===emoji;
        button.classList.toggle('selected',selected);
        button.setAttribute('aria-pressed',String(selected));
      });
    };
    emojiEntry.addEventListener('input',()=>chooseEmoji(emojiEntry.value));
    grid.querySelectorAll('[data-emoji]').forEach(button=>button.onclick=()=>{emojiEntry.value=button.dataset.emoji;chooseEmoji(button.dataset.emoji)});
    $('#emoji-search').addEventListener('input',e=>{
      const query=e.target.value.trim().toLocaleLowerCase('de');
      grid.querySelectorAll('[data-emoji]').forEach(button=>{button.hidden=!!query&&!button.dataset.search.includes(query)});
    });
  }
  async function submitEntity(){if(!formContext||entitySaving||librarySortSaving)return;const type=formContext.type;const form=$('#entity-form');
    for(const field of form.querySelectorAll('input[required], textarea[required]')){
      if(field.value&&!field.value.trim()&&!field.validity.customError){
        field.setCustomValidity('Gib hier bitte mehr als nur Leerzeichen ein.');
        field.addEventListener('input',()=>field.setCustomValidity(''),{once:true});
      }
    }
    if(!form.reportValidity())return;
    // Keep the submitted identity across retries, including a lost server acknowledgement.
    if(!formContext.key)formContext.newId??=id();
    const creationEvent=!formContext.key?{subject:'subject_created',folder:'folder_created',set:'deck_created',card:'flashcard_created'}[type]:null,activityTicket=analyticsTicket();const awaitSave=['subject','folder'].includes(type)||(type==='set'&&!formContext.copyCards?.length),owner=data,snapshot=awaitSave?{subjects:structuredClone(data.subjects),folders:structuredClone(data.folders),sets:structuredClone(data.sets)}:null,previousLocation={activeSubject,activeFolder,activeSet,view,examReturnId};$('#form-save-error').hidden=true;const fd=new FormData(form);let successNotice=null;if(type==='subject'){const v={name:fd.get('name').trim(),color:fd.get('color'),emoji:fd.get('emoji')||'📚'};if(!v.name){toast('Der Fachname darf nicht leer sein.');return} if(formContext.key)Object.assign(subject(formContext.key),v,{updatedAt:new Date().toISOString()});else{const timestamp=new Date().toISOString();const s={id:formContext.newId,...v,icon:v.emoji,createdAt:timestamp,updatedAt:timestamp};s.position=window.WortwerkModel.nextLibraryPosition(data,'subject',s);data.subjects.push(s);activeSubject=s.id;activeFolder=null}}
    if(type==='folder'){const name=fd.get('name').trim();if(!name){toast('Der Ordnername darf nicht leer sein.');return}if(!activeSubject||!subject(activeSubject)){toast('Wähle zuerst ein Fach für den Ordner.');return}if(formContext.key)Object.assign(folder(formContext.key),{name,color:fd.get('color'),updatedAt:new Date().toISOString()});else{const timestamp=new Date().toISOString();const created={id:formContext.newId,name,color:fd.get('color'),subjectId:activeSubject,parentId:activeFolder||null,createdAt:timestamp,updatedAt:timestamp};created.position=window.WortwerkModel.nextLibraryPosition(data,'folder',created);data.folders.push(created)}}
    if(type==='set'){
      const existing=formContext.key?setById(formContext.key):null;
      let subjectId=existing?.subjectId||fd.get('subjectId')||formContext.defaultSubjectId||activeSubject||data.subjects[0]?.id||null;
      if(!subject(subjectId)){
        if(data.subjects.length)subjectId=data.subjects[0].id;
        else{
          const timestamp=new Date().toISOString(),defaultSubject={id:formContext.defaultId??=id(),name:'Allgemein',color:subjectColors[0],emoji:'📚',icon:'📚',createdAt:timestamp,updatedAt:timestamp};
          defaultSubject.position=window.WortwerkModel.nextLibraryPosition(data,'subject',defaultSubject);data.subjects.push(defaultSubject);subjectId=defaultSubject.id;
        }
      }
      const selectedFolder=fd.get('folderId')||null;
      const folderId=selectedFolder&&folder(selectedFolder)?.subjectId===subjectId?selectedFolder:null;
      const rawName=fd.get('name').trim();
      const name=rawName||(existing?.name||window.WortwerkModel.nextSetName(data.sets,subjectId,folderId));
      const duplicate=data.sets.some(set=>set.id!==existing?.id&&set.subjectId===subjectId&&(set.folderId||null)===(folderId||null)&&set.name.trim().toLocaleLowerCase('de')===name.trim().toLocaleLowerCase('de'));
      if(duplicate&&(existing?.name!==name||(existing?.folderId||null)!==folderId)){toast('An diesem Speicherort gibt es bereits einen Lernstapel mit diesem Namen.');return}
      const selectedTheme=fd.get('cardThemeId')||null;
      const v={name,folderId,cardThemeId:cardThemes.themes.some(theme=>theme.id===selectedTheme)?selectedTheme:null,...speechSettings(fd.get('speech'))};
      if(existing){const moved=(existing.folderId||null)!==folderId;Object.assign(existing,v,{updatedAt:new Date().toISOString()});if(moved)existing.position=window.WortwerkModel.nextLibraryPosition(data,'set',existing)}
      else{
        const timestamp=new Date().toISOString(),created={id:formContext.newId,...v,subjectId,createdAt:timestamp,updatedAt:timestamp};
        created.position=window.WortwerkModel.nextLibraryPosition(data,'set',created);data.sets.push(created);
        if(!formContext.copyCards?.length){if(view==='tests'){examReturnId=activeExamId;view='library'}activeSet=created.id;activeFolder=folderId;activeSubject=subjectId}
        const sourceCards=formContext.copyCards||[];
        if(sourceCards.length){
          const copied=window.WortwerkModel.createCopiedCards(sourceCards,{setId:created.id,position:0,timestamp,createId:id});
          data.cards=data.cards.concat(copied);
          if(session?.id===formContext.sourceSessionId){
            if(!session.missedCardIdsCopied)session.missedCardIdsCopied=new Set();
            for(const card of sourceCards)session.missedCardIdsCopied.add(card.id);
          }
        }
        successNotice=sourceCards.length?`Lernstapel „${name}“ erstellt · ${sourceCards.length} falsche Karten übernommen`:`Lernstapel „${name}“ erstellt`;
      }
      if(existing||!formContext.copyCards?.length)activeSubject=subjectId;
      updateMissedSetActions();
    }
    if(type==='card'){
      const card=formContext.key?data.cards.find(c=>c.id===formContext.key):null;
      const v={},examples={frontExampleSentence:fd.get('frontExampleSentence').trim(),backExampleSentence:fd.get('backExampleSentence').trim()},timestamp=new Date().toISOString();
      for(const side of ['front','back']){
        if(fd.has(side)){const text=fd.get(side).trim(),bullets=parseLearningGoalBullets(text);v[side]=bullets?formatLearningGoalBullets(bullets):text;continue}
        if(fd.has(`${side}-ing`)){
          const input=englishVerbFields.map(([key])=>fd.get(`${side}-${key}`)).join(' | ');
          const {verb,reason}=validateEnglishVerbSide(input);
          if(!verb){toast(reason);return}
          v[side]=formatEnglishVerbSide(verb);
          v.englishSide=side;
          continue;
        }
        const names=['infinitive','stem','futureStem','auxiliary','participle',...frenchVerbFormLabels.map((_,index)=>`form-${index}`)];
        const {verb,reason}=validateFrenchVerbSide(names.map(name=>fd.get(`${side}-${name}`)).join(' | '));
        if(!verb){toast(reason);return}
        v[side]=formatFrenchVerbSide(verb);
      }
      if(!v.front||!v.back){toast('Vorder- und Rückseite dürfen nicht leer sein.');return}
      if(card){Object.assign(card,v,{updatedAt:timestamp});for(const [key,value] of Object.entries(examples)){if(value)card[key]=value;else delete card[key]}}
      else data.cards.push({id:formContext.newId,setId:activeSet,...v,...Object.fromEntries(Object.entries(examples).filter(([,value])=>value)),position:window.WortwerkModel.nextCardPosition(data.cards,activeSet),correctCount:0,incorrectCount:0,attemptCount:0,lastReviewedAt:null,nextReviewAt:null,createdAt:timestamp,updatedAt:timestamp});
      // The card has its own modification time. Rewriting the whole deck here
      // could restore an old full-round result from before this editor opened.
    }
    if(type==='set'&&formContext?.copyCards?.length&&session?.id===formContext.sourceSessionId){session.missedSetPending=false;const record=data.studySessions?.[session.setId];if(record)record.missedCardIdsCopied=[...(session.missedCardIdsCopied||[])];updateMissedSetActions()}
    if(type!=='card')refreshLibraryOrder();
    const changedKey=formContext.key||formContext.newId;
    const keepStudyView=type==='set'&&Boolean(formContext?.copyCards?.length);
    if(awaitSave){
      entitySaving=true;
      const endSave=beginDialogSave($('#form-submit'));
      try{await save();if(data!==owner)return;if(creationEvent)trackSuccessful(activityTicket,creationEvent,{count:1,source:'manual'});$('#form-dialog').close();render();markChanged(changedKey);toast(successNotice||'Änderungen gespeichert.','success');}
      catch(error){if(data!==owner)return;Object.assign(data,snapshot);activeSubject=previousLocation.activeSubject;activeFolder=previousLocation.activeFolder;activeSet=previousLocation.activeSet;view=previousLocation.view;examReturnId=previousLocation.examReturnId;toast(error?.code==='40001'?'Der Eintrag hat sich geändert. Schliesse den Dialog und prüfe die Änderungen.':'Deine Eingaben sind noch im Formular. Versuche erneut zu speichern.');}
      finally{if(data===owner){entitySaving=false;endSave()}}
    }else{const pending=save();if(creationEvent)trackSaved(pending,owner,activityTicket,creationEvent,{count:1,source:'manual'});$('#form-dialog').close();if(!keepStudyView){render();markChanged(changedKey)}if(successNotice)toast(successNotice)}
  }
  $('#form-dialog').addEventListener('cancel',event=>{if(entitySaving)event.preventDefault()});
  function editCard(key){const c=data.cards.find(x=>x.id===key);if(!c)return;formContext={type:'card',key};fillForm('card',c);openFormDialog($('#form-dialog'))}
  function deleteCard(key){const card=data.cards.find(c=>c.id===key);if(!card||!confirm('Diese Lernkarte dauerhaft löschen?'))return;data.cards=data.cards.filter(c=>c.id!==key);save();render()}
  const clearDialog=$('#clear-cards-dialog'),clearConfirm=$('#clear-cards-confirm');
  clearDialog.addEventListener('cancel',event=>{if(entitySaving)event.preventDefault()});
  clearDialog.addEventListener('close',()=>{
    if(clearDialog.open)return;
    clearConfirm.onclick=null;
    $('#clear-cards-copy').textContent='';
  });
  function openClearCards(key,cards,filtered){
    const owner=data,item=setById(key),accountVersion=workspaceAccountVersion;
    if(!item||!cards.length||entitySaving||activeSet!==key||clearDialog.open)return;
    const selected=new Set(cards);
    const count=cards.length===1?'1 Karte':`${cards.length} Karten`;
    const error=$('[role="alert"]',clearDialog);
    error.hidden=true;
    $('#clear-cards-copy').textContent=`Du löschst ${cards.length===1?'die einzige Karte':'alle '+count} aus «${item.name}» endgültig.`;
    $('#clear-cards-hint').textContent=(filtered?'Das gilt auch für Karten ausserhalb deiner Suche. ':'')+'Der Lernstapel bleibt erhalten.';
    clearConfirm.textContent=`${count} löschen`;
    clearConfirm.disabled=false;
    clearConfirm.onclick=async()=>{
      if(entitySaving||!clearDialog.open)return;
      entitySaving=true;
      const endSave=beginDialogSave(clearConfirm);
      let changes;
      try{
        await window.WortwerkRepository.flushLibraryWrites();
        if(!clearDialog.open||accountVersion!==workspaceAccountVersion)return;
        const current=cardsByDeck(data.cards).get(key);
        if(data!==owner||libraryLoading||session||activeSet!==key||setById(key)!==item||
            current?.length!==selected.size||!current.every(card=>selected.has(card))){
          clearDialog.close();
          toast('Der Stapel hat sich geändert. Prüfe die Karten erneut.');
          return;
        }
        // Keep the current library intact until the version-checked writes succeed.
        changes=libraryModel.withoutSetCards(owner,key);
        await window.WortwerkRepository.saveLibrary({...owner,...changes});
      }catch(reason){
        if(data!==owner)return;
        let message='Speichere zuerst deine offenen Änderungen und versuche es erneut.';
        if(changes){
          const conflict=reason?.code==='WW409'||reason?.code==='40001';
          clearConfirm.disabled=conflict;
          message=conflict?'Der Stapel wurde inzwischen geändert. Lade die Seite neu und prüfe die Karten.':'Löschen fehlgeschlagen. Prüfe deine Verbindung und versuche es erneut.';
          // A large deck can span several batches. Restore any already written
          // batches through the same writer, which also reconciles lost replies.
          try{await save()}catch{
            if(data!==owner)return;
            message='Die Wiederherstellung ist noch offen. Schliesse den Dialog und prüfe den Speicherstatus.';
            clearConfirm.disabled=true;
          }
        }
        if(data===owner){error.textContent=message;error.hidden=false}
        return;
      }finally{
        if(accountVersion===workspaceAccountVersion){
          entitySaving=false;
          endSave();
          if(clearDialog.open&&!error.hidden)$('#clear-cards-cancel').focus();
        }
      }
      if(data!==owner)return;
      Object.assign(owner,changes);
      cardList.reset(key);
      clearDialog.close();
      render();
      $('#add-card')?.focus({preventScroll:true});
      toast(`${count} gelöscht.`,'success');
    };
    openFormDialog(clearDialog);
    $('#clear-cards-cancel').focus();
  }
  function deleteSubject(key){const s=subject(key);if(!s||!confirm(`«${s.name}» mit allen Ordnern, Tests, Lernstapeln und Karten dauerhaft löschen?`))return;const setIds=new Set(subjectSets(key).map(x=>x.id));data.subjects=data.subjects.filter(x=>x.id!==key);data.folders=data.folders.filter(x=>x.subjectId!==key);data.sets=data.sets.filter(x=>x.subjectId!==key);data.cards=data.cards.filter(x=>!setIds.has(x.setId));data.recent=data.recent.filter(r=>!setIds.has(r.setId));for(const setId of setIds)delete data.studySessions[setId];data.studyHistory=data.studyHistory.filter(entry=>!setIds.has(entry.setId));activeSubject=null;activeFolder=null;activeSet=null;save();render();toast('Fach gelöscht')}
  function deleteFolder(key){
    const item=folder(key);
    if(!item||!confirm(`Ordner „${item.name}“ löschen? Lernstapel und Unterordner bleiben erhalten und werden eine Ebene nach oben verschoben.`))return;
    Object.assign(data,libraryModel.withoutLibraryFolder(data,item));
    if(activeFolder===key)activeFolder=item.parentId||null;
    refreshLibraryOrder();
    save();
    render();
    toast('Ordner gelöscht');
  }
  function deleteSet(key){const s=setById(key);if(!s||!confirm(`„${s.name}“ und alle zugehörigen Karten löschen?`))return;data.sets=data.sets.filter(x=>x.id!==key);data.cards=data.cards.filter(c=>c.setId!==key);data.recent=data.recent.filter(r=>r.setId!==key);delete data.studySessions[key];data.studyHistory=data.studyHistory.filter(entry=>entry.setId!==key);activeSet=null;save();render();toast('Lernstapel gelöscht')}
  function swapSetSides(key){const item=setById(key),cards=setCards(key);if(!item)return;if(!cards.length){toast('In diesem Lernstapel gibt es keine Karten.');return}if(session?.setId===key){toast('Beende zuerst die laufende Lerneinheit, damit die Karten konsistent bleiben.');return}if(!confirm(`Vorder- und Rückseiten aller ${cards.length} Karten im Lernstapel „${item.name}“ vertauschen?`))return;const count=window.WortwerkModel.swapSetCardSides(data.cards,key,new Date().toISOString());if(!count)return;
    const speech=deckSpeech(item);
    // Tagged vocabulary already follows the card. Keep automatic decks automatic
    // so another import in the original direction still speaks the right side.
    if(speech&&(speechPreference(item)!=='auto'||!cards.every(card=>card.englishSide))){
      const side=speech.side==='back'?'front':'back';
      Object.assign(item,speechSettings(speech.language==='en'?'en-'+side:side));
    }
    save();render();toast(`Vorder- und Rückseiten von ${count} Karten getauscht`)}
  let importPreviewFormat=null, importSource='text', pendingImportFile=null;
  const importRemovedLines=new Set();
  let importUpdateCheck=null;
  function checkImportAppVersion(){
    const notice=$('#import-app-update');
    if(!import.meta.env.PROD||!notice.hidden||importUpdateCheck)return;
    const selector='script[type="module"][src]';
    const currentEntry=$(selector)?.getAttribute('src');
    if(!currentEntry)return;
    importUpdateCheck=fetch('/',{cache:'no-store'})
      .then(async response=>{
        if(!response.ok)return;
        const latestDocument=new DOMParser().parseFromString(await response.text(),'text/html');
        const latestEntry=$(selector,latestDocument)?.getAttribute('src');
        if(!latestEntry||latestEntry===currentEntry)return;
        const dialog=$('#import-dialog'),review=$('#import-review');
        const bodyTop=$('.dialog-body',dialog).getBoundingClientRect().top;
        const followingPreview=dialog.open&&importChecked&&Math.abs(review.getBoundingClientRect().top-bodyTop)<=16;
        notice.hidden=false;
        $('#import-app-update-status').textContent='Eine neuere App-Version ist verfügbar.';
        updateImportReloadLabel();
        if(followingPreview)review.scrollIntoView({block:'start'});
      })
      .catch(()=>{})
      .finally(()=>{importUpdateCheck=null});
  }
  function updateImportReloadLabel(){
    $('#import-app-reload').textContent=$('#import-text').value.trim()?'Liste kopieren und neu laden':'Seite neu laden';
  }
  function updateImportFormat(){
    const input=$('#import-text');
    updateImportReloadLabel();
    const mode=$('#import-mode input:checked').value;
    const detected=mode==='auto'?detectImportFormat(input.value):null;
    const format=mode!=='auto'?mode:detected?.endsWith('-verbs')?detected:detectLearningGoalImport(input.value)?'learning-goals':detected;
    const descriptions={vocabulary:'import-vocabulary-description','english-vocabulary':'import-english-description','english-verbs':'import-english-verb-description','french-verbs':'import-verb-description','learning-goals':'import-goal-description'};
    const description=descriptions[format]||'import-auto-description';
    for(const id of ['import-auto-description',...Object.values(descriptions)])$('#'+id).hidden=id!==description;
    input.setAttribute('aria-describedby',description);
    const samples={'english-vocabulary':englishImportExamples[0],'english-verbs':englishVerbExample,'french-verbs':frenchVerbExample,vocabulary:'das Haus = la maison\nder Hund = le chien','learning-goals':learningGoalImportExample};
    input.placeholder=samples[mode]||'Liste einfügen oder eine Textdatei wählen';
    const status=$('#import-format-status');
    const labels={'english-verbs':'Englische Verben erkannt.','french-verbs':'Französische Verben erkannt.',vocabulary:'Textkarten erkannt.','learning-goals':'Lernziele mit Stichpunkten erkannt.'};
    const message=mode==='auto'?(labels[format]||''):'';
    if(status.textContent!==message)status.textContent=message;
    return format;
  }
  function resetImportPreview(){
    importRows=[];importErrors=[];importChecked=false;importHasErrors=false;importPreviewFormat=null;
    importRemovedLines.clear();
    $('#import-preview').replaceChildren();
    updateImportActionState();
  }
  function importFieldError(row,side){
    if(!row[side].trim())return side==='front'?'Ergänze die Vorderseite.':'Ergänze die Rückseite.';
    if(side==='back'&&row.requireBullets&&!parseLearningGoalBullets(row.back))return 'Beginne jeden Stichpunkt mit «•».';
    return '';
  }
  function firstImportIssue(){
    for(const row of importRows){
      const message=importFieldError(row,'front')||importFieldError(row,'back');
      if(message)return {line:row.line,message};
    }
    return null;
  }
  function updateImportActionState(){
    const button=$('#import-submit'),hint=$('#import-action-hint');
    const previewCount=$('#import-preview .preview-head span:last-child');
    const issue=firstImportIssue();
    if(previewCount){
      const summary=`${importRows.length} ${importRows.length===1?'Karte':'Karten'} · ${issue?'Eingaben prüfen':`${importErrors.length} Fehler`}`;
      if(previewCount.textContent!==summary)previewCount.textContent=summary;
    }
    if(pendingImportFile){swapText(button,'Datei wird gelesen …');button.disabled=true;hint.textContent='Die Vorschau wird vorbereitet.';return}
    if(!importChecked){swapText(button,'Import prüfen');button.disabled=!$('#import-text').value.trim();hint.textContent=button.disabled?'Füge Lernmaterial ein oder wähle eine Textdatei.':'Mit «Import prüfen» öffnest du die Vorschau.';return}
    if(importHasErrors){
      swapText(button,'Zum ersten Fehler');button.disabled=false;
      if(importErrors.some(error=>error.correction))hint.textContent='Übernimm eine passende Korrektur in der Vorschau oder bearbeite die betroffene Zeile.';
      else hint.textContent=importPreviewFormat?'Korrigiere die markierte Zeile im Text und prüfe den Import erneut.':'Format konnte nicht erkannt werden. Wähle oben ein Format oder korrigiere die Zeilen.';
      return;
    }
    if(!importRows.length){swapText(button,'Keine Karten zum Erstellen');button.disabled=true;hint.textContent='Es sind keine gültigen Karten in der Vorschau.';return}
    if(issue){swapText(button,'Lernkarten erstellen');button.disabled=true;hint.textContent=`Zeile ${issue.line} · ${issue.message}`;return}
    swapText(button,'Lernkarten erstellen');button.disabled=false;hint.textContent=`Vorschau geprüft · ${importRows.length} ${importRows.length===1?'Karte':'Karten'} bereit.`;
  }
  function openImport(targetSet,{source='',format='auto'}={}){
    if(!data.sets.length){toast('Erstelle zuerst einen Lernstapel für den Import.');return}
    pendingImportFile=null;importSource='text';
    $('#import-text').value=source;
    $('#import-file').value='';
    $('#import-file-name').textContent='TXT · UTF-8';
    const choice=[...$('#import-mode').querySelectorAll('input')].find(input=>input.value===format);
    (choice||$('#import-mode input[value="auto"]')).checked=true;
    $('#import-set').innerHTML=data.sets.map(s=>`<option value="${esc(s.id)}" ${targetSet===s.id?'selected':''}>${esc(subject(s.subjectId)?.name||'Fach')} · ${esc(s.name)}</option>`).join('');
    updateImportFormat();
    resetImportPreview();
    openFormDialog($('#import-dialog'));
    checkImportAppVersion();
  }
  function updateImportPreview({preserveRemovals=false,reveal=false}={}){
    const text=$('#import-text').value;
    const previousFormat=importPreviewFormat;
    importPreviewFormat=updateImportFormat();
    const mode=$('#import-mode input:checked').value;
    const parseText=window.WortwerkParser.parseImport;
    const result=importPreviewFormat==='french-verbs'?parseFrenchVerbImport(text)
      :importPreviewFormat==='english-verbs'?parseEnglishVerbImport(text)
      :importPreviewFormat==='learning-goals'?parseLearningGoalImport(text,parseText,{requireBullets:mode==='learning-goals'})
      :parseText(text);
    // A suggested single-line correction must not discard edits in other preview rows.
    const keptRows=preserveRemovals&&previousFormat===importPreviewFormat?new Map(importRows.map(row=>[row.line,row])):null;
    if(!preserveRemovals)importRemovedLines.clear();
    importRows=result.rows.filter(row=>!importRemovedLines.has(row.line));
    if(keptRows)importRows=importRows.map(row=>keptRows.get(row.line)??row);
    importErrors=result.errors;
    importChecked=true;
    importHasErrors=result.errors.length>0;
    importPreviewLimit=100;
    renderImportPreview();
    if(reveal&&$('#import-preview').childElementCount)$('#import-review').scrollIntoView({block:'start'});
    if(importHasErrors)checkImportAppVersion();
  }
  function importVerbPreview(row,index){
    return `<div class="preview-line verb-preview">
      <span class="preview-index">${row.line}</span>
      <div class="preview-front"><span class="muted">Vorderseite</span> <strong>${esc(row.front)}</strong></div>
      <div class="preview-back"><span class="sr-only">Rückseite</span>${cardSideMarkup(row,'back')}</div>
      <button type="button" class="row-remove" data-import-remove="${index}" aria-label="Karte aus Vorschau entfernen"><svg class="close-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button>
    </div>`;
  }
  function focusImportLine(error){
    const input=$('#import-text');
    const lines=input.value.split(/[\n\u2028\u2029]/u);
    const line=(error?.line||1)-1;
    if(line<0||line>=lines.length){input.focus();return}
    const start=lines.slice(0,line).reduce((length,text)=>length+text.length+1,0);
    input.focus();
    input.setSelectionRange(start,start+lines[line].length);
    // WebKit can select text outside the visible part of a textarea. Measure the
    // prefix at the same wrap width, without changing the input or its undo history.
    if(input.scrollHeight>input.clientHeight){
      const measure=document.createElement('textarea');
      measure.tabIndex=-1;
      measure.setAttribute('aria-hidden','true');
      measure.style.cssText=`position:absolute;visibility:hidden;overflow:hidden;min-height:0;height:0;border:0;width:${input.clientWidth}px`;
      measure.value=input.value.slice(0,start)+'x';
      input.after(measure);
      const offset=measure.scrollHeight-input.clientHeight/2;
      measure.remove();
      input.scrollTop=offset;
    }
    input.scrollIntoView({block:'center'});
  }
  function importPreviewRows(start=0){
    const verbs=importPreviewFormat?.endsWith('-verbs'),english=importPreviewFormat==='english-vocabulary';
    return importRows.slice(start,importPreviewLimit).map((row,offset)=>{
      const index=start+offset;
      if(verbs)return importVerbPreview(row,index);
      const goal=row.requireBullets;
      const frontLabel=goal?'Lernziel':english?'Deutsch':'Vorderseite';
      const backLabel=goal?'Stichpunkte':english?'Englisch':'Rückseite';
      const frontId=`import-front-${index}`,backId=`import-back-${index}`;
      const messages={front:importFieldError(row,'front'),back:importFieldError(row,'back')};
      const attributes=side=>messages[side]?` aria-invalid="true" aria-describedby="import-${side}-${index}-error"`:'';
      const feedback=side=>`<small class="preview-field-error" id="import-${side}-${index}-error"${messages[side]?'':' hidden'}>${messages[side]}</small>`;
      return `
      <div class="preview-line editable-preview${goal?' preview-goal':''}">
        <span class="preview-index">${row.line}</span>
        <div class="preview-side preview-front">
          ${goal||english?`<label for="${frontId}">${frontLabel}</label>`:''}
          <input id="${frontId}" aria-label="${frontLabel} Zeile ${row.line}" data-import-front="${index}"${attributes('front')} value="${esc(row.front)}">
          ${feedback('front')}
          ${!goal||row.frontExampleSentence?`<input aria-label="Beispielsatz auf der Vorderseite Zeile ${row.line} (optional)" placeholder="Beispielsatz vorne" data-import-front-example="${index}" value="${esc(row.frontExampleSentence||'')}">`:''}
        </div>
        <div class="preview-side preview-back">
          ${goal||english?`<label for="${backId}">${backLabel}</label>`:''}
          ${goal?`<textarea id="${backId}" rows="4" aria-label="${backLabel} Zeile ${row.line}" data-import-back="${index}"${attributes('back')}>${esc(row.back)}</textarea>`
            :`<input id="${backId}"${english?' lang="en"':''} aria-label="${backLabel} Zeile ${row.line}" data-import-back="${index}"${attributes('back')} value="${esc(row.back)}">`}
          ${feedback('back')}
          ${goal?'':`<input${english?' lang="en"':''} aria-label="Beispielsatz auf der Rückseite Zeile ${row.line} (optional)" placeholder="Beispielsatz hinten" data-import-back-example="${index}" value="${esc(row.backExampleSentence||'')}">`}
        </div>
        <button type="button" class="row-remove" data-import-remove="${index}" aria-label="Karte aus Vorschau entfernen"><svg class="close-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg></button>
      </div>`;
    }).join('');
  }
  function importPreviewHint(){
    return `${importPreviewLimit} von ${importRows.length} Karten angezeigt. Alle gültigen Karten werden übernommen.`;
  }
  function renderImportPreview(){
    const preview=$('#import-preview');
    const errors=importErrors.slice(0,100).map((error,index)=>`<div class="preview-line bad">
      <button type="button" class="preview-index" data-import-jump="${index}" aria-label="Zeile ${error.line} im Text bearbeiten">Zeile ${error.line}</button>
      <div class="preview-error"><strong>${esc(error.reason)}</strong><br><code>${esc(error.text)}</code>
        ${error.correction?`<button type="button" class="quiet-button" data-import-correct="${index}" aria-label="Korrektur übernehmen für Zeile ${error.line}">Korrektur übernehmen</button>`:''}
      </div>
    </div>`).join('');
    preview.innerHTML=(importRows.length||importErrors.length)?`
      <div class="preview-head"><span>Vorschau</span><span>${importRows.length} Karten · ${importErrors.length} Fehler</span></div>
      ${errors}
      ${importErrors.length>100?'<p class="field-hint">Die Vorschau zeigt die ersten 100 Fehler. Korrigiere den Text und wähle «Import prüfen».</p>':''}
      ${importPreviewRows()}
      ${importRows.length>importPreviewLimit?`<p class="field-hint" id="import-preview-hint">${importPreviewHint()}</p><button type="button" class="quiet-button" id="import-preview-more">Weitere 100 anzeigen</button>`:''}`:'';
    $('#import-preview-more')?.addEventListener('click',event=>{
      const from=importPreviewLimit;
      importPreviewLimit+=100;
      const hint=$('#import-preview-hint');
      // Preserve edits, undo history and field-level validation in earlier rows.
      hint.insertAdjacentHTML('beforebegin',importPreviewRows(from));
      if(importPreviewLimit<importRows.length)hint.textContent=importPreviewHint();
      else{hint.remove();event.currentTarget.remove()}
      preview.querySelector(`[data-import-front="${from}"],[data-import-remove="${from}"]`)?.focus();
    });
    updateImportActionState();
  }
  $('#import-mode').addEventListener('change',()=>{updateImportFormat();resetImportPreview()});
  $('#import-text').addEventListener('input',()=>{
    pendingImportFile=null;importSource='text';
    $('#import-file').value='';$('#import-file-name').textContent='TXT · UTF-8';
    updateImportFormat();resetImportPreview();
  });
  $('#import-app-reload').addEventListener('click',async()=>{
    const input=$('#import-text');
    try{
      if(input.value.trim())await navigator.clipboard.writeText(input.value);
      window.location.reload();
    }catch{
      input.focus();
      input.select();
      $('#import-app-update-status').textContent='Die Liste ist markiert. Kopiere sie, bevor du die Seite neu lädst.';
    }
  });
  $('#import-preview').addEventListener('input',event=>{
    const {importFront,importBack,importFrontExample,importBackExample}=event.target.dataset;
    const value=event.target.value;
    if(importFront!==undefined)importRows[Number(importFront)].front=value;
    if(importBack!==undefined)importRows[Number(importBack)].back=value;
    if(importFrontExample!==undefined)importRows[Number(importFrontExample)].frontExampleSentence=value;
    if(importBackExample!==undefined)importRows[Number(importBackExample)].backExampleSentence=value;
    if(importFront!==undefined||importBack!==undefined){
      const side=importFront!==undefined?'front':'back',row=importRows[Number(importFront??importBack)];
      const message=importFieldError(row,side),field=event.target,feedback=document.getElementById(`${field.id}-error`);
      if(feedback.textContent!==message){
        feedback.textContent=message;feedback.hidden=!message;
        if(message){field.setAttribute('aria-invalid','true');field.setAttribute('aria-describedby',feedback.id)}
        else{field.removeAttribute('aria-invalid');field.removeAttribute('aria-describedby')}
      }
    }
    updateImportActionState();
  });
  $('#import-preview').addEventListener('click',event=>{
    const {importCorrect,importRemove,importJump}=event.target.dataset;
    if(importJump!==undefined)return focusImportLine(importErrors[Number(importJump)]);
    if(importCorrect!==undefined){
      const {line,text,correction}=importErrors[Number(importCorrect)]||{};
      if(!correction)return;
      const input=$('#import-text'),parts=input.value.split(/(\r\n?|\n|\u2028|\u2029)/u),index=(line-1)*2;
      if((index===0?parts[index]?.replace(/^\uFEFF/u,''):parts[index])!==text)return;
      parts[index]=correction;
      input.value=parts.join('');
      updateImportPreview({preserveRemovals:true});
      const submit=$('#import-submit');
      (submit.disabled?input:submit).focus();
    }else if(importRemove!==undefined){
      const [removed]=importRows.splice(Number(importRemove),1);
      if(removed)importRemovedLines.add(removed.line);
      renderImportPreview();
      const removals=$('#import-preview').querySelectorAll('[data-import-remove]');
      const next=removals[Math.min(Number(importRemove),removals.length-1)];
      (next||$('#import-text')).focus({preventScroll:Boolean(next)});
    }
  });
  $('#import-file').addEventListener('change',async event=>{
    const file=event.target.files?.[0];
    if(!file){
      pendingImportFile=null;
      $('#import-file-name').textContent='TXT · UTF-8';
      updateImportActionState();return;
    }
    pendingImportFile=file;
    $('#import-file-name').textContent=file.name;
    updateImportActionState();
    try{
      const text=await file.text();
      if(pendingImportFile!==file||!$('#import-dialog').open)return;
      pendingImportFile=null;
      $('#import-text').value=text;importSource='file';
      updateImportPreview({reveal:true});
    }catch{
      if(pendingImportFile!==file||!$('#import-dialog').open)return;
      pendingImportFile=null;
      $('#import-file').value='';
      $('#import-file-name').textContent='TXT · UTF-8';
      updateImportActionState();
      toast('Die Textdatei konnte nicht gelesen werden. Dein bisheriger Entwurf ist weiterhin verfügbar.','error');
    }
  });
  function cancelEntityForm(){if(formContext?.copyCards?.length&&session?.id===formContext.sourceSessionId){session.missedSetPending=false;updateMissedSetActions()}formContext=null;$('#form-dialog').close()}
  document.querySelectorAll('#entity-form [value="cancel"]').forEach(button=>button.addEventListener('click',cancelEntityForm));
  $('#form-dialog').addEventListener('close',event=>{
    if(event.currentTarget.open)return;
    if(formContext?.copyCards?.length&&session?.id===formContext.sourceSessionId){session.missedSetPending=false;updateMissedSetActions()}
    formContext=null;
    if(saveFailed&&!session&&!recoveryAwaitingChoice)offerPendingRecovery();
  });
  $('#import-form').querySelectorAll('[value="cancel"]').forEach(button=>button.addEventListener('click',()=>$('#import-dialog').close()));
  $('#import-submit').addEventListener('click',event=>{
    event.preventDefault();
    if(!$('#import-dialog').open||pendingImportFile)return;
    if(!importChecked){updateImportPreview({reveal:true});return}
    if(importHasErrors)return focusImportLine(importErrors[0]);
    const setId=$('#import-set').value;
    if(!setById(setId)||!importRows.length||firstImportIssue())return;
    const rows=importRows.map(row=>{
      if(importPreviewFormat==='english-vocabulary')return {...row,englishSide:'back'};
      const bullets=row.requireBullets&&parseLearningGoalBullets(row.back);
      return bullets?{...row,back:formatLearningGoalBullets(bullets)}:row;
    });
    const timestamp=new Date().toISOString(),position=window.WortwerkModel.nextCardPosition(data.cards,setId);
    const newCards=window.WortwerkModel.createImportedCards(rows,{setId,position,timestamp,createId:id});
    const activityTicket=analyticsTicket(),owner=data;
    // Newly imported cards have their own timestamps. A deck write here would also send its cached round result.
    data.cards=data.cards.concat(newCards);
    const pending=save(),format={vocabulary:'plain','english-vocabulary':'plain','english-verbs':'plain','french-verbs':'french_verbs','learning-goals':'learning_goals'}[importPreviewFormat]||'mixed';
    trackSaved(pending,owner,activityTicket,'import_completed',{count:newCards.length,format,source:importSource});
    trackSaved(pending,owner,activityTicket,'flashcard_created',{count:newCards.length,source:importSource});
    $('#import-dialog').close();
    if(view==='library'||view==='tests')render();
    toast(`${newCards.length} ${newCards.length===1?'Karte':'Karten'} erstellt`);
  });
  function sessionForSet(key){return data.studySessions?.[key]||null}
  function studyActionLabel(key){return sessionForSet(key)?'Lernen fortsetzen':'Lernen starten'}
  let resetSetId = null;
  function openResetProgress(key){
    const item=setById(key),cards=setCards(key);if(!item||!cards.length)return;
    resetSetId=key;$('#reset-progress-copy').textContent=`Der Lernfortschritt für „${item.name}“ wird vollständig zurückgesetzt. Du beginnst danach wieder bei Karte 1. Karten, Reihenfolge, Inhalte und Set-Einstellungen bleiben erhalten.`;
    openFormDialog($('#reset-progress-dialog'));$('#reset-progress-cancel').focus();
  }
  async function confirmResetProgress(){
    const key=resetSetId;if(!key||!setById(key))return;
    const count=window.WortwerkModel.resetSetProgress(data,key);resetSetId=null;
    $('#reset-progress-dialog').close();renderProgressChange(key);
    try{await save();toast(`Lernstapel zurückgesetzt · ${count} ${count===1?'Karte':'Karten'} wieder neu`,'success')}catch{toast('Zurücksetzen lokal angewendet, aber nicht mit Supabase gespeichert. Bitte Verbindung prüfen.','error')}
  }
  $('#reset-progress-form').addEventListener('submit',event=>event.preventDefault());
  $('#reset-progress-confirm').addEventListener('click',confirmResetProgress);
  $('#reset-progress-cancel').addEventListener('click',()=>{$('#reset-progress-dialog').close();resetSetId=null});
  $('#reset-progress-close').addEventListener('click',()=>{$('#reset-progress-dialog').close();resetSetId=null});
  $('#reset-progress-dialog').addEventListener('close',event=>{if(!event.currentTarget.open)resetSetId=null});
  function completeSession(record){
    if(session?.completionRecorded)return;
    const ticket=analyticsTicket(),owner=data;
    if(!session.examId){
      const summary=window.WortwerkModel.summarizeSession(record,new Date().toISOString());
      window.WortwerkModel.rememberFullRound(setById(record.setId),cardsBySet.get(record.setId)||[],record,summary);
      delete data.studySessions[record.setId];
      data.studyHistory.unshift(summary);
      data.studyHistory=data.studyHistory.slice(0,30);
    }
    if(session)session.completionRecorded=true;
    trackSaved(save(),owner,ticket,'study_completed');
  }
  function saveSessionProgress(card){
    if(!session)return;
    if(session.examId)return card?save({studyChange:{card}}):undefined;
    const round=window.WortwerkModel.serializeStudySession(session);
    data.studySessions[session.setId]=round;
    return save({studyChange:{card,round}});
  }
  let activeSlotIndex = 0;
  const reducedStudyMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const showScrollSide = bindStudyScroll($('#study-scroll-more'), reducedStudyMotion);
  const studySlots=[0,1].map(idx=>({
      slot:$(`#study-slot-${idx}`),
      swipeLayer:$(`#study-swipe-${idx}`),
      button:$(`#study-card-${idx}`),
      inner:$(`#study-card-inner-${idx}`),
      frontText:$(`#card-front-${idx}`),
      frontExampleText:$(`#card-front-example-${idx}`),
      backText:$(`#card-back-${idx}`),
      backExampleText:$(`#card-back-example-${idx}`),
      feedback:$(`#study-feedback-${idx}`),
      feedbackText:$(`#study-feedback-text-${idx}`),
      card:null
  }));
  const getSlot=idx=>studySlots[idx];
  const { stopStudyTransition, stopStudyFlip, animateStudyFlip, animateStudyStep } = bindStudyMotion(prepareStudyStack);
  function settleStudyMotion() {
    stopStudyTransition(true);
    stopStudyFlip();
  }
  reducedStudyMotion.addEventListener('change',event=>{
    if(event.matches)settleStudyMotion();
  });
  function beginStudy(key,{exam=null,cards=setCards(key)}={}){
    if(!cards.length){toast(exam?'Es gibt keine zuletzt falsch beantworteten Karten.':'Dieses Set enthält noch keine Karten.');return}
    const layout=studyDeckLayout(cards,cardSideContent);
    studyDialog.dataset.cardSize=layout.size;
    studyDialog.toggleAttribute('data-mixed-modes',layout.mixedModes);
    const activityTicket=analyticsTicket(),owner=data;analytics.navigate('study');
    $('#finish-study').textContent=view==='tests'?'Zur Testvorbereitung':'Zum Lernstapel';
    $('#study-manage').textContent=exam?'Zur Testvorbereitung':'Zum Lernstapel';
    stopStudyTransition();
    for(const slot of studySlots)slot.card=null;
    session=null;activeSlotIndex=0;
    const saved=exam?null:sessionForSet(key);
    const sessionState=window.WortwerkModel.createStudySession(cards,saved);
    session={...sessionState,id:sessionState.id||id(),setId:key,examId:exam?.id,startedAt:sessionState.startedAt||new Date().toISOString(),flipped:false,missedCardIdsCopied:new Set(sessionState.id&&Array.isArray(saved?.missedCardIdsCopied)?saved.missedCardIdsCopied:[]),missedSetPending:false};
    if(exam){
      $('#study-title').textContent=`Unsichere Karten · ${exam.name}`;
      trackSuccessful(activityTicket,'study_started');
    }else{
      const lastStudiedAt=new Date().toISOString();
      // The persisted session already identifies the recently studied deck.
      // Starting it must not rewrite an older copy of the deck's metadata.
      data.recent=data.recent.filter(entry=>entry.setId!==key);data.recent.unshift({setId:key,at:lastStudiedAt});data.recent=data.recent.slice(0,30);
      $('#study-title').textContent=`${session.isRetry?'Wiederholung · ':''}${setById(key)?.name||'Lernsession'}`;
      const pending=saveSessionProgress();if(!sessionState.id)trackSaved(pending,owner,activityTicket,'study_started');
    }
    $('#study-complete').hidden=true;studyDialog.showModal();studyDialog.scrollTop=0;renderStudyCard();
  }
  function updateStudyScoreCounts(animate=false){
    const {knownCount:known,missedCount:missed}=session;
    const reviewed=known+missed;
    const total=session.cards.length;
    for(const [selector,count] of [['#known-count',known],['#missed-count',missed]]){
      updateCount($(selector),count,animate);
    }
    $('#study-progress-bar').style.setProperty('--reviewed-progress',String(total?reviewed/total:0));
    const track=$('#study-progress-track');
    track.setAttribute('aria-valuemax',String(total));
    track.setAttribute('aria-valuenow',String(reviewed));
    track.setAttribute('aria-valuetext',`${reviewed} von ${total} bewertet, ${known} gewusst, ${missed} noch üben`);
    $('#answer-yes').setAttribute('aria-label',`Gewusst, bisher ${known}`);
    $('#answer-no').setAttribute('aria-label',`Nicht gewusst, bisher ${missed}`);
    updateMissedSetActions(missed);
    return reviewed;
  }
  function getUncopiedMissedCards(){if(!session)return[];const copied=session.missedCardIdsCopied||new Set();return session.cards.filter(card=>window.WortwerkModel.getStudyResult(session,card.id)===false&&!copied.has(card.id))}
  function updateMissedSetActions(totalMissed){
    if(!session)return;
    totalMissed??=session.missedCount;
    let available=totalMissed;
    for(const cardId of session.missedCardIdsCopied){
      if(window.WortwerkModel.getStudyResult(session,cardId)===false)available--;
    }
    const button=$('#create-missed-set'),resultButton=$('#create-missed-set-complete');
    const label=available?`Übungsstapel erstellen (${available} ${available===1?'Karte':'Karten'})`:totalMissed?'Übungsstapel erstellt':'Übungsstapel erstellen';
    const title=available?'Karten mit «Nicht gewusst» in einen neuen Stapel kopieren':totalMissed?'Alle Karten mit «Nicht gewusst» wurden kopiert':'Bewerte zuerst eine Karte mit «Nicht gewusst».';
    for(const control of [button,resultButton]){
      control.disabled=!available||session.missedSetPending;
      control.textContent=label;
      control.title=title;
    }
    resultButton.hidden=totalMissed===0;
  }
  function openMissedSetCreation(){if(!session||session.missedSetPending)return;const cards=getUncopiedMissedCards();if(!cards.length){toast('Bewerte zuerst eine Karte mit «Nicht gewusst».');return}const originalSet=setById(session.setId);session.missedSetPending=true;studySpeech.stop();speechForms.open=false;formContext={type:'set',defaultSubjectId:originalSet?.subjectId||activeSubject||data.subjects[0]?.id||'',defaultFolderId:originalSet?.folderId||null,copyCards:cards.slice(),sourceSessionId:session.id};fillForm('set');$('#form-submit').textContent='Lernstapel erstellen';openFormDialog($('#form-dialog'));$('#f-name').focus();updateMissedSetActions()}
  function setStudySlotCard(slot,card){
    if(slot.card===card)return;
    populateStudyCard(slot,card);
    const theme=cardThemes.resolveSetThemeId(setById(card.setId),activeCardThemeId);
    if(slot.slot.dataset.cardTheme!==theme)cardThemes.applyTheme(theme,slot.slot);
    slot.card=card;
  }
  function resetStudySlotFlip(slot){
    stopStudyFlip(slot);
    slot.inner.classList.remove('flipped');
    slot.button.setAttribute('aria-pressed','false');
  }
  function prepareStudyStack(slot,nextCardId){
    resetStudySlotFlip(slot);
    slot.feedback.classList.remove('is-visible');
    if(nextCardId)setStudySlotCard(slot,window.WortwerkModel.getStudyCard(session,nextCardId));
    slot.slot.className=nextCardId?'study-card-slot is-stack':'study-card-slot is-hidden';
  }
  function renderStudyCard({outgoing=null,rating=null,restoreCardFocus=false}={}){
    const total=session.cards.length,index=window.WortwerkModel.getStudyCurrentIndex(session),card=window.WortwerkModel.getStudyCard(session);
    const nextCardId=window.WortwerkModel.getNextStudyCardId(session);
    $('#study-progress-label').textContent=`Karte ${index+1} von ${total}`;
    const reviewed=updateStudyScoreCounts(rating!==null);

    const result=window.WortwerkModel.getStudyResult(session);
    swapText($('#session-stat'),rating!==null
      ? rating?'Letzte Karte: gewusst':'Letzte Karte: noch üben'
      : result===null?'Noch nicht bewertet':result?'Diese Karte: gewusst':'Diese Karte: noch üben');
    $('#study-deck-base').classList.toggle('is-empty',total<=1);

    const active=getSlot(activeSlotIndex);
    const inactive=getSlot(1-activeSlotIndex);
    resetStudySlotFlip(active);
    setStudySlotCard(active,card);
    if(document.documentElement.dataset.cardTheme!==active.slot.dataset.cardTheme)cardThemes.applyTheme(active.slot.dataset.cardTheme);
    active.slot.className='study-card-slot is-active';
    active.slot.removeAttribute('aria-hidden');
    active.feedback.classList.remove('is-visible');
    active.button.setAttribute('aria-label',describeCardSide(card,'front'));
    active.button.disabled=false;
    active.button.tabIndex=0;

    inactive.button.disabled=true;
    inactive.button.tabIndex=-1;
    inactive.slot.setAttribute('aria-hidden','true');
    if(outgoing){
      inactive.slot.className='study-card-slot is-leaving';
      if(rating!==null){
        inactive.slot.classList.add(rating?'is-correct':'is-incorrect');
        inactive.feedbackText.textContent=rating?'Gewusst':'Noch zu üben';
        inactive.feedback.classList.add('is-visible');
      }
    }else{
      prepareStudyStack(inactive,nextCardId);
    }

    const canFinish=!nextCardId&&reviewed===total;
    const previousButton=$('#study-prev'),nextButton=$('#study-next'),focused=document.activeElement;
    previousButton.disabled=session.historyIndex<=0;
    nextButton.disabled=!nextCardId&&!canFinish;
    const nextLabel=canFinish?'Lernrunde abschliessen':'Nächste Karte';
    nextButton.setAttribute('aria-label',nextLabel);
    nextButton.title=nextLabel;
    swapText($('.study-step-label',nextButton),canFinish?'Abschliessen':'Weiter');
    const previousMode = studyDialog.dataset.studyMode;
    const mode = studyWriting.show(card, session.requestedMode);
    if (previousMode === 'play' && mode !== 'play') studyPairs.suspend();
    if (mode === 'play' && previousMode !== 'play' && !studyPairs.resume()) {
      const cards = session.isRetry || session.examId ? session.cards : (cardsBySet.get(session.setId) ?? session.cards);
      const pairs = [];
      const themesBySet = new Map([[card.setId, active.slot.dataset.cardTheme]]);
      for (const item of cards) {
        const pair = vocabularyPair(cardSideContent(item, 'front'), cardSideContent(item, 'back'));
        if (!pair) continue;
        if (!themesBySet.has(item.setId)) {
          themesBySet.set(item.setId, cardThemes.resolveSetThemeId(setById(item.setId), activeCardThemeId));
        }
        pairs.push({ ...pair, themeId: themesBySet.get(item.setId) });
      }
      studyPairs.start(pairs);
    }
    switchPanel(studyDialog,previousMode,mode);
    const lostStepFocus = (focused === previousButton || focused === nextButton) && focused.disabled;
    if (mode === 'cards' && (restoreCardFocus || lostStepFocus || (previousMode === 'write' && session.requestedMode === 'write'))) {
      active.button.focus({preventScroll:true});
    }
    syncStudySpeech(mode === 'cards' ? card : null);
    showScrollSide(mode === 'cards' ? active.frontText.parentElement : null);
    return nextCardId;
  }
  function flip(){
    if(!session||!$('#study-complete').hidden||studyDialog.dataset.studyMode!=='cards')return;
    session.flipped=!session.flipped;
    const active=getSlot(activeSlotIndex);
    active.inner.classList.toggle('flipped',session.flipped);
    animateStudyFlip(active,session.flipped);
    const card=window.WortwerkModel.getStudyCard(session);
    active.button.setAttribute('aria-label',describeCardSide(card,session.flipped?'back':'front'));
    active.button.setAttribute('aria-pressed',String(session.flipped));
    syncStudySpeech(card);
    showScrollSide((session.flipped ? active.backText : active.frontText).parentElement);
  }
  function showStudyCard(direction,rating=null){
    stopStudyTransition();
    const outgoing=getSlot(activeSlotIndex);
    const animate=session.requestedMode!=='write'&&allowsMotion();
    const restoreCardFocus=outgoing.button===document.activeElement;
    session.flipped=false;
    activeSlotIndex=1-activeSlotIndex;
    const nextCardId=renderStudyCard({outgoing:animate?outgoing:null,rating,restoreCardFocus});
    if(animate)animateStudyStep(outgoing,getSlot(activeSlotIndex),direction,rating!==null,nextCardId);
  }
  function moveStudy(delta){
    if(!session||!$('#study-complete').hidden)return false;
    if(!window.WortwerkModel.navigateStudySession(session,delta))return false;
    showStudyCard(-delta);
    saveSessionProgress();
    return true;
  }
  function nextStudyCard(){
    if(!session||!$('#study-complete').hidden||moveStudy(1))return;
    if(session.knownCount+session.missedCount===session.cards.length)finishStudy();
  }
  function recordStudyRating(known){
    const card=window.WortwerkModel.getStudyCard(session);
    window.WortwerkModel.updateCardAnswer(card,window.WortwerkModel.getStudyResult(session),known,new Date().toISOString());
    window.WortwerkModel.setStudyAnswer(session,card.id,known);
    return card;
  }
  function nextAfterRating(){
    const remaining=session.shuffleRemainingCardIds.length>0||session.knownCount+session.missedCount<session.cards.length;
    return remaining?window.WortwerkModel.getNextStudyCardId(session):null;
  }
  function scoreCard(known){
    if(!session||!$('#study-complete').hidden||studyDialog.dataset.studyMode!=='cards')return;
    const ratedCard=recordStudyRating(known);
    const nextCardId=nextAfterRating();
    if(nextCardId&&window.WortwerkModel.visitStudyCard(session,nextCardId)){
      showStudyCard(known?1:-1,known);
      saveSessionProgress(ratedCard);
    }else{
      updateStudyScoreCounts();
      finishStudy();
    }
  }
  function completeCurrentStudyRound(){
    const results=window.WortwerkModel.getStudyResults(session);
    if(!session.completionRecorded)completeSession({id:session.id,setId:session.setId,startedAt:session.startedAt,isRetry:session.isRetry,cardIds:session.cards.map(card=>card.id),results});
    return results;
  }
  function finishStudy(){
    if(!session)return;
    showScrollSide();
    settleStudyMotion();
    syncStudySpeech();
    const results=completeCurrentStudyRound();
    const {known,missed,unrated,percentage}=window.WortwerkModel.summarizeResults(results);
    const evaluated=known+missed,circumference=2*Math.PI*42;
    const knownLength=evaluated?circumference*known/evaluated:0;
    const missedLength=evaluated?circumference*missed/evaluated:0;
    $('#complete-copy').textContent=`${evaluated} von ${session.cards.length} ${session.cards.length===1?'Karte':'Karten'} bewertet`;
    $('#score-value').textContent=`${percentage}%`;
    $('#score-ring-known').style.strokeDasharray=`${knownLength} ${circumference-knownLength}`;
    $('#score-ring-missed').style.strokeDasharray=`${missedLength} ${circumference-missedLength}`;
    $('#score-ring-missed').style.strokeDashoffset=String(-knownLength);
    $('#result-chart').setAttribute('aria-label',`${percentage} Prozent richtig: ${known} gewusst und ${missed} noch zu üben`);
    $('#result-known').textContent=String(known);
    $('#result-missed').textContent=String(missed);
    $('#result-unrated').textContent=String(unrated);
    $('#retry-missed').hidden=missed===0;
    $('.complete-icon .completion-burst')?.remove();
    $('#study-complete').hidden=false;
    if(known>0&&!missed&&!unrated)celebrate($('.complete-icon'));
    updateMissedSetActions();
    $('#complete-title').focus({preventScroll:true});
  }
  function retryMissed(){
    if(!session)return;
    const cards=session.cards.filter(card=>window.WortwerkModel.getStudyResult(session,card.id)===false);
    if(!cards.length)return;
    const retryState=window.WortwerkModel.createStudySession(cards);
    studyWriting.reset();
    studyPairs.stop();
    session={...retryState,requestedMode:session.requestedMode,isRetry:true,id:id(),setId:session.setId,examId:session.examId,startedAt:new Date().toISOString(),flipped:false,missedCardIdsCopied:new Set(),missedSetPending:false};
    activeSlotIndex=0;
    $('#study-title').textContent=`Wiederholung · ${(session.examId?folder(session.examId):setById(session.setId))?.name||'Lernsession'}`;
    $('#study-complete').hidden=true;
    renderStudyCard({restoreCardFocus:true});
    saveSessionProgress();
  }
  const studyDialog=$('#study-dialog');
  // The grid determines this row's height independently of its two card slots.
  // Observe it once for the app lifetime, including changes to the window size.
  new ResizeObserver(([entry]) => {
    if (entry.contentRect.height > 0) {
      studyDialog.style.setProperty('--study-stage-height', entry.contentRect.height + 'px');
    }
  }).observe($('#study-stage'));
  const studyPairs=bindStudyPairs(studyDialog,cardThemes.applyTheme);
  const studyWriting=bindStudyWriting(studyDialog,{
    cardSideContent,englishSide,
    onMode(mode){
      if(!session||!$('#study-complete').hidden||studyDialog.dataset.studyMode===mode)return;
      if(session.completionRecorded&&mode==='cards'){
        studyPairs.suspend();
        finishStudy();
        return;
      }
      stopStudyTransition(true);
      session.flipped=false;
      session.requestedMode=mode;
      renderStudyCard();
    },
    onGrade(known){
      const first=window.WortwerkModel.markCardWritten(session,session.currentCardId);
      const ratedCard=first?recordStudyRating(known):undefined;
      const result=window.WortwerkModel.getStudyResult(session);
      updateStudyScoreCounts(true);
      swapText($('#session-stat'),result?'Diese Karte: gewusst':'Diese Karte: noch üben');
      if(!nextAfterRating()){
        completeCurrentStudyRound();
        return true;
      }
      saveSessionProgress(ratedCard);
      return false;
    },
    onContinue(){
      if(session.completionRecorded){finishStudy();return}
      nextStudyCard();
    }
  });
  const settingsDialog=$('#settings-dialog');
  function syncAppearanceOptions(){
    settingsDialog.querySelectorAll('input[name="app-appearance"]').forEach(input=>{input.checked=input.value===appAppearance.preference});
  }
  appAppearance.subscribe(syncAppearanceOptions);
  $('#appearance-options').addEventListener('change',event=>{
    const input=event.target.closest('input[name="app-appearance"]');
    if(!input?.checked)return;
    const result=appAppearance.setPreference(input.value);
    if(!result.persisted)toast('Die Darstellung gilt für diesen Besuch. Der Browser konnte sie nicht speichern.');
  });
  $('#card-theme-open').onclick=()=>{
    closeNavigation();
    analytics.track('feature_used',{feature:'settings'});
    syncAppearanceOptions();
    $('#theme-picker').open=false;
    updateThemeSummary();
    if(DONATIONS_ENABLED)$('#donation-reminder-enabled').checked=isDonationReminderEnabled();
    openFormDialog(settingsDialog);
  };
  if(DONATIONS_ENABLED)$('#donation-reminder-enabled').addEventListener('change',event=>{
    const saved=setDonationReminderEnabled(event.currentTarget.checked);
    if(!saved)toast('Diese Einstellung konnte in diesem Browser nicht gespeichert werden.');
    if(event.currentTarget.checked)donationGreetingDismissed=false;
  });
  $('#card-theme-options').addEventListener('change',event=>{
    const input=event.target.closest('.card-theme-radio');
    if(input?.checked)applySelectedCardTheme(input.value);
  });
  $('#settings-close').onclick=()=>settingsDialog.close();
  $('#settings-done').onclick=()=>settingsDialog.close();
  const speechToolbar=$('#study-speech-toolbar');
  const speechStatus=$('#study-speech-status');
  const speechForms=$('#study-speech-forms');
  const speechFormList=$('#study-speech-form-list');
  const speechExample=$('#study-speak-example');
  let speechContent=new Map();
  const studySpeech=createStudySpeech({onState({key,status}){
    speechToolbar.querySelectorAll('button[data-study-speech-key]').forEach(button=>{
      button.setAttribute('aria-pressed',String(status==='playing'&&button.dataset.studySpeechKey===key));
    });
    const message={
      'no-voice':`Keine lokale ${speechToolbar.dataset.language==='en'?'englische':'französische'} Stimme verfügbar. Aktiviere eine passende Stimme auf deinem Gerät.`,
      unsupported:'Dein Browser unterstützt das Vorlesen hier nicht.',
      error:'Die Wiedergabe ist fehlgeschlagen. Versuche es erneut.',
    }[status]||'';
    speechStatus.classList.toggle('sr-only',!message);
    speechStatus.textContent=message;
  }});
  function deckSpeech(deck,hints={},includeMuted=false){
    const owner=subject(deck?.subjectId);
    const preference=speechPreference(deck);
    return resolveSpeech(includeMuted&&preference==='off'?'auto':preference,{
      subjectName:owner?.name,subjectSymbol:owner?.emoji||owner?.icon,deckName:deck?.name,...hints,
    });
  }
  function syncStudySpeech(card){
    if(card&&speechToolbar.contains(document.activeElement))getSlot(activeSlotIndex).button.focus({preventScroll:true});
    studySpeech.stop();
    speechForms.open=false;
    speechContent=new Map();
    const visibleSide=session?.flipped?'back':'front';
    const content=card&&cardSideContent(card,visibleSide);
    const opposite=content&&!content.verb&&cardSideContent(card,visibleSide==='back'?'front':'back').verb;
    const speech=content&&deckSpeech(setById(card.setId),{
      englishSide:card.englishSide,
      frontVerb:visibleSide==='front'?content.verb:opposite,
      backVerb:visibleSide==='back'?content.verb:opposite,
    });
    speechToolbar.hidden=speech?.side!==visibleSide||!content?.term?.trim();
    if(speechToolbar.hidden)return;
    speechToolbar.dataset.side=visibleSide;
    speechToolbar.dataset.language=speech.language;
    speechToolbar.setAttribute('aria-label',speech.language==='en'?'Englische Aussprache':'Französische Aussprache');
    speechContent.set('term',content.term);
    speechExample.hidden=!content.exampleSentence;
    if(content.exampleSentence)speechContent.set('example',content.exampleSentence);
    const forms=speech.language==='fr'?frenchSpeechForms(content.verb):englishSpeechForms(content.verb);
    speechForms.hidden=forms.length===0;
    speechFormList.innerHTML=forms.map(({label,speech:spoken},index)=>{
      const key=`form-${index}`;
      speechContent.set(key,spoken);
      return `<button class="study-speech-button" type="button" lang="${speech.language}" aria-pressed="false" data-study-speech-key="${key}" data-study-speech-form>${esc(label)}</button>`;
    }).join('');
  }
  speechToolbar.addEventListener('click',event=>{
    const control=event.target.closest('button[data-study-speech-key]');
    if(!control||speechToolbar.hidden||!session)return;
    const key=control.dataset.studySpeechKey;
    studySpeech.play(key,speechContent.get(key),speechToolbar.dataset.language);
  });
  speechForms.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||!speechForms.open)return;
    event.preventDefault();
    speechForms.open=false;
    $('#study-speech-forms-summary').focus();
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&studyDialog.open){
      studySpeech.stop();
      settleStudyMotion();
    }
  });
  studyDialog.addEventListener('close',()=>{if(!studyDialog.open)studySpeech.stop()});
  function endStudy(){
    showScrollSide();
    const setId=session?.setId;
    const examId=session?.examId;
    syncStudySpeech();
    settleStudyMotion();
    studyDialog.close();
    studyPairs.stop();
    studyWriting.reset();
    session=null;
    cardThemes.applyTheme(activeCardThemeId);
    if(setId||examId){
      renderProgressChange(examId?null:setId);
      trackCurrentPage();
      const opener=examId?($('[data-exam-practice]:enabled')||$('#exam-title')):activeSet===setId?$('#start-study'):$(`[data-quick-study="${CSS.escape(setId)}"]`);
      if(opener?.id==='exam-title')opener.tabIndex=-1;
      opener?.focus({preventScroll:true});
    }
  }
  function clearStudyWorkspace(){
    showScrollSide();
    studyPairs.stop();
    studyWriting.reset();
    stopStudyTransition();
    syncStudySpeech();
    speechFormList.replaceChildren();
    for(const slot of studySlots){
      resetStudySlotFlip(slot);
      slot.card=null;
      slot.button.setAttribute('aria-label','Karte umdrehen');
      for(const field of [slot.frontText,slot.backText,slot.frontExampleText,slot.backExampleText,slot.feedbackText]){
        field.replaceChildren();
      }
      slot.feedback.classList.remove('is-visible');
    }
    for(const selector of ['#study-title','#study-progress-label','#complete-copy','#session-stat'])$(selector).textContent='';
    for(const selector of ['#known-count','#missed-count','#result-known','#result-missed','#result-unrated'])$(selector).textContent='0';
    $('#score-value').textContent='0%';
    $('#result-chart').setAttribute('aria-label','Ergebnis der Lernrunde');
    $('#score-ring-known').removeAttribute('style');
    $('#score-ring-missed').removeAttribute('style');
    $('#study-complete').hidden=true;
    const track=$('#study-progress-track');
    track.setAttribute('aria-valuemax','1');
    track.setAttribute('aria-valuenow','0');
    track.removeAttribute('aria-valuetext');
    $('#study-progress-bar').style.removeProperty('--reviewed-progress');
    $('#answer-yes').setAttribute('aria-label','Gewusst');
    $('#answer-no').setAttribute('aria-label','Nicht gewusst');
    for(const selector of ['#create-missed-set','#create-missed-set-complete']){
      const control=$(selector);
      control.textContent='Übungsstapel erstellen';
      control.disabled=true;
      control.removeAttribute('title');
    }
    $('#create-missed-set-complete').hidden=true;
    $('#retry-missed').hidden=true;
  }
  studyDialog.addEventListener('cancel',event=>{event.preventDefault();endStudy()});
  $('#study-card-0').onclick=flip;$('#study-card-1').onclick=flip;$('#answer-no').onclick=()=>scoreCard(false);$('#answer-yes').onclick=()=>scoreCard(true);$('#study-prev').onclick=()=>moveStudy(-1);$('#study-next').onclick=nextStudyCard;$('#study-close').onclick=endStudy;$('#finish-study').onclick=endStudy;$('#retry-missed').onclick=retryMissed;$('#create-missed-set').onclick=openMissedSetCreation;$('#create-missed-set-complete').onclick=openMissedSetCreation;$('#study-manage').onclick=endStudy;
  $('#shuffle-toggle').onclick=()=>{
    if(!session||!$('#study-complete').hidden)return;
    if(session.completionRecorded){finishStudy();return}
    if(!window.WortwerkModel.shuffleStudyCards(session)){
      toast('Zum Mischen brauchst du mindestens zwei Karten.');
      return;
    }
    stopStudyTransition();
    const restoreCardFocus=getSlot(activeSlotIndex).button===document.activeElement;
    session.flipped=false;
    activeSlotIndex=1-activeSlotIndex;
    renderStudyCard({restoreCardFocus});
    saveSessionProgress();
    toast('Alle Karten neu gemischt. Bewertungen bleiben erhalten.');
  };
  // A shortcut shows the same press as a click on its button.
  function pressControl(selector){
    const button=selector&&$(selector);
    if(button&&!button.disabled)play(button,[{scale:'.95'},{scale:'1'}],motion.settle,motion.spring);
  }
  function handleStudyKey(event) {
    const releasing = event.type === 'keyup';
    if (releasing && event.key !== ' ') return;
    const action=studyKeyboardAction(event,{
      open:studyDialog.open,
      blocked:Boolean(document.querySelector('dialog[open]:not(#study-dialog)')),
      canInteract:Boolean(session&&$('#study-complete').hidden&&session.currentCardId&&studyDialog.dataset.studyMode==='cards')
    });
    if(!action)return;
    event.preventDefault();
    // A touch-focused button can still synthesise a click on Space release.
    if (releasing) return;
    pressControl({missed:'#answer-no',known:'#answer-yes',previous:'#study-prev',next:'#study-next'}[action]);
    if(action==='missed')scoreCard(false);
    else if(action==='known')scoreCard(true);
    else if(action==='flip')flip();
    else if(action==='previous')moveStudy(-1);
    else if(action==='next')nextStudyCard();
    else if(action==='close')endStudy();
  }
  document.addEventListener('keydown', handleStudyKey);
  document.addEventListener('keyup', handleStudyKey);
  $('#import-form').onsubmit=e=>e.preventDefault();
  let unsavedChanges=false,saveFailed=false;
  const saveStatus=$('#save-status'),saveRetry=$('#save-retry');
  function showSaveStatus(text,failed=false,state=failed?'error':'idle'){
    swapText(saveStatus,text);
    if(saveStatus.dataset.state!==state)saveStatus.dataset.state=state;
    saveStatus.parentElement.classList.toggle('is-error',failed);
    saveRetry.hidden=!failed;
    saveRetry.disabled=state==='pending';
  }
  window.addEventListener('library-save-start',()=>{unsavedChanges=true;showSaveStatus('Wird gespeichert …',saveFailed,'pending')});
  window.addEventListener('library-save-success',event=>{if(event.detail?.pending)return;unsavedChanges=false;saveFailed=false;showSaveStatus('Gespeichert',false,'saved')});
  window.addEventListener('library-save-error',event=>{
    unsavedChanges=true;saveFailed=true;
    const code = event.detail?.error?.code;
    saveRetry.textContent = code === 'WW409' || code === '40001' ? 'Änderungen prüfen' : 'Erneut speichern';
    showSaveStatus(code === 'WW409' ? 'Karte auf anderem Gerät geändert' : code === '40001' ? 'Eintrag wurde geändert' : 'Nicht synchronisiert', true);
  });
  function retryLibrarySave(){
    if(recoveryAwaitingChoice){$('#recovery-notice [data-recover]')?.focus();return}
    if(entitySaving||examSaving||librarySortSaving||libraryLoading||session||$('#form-dialog').open||examDialog.open)return;
    if(libraryLoadFailed||window.WortwerkRepository.getPendingRecovery()){void window.WortwerkReloadLibrary();return}
    save().catch(()=>{});
  }
  saveRetry.onclick=retryLibrarySave;
  window.addEventListener('online',()=>{if(saveFailed&&!recoveryAwaitingChoice)retryLibrarySave()});
  window.addEventListener('beforeunload',event=>{if(unsavedChanges){event.preventDefault();event.returnValue=''}});
  let libraryLoadVersion=0;
  window.WortwerkResetWorkspace=()=>{
    libraryLoadVersion++;workspaceAccountVersion++;
    window.WortwerkRepository.resetLibraryOwner?.();
    if(session)endStudy();
    clearStudyWorkspace();
    clearOrganisationPointer();clearNotification();
    document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
    examDateInput?.dispose();examDateInput=null;
    data=initial();cardsBySet=new Map();
    activeSubject=null;activeFolder=null;activeSet=null;activeExamId=null;examReturnId=null;
    expandedSidebarSubjects.clear();view='library';renderedLocation='';
    librarySearchScope='';librarySearchQuery='';librarySearchLimit=100;
    cardList.reset();
    examSubjectFilter='';examContext=null;formContext=null;moveContext=null;shareContext=null;resetSetId=null;
    donationReturn=null;donationPayment=null;donationStatusChecking=null;donationSubmitting=false;donationCheckoutRequestId=null;
    librarySorting=false;librarySortSaving=false;libraryLoading=false;libraryLoadFailed=false;
    examSaving=false;entitySaving=false;recoveryAwaitingChoice=false;
    for(const form of [$('#entity-form'),$('#exam-form'),$('#clear-cards-form')]){
      form.inert=false;form.removeAttribute('aria-busy');
      form.closest('dialog').querySelector('.save-announcement').textContent='';
    }
    pendingImportFile=null;importSource='text';$('#import-form').reset();
    $('#import-file-name').textContent='TXT · UTF-8';
    resetImportPreview();shareUrlField.value='';
    sidebarMarkup=null;
    $('#sidebar-subjects').onclick=null;
    for(const element of document.querySelectorAll('#content, #sidebar-subject-count, #sidebar-subjects, #breadcrumbs, #form-fields, #exam-form-fields, #import-set, #move-destination, #move-item-name, #move-origin, #share-item-name, #reset-progress-copy')){
      element.replaceChildren();
    }
    $('#recovery-notice')?.remove();unsavedChanges=false;saveFailed=false;
    showSaveStatus('');closeNavigation();syncLibraryInteractivity();
  };

  function offerPendingRecovery(){
    $('#recovery-notice')?.remove();
    const repository=window.WortwerkRepository;
    const recovery=repository.getPendingRecovery();
    if(!recovery){
      if(recoveryAwaitingChoice||saveFailed){unsavedChanges=false;saveFailed=false;showSaveStatus('Serverstand geladen')}
      recoveryAwaitingChoice=false;syncLibraryInteractivity();return;
    }
    recoveryAwaitingChoice=true;syncLibraryInteractivity();unsavedChanges=true;saveFailed=true;showSaveStatus('Lokaler Stand nicht synchronisiert',true);
    const notice=document.createElement('aside');notice.id='recovery-notice';notice.className='recovery-notice';notice.setAttribute('aria-label','Nicht synchronisierte Änderungen');
    notice.innerHTML='<h2>Ungespeicherte Änderungen</h2><p>Du kannst die Änderungen auf diesem Gerät wiederherstellen. Lokale Löschungen werden dabei übersprungen.</p><p role="alert" data-recovery-error hidden></p><button type="button" class="primary-button" data-recover>Lokalen Stand wiederherstellen</button><button type="button" class="quiet-button" data-recovery-backup hidden>Lokalen Stand herunterladen</button><button type="button" class="quiet-button" data-keep-server>Serverstand behalten</button>';
    if(recovery.inMemoryOnly)notice.querySelector('p').append(' Diese Sicherung bleibt verfügbar, solange dieser Tab offen ist.');
    $('#content').before(notice);
    const download=notice.querySelector('[data-recovery-backup]');
    const restore=notice.querySelector('[data-recover]');
    const keep=notice.querySelector('[data-keep-server]');
    const warning=notice.querySelector('[data-recovery-error]');
    const versions=document.createElement('div');
    versions.className='card-conflict-versions';
    warning.after(versions);
    const choices=new Map();
    function compareCards(error) {
      const conflicts=error?.cardConflicts;
      if(!conflicts?.length || conflicts.length!==error.conflictCount)return false;
      notice.querySelector('h2').textContent='Welche Kartenfassung möchtest du behalten?';
      notice.querySelector('p').textContent='Diese Karten wurden auf zwei Geräten bearbeitet. Wähle für jede Karte eine Fassung.';
      for(const {local} of conflicts)choices.delete(local.id);
      restore.textContent='Auswahl speichern';
      restore.disabled=true;
      showCardVersions(versions,conflicts,key=>setById(key)?.name,(key,choice)=>{
        choices.set(key,choice);
        restore.disabled=conflicts.some(({local})=>!choices.has(local.id));
      });
      download.hidden=false;
      return true;
    }
    const mergeDraft=()=>repository.mergePendingLibrary(data,recovery.library,{
      changes:recovery.changes,preserveOrganisation:recovery.preserveOrganisation,cardChoices:choices
    });
    download.hidden=!recovery.inMemoryOnly;
    if(recovery.changes?.cards?.length){
      try{mergeDraft()}catch(error){compareCards(error)}
    }
    download.onclick=()=>{
      const link=document.createElement('a');
      const url=URL.createObjectURL(new Blob([JSON.stringify(recovery,null,2)],{type:'application/json'}));
      link.href=url;link.download='wortwerk-lokale-wiederherstellung.json';document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
    // A rolled-back form may still show an older revision. Refresh before either
    // choice, and keep the draft if the server is unreachable or it changed.
    async function resolveRecovery(useServer){
      let needsSelection=restore.disabled;
      restore.disabled=true;keep.disabled=true;versions.inert=true;warning.hidden=true;
      try{
        const loaded=await window.WortwerkReloadLibrary({offerRecovery:false});
        if(!notice.isConnected)return;
        if(!loaded){warning.textContent='Der aktuelle Serverstand konnte nicht geprüft werden. Versuche es erneut.';warning.hidden=false;download.hidden=false;return;}
        if(repository.getPendingRecovery()?.token!==recovery.token){offerPendingRecovery();return}
        if(useServer){
          if(!repository.discardPendingRecovery(recovery.token)){
            warning.textContent='Die Sicherung konnte nicht entfernt werden.';warning.hidden=false;return;
          }
          offerPendingRecovery();return;
        }
        const restored=mergeDraft();
        data=window.WortwerkModel.normalizeLibrary(restored);
        window.WortwerkModel.restoreLegacyRoundScores(data);
      }catch(error){
        if(compareCards(error)){needsSelection=true;return}
        warning.textContent=error?.code==='RECOVERY_CONFLICT'
          ?recovery.changes
            ?'Ein Teil dieser Inhalte wurde zwischenzeitlich auf einem anderen Gerät geändert oder gelöscht. Dein lokaler Stand ist weiterhin gesichert und kann heruntergeladen werden.'
            :'Der älteren Sicherung fehlt ein Vergleichsstand. Du kannst sie herunterladen und mit dem aktuellen Stand abgleichen.'
          :'Die lokale Sicherung lässt sich nicht öffnen. Du kannst sie herunterladen.';
        warning.hidden=false;download.hidden=false;return;
      }finally{
        restore.disabled=needsSelection;keep.disabled=false;versions.inert=false;
      }
      recoveryAwaitingChoice=false;notice.remove();render();
      const owner=data;
      try{
        await save({recoveredToken:recovery.token});
        if(data!==owner)return;
        toast('Lokaler Lernstand wiederhergestellt.','success');
        if(repository.getPendingRecovery())offerPendingRecovery();
      }catch{
        if(data===owner)toast('Der lokale Stand ist wieder geöffnet. Prüfe die Verbindung und speichere erneut.','error');
      }
    }
    restore.onclick=()=>resolveRecovery(false);
    keep.onclick=()=>resolveRecovery(true);
    notice.tabIndex=-1;
    notice.focus({preventScroll:true});
    notice.scrollIntoView({block:'nearest'});

  }
  window.WortwerkReloadLibrary=async({offerRecovery=true,expectedUserId}={})=>{
    const version=++libraryLoadVersion;
    libraryLoading=true;syncLibraryInteractivity();
    clearOrganisationPointer();
    moveDialog.close();
    try{
      const loaded=await window.WortwerkRepository.loadLibrary(window.WortwerkModel.normalizeLibrary,{expectedUserId});
      if(version!==libraryLoadVersion)return false;
      libraryLoadFailed=false;
      data=loaded;
      window.WortwerkModel.restoreLegacyRoundScores(data);
      render();
      if(offerRecovery)offerPendingRecovery();
      return true;
    }catch{
      if(version!==libraryLoadVersion)return false;
      libraryLoadFailed=true;
      console.error('Lernbibliothek konnte nicht geladen werden.');
      renderLibraryLoadError();
      return false;
    }finally{
      if(version===libraryLoadVersion){libraryLoading=false;syncLibraryInteractivity()}
    }
  };
  window.WortwerkShareDestinations=()=>libraryLoadFailed?null:data.subjects.map(({id,name})=>({id,name}));
  window.WortwerkSaveSharedCopy=async (expectedUserId,saveCopy,isCurrent)=>{
    const version=libraryLoadVersion;
    try{
      if(session)throw new Error('Beende zuerst die laufende Lernrunde, damit ihr Fortschritt erhalten bleibt.');
      const owner=await window.WortwerkRepository.flushLibraryWrites();
      if(owner!==expectedUserId||version!==libraryLoadVersion)throw new Error('Die aktive Sitzung hat sich geändert. Bitte versuche es erneut.');
    }catch(error){
      throw Object.assign(error,{code:'SHARE_LIBRARY_NOT_READY'});
    }
    if(!isCurrent())return null;
    const result=await saveCopy();
    if(result&&!result.missing&&version===libraryLoadVersion&&isCurrent())await window.WortwerkReloadLibrary();
    return result;
  };
  window.WortwerkOpenSharedCopy=async(kind,key)=>{
    const find=kind==='folder'||kind==='exam'?folder:setById;
    if(!find(key)&&!await window.WortwerkReloadLibrary())return false;
    const item=find(key);
    if(!item)return false;
    if(kind==='exam'){if(!isExam(item))return false;openExam(item.id);return true}
    activeSubject=item.subjectId;
    activeFolder=kind==='folder'?item.id:item.folderId||null;
    activeSet=kind==='set'?item.id:null;
    expandedSidebarSubjects.add(activeSubject);
    librarySorting=false;
    view='library';
    render();
    return true;
  };
  window.WortwerkRepository=repository;
})();
