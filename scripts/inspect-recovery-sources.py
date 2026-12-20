#!/usr/bin/env python3
"""Read-only recovery source triage; never decrypts, writes, or authorizes a restore."""
import base64
import binascii
import gzip
import hashlib
import io
import json
import math
import os
from pathlib import Path, PurePosixPath
import re
import stat
import sys
import tarfile
import zipfile
import zlib

MAX_FILE = 32 * 1024 * 1024
MAX_ARCHIVE = 64 * 1024 * 1024
MAX_MEMBERS = 4096
MAX_DISCOVERY = 25000
MAX_CANDIDATES = 200
PROFILE = {'users': 1, 'wallets': 1, 'accounts': 3, 'assets': 3389, 'transactions': 0, 'auditLogs': 0}
SKIP_DIRS = {'.git', 'node_modules', '.cache', '__pycache__', 'dist', 'build'}
FILE_PATTERN = re.compile(r'^(?:database(?:[-_.][\w.-]+)?\.json(?:\.recovered|\.enc)?|database\.enc|december02\.json|candidate(?:\.archive\.json|\.enc)|ledger_db_backup_[\w.-]+\.bin(?:\.tmp)?)$', re.I)
ARCHIVE_PATTERN = re.compile(r'^(?:unified7|sovereign)[\w.-]*(?:ledger|backup|recovery)[\w.-]*\.(?:tar\.gz|tgz|tar|zip)$', re.I)

def is_candidate(name):
    return bool(FILE_PATTERN.fullmatch(name) or ARCHIVE_PATTERN.fullmatch(name))

def no_duplicate(pairs):
    out = {}
    for key, value in pairs:
        if key in out:
            raise ValueError('duplicate-key')
        out[key] = value
    return out

def invalid_constant(_):
    raise ValueError('nonfinite-number')

def parse(data):
    return json.loads(data.decode('utf-8'), object_pairs_hook=no_duplicate, parse_constant=invalid_constant)

def nonblank(value):
    return isinstance(value, str) and bool(value.strip())

def finite_number(value):
    return type(value) in (int, float) and (type(value) is int or math.isfinite(value))

def opaque_ciphertext(value):
    if not isinstance(value, str):
        return False
    try:
        return len(base64.b64decode(value, validate=True)) > 96
    except (ValueError, binascii.Error):
        return False

def report(classification, blockers=(), **details):
    return {'classification': classification, 'blockers': list(blockers), **details, 'restoreAuthorized': False}

