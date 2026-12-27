import { cardListPage } from './library-view.mjs';
import { escapeText as esc, searchIcon, bindSearchEscape, actionIcon } from './view-helpers.mjs';
import { allowsMotion, play, stopMotion, dissolveSearch } from './motion.mjs';

const pageSize=100;
const trashIcon=actionIcon('M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7');

// Persist the filter across edits, never across decks or accounts.
export function createCardList({cardSideMarkup,save,editCard,deleteCard,openClearCards}){
  let deckId,query,limit;
  function reset(id){
    deckId=id;
    query='';
    limit=pageSize;
  }
  function pageCount(page){
    if(!query && page.cards.length===page.total)return '';
    if(page.cards.length===page.total)return `${page.total} Treffer`;
    return `${page.cards.length} von ${page.total} ${query?'Treffern':'Karten'}`;
  }
  function render(id,cards){
    if(deckId!==id)reset(id);
    const page=cardListPage(cards,query,limit);
    return `<div class="card-list-toolbar">
      <label class="card-search">${searchIcon}<span class="sr-only">Lernkarten durchsuchen</span><input type="search" id="card-search" placeholder="Karten durchsuchen" value="${esc(query)}"></label>
      <span class="card-list-count" role="status">${pageCount(page)}</span>
      <button type="button" class="quiet-button" id="clear-cards" aria-haspopup="dialog" aria-controls="clear-cards-dialog" title="Alle Karten löschen">${trashIcon}<span>Alle Karten löschen</span></button>
    </div><div id="card-list-results">${cardRows(page,cards)}</div><span id="card-move-status" class="sr-only" role="status"></span>`;
  }
  function cardRow(card,cards){
    const id=esc(card.id), progress=window.WortwerkModel.getCardProgress(card);
    const label=progress.state==='secure'?'Sicher':progress.state==='practice'?'Zu üben':'Neu';
    const attempts=progress.attempts?` · ${progress.attempts} ${progress.attempts===1?'Versuch':'Versuche'}`:'';
    return `<div class="flash-row" data-card-key="${id}">
      <div class="term">${cardSideMarkup(card,'front')}<small class="flash-progress" data-state="${esc(progress.state)}">${label}${attempts}</small></div>
      <div class="definition">${cardSideMarkup(card,'back')}</div>
      <div class="row-actions">
        <button data-move-card="${id}" data-direction="-1" aria-label="Karte nach oben verschieben" title="Karte nach oben verschieben" ${card===cards[0]?'disabled':''}>${actionIcon('M5 11l7-7 7 7M12 4v16')}</button>
        <button data-move-card="${id}" data-direction="1" aria-label="Karte nach unten verschieben" title="Karte nach unten verschieben" ${card===cards.at(-1)?'disabled':''}>${actionIcon('M5 13l7 7 7-7M12 20V4')}</button>
        <button data-edit-card="${id}" aria-label="Karte bearbeiten" title="Karte bearbeiten">${actionIcon('m15 5 4 4M4 16 17 3a2.83 2.83 0 0 1 4 4L8 20l-5 1Z')}</button>
        <button data-delete-card="${id}" aria-label="Karte löschen" title="Karte löschen">${trashIcon}</button>
      </div>
    </div>`;
  }
  function cardRows(page,cards){
    if(!page.total)return '<p class="section-note">Keine passenden Karten. Versuche einen anderen Suchbegriff.</p>';
    return `<div class="card-list-columns" aria-hidden="true"><span>Vorderseite</span><span>Rückseite</span><span></span></div>
      <div class="card-list">${page.cards.map(card=>cardRow(card,cards)).join('')}</div>
      ${page.cards.length<page.total?`<button type="button" class="quiet-button card-list-more" id="card-list-more">Weitere ${pageSize} Karten anzeigen</button>`:''}`;
  }
  function bind(root,cards){
    const $=selector=>root.querySelector(selector);
    const search=$('#card-search'),results=$('#card-list-results'),count=$('.card-list-count');
    if(!search||!results)return;
    function refresh(force=false){
      const page=cardListPage(cards,query,limit);
      // The same first page can match many consecutive keystrokes. A move
      // still invalidates boundary buttons even if its neighbour was filtered out.
      const rows=results.querySelector('.card-list')?.children;
      if(force || rows?.length!==page.cards.length ||
          page.cards.some((card,i)=>rows[i].dataset.cardKey!==card.id) ||
          Boolean($('#card-list-more'))!==(page.cards.length<page.total)){
        results.innerHTML=cardRows(page,cards);
      }
      count.textContent=pageCount(page);
    }
    function moveRow(button,key,direction){
      const from=cards.findIndex(card=>card.id===key),to=from+direction;
      if(!window.WortwerkModel.moveCardInOrder(cards,key,direction,new Date().toISOString()))return;
      [cards[from],cards[to]]=[cards[to],cards[from]];
      save();

      let row=button.closest('.flash-row'),animateMove;
      const keyboard=button.matches(':focus-visible');
      const neighbour=direction>0?row.nextElementSibling:row.previousElementSibling;
      if(neighbour?.dataset.cardKey===cards[from].id){
        const rows=[row,neighbour];
        const before=allowsMotion()?rows.map(node=>node.getBoundingClientRect().top):null;
        rows.forEach(stopMotion);
        if(direction>0)neighbour.after(row);
        else neighbour.before(row);
        for(const node of rows){
          const index=node===row?to:from;
          node.querySelector('[data-direction="-1"]').disabled=index===0;
          node.querySelector('[data-direction="1"]').disabled=index===cards.length-1;
        }
        if(before){
          const offsets=rows.map((node,i)=>before[i]-node.getBoundingClientRect().top);
          animateMove=()=>rows.forEach((node,i)=>play(node,[{translate:`0 ${offsets[i]}px`},{translate:'0 0'}],190));
        }
      }else{
        // A filtered-out neighbour or a move across the pagination boundary.
        if(direction>0&&!neighbour&&row.parentElement.childElementCount===limit)limit+=pageSize;
        refresh(true);
        row=results.querySelector(`[data-card-key="${CSS.escape(key)}"]`);
      }
      const target=row?.querySelector(`[data-direction="${direction}"]:enabled`)||row?.querySelector('[data-move-card]:enabled');
      target?.focus({preventScroll:true});
      if(keyboard)target?.scrollIntoView({block:'nearest'});
      animateMove?.();
      $('#card-move-status').textContent=`Karte auf Position ${to+1} von ${cards.length} verschoben.`;
    }
    bindSearchEscape(search);
    $('#clear-cards').onclick=()=>openClearCards(deckId,cards,Boolean(query.trim()));
    search.oninput=()=>{
      dissolveSearch(search,query);
      query=search.value;limit=pageSize;refresh();
    };
    results.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(!button||button.disabled)return;
      const {moveCard:move,editCard:edit,deleteCard:remove}=button.dataset;
      if(move)moveRow(button,move,Number(button.dataset.direction));
      else if(edit)editCard(edit);
      else if(remove)deleteCard(remove);
      else if(button.id==='card-list-more'){
        const list=results.querySelector('.card-list');
        const start=list.childElementCount;
        limit+=pageSize;
        const page=cardListPage(cards,query,limit);
        const added=page.cards.slice(start);
        list.insertAdjacentHTML('beforeend',added.map(card=>cardRow(card,cards)).join(''));
        if(page.cards.length===page.total)button.remove();
        count.textContent=pageCount(page);
        if(event.detail===0)list.children[start]?.querySelector('button:enabled')?.focus();
      }
    });
  }
  return {render,bind,reset};
}
