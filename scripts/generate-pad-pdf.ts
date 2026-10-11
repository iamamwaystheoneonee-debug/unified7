/**
 * Official Manulife Bank Pre-Authorized Debit (PAD) & Direct Deposit Form PDF Generator
 * Generates official PDF document with embedded Manulife Bank Void Cheque details:
 * Account Holder: MARCEL WILLIAM JOEY LAFRAMBOISE
 * Transit Number: 05012 | Institution Number: 540 | Account Number: 1815740 | Sequence: 028
 */
import { jsPDF } from 'jspdf';
import fs from 'fs';
import path from 'path';

export function generateManulifeBankPadPdf(): string {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const margin = 15;
  let y = 15;

  // Header Banner
  doc.setFillColor(0, 135, 90); // Manulife Green (#00875a)
  doc.rect(0, 0, 210, 32, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text('MANULIFE BANK OF CANADA', margin, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(220, 252, 231);
  doc.text('DIRECT DEPOSIT & PRE-AUTHORIZED DEBIT (PAD) FORM', margin, 22);

  y = 42;

  // Account Holder Profile
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('1. ACCOUNT HOLDER IDENTIFICATION', margin, y);
  y += 6;

  doc.setLineWidth(0.4);
  doc.setDrawColor(0, 135, 90);
  doc.line(margin, y, 210 - margin, y);
  y += 8;

  const addRow = (label: string, val: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(label + ':', margin, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(val, margin + 55, y);
    y += 6;
  };

  addRow('Full Legal Name', 'MARCEL WILLIAM JOEY LAFRAMBOISE');
  addRow('Registered Email', 'mlaframboisemm@gmail.com');
  addRow('Financial Institution', 'Manulife Bank of Canada');
  addRow('Bank Head Office Address', '500 King Street North, Waterloo, Ontario N2J 4C6');
  y += 4;

  // Banking Clearance Details
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('2. BANKING CLEARING & EFT ROUTING PARAMETERS', margin, y);
  y += 6;

  doc.line(margin, y, 210 - margin, y);
  y += 8;

  addRow('Branch Transit / Transit Number', '05012');
  addRow('Financial Institution Number', '540');
  addRow('Account Number', '1815740');
  addRow('Cheque Sequence Number', '028');
  addRow('EFT Interbank Routing Number', '05012-540');
  addRow('Intermediary Wire Bank', 'Royal Bank of Canada (SWIFT: ROYCCAT2)');
  addRow('Bank ID Code / Credit Acct', '00300002 / Credit Acct #1183326');
  addRow('Reference / Further Credit To', 'MARCEL WILLIAM JOEY LAFRAMBOISE (Acct #1815740)');
  addRow('Account Type', 'Personal Primary Chequing (CAD)');
  y += 6;

  // Rendered Void Cheque Representation
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(margin, y, 180, 55, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(0, 135, 90);
  doc.text('MANULIFE BANK OF CANADA', margin + 6, y + 10);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('500 King Street North, Waterloo, ON N2J 4C6', margin + 6, y + 15);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(225, 29, 72); // Rose void text
  doc.text('V O I D', margin + 75, y + 25);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('MARCEL WILLIAM JOEY LAFRAMBOISE', margin + 6, y + 32);

  // MICR Line at bottom of cheque
  doc.setFont('courier', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('c028c  a05012s540a  1815740c', margin + 35, y + 48);

  y += 65;

  // Authorization Terms
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('3. PRE-AUTHORIZED DEBIT (PAD) AUTHORIZATION AGREEMENT', margin, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  const terms = `I, MARCEL WILLIAM JOEY LAFRAMBOISE, authorize Manulife Bank of Canada and Sovereigns Unified Finance Hub to credit/debit my chequing account #1815740 (Transit 05012 / Inst 540) for authorized payroll, direct deposits, automated sweeps, and interbank transfers under Payments Canada ACSS Rule H1 & Lynx RTGS clearing standards.`;
  const splitTerms = doc.splitTextToSize(terms, 180);
  doc.text(splitTerms, margin, y);
  y += (splitTerms.length * 4) + 12;

  // Signature Block
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('Authorized Signature:  Marcel William Joey Laframboise', margin, y);
  doc.text(`Date:  ${new Date().toLocaleDateString()}`, margin + 120, y);

  const outputPath = path.join(process.cwd(), 'MANULIFE_BANK_DIRECT_DEPOSIT_VOID_CHEQUE.pdf');
  doc.save(outputPath);

  console.log(`✅ Manulife Bank Void Cheque & PAD Form PDF generated at: ${outputPath}`);
  return outputPath;
}

if (process.argv[1] && process.argv[1].includes('generate-pad-pdf')) {
  generateManulifeBankPadPdf();
}