def inspect_bytes(data):
    if len(data) > MAX_FILE:
        return report('UNREADABLE_OR_TOO_LARGE')
    try:
        state = parse(data)
    except (UnicodeError, ValueError, RecursionError):
        try:
            if opaque_ciphertext(data.decode('ascii')):
                return report('OPAQUE_CIPHERTEXT_UNVERIFIED', ['ORIGINAL_KEY_AND_TRUSTED_DIGEST_REQUIRED'])
        except UnicodeError:
            pass
        return report('INVALID_OR_UNRECOGNIZED')
    if not isinstance(state, dict):
        return report('INVALID_OR_UNRECOGNIZED')
    if state.get('format') == 'unified7-encrypted-ledger-v1':
        cipher, digest = state.get('ciphertext'), state.get('sha256')
        if not opaque_ciphertext(cipher) or not isinstance(digest, str) or not re.fullmatch(r'[a-f0-9]{64}', digest):
            return report('INVALID_ENCRYPTED_ENVELOPE')
        if hashlib.sha256(cipher.encode('ascii')).hexdigest() != digest:
            return report('ENVELOPE_CHECKSUM_MISMATCH')
        return report('ENVELOPE_CHECKSUM_MATCH_UNVERIFIED', ['ORIGINAL_KEY_AND_TRUSTED_DIGEST_REQUIRED'])
    counts = {k: len(state[k]) if isinstance(state.get(k), list) else None for k in PROFILE}
    if not any(v is not None for v in counts.values()):
        return report('INVALID_OR_UNRECOGNIZED')
    blocks = []
    profile_match = counts == PROFILE
    if not profile_match:
        blocks.append('DECEMBER_PROFILE_MISMATCH')
    user = state['users'][0] if counts['users'] == 1 and isinstance(state['users'][0], dict) else {}
    wallet = state['wallets'][0] if counts['wallets'] == 1 and isinstance(state['wallets'][0], dict) else {}
    if not nonblank(user.get('id')) or not nonblank(user.get('email')):
        blocks.append('USER_IDENTITY_INCOMPLETE')
    if not all(nonblank(user.get(key)) for key in ('salt','passwordHash')):
        blocks.append('CREDENTIALS_INCOMPLETE')
    if user.get('twoFactorEnabled') and not nonblank(user.get('twoFactorSecret')):
        blocks.append('MFA_METADATA_INCOMPLETE')
    if not nonblank(wallet.get('id')) or not nonblank(wallet.get('address')) or not nonblank(user.get('id')) or wallet.get('userId') != user.get('id'):
        blocks.append('WALLET_OWNER_MISMATCH')
    if not finite_number(wallet.get('balance')):
        blocks.append('WALLET_BALANCE_MISSING_OR_INVALID')
    if not isinstance(state.get('owner'), dict) or not state['owner']:
        blocks.append('OWNER_INCOMPLETE')
    if not isinstance(state.get('yieldDestinations'), list):
        blocks.append('YIELD_DESTINATIONS_MISSING')
    if counts['assets'] is not None:
        assets = state['assets']
        if not nonblank(user.get('id')) or any(not isinstance(a, dict) or a.get('ownerId') != user.get('id') for a in assets):
            blocks.append('ASSET_OWNER_LINK_MISMATCH')
        address = wallet.get('address')
        if not nonblank(address) or any(not isinstance(a, dict) or not nonblank(a.get('walletAddress')) or a['walletAddress'].lower() != address.lower() for a in assets):
            blocks.append('ASSET_WALLET_LINK_MISMATCH')
    classification = 'DECEMBER_SHAPE_COMPLETE_UNVERIFIED' if not blocks else ('DECEMBER_INVENTORY_INCOMPLETE' if profile_match else 'OTHER_LEDGER_PROFILE')
    return report(classification, blocks, counts=counts)

def limited_read(file, max_size):
    data = file.read(max_size + 1)
    if len(data) > max_size:
        raise ValueError('size-limit')
    return data

def read_regular(path, limit):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as f:
        s = os.fstat(f.fileno())
        if not stat.S_ISREG(s.st_mode) or s.st_size > limit:
            raise ValueError('not-bounded-regular-file')
        return limited_read(f, limit)

def safe_member(name):
    p = PurePosixPath(name)
    return not p.is_absolute() and '..' not in p.parts and '\\' not in name and bool(FILE_PATTERN.fullmatch(p.name))

def inspect_archive(raw, name):
    selected_bytes = 0
    if name.lower().endswith('.zip'):
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            members = z.infolist()
            if len(members) > MAX_MEMBERS:
                raise ValueError('member-count-limit')
            seen = set()
            for m in members:
                if not safe_member(m.filename) or m.is_dir() or stat.S_ISLNK(m.external_attr >> 16):
                    continue
                if m.filename in seen:
                    raise ValueError('duplicate-member')
                seen.add(m.filename)
                selected_bytes += m.file_size
                if selected_bytes > MAX_ARCHIVE:
                    raise ValueError('archive-expanded-limit')
                if m.file_size > MAX_FILE:
                    yield m.filename, report('UNREADABLE_OR_TOO_LARGE')
                else:
                    with z.open(m) as f:
                        yield m.filename, inspect_bytes(limited_read(f, MAX_FILE))
    else:
        if name.lower().endswith(('.tgz','.tar.gz')):
            with gzip.GzipFile(fileobj=io.BytesIO(raw)) as gz:
                raw = limited_read(gz, MAX_ARCHIVE)
        with tarfile.open(fileobj=io.BytesIO(raw), mode='r:') as t:
            seen = set()
            for i, m in enumerate(t):
                if i >= MAX_MEMBERS:
                    raise ValueError('member-count-limit')
                if not safe_member(m.name) or not m.isfile():
                    continue
                if m.name in seen:
                    raise ValueError('duplicate-member')
                seen.add(m.name)
                if m.size > MAX_FILE:
                    yield m.name, report('UNREADABLE_OR_TOO_LARGE')
                else:
                    with t.extractfile(m) as f:
                        yield m.name, inspect_bytes(limited_read(f, MAX_FILE))

