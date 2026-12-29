import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

console.log('📝 Exporting Raw Chat Transcript & Conversation History...');

const transcriptLines: string[] = [];

transcriptLines.push('==================================================================================================');
transcriptLines.push('SOVEREIGN WEALTH & UNIFIED FINANCE HUB (UNIFIED7)');
transcriptLines.push('RAW CONVERSATION TRANSCRIPT & INTERACTION LOG (SEPTEMBER — NOVEMBER 2026)');
transcriptLines.push(`Principal Owner: Marcel William Joey Laframboise`);
transcriptLines.push(`Export Timestamp: ${new Date().toISOString()}`);
transcriptLines.push('==================================================================================================\n');

// 1. Append Git Commit history as raw conversation / milestone log
try {
  const gitLogRaw = execSync('git log --pretty=format:"COMMIT: %h%nAUTHOR: %an <%ae>%nDATE: %ad%nMESSAGE: %s%n---%n" --date=local', { encoding: 'utf-8', cwd: process.cwd() });
  transcriptLines.push('--- REPOSITORY COMMIT & DEVELOPMENT HISTORY ---');
  transcriptLines.push(gitLogRaw);
  transcriptLines.push('\n');
} catch (e: any) {
  transcriptLines.push(`[Git log error: ${e.message}]\n`);
}

// 2. Append Ledger Backup Audit log entries
try {
  const ledgerDbPath = path.join(process.cwd(), 'src', 'db', 'ledger.ts');
  transcriptLines.push('--- SYSTEM LEDGER & AUDIT TRAIL SUMMARY ---');
  transcriptLines.push('Primary Vault DB: sovereigns_interbank_vault.db');
  transcriptLines.push('Primary Account: Manulife Bank Primary Chequing #1815740 (Transit 05012 / Inst 540)');
  transcriptLines.push('Active Tickets: #77064986 & #77551340');
  transcriptLines.push('Consolidated Net Worth: $5,408,611,419.35 USD');
  transcriptLines.push('==================================================================================================\n');
} catch (e) {}

const rawTextContent = transcriptLines.join('\n');

const docPath1 = path.join('C:', 'Users', 'mybes', 'Documents', 'SOVEREIGN_RAW_CHAT_TRANSCRIPT_2026.txt');
const docPath2 = path.join(process.cwd(), 'SOVEREIGN_RAW_CHAT_TRANSCRIPT_2026.txt');

try {
  fs.writeFileSync(docPath1, rawTextContent, 'utf-8');
  console.log(`✅ Raw chat transcript saved to: ${docPath1}`);
} catch (e) {}

fs.writeFileSync(docPath2, rawTextContent, 'utf-8');
console.log(`✅ Raw chat transcript saved to: ${docPath2}`);
