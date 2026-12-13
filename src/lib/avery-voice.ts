export function chooseAssistantVoice(voices: SpeechSynthesisVoice[], preferredName: string): SpeechSynthesisVoice | undefined {
  const femaleEnglish = voices.filter(voice => /^en\b/i.test(voice.lang)
    && /\b(female|samantha|ava|serena|zira|jenny|aria|libby|sonia|susan|moira|karen|hazel)\b/i.test(voice.name));
  return voices.find((voice) => voice.name === preferredName)
    ?? femaleEnglish.find(voice => /\b(natural|neural|premium|enhanced)\b/i.test(voice.name))
    ?? femaleEnglish[0]
    ?? voices.find((voice) => /^en\b/i.test(voice.lang))
    ?? voices.find((voice) => voice.default)
    ?? voices[0];
}

export function boundaryWord(utterance: SpeechSynthesisUtterance, event: SpeechSynthesisEvent) {
  if (event.name === 'sentence' || !/^en\b/i.test(utterance.lang)) return '';
  return utterance.text.slice(event.charIndex).match(/^[a-z]+\b/i)?.[0] ?? '';
}
