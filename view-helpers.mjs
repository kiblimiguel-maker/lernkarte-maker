const htmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeText = value => String(value ?? '').replace(/[&<>"']/g, character => htmlEntities[character]);

export const searchIcon='<svg class="library-search-icon" viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m13 13 4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
export function bindSearchEscape(input){
  input.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||!input.value||event.isComposing)return;
    event.preventDefault();
    event.stopPropagation();
    input.value='';
    input.dispatchEvent(new Event('input',{bubbles:true}));
  });
}

export function actionIcon(path){
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
}
