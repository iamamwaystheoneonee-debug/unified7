import React, { useEffect, useRef, useState } from 'react';
import type { AssistantAvatarMode } from './AssistantAvatar';

type Props = { mode: AssistantAvatarMode; speechPulse: number; fallback: React.ReactNode };
/** Native model-viewer integration. No external model or script requests. */
export function AveryModel({ mode, speechPulse, fallback }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const container = host.current;
    if (!container || !window.customElements?.get('model-viewer')) return;
    const model = document.createElement('model-viewer');
    model.setAttribute('loading', 'eager');
    model.setAttribute('src', '/models/avery.glb');
    model.setAttribute('alt', 'Avery 3D digital assistant');
    model.setAttribute('camera-controls', '');
    model.setAttribute('interaction-prompt', 'none');
    model.setAttribute('shadow-intensity', '0.7');
    model.setAttribute('camera-orbit', '0deg 80deg auto');
    model.style.width = '100%';
    model.style.height = '100%';
    const load = () => setReady(true);
    const error = () => setFailed(true);
    model.addEventListener('load', load);
    model.addEventListener('error', error);
    container.appendChild(model);
    return () => {
      model.removeEventListener('load', load);
      model.removeEventListener('error', error);
      model.remove();
    };
  }, []);
  useEffect(() => {
    const model = host.current?.querySelector('model-viewer') as (HTMLElement & {
      availableAnimations: string[];
      animationName: string;
      play(): void;
      pause(): void;
    }) | null;
    if (!model || !ready || failed) return;
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const update = () => {
      const clip = mode[0].toUpperCase() + mode.slice(1);
      const clips = model.availableAnimations ?? [];
      const selected = clips.includes(clip) ? clip : clips.includes('Idle') ? 'Idle' : null;
      if (media?.matches || !selected) {
        model.pause();
        return;
      }
      model.animationName = selected;
      model.play();
    };
    update();
    media?.addEventListener?.('change', update);
    return () => media?.removeEventListener?.('change', update);
  }, [mode, ready, failed]);
  return <div style={{position:'relative',width:'100%'}} data-speech-pulse={speechPulse}>
    <div ref={host} style={{height: ready && !failed ? 360 : 0, overflow:'hidden'}} aria-hidden={!ready || failed}/>
    {(!ready || failed) && fallback}
  </div>;
}