def annotate_source(name, result):
    # Legacy atomic-write temp files can be truncated or never promoted. Even
    # if their bytes parse, report them only as leads and preserve the inner
    # classification. The caller must never treat a temp file as authoritative.
    if name.lower().endswith('.tmp') and result['classification'] != 'UNREADABLE_OR_TOO_LARGE':
        result = {**result,
                  'sourceClassification': result['classification'],
                  'classification': 'TEMPORARY_SOURCE_LEAD',
                  'blockers': [*result['blockers'], 'TEMPORARY_BACKUP_NOT_AUTHORITATIVE']}
    return result

def inspect_file(path):
    name = path.name.lower()
    is_archive = name.endswith(('.zip','.tar.gz','.tgz','.tar'))
    try:
        raw = read_regular(path, MAX_ARCHIVE if is_archive else MAX_FILE)
        if is_archive:
            # Materialize only aggregate reports before emitting them, so duplicate
            # or malformed archive members cannot yield a deceptive partial success.
            rows = list(inspect_archive(raw, name))
            if not rows:
                yield {'source': str(path), **report('NO_LEDGER_MEMBER_FOUND')}
            for member, result in rows:
                yield {'source': str(path)+'::'+member, **annotate_source(member, result)}
        else:
            yield {'source': str(path), **annotate_source(name, inspect_bytes(raw))}
    except (OSError, ValueError, RuntimeError, EOFError, tarfile.TarError, zipfile.BadZipFile, zlib.error, RecursionError):
        yield {'source': str(path), **report('UNREADABLE_OR_TOO_LARGE')}

def discover(root):
    if root.is_symlink() or not root.is_dir():
        yield root
        return
    entries = candidates = 0
    def onerror(_):
        raise ValueError('scan-incomplete')
    for current, dirs, files in os.walk(root, followlinks=False, onerror=onerror):
        entries += len(dirs) + len(files)
        if entries > MAX_DISCOVERY:
            raise ValueError('scan-limit')
        dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS and not (Path(current)/d).is_symlink())
        for name in sorted(files):
            path = Path(current)/name
            if not is_candidate(name) or path.is_symlink():
                continue
            candidates += 1
            if candidates > MAX_CANDIDATES:
                raise ValueError('candidate-limit')
            yield path

def main(args):
    if not args:
        print('Usage: python3 scripts/inspect-recovery-sources.py FILE_OR_DIRECTORY [...]', file=sys.stderr)
        return 2
    examined = 0
    incomplete = False
    for name in args:
        try:
            for path in discover(Path(name).expanduser()):
                for row in inspect_file(path):
                    examined += 1
                    if row['classification'] == 'UNREADABLE_OR_TOO_LARGE':
                        incomplete = True
                    print(json.dumps(row, ensure_ascii=True))
        except (OSError, ValueError):
            incomplete = True
            print(json.dumps({'source': name, **report('SCAN_INCOMPLETE_OR_LIMIT_REACHED')}))
    print(json.dumps({'examined': examined, 'scanIncomplete': incomplete, 'restoreAuthorized': False}))
    return 2 if incomplete else 0

if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
