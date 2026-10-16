/**
 * Application Transfer Tracking Summary Generator
 * This document records application-supplied details and is not a bank-issued receipt or settlement confirmation.
 * 1. Bank ID code: 00300002
 * 2. Beneficiary bank name: Royal Bank of Canada
 * 3. Beneficiary bank address: MAIN BR-TORONTO 200 BAY ST-MAIN FLR TORONTO ON M5J 2J5
 * 4. Beneficiary credit account: 1183326
 * 5. Beneficiary account name: MANULIFE BANK OF CANADA 500 KING ST N WATERLOO ONTARIO N2J4C6
 * 6. Beneficiary bank Swift code: ROYCCAT2
 * 7. Reason for payment/transfer: Personal Treasury Settlement & Cashout
 * 8. Reference/Further Credit to: MARCEL WILLIAM JOEY LAFRAMBOISE (Account #1815740 at Manulife Bank)
 * 9. Transfer amount & Date of wire
 * 10. Source of funds: Sovereign Treasury Reserve & Cash Vault
 */
import { jsPDF } from 'jspdf';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export interface WireReceiptDetails {
  txId: string;
  clearingReference: string;
  amountCad: number;
  amountUsd: number;
  exchangeRate: number;
  timestamp: string;
  accountHolder: string;
  recipientEmail: string;
  sourceOfFunds?: string;
  reasonForTransfer?: string;
}

export function generateWireTransferReceiptPdf(details: WireReceiptDetails): string {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const margin = 15;
  let y = 15;

  // Title Banner
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, 210, 36, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(245, 158, 11); // amber-500
  doc.text('APPLICATION TRANSFER TRACKING SUMMARY', margin, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(148, 163, 184);
  doc.text('NOT A BANK-ISSUED OR LYNX SETTLEMENT RECEIPT', margin, 22);

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(`Tracking Ref: ${details.clearingReference} | Date of Wire: ${details.timestamp}`, margin, 30);

  y = 44;

  const addHeader = (text: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(0, 82, 255); // Sovereign Blue
    doc.text(text, margin, y);
    y += 4.5;
    doc.setLineWidth(0.3);
    doc.setDrawColor(0, 82, 255);
    doc.line(margin, y, 210 - margin, y);
    y += 6.5;
  };

  const addRow = (label: string, val: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(label + ':', margin, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(val, margin + 62, y);
    y += 5.2;
  };

  // Section 1: Wire Transfer & Settlement Parameters
  addHeader('1. WIRE TRANSFER & SETTLEMENT PARAMETERS');
  addRow('Transaction Tracking ID', details.txId);
  addRow('Application Tracking Reference (not a Lynx PCRN)', details.clearingReference);
  addRow('Transfer Amount (CAD)', `$${details.amountCad.toLocaleString('en-US', { minimumFractionDigits: 2 })} CAD`);
  addRow('USD Equivalent Debited', `$${details.amountUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })} USD`);
  addRow('Exchange Rate Applied', `1 USD = ${details.exchangeRate.toFixed(4)} CAD`);
  addRow('Application Record Timestamp', details.timestamp);
  addRow('Source of Funds', details.sourceOfFunds || 'Sovereign Treasury Reserve & Liquid Cash Pool');
  addRow('Reason for Payment / Transfer', details.reasonForTransfer || 'Personal Interbank Settlement & Treasury Cashout');
  addRow('External Settlement Status', 'NOT VERIFIED BY BANK OR PAYMENT RAIL');
  y += 2.5;

  // Section 2: Beneficiary & Client Account
  addHeader('2. BENEFICIARY & CLIENT ACCOUNT AT MANULIFE BANK');
  addRow('Client Name / Beneficiary', details.accountHolder);
  addRow('Registered Owner Email', details.recipientEmail);
  addRow('Beneficiary Account Name', 'MANULIFE BANK OF CANADA 500 KING ST N WATERLOO ONTARIO N2J4C6');
  addRow('Manulife Account Number', '1815740');
  addRow('Branch Transit Number', '05012');
  addRow('Financial Institution Number', '540');
  addRow('Cheque Sequence Number', '028');
  addRow('Reference / Further Credit To', `${details.accountHolder} (Account #1815740 at Manulife Bank)`);
  y += 2.5;

  // Section 3: Intermediary Wire Bank Routing (Royal Bank of Canada)
  addHeader('3. INTERMEDIARY BENEFICIARY BANK ROUTING (ROYAL BANK OF CANADA)');
  addRow('Bank ID Code', '00300002');
  addRow('Beneficiary Bank Name', 'Royal Bank of Canada');
  addRow('Beneficiary Bank Address', 'MAIN BR-TORONTO 200 BAY ST-MAIN FLR TORONTO ON M5J 2J5');
  addRow('Beneficiary Credit Account', '1183326');
  addRow('Beneficiary Bank SWIFT Code', 'ROYCCAT2');
  y += 2.5;

  // Section 4: Manulife Bank Document Submission Instructions
  addHeader('4. MANULIFE BANK ONLINE DOCUMENT UPLOAD INSTRUCTIONS');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  const instructions = `This application-generated summary records details supplied to the application. It is not proof that a payment was submitted, settled through Lynx, or credited to a beneficiary account. The application tracking reference is not an official Lynx Payment Confirmation Reference Number (PCRN) unless independently issued and confirmed by the participating financial institution. Contact the sending or receiving bank for its official transfer trace and any applicable PCRN.`;
  const splitInst = doc.splitTextToSize(instructions, 180);
  doc.text(splitInst, margin, y);
  y += (splitInst.length * 3.8) + 6;

  // Cryptographic Seal
  const signaturePayload = `${details.txId}:${details.clearingReference}:${details.amountCad}:${details.timestamp}`;
  const integrityDigest = crypto.createHash('sha256').update(signaturePayload).digest('hex');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`SHA-256 integrity digest (not an HMAC or bank signature): ${integrityDigest}`, margin, y);

  const fileName = `RECEIPT_${details.txId}.pdf`;
  const outputPath = path.join(process.cwd(), fileName);
  doc.save(outputPath);

  console.log(`[TRANSFER TRACKING] Application summary saved at: ${outputPath}`);
  return outputPath;
}
