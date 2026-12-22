// One label, outside the toolbar and all measured popovers. Never insert
// content into a button on hover, including when its rail is collapsed.
(()=>{
  const tip=document.createElement('div');
  tip.className='bt-tip';
  tip.hidden=true;
  tip.setAttribute('aria-hidden','true'); // Buttons already have accessible labels.
  document.body.append(tip);
  let anchor,timer;
  function hide(){
    clearTimeout(timer);
    anchor=null;
    tip.hidden=true;
  }
  function show(button){
    if(!button.isConnected||button.disabled||button.getAttribute('aria-expanded')==='true')return hide();
    const rect=button.getBoundingClientRect();
    if(!rect.width||button.closest('.dragging'))return hide();
    tip.textContent=button.querySelector('.caption')?.textContent||button.getAttribute('aria-label');
    tip.hidden=false;
    const gap=9,w=tip.offsetWidth,h=tip.offsetHeight;
    let x=rect.left+(rect.width-w)/2,y=rect.bottom+gap;
    if(button.closest('#afoc-tool-sidebar,.shape-row')){
      x=rect.right+gap;y=rect.top+(rect.height-h)/2;
      if(x+w>innerWidth-gap)x=rect.left-w-gap;
    }else if(y+h>innerHeight-gap||button.closest('.bottom-right,.bottom-left')){
      y=rect.top-gap-h;
    }
    tip.style.left=Math.round(Math.max(gap,Math.min(innerWidth-w-gap,x)))+'px';
    tip.style.top=Math.round(Math.max(gap,Math.min(innerHeight-h-gap,y)))+'px';
  }
  function hint(event){
    const button=event.target.closest('button.action');
    if(!button||button===anchor||button.matches('[data-tile],.close')||event.buttons||event.pointerType==='touch')return;
    if(button.id==='afoc-tile-toggle'&&innerWidth>=700)return;
    if(event.type==='focusin'&&!button.matches(':focus-visible'))return;
    hide();anchor=button;
    timer=setTimeout(()=>show(button),event.type==='focusin'?0:240);
  }
  function leave(e){
    if(anchor?.contains(e.target)&&!anchor.contains(e.relatedTarget))hide();
  }
  document.addEventListener('pointerover',hint);
  document.addEventListener('pointerout',leave);
  document.addEventListener('focusin',hint);
  document.addEventListener('focusout',leave);
  for(const type of ['pointerdown','keydown','scroll','pointercancel'])document.addEventListener(type,hide,true);
  window.addEventListener('resize',hide);
  window.addEventListener('blur',hide);
})();
