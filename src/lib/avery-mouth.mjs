import { LipsyncEn } from '../vendor/talkinghead/lipsync-en.mjs';

let processor;
const closed = { transform: 'scale(1, 0.15)', opacity: 0.1 };

/** Estimate mouth poses within a word. Browser boundary events reset the clock. */
export function wordMotion(word) {
  if (!/^[a-z]{1,24}$/i.test(word)) return null;
  processor ??= new LipsyncEn();
  const { visemes, times, durations } = processor.wordsToVisemes(' ' + word + ' ');
  if (!visemes.length) return null;
  const start = times[0];
  const span = times.at(-1) + durations.at(-1) - start;
  const frames = visemes.map((sound, i) => {
    const offset = (times[i] - start) / span;
    if (sound === 'PP') return { ...closed, offset };
    const pose = sound === 'aa' ? '1, 1.35'
      : sound === 'O' || sound === 'U' ? '0.68, 1.1'
      : sound === 'E' || sound === 'I' ? '1.1, 0.75' : '0.95, 0.45';
    return { transform: 'scale(' + pose + ')', opacity: 0.86, offset };
  });
  frames.push({ ...closed, offset: 1 });
  return { frames, visemes, duration: Math.min(650, Math.max(110, span * 88)) };
}
