export type AppViewTarget = 'stage' | 'capabilities' | 'architecture' | 'readiness' | 'floating';
export type RenderTierTarget = 'auto' | 'high' | 'balanced' | 'eco' | 'software';

export type AppControlCommand =
  | { type: 'navigateView'; view: AppViewTarget }
  | { type: 'setVisualMode'; mode: 'broadcast' | '3d' }
  | { type: 'setFraming'; framing: 'portrait' | 'full' }
  | { type: 'setRenderTier'; tier: RenderTierTarget }
  | { type: 'setTray'; open: boolean; tab?: 'execution' | 'compounding' | 'tiles' | 'github' }
  | { type: 'setDockCollapsed'; collapsed: boolean }
  | { type: 'setVoiceOutput'; action: 'mute' | 'unmute' | 'interrupt' | 'greet' }
  | { type: 'setMic'; active: boolean }
  | { type: 'toggleMedia'; target: 'camera' | 'screen'; active: boolean }
  | { type: 'switchSession'; sessionId: string }
  | { type: 'coordinateAgent'; agentId: string; prompt?: string }
  | { type: 'unified7Action'; module: string; action: string };

export interface LearnedSkillRecord {
  id: string;
  name: string;
  triggerPhrase: string;
  description: string;
  actionType: 'app-control' | 'workflow' | 'preference' | 'analysis' | 'execution-template';
  commands: AppControlCommand[];
  usageCount: number;
  confidence: number;
  learnedFrom: 'explicit-teach' | 'auto-observed' | 'gemini-tool';
  updatedAt: string;
}

const VALID_AGENTS = [
  'infrastructure-agent',
  'operations-agent',
  'integration-agent',
  'wallet-agent',
  'storage-agent',
  'recovery-agent',
  'security-agent',
] as const;

export function sanitizeCommandSessionId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.slice(0, 64) || 'principal-studio-1';
}

export function dispatchUnified7AppCommand(command: AppControlCommand): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('avery-app-command', { detail: command }));
  }
}

/**
 * Deterministic natural-language interpreter covering every controllable surface
 * of Avery Studio + UNIFIED7, plus any user-taught or auto-learned workflow triggers.
 */
