import React from 'react';
import { wordMotion } from '../lib/avery-mouth.mjs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CopilotHub, { chooseAssistantVoice, buildAveryRequest, isActiveGrant, parseAveryTurns } from './CopilotHub';
import { resolveVoiceNavigation } from '../lib/voice-navigation';

describe('Avery workspace', () => {
  it('maps English words to bounded mouth poses and rejects unsuitable inputs', () => {
    const motion = wordMotion('mom')!;
    expect(motion.frames[0].opacity).toBeLessThan(motion.frames[1].opacity);
    expect(motion.frames.at(-1)?.offset).toBe(1);
    expect(motion.duration).toBeLessThanOrEqual(650);
    expect(wordMotion('open')?.frames[0].transform).toContain('0.68');
    for (const word of ['', '123', 'not one word', 'x'.repeat(25)]) {
      expect(wordMotion(word)).toBeNull();
    }
  });

  it('prefers enhanced English speech while honoring explicit selection and empty inventories', () => {
    const voices = ['Tom', 'Samantha', 'Ava (Premium)'].map(name => ({ name, lang: 'en-US' } as SpeechSynthesisVoice));
    expect(chooseAssistantVoice(voices, '')).toBe(voices[2]);
    expect(chooseAssistantVoice(voices, 'Tom')).toBe(voices[0]);
    expect(chooseAssistantVoice(voices.slice(0, 2), '')).toBe(voices[1]);
    expect(chooseAssistantVoice([], '')).toBeUndefined();
  });

  it('keeps the approved portrait and starts with speech and memory off', () => {
    const markup = renderToStaticMarkup(<CopilotHub coins={[]} holdings={[]} usdBalance={0} transactions={[]}
      onNavigateTab={() => { throw Error('Unexpected navigation'); }}
      showToast={() => { throw Error('Unexpected notification'); }} />);
    expect(markup).toContain('<img');
    expect(markup).toContain('src="/avery-avatar.png"');
    expect(markup).toContain('<canvas');
    expect(markup).toContain('Start voice conversation');
    expect(markup).toContain('Enable voice replies');
    expect(markup).toContain('Remember new turns');
    expect(markup).not.toContain('checked=""');
    expect(markup).toContain('Trust Mesh permissions');
    expect(markup).toContain('Full screen');
  });

  it('sends explicit consent only, without welcome text, control messages or account fields', () => {
    const history = parseAveryTurns([{message: 'one', reply: 'two', secret: 'excluded'}]);
    expect(buildAveryRequest('three', [{id: 'welcome', role: 'assistant', content: 'hi'}], false))
      .toEqual({message:'three', history:[]});
    expect(buildAveryRequest('three', history, true)).toEqual({ message: 'three', remember: true,
      history: [{role:'user',content:'one'}, {role:'assistant',content:'two'}] });
    expect(() => parseAveryTurns([{message: 1, reply: {}}])).toThrow();
  });

  it('limits prior context and ignores expired, revoked or malformed grants', () => {
    const many = parseAveryTurns(Array.from({ length: 20 }, (_, n) => ({message:String(n),reply:'ok'})));
    expect(buildAveryRequest('next', many, true).history).toHaveLength(6);
    const grant = {state:'ACTIVE',expiresAt:'2026-12-13T12:00:00Z'};
    const expires = Date.parse(grant.expiresAt);
    expect(isActiveGrant(grant, expires - 1)).toBe(true);
    expect(isActiveGrant(grant, expires)).toBe(false);
    expect(isActiveGrant({...grant, state:'REVOKED'}, expires - 1)).toBe(false);
    expect(isActiveGrant({...grant, expiresAt:'invalid'}, expires - 1)).toBe(false);
    expect(resolveVoiceNavigation('open security permissions')).toBe('api');
    expect(resolveVoiceNavigation('open trading and approve a transfer')).toBeNull();
  });
});
