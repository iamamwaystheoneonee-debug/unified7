import type { ClientHardwareReport } from './avery-hardware';

export function buildLocalOfflineReply(
  prompt: string,
  hardware: ClientHardwareReport,
  agentCount: number,
): string {
  const q = prompt.toLowerCase();
  if (/\b(hardware|cpu|gpu|render)\b/.test(q)) {
    return `Your browser reports ${hardware.cpuCores} CPU threads. The studio targets up to ${hardware.targetFps} frames per second.`;
  }
  if (/\b(learn|remember|save|skill|memory|teach)\b/.test(q)) {
    return 'This conversation lasts until you reload the page. I cannot save a permanent skill or start a workflow here.';
  }
  if (/\b(price|wallet|transfer|balance|send|bank|trust|trade|swap|ledger|deploy|github|render)\b/.test(q)) {
    return 'Live accounts, financial activity and deployment controls are unavailable here. No action was taken.';
  }
  return 'I’m Avery. This public studio uses built-in replies. Ask about hardware, memory, or account availability.';
}
