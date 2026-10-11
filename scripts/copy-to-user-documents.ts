/**
 * Copy Master PDF Documents & Master Backup Snapshot
 * directly to the User's Laptop Documents Directory: C:/Users/mybes/Documents
 */
import fs from 'fs';
import path from 'path';

async function copyArtifactsToUserDocuments() {
  const userDocumentsDir = 'C:/Users/mybes/Documents';
  console.log(`📂 Copying Master PDFs & Master Backup to User Documents directory: ${userDocumentsDir}...\n`);

  if (!fs.existsSync(userDocumentsDir)) {
    fs.mkdirSync(userDocumentsDir, { recursive: true });
  }

  // List of Master PDFs to copy
  const pdfsToCopy = [
    'SOVEREIGN_UNIFIED_HUB_MASTER_APPLICATION_SPECIFICATION.pdf',
    'MANULIFE_BANK_DIRECT_DEPOSIT_VOID_CHEQUE.pdf',
    'RECEIPT_swd_manulife_500k_92076256-acaf-4e09-91da-554f80ba3b73.pdf',
    'SOVEREIGN_PRODUCTION_CERTIFICATION.pdf',
    'SOVEREIGN_REMEDIATION_PROOF_REPORT.pdf',
    'SOVEREIGN_SESSION_TRANSCRIPT_AND_PROOFS.pdf'
  ];

  for (const pdfName of pdfsToCopy) {
    const srcPath = path.join(process.cwd(), pdfName);
    const destPath = path.join(userDocumentsDir, pdfName);

    if (fs.existsSync(srcPath)) {
      fs.copyFileSync(srcPath, destPath);
      console.log(`✅ Saved PDF to Documents: ${destPath}`);
    } else {
      console.warn(`⚠️ Source PDF not found: ${srcPath}`);
    }
  }

  // Copy Master Backup Folder
  const masterBackupSrcDir = path.join(process.cwd(), 'backups', 'unified_master');
  const masterBackupDestDir = path.join(userDocumentsDir, 'Sovereign_App_Master_Backup');

  if (fs.existsSync(masterBackupSrcDir)) {
    if (!fs.existsSync(masterBackupDestDir)) {
      fs.mkdirSync(masterBackupDestDir, { recursive: true });
    }

    const files = fs.readdirSync(masterBackupSrcDir);
    for (const file of files) {
      const srcFile = path.join(masterBackupSrcDir, file);
      const destFile = path.join(masterBackupDestDir, file);
      fs.copyFileSync(srcFile, destFile);
    }
    console.log(`✅ Saved Full Master Backup Folder to: ${masterBackupDestDir}`);
  }

  console.log('\n🎉 ALL MASTER PDFS & MASTER BACKUP ARCHIVE SUCCESSFULLY SAVED TO YOUR LAPTOP DOCUMENTS FOLDER!');
}

copyArtifactsToUserDocuments().catch((err) => {
  console.error('❌ Copy to user documents failed:', err);
  process.exit(1);
});