export function parseDeterministicAppCommands(
  rawText: string,
  learnedSkills: LearnedSkillRecord[] = [],
): {
  commands: AppControlCommand[];
  matchedSkillIds: string[];
  summaryNotes: string[];
} {
  const text = rawText.trim();
  const q = text.toLowerCase();
  const commands: AppControlCommand[] = [];
  const matchedSkillIds: string[] = [];
  const summaryNotes: string[] = [];

  if (!q) {
    return { commands, matchedSkillIds, summaryNotes };
  }

  // 1. Check user-taught or auto-learned skill triggers first (skip if user is currently teaching the phrase)
  const isTeachingStatement = /\b(teach|learn|when i say|whenever i say|save shortcut|create workflow)\b/i.test(q);
  if (!isTeachingStatement && learnedSkills.length > 0) {
    for (const skill of learnedSkills) {
      const trig = skill.triggerPhrase.trim().toLowerCase();
      if (trig.length >= 3 && q.includes(trig)) {
        matchedSkillIds.push(skill.id);
        for (const cmd of skill.commands) {
          commands.push(cmd);
        }
        summaryNotes.push(`Ran learned skill "${skill.name}"`);
      }
    }
  }

  // 2. Navigation / workspace surfaces
  if (/\b(floating mode|open floating|float widget|open memory vault|show memory|open workspace|open vault)\b/.test(q)) {
    commands.push({ type: 'navigateView', view: 'floating' });
  } else if (/\b(expand stage|full stage|full screen stage|back to stage|show stage|return to stage)\b/.test(q)) {
    commands.push({ type: 'navigateView', view: 'stage' });
  } else if (/\b(open|show|go to|switch to)\s+(the\s+)?(capabilities|trust mesh|agents)\b/.test(q)) {
    commands.push({ type: 'navigateView', view: 'capabilities' });
  } else if (/\b(open|show|go to|switch to)\s+(the\s+)?(architecture|sbom|exports|artifacts)\b/.test(q)) {
    commands.push({ type: 'navigateView', view: 'architecture' });
  } else if (/\b(open|show|go to|switch to)\s+(the\s+)?(readiness|hardware|diagnostics)\b/.test(q)) {
    commands.push({ type: 'navigateView', view: 'readiness' });
  }

  // 3. Visual mode & framing (Studio Portrait vs 3D Rig, Close Up vs Full Body)
  if (/\b(full body|standing|wide shot|show body|whole body)\b/.test(q)) {
    commands.push({ type: 'setVisualMode', mode: '3d' });
    commands.push({ type: 'setFraming', framing: 'full' });
  } else if (/\b(3d rig|3d avatar|3d model|use 3d|switch to 3d)\b/.test(q)) {
    commands.push({ type: 'setVisualMode', mode: '3d' });
  } else if (/\b(studio portrait|broadcast portrait|2d portrait|reid portrait|switch to portrait)\b/.test(q)) {
    commands.push({ type: 'setVisualMode', mode: 'broadcast' });
  }

  if (/\b(close up|zoom in|portrait framing)\b/.test(q)) {
    commands.push({ type: 'setFraming', framing: 'portrait' });
  }

  // 4. Hardware render tier
  const tierMatch = q.match(/\b(set|use|switch)\s+(?:render\s+)?(?:tier|quality|profile)\s+(?:to\s+)?(auto|high|balanced|eco|software)\b/);
  if (tierMatch) {
    commands.push({ type: 'setRenderTier', tier: tierMatch[2] as RenderTierTarget });
  }

  // 5. Trade, Balances/Tiles & Yield / Compounding Tray + Execution Gate
  if (/\b(close|hide)\s+(the\s+)?(tray|compounding|trade gate|yield tray|execution gate|balances?|tiles?|github)\b/.test(q)) {
    commands.push({ type: 'setTray', open: false });
  } else if (/\b(open|show|check|sync)\s+(my\s+|the\s+)?(github|repo|repository|app\s+files?|codebase)\b/.test(q)) {
    commands.push({ type: 'setTray', open: true, tab: 'github' });
  } else if (/\b(open|show|check|give\s+me)\s+(my\s+|the\s+)?(live\s+)?(balances?|tiles?|tile\s+values?|portfolio|trust\s+system|trust\s+mandate)\b/.test(q)) {
    commands.push({ type: 'setTray', open: true, tab: 'tiles' });
  } else if (/\b(open|show)\s+(the\s+)?(swap|trade|exchange|execution gate)\b/.test(q)) {
    commands.push({ type: 'setTray', open: true, tab: 'execution' });
  } else if (/\b(open|show)\s+(the\s+)?(compounding|yield|plays|skills|learning)\b/.test(q)) {
    commands.push({ type: 'setTray', open: true, tab: 'compounding' });
  }

  // 6. Dock visibility
  if (/\b(hide controls|collapse dock|minimize controls|clean view)\b/.test(q)) {
    commands.push({ type: 'setDockCollapsed', collapsed: true });
  } else if (/\b(show controls|expand dock|open controls)\b/.test(q)) {
    commands.push({ type: 'setDockCollapsed', collapsed: false });
  }

  // 7. Voice output controls
  if (/\b(mute yourself|mute voice|turn off voice|be quiet|silence)\b/.test(q)) {
    commands.push({ type: 'setVoiceOutput', action: 'mute' });
  } else if (/\b(unmute|turn on voice|speak aloud|voice on)\b/.test(q)) {
    commands.push({ type: 'setVoiceOutput', action: 'unmute' });
  } else if (/\b(stop talking|pause voice|interrupt)\b/.test(q)) {
    commands.push({ type: 'setVoiceOutput', action: 'interrupt' });
  }

  // 8. Mic & vision controls
  if (/\b(turn off|stop|mute|disable)\s+(my\s+|the\s+)?(mic|microphone|live call)\b/.test(q)) {
    commands.push({ type: 'setMic', active: false });
  } else if (/\b(turn on|start|enable)\s+(my\s+|the\s+)?(mic|microphone|live call)\b/.test(q)) {
    commands.push({ type: 'setMic', active: true });
  }

  if (/\b(turn on|start|enable|open)\s+(my\s+|the\s+)?camera\b/.test(q)) {
    commands.push({ type: 'toggleMedia', target: 'camera', active: true });
  } else if (/\b(turn off|stop|disable|close)\s+(my\s+|the\s+)?camera\b/.test(q)) {
    commands.push({ type: 'toggleMedia', target: 'camera', active: false });
  }

  if (/\b(share|start|turn on|enable)\s+(my\s+|the\s+)?screen\b/.test(q)) {
    commands.push({ type: 'toggleMedia', target: 'screen', active: true });
  } else if (/\b(stop|turn off|disable|end)\s+(sharing\s+)?(my\s+|the\s+)?screen\b/.test(q)) {
    commands.push({ type: 'toggleMedia', target: 'screen', active: false });
  }

  // 9. Session switch
  const sessMatch = text.match(/\bswitch\s+session\s+(?:id\s+)?(?:to\s+)?([a-zA-Z0-9_-]{3,64})\b/i);
  if (sessMatch) {
    commands.push({ type: 'switchSession', sessionId: sanitizeCommandSessionId(sessMatch[1]) });
  }

  // 10. Direct UNIFIED7 agent coordination dispatch
  for (const agentId of VALID_AGENTS) {
    if (q.includes(agentId)) {
      commands.push({ type: 'coordinateAgent', agentId });
    }
  }

  // 11. UNIFIED7 module focus event
  const u7Modules = [
    'AaveV3Panel',
    'YieldOptimizationView',
    'SmartRebalanceWidget',
    'EarnRewards',
    'TradeWidget',
    'WiseCardDashboard',
    'UnifiedAssetInventoryPanel',
    'DeploymentDashboard',
    'DeveloperHub',
    'MfaEnrollmentPanel',
  ];
  for (const mod of u7Modules) {
    if (q.includes(mod.toLowerCase())) {
      commands.push({ type: 'unified7Action', module: mod, action: 'focus' });
    }
  }

  // Deduplicate identical commands while preserving order
  const seen = new Set<string>();
  const deduped: AppControlCommand[] = [];
  for (const c of commands) {
    const sig = JSON.stringify(c);
    if (!seen.has(sig)) {
      seen.add(sig);
      deduped.push(c);
    }
  }

  return { commands: deduped, matchedSkillIds, summaryNotes };
}
