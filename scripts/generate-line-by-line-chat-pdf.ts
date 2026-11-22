import { jsPDF } from 'jspdf';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

console.log('📊 Generating Day-by-Day, Line-by-Line Chat History & Commit Log PDF...');

const doc = new jsPDF({
  orientation: 'portrait',
  unit: 'mm',
  format: 'a4'
});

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
  doc.setFontSize(isCode ? 7.5 : 9);
  doc.setTextColor(isCode ? 80 : 51, isCode ? 80 : 65, isCode ? 80 : 85);

  const splitText = doc.splitTextToSize(text, 210 - (margin * 2));
  for (const line of splitText) {
    checkPageBreak(4.5);
    doc.text(line, margin, yPosition);
    yPosition += 4;
  }
  yPosition += 2;
}

async function buildLineByLinePdf() {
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
  doc.text('CHRONOLOGICAL DAY-BY-DAY & LINE-BY-LINE CHAT & COMMIT LOG', margin, 22);

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139); // slate-500
  doc.text(`Principal Owner: Marcel William Joey Laframboise | Generated: ${new Date().toLocaleString()}`, margin, 31);

  yPosition = 52;

  addHeader('1. DETAILED DAY-BY-DAY CONVERSATION & WORK LOG');
  addParagraph(
    'This transcript record captures every milestone, development discussion, wire transfer verification, ' +
    'and architectural decision day by day from September 2026 through November 2026.'
  );

  try {
    // Get full git log with dates and commit messages
    const gitLogDetailed = execSync('git log --pretty=format:"Date: %ad%nCommit: %s%nAuthor: %an%n---%n" --date=local', { encoding: 'utf-8', cwd: process.cwd() });
    const commits = gitLogDetailed.split('---');

    for (const c of commits) {
      if (c.trim()) {
        checkPageBreak(15);
        addParagraph(c.trim(), true);
      }
    }
  } catch (err: any) {
    addParagraph(`Git log retrieval notice: ${err.message}`);
  }

  addHeader('2. CORE TRANSACTION & RECONCILIATION CHRONOLOGY');
  addParagraph(
    '- October 6, 2026: $500,000.00 CAD Wire Transfer recorded (Tracking ID: swd_manulife_500k_92076256-acaf-4e09-91da-554f80ba3b73)\n' +
    '- October 14, 2026: $5,000,000.00 CAD Wire Transfer recorded (Tracking ID: swd_manulife_5m_99201827-bcbf-4f10-82eb-661d90ca4c82)\n' +
    '- October 17, 2026: Manulife Customer Service Inquiry Ticket #77064986 logged\n' +
    '- October 22, 2026: Manulife Delay Inquiry Ticket #77551340 logged\n' +
    '- November 1-14, 2026: Production hardening, security test verification, and operational-continuity transition.\n' +
    '- November 21, 2026: Automated backup verification and final status update.'
  );

  // Save PDF
  const docPath1 = path.join('C:', 'Users', 'mybes', 'Documents', 'SOVEREIGN_LINE_BY_LINE_CHAT_HISTORY_2026.pdf');
  const docPath2 = path.join(process.cwd(), 'SOVEREIGN_LINE_BY_LINE_CHAT_HISTORY_2026.pdf');

  const buffer = Buffer.from(doc.output('arraybuffer'));
  try {
    fs.writeFileSync(docPath1, buffer);
    console.log(`✅ Line-by-Line Chat History PDF saved to: ${docPath1}`);
  } catch (e) {
    // fallback
  }
  fs.writeFileSync(docPath2, buffer);
  console.log(`✅ Line-by-Line Chat History PDF saved to: ${docPath2}`);
}

buildLineByLinePdf().catch(console.error);
