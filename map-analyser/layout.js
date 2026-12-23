// Move the original controls before the analyser binds its events. Keep all
// inputs beneath the atlas so native mode changes and keyboard shortcuts work.
(()=>{
  const root=document.getElementById('tetris-atlas');
  const get=id=>document.getElementById('ta-'+id);
  const group=(type,name,...nodes)=>{
    const node=document.createElement(type);
    node.className=name;
    node.append(...nodes);
    return node;
  };
  const mode=get('mode').closest('.viz-controls');
  const overlay=get('visibility-overlay').closest('div');
  const visibility=get('visibility-panel');
  const load=get('map-input').closest('details');
  const zoom=get('zoom').closest('.viz-controls');
  const zoomHint=zoom.nextElementSibling;
  const results=get('details').closest('.table-responsive');
  visibility.querySelector('summary').textContent='Visibility analysis';
  const help=visibility.querySelector('.text-small');
  const guide=group('details','guide',group('summary','','How classification works'));
  help.replaceWith(guide);
  guide.append(help);
  const actions=group('div','file-actions',get('editor-open'));
  const message=get('map-message');
  message.remove();
  const importer=group('div','file-panel',...Array.from(load.children).slice(1));
  load.remove();
  const exporter=group('div','file-panel',get('export-format'),get('map-export'));
  const source=group('section','source',get('title'),actions,importer,exporter,message);
  const panels=new Map();
  function select(active){
    for(const [panel,button] of panels){
      panel.hidden=panel!==active;
      button.setAttribute('aria-expanded',String(!panel.hidden));
    }
  }
  for(const [panel,label] of [[importer,'Import'],[exporter,'Export']]){
    const button=group('button','',label);
    panel.id='ta-'+label.toLowerCase()+'-panel';
    button.setAttribute('aria-controls',panel.id);
    button.onclick=()=>select(panel.hidden?panel:null);
    panels.set(panel,button);
    actions.append(button);
  }
  select(null);
  source.addEventListener('keydown',event=>{
    if(event.key!=='Escape')return;
    const current=actions.querySelector('[aria-expanded=true]');
    select(null);
    current?.focus();
  });
  const inspector=group('aside','inspector',source,
    group('section','parameters',mode,get('bounce-controls'),get('block-controls'),get('edge-controls'),get('route').parentElement,
      get('drag-help'),overlay),
    visibility
  );
  inspector.setAttribute('aria-label','Analysis controls');
  const board=group('main','board',
    group('section','plot',zoom,get('map-viewport'),get('combined'),get('map-legend')),
    group('section','results',get('status'),get('edge-angles'),get('block-results'),results),
    zoomHint
  );
  root.append(inspector,board);
  get('mode').addEventListener('change',()=>{
    if(!['visibility','compare'].includes(get('mode').value))visibility.open=false;
    if(matchMedia('(prefers-reduced-motion: no-preference)').matches){
      for(const node of root.querySelectorAll('.parameters,.results')){
        node.animate([{opacity:.55},{opacity:1}],{duration:100});
      }
    }
  });
})();
