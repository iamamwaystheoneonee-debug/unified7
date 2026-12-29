import { chooseAssistantVoice, boundaryWord } from '../src/lib/avery-voice';
import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {AssistantAvatar} from '../src/components/AssistantAvatar';

const topics = [
  ['What’s available?', 'I can explain what’s available during recovery. Choose a question below to get started.'],
  ['Can I use voice?', 'On supported devices, select Listen to hear my answer. This public page cannot hear you or verify your identity.'],
  ['What should I do?', 'Wait for account access to reopen. If you were waiting for a transfer, keep your receipt and avoid submitting it again.'],
  ['When will access return?', 'We’ll reopen account access after verification. There’s no confirmed time yet. Refresh this page for the latest status.']
];
function Guide(){
  const [topic,select]=useState(0);
  const [speaking,set]=useState(false);
  const [word,setWord]=useState('');
  const [pulse,tick]=useState(0);
  const [error,fail]=useState(false);
  const active=React.useRef<SpeechSynthesisUtterance|null>(null);
  const voice='speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  function stop(){const pending=active.current;active.current=null;setWord('');if(voice&&pending)window.speechSynthesis.cancel();set(false)}
  function read(){
    stop();
    if(speaking)return;
    fail(false);
    const u=new SpeechSynthesisUtterance(topics[topic][1]);
    const selected=chooseAssistantVoice(window.speechSynthesis.getVoices(),'');
    if(selected)u.voice=selected;
    u.lang=selected?.lang??'en-US';
    active.current=u;
    u.onboundary=e=>{if(active.current===u){setWord(boundaryWord(u,e));tick(x=>x+1)}};
    u.onend=()=>{if(active.current===u){active.current=null;set(false)}};
    u.onerror=()=>{if(active.current===u){active.current=null;fail(true);set(false)}};
    set(true); window.speechSynthesis.speak(u);
  }
  React.useEffect(()=>{window.addEventListener('pagehide',stop);return ()=>window.removeEventListener('pagehide',stop)},[]);
  return <><AssistantAvatar mode={speaking?'speaking':'idle'} speechPulse={pulse} spokenWord={word}/>
    <h1>Hi, I’m Avery.</h1>
    <p aria-live="polite">{topics[topic][1]}</p>
    <div className="actions">{topics.map(([q],i)=><button key={q} aria-pressed={i===topic} onClick={()=>{stop();select(i)}}>{q}</button>)}
    {voice&&<button onClick={read}>{speaking?'Stop voice':'Listen'}</button>}</div>
    {error&&<p role="status">Voice is unavailable on this device.</p>}</>
}
createRoot(document.getElementById('avery')!).render(<Guide/>);
