import base64
import hashlib
import importlib.util
import io
import json
import os
import subprocess
import sys
import tarfile
import tempfile
import unittest
import zipfile
from pathlib import Path

SCRIPT = Path(__file__).with_name('inspect-recovery-sources.py')
spec = importlib.util.spec_from_file_location('inspect_recovery_sources', SCRIPT)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

def fixture():
    return {
        'users': [{'id': 'fixture-owner', 'email': 'fixture@example.invalid',
                   'salt': 'private-salt-test', 'passwordHash': 'private-hash-test',
                   'twoFactorEnabled': True, 'twoFactorSecret': 'private-mfa-test'}],
        'wallets': [{'id':'fixture-wallet','userId':'fixture-owner','address':'fixture-address','balance':0}],
        'accounts': [{},{},{}],
        'assets': [{'ownerId':'fixture-owner','walletAddress':'fixture-address'} for _ in range(3389)],
        'transactions': [], 'auditLogs': [], 'yieldDestinations': [], 'owner': {'id':'fixture-owner'},
    }

class RecoveryInspectionTests(unittest.TestCase):
    def test_shape_complete_is_not_authority(self):
        r = mod.inspect_bytes(json.dumps(fixture()).encode())
        self.assertEqual(r['classification'], 'DECEMBER_SHAPE_COMPLETE_UNVERIFIED')
        self.assertEqual(r['blockers'], [])
        self.assertEqual(r['counts']['assets'], 3389)

    def test_inventory_missing_credentials_balance(self):
        x = fixture()
        del x['users'][0]['salt'], x['users'][0]['passwordHash'], x['wallets'][0]['balance']
        r = mod.inspect_bytes(json.dumps(x).encode())
        self.assertEqual(r['classification'], 'DECEMBER_INVENTORY_INCOMPLETE')
        self.assertIn('CREDENTIALS_INCOMPLETE', r['blockers'])
        self.assertIn('WALLET_BALANCE_MISSING_OR_INVALID', r['blockers'])

    def test_mfa_and_links_missing(self):
        x=fixture()
        del x['users'][0]['twoFactorSecret']
        x['wallets'][0]['userId']='different'
        x['assets'][1]['ownerId']='different'
        r=mod.inspect_bytes(json.dumps(x).encode())
        self.assertIn('MFA_METADATA_INCOMPLETE',r['blockers'])
        self.assertIn('WALLET_OWNER_MISMATCH',r['blockers'])
        self.assertIn('ASSET_OWNER_LINK_MISMATCH',r['blockers'])

    def test_invalid_json_and_duplicate_keys(self):
        self.assertEqual(mod.inspect_bytes(b'{"users":[],"users":[]}')['classification'],'INVALID_OR_UNRECOGNIZED')
        self.assertEqual(mod.inspect_bytes(b'{"users":NaN}')['classification'],'INVALID_OR_UNRECOGNIZED')

    def test_envelope_only(self):
        ciphertext=base64.b64encode(b'x'*97).decode()
        e={'format':'unified7-encrypted-ledger-v1','ciphertext':ciphertext,'sha256':hashlib.sha256(ciphertext.encode()).hexdigest()}
        self.assertEqual(mod.inspect_bytes(json.dumps(e).encode())['classification'],'ENVELOPE_CHECKSUM_MATCH_UNVERIFIED')
        e['sha256']='0'*64
        self.assertEqual(mod.inspect_bytes(json.dumps(e).encode())['classification'],'ENVELOPE_CHECKSUM_MISMATCH')
        self.assertEqual(mod.inspect_bytes(ciphertext.encode())['classification'],'OPAQUE_CIPHERTEXT_UNVERIFIED')

    def test_archive_reads_only_ledger_members(self):
        with tempfile.TemporaryDirectory() as root:
            p=Path(root)/'unified7-ledger-fixture.tar.gz'
            data=json.dumps(fixture()).encode()
            with tarfile.open(p,'w:gz') as t:
                for name, payload in [('src/db/database.json',data),('private-key.json',b'private-do-not-print')]:
                    item=tarfile.TarInfo(name);item.size=len(payload);t.addfile(item,io.BytesIO(payload))
            rows=list(mod.inspect_file(p))
            self.assertEqual(len(rows),1)
            self.assertEqual(rows[0]['classification'],'DECEMBER_SHAPE_COMPLETE_UNVERIFIED')
            self.assertIn('src/db/database.json',rows[0]['source'])
            self.assertEqual(len(list(Path(root).iterdir())),1)

    def test_zip_traversal(self):
        with tempfile.TemporaryDirectory() as root:
            nested=Path(root)/'nested';nested.mkdir()
            p=nested/'unified7-backup.zip'
            with zipfile.ZipFile(p,'w') as z:
                z.writestr('../database.json',json.dumps(fixture()))
                z.writestr('src/db/database.json',json.dumps(fixture()))
            rows=list(mod.inspect_file(p))
            self.assertEqual(len(rows),1)
            self.assertEqual(rows[0]['classification'],'DECEMBER_SHAPE_COMPLETE_UNVERIFIED')
            self.assertFalse((Path(root)/'database.json').exists())

    def test_cli_does_not_print_sensitive_fields(self):
        with tempfile.TemporaryDirectory() as root:
            p=Path(root)/'database.json';p.write_text(json.dumps(fixture()))
            cmd=subprocess.run([sys.executable,str(SCRIPT),root],capture_output=True,text=True,check=True)
            self.assertIn('DECEMBER_SHAPE_COMPLETE_UNVERIFIED',cmd.stdout)
            for secret in ['private-salt-test','private-hash-test','private-mfa-test','fixture@example.invalid','fixture-address']:
                self.assertNotIn(secret,cmd.stdout+cmd.stderr)
            self.assertNotIn('private-hash-test',cmd.stderr)

    def test_duplicate_tar_member_rejected_entirely(self):
        with tempfile.TemporaryDirectory() as root:
            p=Path(root)/'unified7-ledger-duplicate.tar.gz'
            data=json.dumps(fixture()).encode()
            with tarfile.open(p,'w:gz') as t:
                for _ in range(2):
                    item=tarfile.TarInfo('src/db/database.json');item.size=len(data);t.addfile(item,io.BytesIO(data))
            rows=list(mod.inspect_file(p))
            self.assertEqual(len(rows),1)
            self.assertEqual(rows[0]['classification'],'UNREADABLE_OR_TOO_LARGE')

    def test_archive_total_bound(self):
        with tempfile.TemporaryDirectory() as root:
            p=Path(root)/'unified7-backup.zip'
            with zipfile.ZipFile(p,'w') as z:
                z.writestr('a/database.json',b'x'*26)
                z.writestr('b/database.json',b'x'*26)
            original=mod.MAX_ARCHIVE
            try:
                # Read the archive directly so the compressed-file bound is not
                # what triggers this test.
                mod.MAX_ARCHIVE=50
                with self.assertRaises(ValueError):
                    list(mod.inspect_archive(p.read_bytes(),p.name))
            finally:
                mod.MAX_ARCHIVE=original

    def test_original_backup_names_are_discovered(self):
        with tempfile.TemporaryDirectory() as root:
            backup = Path(root)/'backups'; backup.mkdir()
            normal = backup/'ledger_db_backup_2026-12-16T08-20-51-786Z-19751.bin'
            temporary = backup/'ledger_db_backup_2026-12-16T08-20-51-786Z-19751.bin.tmp'
            normal.write_bytes(base64.b64encode(b'x'*97))
            temporary.write_text(json.dumps(fixture()))
            self.assertEqual(set(mod.discover(Path(root))), {normal, temporary})
            nr=list(mod.inspect_file(normal))[0]
            self.assertEqual(nr['classification'],'OPAQUE_CIPHERTEXT_UNVERIFIED')
            tr=list(mod.inspect_file(temporary))[0]
            self.assertEqual(tr['classification'],'TEMPORARY_SOURCE_LEAD')
            self.assertEqual(tr['sourceClassification'],'DECEMBER_SHAPE_COMPLETE_UNVERIFIED')
            self.assertIn('TEMPORARY_BACKUP_NOT_AUTHORITATIVE',tr['blockers'])
            self.assertFalse(tr['restoreAuthorized'])

    def test_temporary_backup_archive_member(self):
        with tempfile.TemporaryDirectory() as root:
            p=Path(root)/'unified7-backup.zip'
            with zipfile.ZipFile(p,'w') as z:
                z.writestr('backups/ledger_db_backup_2026-12-16.bin.tmp',json.dumps(fixture()))
            rows=list(mod.inspect_file(p))
            self.assertEqual(len(rows),1)
            self.assertEqual(rows[0]['classification'],'TEMPORARY_SOURCE_LEAD')

    def test_missing_source_marks_scan_incomplete(self):
        with tempfile.TemporaryDirectory() as root:
            r=subprocess.run([sys.executable,str(SCRIPT),str(Path(root)/'missing.json')],capture_output=True,text=True)
            self.assertEqual(r.returncode,2)
            self.assertTrue(json.loads(r.stdout.splitlines()[-1])['scanIncomplete'])

    def test_symlink_not_followed(self):
        with tempfile.TemporaryDirectory() as root:
            p=Path(root)/'other.json';p.write_text(json.dumps(fixture()))
            link=Path(root)/'database.json';link.symlink_to(p)
            rows=list(mod.inspect_file(link))
            self.assertEqual(rows[0]['classification'],'UNREADABLE_OR_TOO_LARGE')
            self.assertEqual(list(mod.discover(Path(root))),[])

if __name__ == '__main__':
    unittest.main()
