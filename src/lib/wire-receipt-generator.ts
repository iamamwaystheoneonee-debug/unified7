/**
 * Application Transfer Tracking Summary Generator.
 * This is an application-generated document, not a bank-issued receipt or settlement confirmation.
 * Bank routing and beneficiary identifiers must come from an authenticated, transaction-specific source;
 * never hardcode personal or financial account details in this module.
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

  const safeTxId = String(details.txId || '').trim();
  if (!safeTxId || !String(details.clearingReference || '').trim() ||
      !Number.isFinite(details.amountCad) || details.amountCad <= 0 ||
      !Number.isFinite(details.amountUsd) || details.amountUsd <= 0 ||
      !Number.isFinite(details.exchangeRate) || details.exchangeRate <= 0 ||
      !String(details.timestamp || '').trim()) {
    throw new Error('INVALID_TRANSFER_TRACKING_SUMMARY_DETAILS');
  }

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
  addRow('Source of Funds', details.sourceOfFunds || 'Not supplied; not independently verified');
  addRow('Reason for Payment / Transfer', details.reasonForTransfer || 'Not supplied; not independently verified');
  addRow('External Settlement Status', 'NOT VERIFIED BY BANK OR PAYMENT RAIL');
  y += 2.5;

  // Section 2: Beneficiary & Client Account
  addHeader('2. BENEFICIARY & CLIENT ACCOUNT');
  addRow('Client Name / Beneficiary', details.accountHolder || 'Not supplied');
  addRow('Registered Owner Email', details.recipientEmail || 'Not supplied');
  addRow('Beneficiary Bank / Account', 'Not included in this summary');
  addRow('Account / Transit Identifiers', 'Not included in this summary');
  addRow('Reference / Further Credit To', 'Application tracking reference only');
  y += 2.5;

  // Section 3: Intermediary Wire Bank Routing
  addHeader('3. INTERMEDIARY WIRE BANK ROUTING');
  addRow('Bank ID Code', 'Not supplied by a verified provider response');
  addRow('Beneficiary Bank Name', 'Not supplied by a verified provider response');
  addRow('Beneficiary Bank Address', 'Not supplied by a verified provider response');
  addRow('Beneficiary Credit Account', 'Not included in this summary');
  addRow('Beneficiary Bank SWIFT Code', 'Not supplied by a verified provider response');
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
  // Cover every field rendered into this document. This is an unkeyed integrity
  // digest, not a signature, HMAC, or evidence of bank/rail settlement.
  const digestPayload = {
    txId: safeTxId,
    clearingReference: details.clearingReference,
    amountCad: details.amountCad,
    amountUsd: details.amountUsd,
    exchangeRate: details.exchangeRate,
    timestamp: details.timestamp,
    accountHolder: details.accountHolder || 'Not supplied',
    recipientEmail: details.recipientEmail || 'Not supplied',
    sourceOfFunds: details.sourceOfFunds || 'Not supplied; not independently verified',
    reasonForTransfer: details.reasonForTransfer || 'Not supplied; not independently verified'
  };
  const integrityDigest = crypto.createHash('sha256').update(JSON.stringify(digestPayload)).digest('hex');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`SHA-256 integrity digest (not an HMAC or bank signature): ${integrityDigest}`, margin, y);

  const safeFileId = safeTxId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
  const fileName = `RECEIPT_${safeFileId}.pdf`;
  const outputPath = path.join(process.cwd(), fileName);
  doc.save(outputPath);

  console.log(`[TRANSFER TRACKING] Application summary saved at: ${outputPath}`);
  return outputPath;
}
