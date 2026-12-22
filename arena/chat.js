// Chat is local to arena tabs on this origin. Matches run independently.
const ArenaChat=(()=>{
  const panel=document.getElementById('chat'),log=document.getElementById('messages');
  const open=document.getElementById('chatOpen'),form=document.getElementById('compose');
  const input=document.getElementById('message');
  const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('bt-arena-chat'):null;
  let role='b',timer;
  function append(text,team,author){
    const row=document.createElement('div'),label=document.createElement('strong');
    label.className=team==='b'?'blue':team==='r'?'red':'neutral';
    label.textContent=author||text;
    row.append(label);
    if(author)row.append('  '+text);
    log.append(row);
    while(log.childElementCount>60)log.firstChild.remove();
    log.hidden=false;
    log.scrollTop=log.scrollHeight;
    clearTimeout(timer);
    timer=setTimeout(()=>{if(form.hidden)log.hidden=true},7000);
  }
  if(channel)channel.onmessage=({data})=>{
    if(typeof data?.text!=='string'||!['b','r','spectate'].includes(data.role))return;
    append(data.text.slice(0,200),data.role,{b:'Blue',r:'Red',spectate:'Spectator'}[data.role]);
  };
  else document.getElementById('scope').textContent='Local chat · This tab only';
  function edit(active){
    form.hidden=!active;
    open.hidden=active;
    panel.classList.toggle('editing',active);
    if(active){
      log.hidden=false;
      log.scrollTop=log.scrollHeight;
      input.focus();
    }else{
      input.blur();
      input.value='';
      clearTimeout(timer);
      timer=setTimeout(()=>log.hidden=true,7000);
    }
  }
  form.onsubmit=e=>{
    e.preventDefault();
    const text=input.value.trim();
    if(text.startsWith('/')){
      try{append(ArenaChat.command(text),'neutral')}
      catch(error){append(error.message,'neutral')}
    }else if(text){
      append(text,role,'You');
      channel?.postMessage({role,text});
    }
    edit(false);
  };
  return {edit,get active(){return !form.hidden},
    show(playing){panel.hidden=!playing;if(!playing)edit(false)},
    setRole(next){role=next},
    reset(next){role=next;log.replaceChildren()},
    events(events){for(const event of events.splice(0))append(event.text,event.team)}
  };
})();
