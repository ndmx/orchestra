import { VideoPresence } from './veo-presence.js';
const form=document.querySelector('#chat-form'),input=document.querySelector('#message'),send=document.querySelector('#send'),clear=document.querySelector('#clear-chat'),log=document.querySelector('#chat-log'),status=document.querySelector('#chat-status'),stop=document.querySelector('#stop-reaction');
const labels={curiosity:'Oh, really?',thinking:'Let me think.',encouragement:'That sounds great. Go on.',amusement:'Well, that was unexpected!',reply:'Tell me a little more.'};
const presence = new VideoPresence([...document.querySelectorAll('.presence-video')], {
  idle:'/assets/aya-veo-idle.mp4',
  reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,
  onStatus: text => { status.textContent = text; }
});
let messages=[],request=null,revision=0;
function append(who,text){const p=document.createElement('p');const name=document.createElement('strong');name.textContent=`${who}: `;p.append(name,document.createTextNode(text));log.append(p);log.scrollTop=log.scrollHeight;}
async function play(reaction){
  if(document.hidden){presence.stop();return;}
  document.querySelectorAll('video:not(.presence-video)').forEach(v=>v.pause());
  if(!labels[reaction]){status.textContent='Listening · answer ready below.';await presence.listen();return;}
  status.textContent=`Recorded reaction: “${labels[reaction]}”`;
  await presence.show(`/assets/aya-veo-${reaction}.mp4`);
}
for(const [id,label] of Object.entries(labels)){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>{if(!request)void play(id);};document.querySelector('#reaction-buttons').append(b);}
form.addEventListener('submit',async event=>{
  event.preventDefault();const text=input.value.trim();if(!text||request)return;
  const current=++revision;request=new AbortController();send.disabled=true;
  append('You',text);input.value='';status.textContent='Aya is thinking…';void presence.listen();
  const pending=[...messages,{role:'user',text}].slice(-11);
  try{
    const response=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages:pending}),signal:request.signal});
    if(!response.ok)throw new Error(await response.text());const result=await response.json();
    if(current!==revision)return;
    messages=[...pending,{role:'model',text:result.answer}];append('Aya',result.answer);await play(result.reaction);
  }catch(error){if(current===revision&&error.name!=='AbortError'){status.textContent=`Could not get a reply: ${error.message}`;input.value=text;}}
  finally{if(current===revision){request=null;send.disabled=false;input.focus();}}
});
clear.onclick=()=>{revision++;request?.abort();request=null;send.disabled=false;messages=[];log.replaceChildren();status.textContent='Conversation cleared · ready to listen.';void presence.listen();};
stop.onclick=()=>{status.textContent=request?'Aya is thinking…':'Listening · ready for your next message.';void presence.listen();};
input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit();}});
// Pause motion when the tab is hidden; never resume a stale spoken phrase.
document.addEventListener('visibilitychange',()=>{if(document.hidden)presence.stop();else{status.textContent=request?'Aya is thinking…':'Listening · ready for your next message.';void presence.listen();}});
void presence.listen();
