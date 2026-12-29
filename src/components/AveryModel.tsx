import React, { useEffect, useRef, useState } from 'react';
import type { AssistantAvatarMode } from './AssistantAvatar';
import { wordMotion } from '../lib/avery-mouth.mjs';

declare const __AVERY_RIG__: boolean;

type Props = { mode: AssistantAvatarMode; speechPulse: number; spokenWord: string; children: React.ReactNode };

export function AveryModel({ mode, speechPulse, spokenWord, children }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [full, setFull] = useState(false);
  const pose = useRef({ mode, full, motion: wordMotion(''), start: 0 });
  useEffect(() => {
    pose.current = { mode, full, motion: wordMotion(spokenWord), start: performance.now() };
  }, [mode, speechPulse, spokenWord, full]);
  useEffect(() => {
    const container = host.current;
    if (!container || !show) return;
    const abort = new AbortController();
    let dispose: (() => void) | undefined;
    import('../lib/avery-scene.mjs').then(async ({ mountAvery }) => {
      if (abort.signal.aborted) return;
      const cleanup = await mountAvery(container, pose, abort.signal);
      if (abort.signal.aborted) cleanup();
      else { dispose = cleanup; setReady(true); }
    }).catch(() => {
      if (!abort.signal.aborted) { setFailed(true); setShow(false); }
    });
    return () => { abort.abort(); dispose?.(); };
  }, [show]);
  if (typeof __AVERY_RIG__ === 'undefined' || !__AVERY_RIG__) return <>{children}</>;
  return <div style={{ width: '100%' }}>
    {show && <div ref={host} role="img" aria-label={'Avery 3D, ' + mode}
      style={{ height: 380, display: ready ? 'block' : 'none' }} />}
    {!ready && children}
    <button type="button" onClick={() => { setReady(false); setFailed(false); setShow(!show); }}>
      {show ? ready ? 'Use portrait' : 'Cancel loading' : 'Load 3D avatar (35 MB)'}
    </button>
    {ready && <button type="button" onClick={() => setFull(!full)}>{full ? 'Close up' : 'Full body'}</button>}
    {failed && <p role="status">3D unavailable. Using the portrait.</p>}
  </div>;
}
