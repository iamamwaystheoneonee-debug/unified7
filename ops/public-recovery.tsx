import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {AssistantAvatar} from '../src/components/AssistantAvatar';

const topics = [
  ['What’s available?', 'I’m Avery. I can explain this service update. I can’t access your account, check balances or perform transactions during recovery.'],
  ['What should I do?', 'Wait for account access to reopen. If you were waiting for a transfer, keep your receipt and avoid submitting it again.'],
  ['When will access return?', 'We’ll reopen account access after verification. There’s no confirmed time yet. Refresh this page for the latest status.']
];
function Guide(){
  const [topic,select]=useState(0);
  const [speaking,set]=useState(false);
  const [pulse,tick]=useState(0);
  const [error,fail]=useState(false);
  const active=React.useRef<SpeechSynthesisUtterance|null>(null);
  const voice='speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  function stop(){active.current=null;if(voice)window.speechSynthesis.cancel();set(false)}
  function read(){
    stop();
    if(speaking)return;
    fail(false);
    const u=new SpeechSynthesisUtterance(topics[topic][1]);
    active.current=u;
    u.onboundary=()=>{if(active.current===u)tick(x=>x+1)};
    u.onend=()=>{if(active.current===u)set(false)};
    u.onerror=()=>{if(active.current===u){fail(true);set(false)}};
    set(true); window.speechSynthesis.speak(u);
  }
  React.useEffect(()=>{window.addEventListener('pagehide',stop);return ()=>window.removeEventListener('pagehide',stop)},[]);
  return <><AssistantAvatar mode={speaking?'speaking':'idle'} speechPulse={pulse}/>
    <h2>Avery <small>Recovery guide</small></h2>
    <p aria-live="polite">{topics[topic][1]}</p>
    <div className="actions">{topics.map(([q],i)=><button key={q} aria-pressed={i===topic} onClick={()=>{stop();select(i)}}>{q}</button>)}
    {voice&&<button onClick={read}>{speaking?'Stop voice':'Listen'}</button>}</div>
    {error&&<p role="status">Voice is unavailable on this device.</p>}</>
}
createRoot(document.getElementById('avery')!).render(<Guide/>);
