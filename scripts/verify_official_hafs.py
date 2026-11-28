#!/usr/bin/env python3
"""Inspect the exact publisher-pinned Hafs archive; never install or rewrite text.

Usage: python3 scripts/verify_official_hafs.py PACKAGE.zip [--output REPORT.json]
Exit 0 means publisher checksum and archive integrity match, NOT a scholarly
review or approval for replacing the app's existing word/line edition.
"""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import zipfile

ROOT = Path(__file__).resolve().parent.parent
PIN = ROOT / 'dist/data/official-hafs-audit.json'


def inspect_archive(path, expected_sha256):
    path = Path(path)
    if path.stat().st_size > 100 * 1024 * 1024:
        raise ValueError('Archive exceeds the 100 MiB audit limit')
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest.lower() != expected_sha256.lower():
        raise ValueError('Publisher SHA-256 mismatch: ' + digest)
    with zipfile.ZipFile(path) as archive:
        members = archive.infolist()
        if len(members) > 2000 or sum(m.file_size for m in members) > 250 * 1024 * 1024:
            raise ValueError('Archive inventory exceeds audit limits')
        names = set()
        for member in members:
            name = member.filename.replace('\\', '/')
            if PurePosixPath(name).is_absolute() or '..' in PurePosixPath(name).parts or ':' in name:
                raise ValueError('Unsafe archive member name')
            if name in names:
                raise ValueError('Duplicate archive member name')
            names.add(name)
            if member.flag_bits & 1:
                raise ValueError('Encrypted archive member')
        bad = archive.testzip()
        if bad:
            raise ValueError('CRC failed: ' + bad)
        inventory = [{'name': m.filename, 'bytes': m.file_size,
                      'sha256': hashlib.sha256(archive.read(m)).hexdigest()}
                     for m in members if not m.is_dir()]
    return {'publisherChecksumMatched': True, 'archiveSha256': digest,
            'inventory': inventory, 'installed': False,
            'textFontLayoutComparison': 'pending', 'specialistReview': 'pending'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    pin = json.loads(PIN.read_text())['target']
    try:
        report = inspect_archive(args.archive, pin['sha256'])
    except (OSError, ValueError, zipfile.BadZipFile, RuntimeError) as error:
        parser.exit(1, str(error) + '\n')
    report['target'] = pin
    output = json.dumps(report, ensure_ascii=False, indent=2) + '\n'
    if args.output:
        args.output.write_text(output)
    else:
        print(output, end='')


if __name__ == '__main__':
    main()
