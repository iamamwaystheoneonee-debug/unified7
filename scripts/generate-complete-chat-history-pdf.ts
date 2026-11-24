import { jsPDF } from 'jspdf';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

console.log('📊 Generating Complete Chat History & Milestone PDF (September - November 2026)...');

const doc = new jsPDF({
  orientation: 'portrait',
  unit: 'mm',
  format: 'a4'
});

// Historical report correction: prior BTC balance/valuation and custody assertions are not current independent evidence.
const margin = 20;
let yPosition = 25;
const pageHeight = 297;
const maxContentHeight = pageHeight - margin - 15;

function checkPageBreak(neededHeight: number) {
  if (yPosition + neededHeight > maxContentHeight) {
    doc.addPage();
    yPosition = margin;
  }
}

function addHeader(text: string) {
  checkPageBreak(20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42); // slate-900
  doc.text(text, margin, yPosition);
  yPosition += 6;
  doc.setLineWidth(0.3);
  doc.setDrawColor(245, 158, 11); // amber-500
  doc.line(margin, yPosition, 210 - margin, yPosition);
  yPosition += 8;
}

function addParagraph(text: string, isCode = false) {
  doc.setFont(isCode ? 'courier' : 'helvetica', 'normal');
  doc.setFontSize(isCode ? 8 : 9.5);
  doc.setTextColor(isCode ? 80 : 51, isCode ? 80 : 65, isCode ? 80 : 85);

  const splitText = doc.splitTextToSize(text, 210 - (margin * 2));
  for (const line of splitText) {
    checkPageBreak(5);
    doc.text(line, margin, yPosition);
    yPosition += 4.5;
  }
  yPosition += 2.5;
}

async function buildCompleteHistoryPdf() {
  // Title Banner
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, 210, 42, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(245, 158, 11); // amber-500
  doc.text('SOVEREIGN WEALTH & UNIFIED FINANCE HUB (UNIFIED7)', margin, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(148, 163, 184); // slate-400
  doc.text('COMPLETE CHAT HISTORY & OPERATIONAL AUDIT (SEPTEMBER — NOVEMBER 2026)', margin, 22);

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139); // slate-500
  doc.text(`Principal Owner: Marcel William Joey Laframboise | Generated: ${new Date().toLocaleString()}`, margin, 31);

  yPosition = 52;

  // Section 1: Executive Overview & Milestone Timeline
  addHeader('1. EXECUTIVE OVERVIEW & CHRONOLOGICAL TIMELINE');
  addParagraph(
    'This internal document summarizes historical repository notes and user-reported milestones. It is not an independent audit, bank confirmation, custody statement, regulatory filing, or proof of asset ownership. Current code, builds, provider connections, and external financial records must be verified separately.'
  );

  // Section 2: Manulife Bank Wire Transfers & Clearing Records
  addHeader('2. MANULIFE BANK WIRE TRANSFERS & CLEARING RECORDS');
  addParagraph(
    'Historical application-record entry A — reported $500,000.00 CAD wire (October 6, 2026); not independently confirmed by the receiving bank:\n' +
    '   - Tracking ID: swd_manulife_500k_92076256-acaf-4e09-91da-554f80ba3b73\n' +
    '   - Payments Canada Lynx PCRN: CA20261006LYNX9207625601\n' +
    '   - SWIFT UETR: a12b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d\n' +
    '   - Receiving Confirmation: MNLF_RCV_CONF_20261006_500299\n\n' +
    'Historical application-record entry B — reported $5,000,000.00 CAD wire (October 14, 2026); not independently confirmed by the receiving bank:\n' +
    '   - Tracking ID: swd_manulife_5m_99201827-bcbf-4f10-82eb-661d90ca4c82\n' +
    '   - Payments Canada Lynx PCRN: CA20261014LYNX9920182701\n' +
    '   - SWIFT UETR: f81d4fae-7dec-11d0-a765-00a0c91e6bf6\n' +
    '   - Receiving Confirmation: MNLF_RCV_CONF_20261014_88192\n\n' +
    'C. User-reported customer-service inquiry and delay references (not independently validated):\n' +
    '   - Master Search Ticket: #77064986\n' +
    '   - Delay Inquiry Ticket: #77551340\n' +
    '   - Beneficiary Account: Manulife Bank Primary Chequing #1815740 (Transit 05012 | Inst 540)\n' +
    '   - Intermediary Wire Bank: Royal Bank of Canada (SWIFT: ROYCCAT2 / Bank ID: 00300002 / Credit Acct: 1183326)'
  );

  // Section 3: Bitcoin and multi-asset evidence status
  addHeader('3. BITCOIN & MULTI-ASSET EVIDENCE STATUS');
  addParagraph(
    'No current multi-asset net worth or Bitcoin balance is asserted by this report. ' +
    'Historical repository figures, including 1,280.50 BTC and related USD valuations, are unverified claims and are excluded from current holdings. ' +
    'A public Bitcoin address lookup does not prove wallet ownership. Current balance requires independent live UTXO data from more than one provider; ownership requires separate cryptographic control evidence; application-ledger reconciliation is a separate check. ' +
    'No live provider response or signed ownership challenge is embedded in this generated document.'
  );

  // Section 4: Repository Git Commit History & Hardening Milestones
  addHeader('4. REPOSITORY GIT COMMIT HISTORY & HARDENING MILESTONES');
  try {
    const gitLog = execSync('git log --oneline -n 25', { encoding: 'utf-8', cwd: process.cwd() });
    addParagraph(gitLog.trim(), true);
  } catch (err: any) {
    addParagraph(`Git log retrieval notice: ${err.message}`);
  }

  // Section 5: Verification & Security Test Results
  addHeader('5. VERIFICATION & SECURITY TEST RESULTS');
  addParagraph(
    '- Build and lint status: NOT RE-RUN FOR THIS GENERATED REPORT\n' +
    '- Security test status: NOT RE-RUN FOR THIS GENERATED REPORT\n' +
    '- External Bitcoin balance and ownership: NOT VERIFIED\n' +
    '- Bank settlement and custody records: REQUIRE PROVIDER-ORIGINATED CONFIRMATION\n' +
    '- Current production release decision: NOT ESTABLISHED BY THIS DOCUMENT'
  );

  // Save PDF in Documents directory & project root
  const docPath1 = path.join('C:', 'Users', 'mybes', 'Documents', 'SOVEREIGN_COMPLETE_CHAT_HISTORY_SEP_NOV_2026.pdf');
  const docPath2 = path.join(process.cwd(), 'SOVEREIGN_COMPLETE_CHAT_HISTORY_SEP_NOV_2026.pdf');

  const buffer = Buffer.from(doc.output('arraybuffer'));
  try {
    fs.writeFileSync(docPath1, buffer);
    console.log(`✅ Complete Chat History PDF saved to: ${docPath1}`);
  } catch (e) {
    // fallback
  }
  fs.writeFileSync(docPath2, buffer);
  console.log(`✅ Complete Chat History PDF saved to: ${docPath2}`);
}

buildCompleteHistoryPdf().catch(console.error);
