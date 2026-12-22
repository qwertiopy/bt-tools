// Loaded in the head so the first paint never exposes a partially built tool.
const BTPage=(()=>{
  const root=document.documentElement;
  const motion=matchMedia('(prefers-reduced-motion:no-preference)');
  const pending=[];
  const native='onpagereveal' in window && 'CSSViewTransitionRule' in window;
  let outgoing,leaving=false;
  const paint=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve()));
  function cover(){root.dataset.page='waiting'}
  async function reveal(){
    // Allow the iframe and canvas resize observers to paint at their final size.
    await paint();
    await paint();
    await outgoing;
    if(!leaving)root.dataset.page='visible';
  }
  cover();
  window.addEventListener('pagereveal',event=>{
    if(!event.viewTransition)return;
    cover();
    outgoing=event.viewTransition.finished;
  });
  document.addEventListener('DOMContentLoaded',async()=>{
    // Don't hide a slow tool's own loading message or recovery controls indefinitely.
    let timer;
    await Promise.race([Promise.allSettled(pending),new Promise(resolve=>timer=setTimeout(resolve,1000))]);
    clearTimeout(timer);
    pending.length=0;
    reveal();
  },{once:true});
  window.addEventListener('pageshow',event=>{
    if(event.persisted){
      leaving=false;
      cover();
      reveal();
    }
  });

  // Without cross-document view transitions, fade normal same-tab links
  // before navigating. Leave hashes, downloads and modifier clicks native.
  function navigate(dest){
    if(native||!motion.matches)return location.assign(dest);
    if(leaving)return;
    leaving=true;
    root.dataset.page='leaving';
    const fade=document.body.getAnimations().find(a=>a.transitionProperty==='opacity');
    Promise.resolve(fade?.finished).catch(()=>{}).then(()=>{
      location.assign(dest);
      setTimeout(()=>{leaving=false;root.dataset.page='visible'},1500);
    });
  }
  if(!native)document.addEventListener('click',event=>{
    if(event.defaultPrevented||event.button||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
    const link=event.composedPath().find(node=>node instanceof HTMLAnchorElement);
    if(!link||!link.href||link.hasAttribute('download')||(link.target&&link.target!=='_self'))return;
    const dest=new URL(link.href);
    if(dest.origin!==location.origin||(dest.pathname===location.pathname&&dest.search===location.search))return;
    event.preventDefault();
    navigate(dest);
  });
  return {navigate,waitFor:job=>pending.push(job)};
})();
