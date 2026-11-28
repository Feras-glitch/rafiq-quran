#!/usr/bin/env python3
"""Package the Windows desktop build of Rafiq Quran from this repository (review of 43d697f, A12).

The Electron runtime is not built here: it is taken from an official, checksum-pinned runtime folder (the 0.35 Windows package,
whose Rafiq-Quran.exe is Electron v45.0.0, SHA-256 pinned in native/desktop/build-0.35.json). The app is replaced with this
repository's dist/ and native/desktop/{main.cjs,policy.cjs,package.json}. The zip is deterministic: sorted entries, fixed
timestamps and permissions, so the same inputs always give the same bytes.

Integrity (review of 71ae8ef, N-A12-02): the whole input archive must match its pinned SHA-256 before anything is extracted, and every
runtime file extracted (all but resources/app) must match its pinned SHA-256 in native/desktop/windows-runtime-0.35.json; extra or missing
runtime files are refused. A changed DLL is refused even when Rafiq-Quran.exe is unchanged.

usage: python3 scripts/package_windows.py --runtime-zip Rafiq-Quran-0.35-win32-x64.zip --output out/ [--pin native/desktop/windows-runtime-0.35.json]
   or: python3 scripts/package_windows.py --electron-zip electron-v45.0.0-win32-x64.zip --output out/

Build 29: the official Electron v45.0.0 Windows zip from GitHub (electron/electron releases) is accepted in place of the 0.35 package. Its own
SHA-256 is pinned (officialElectronZipSha256, as in Electron's SHASUMS256.txt), electron.exe becomes Rafiq-Quran.exe, and every runtime file
must still match the same per-file pins: the 73 runtime files of the official zip are byte for byte those of the 0.35 package. Only README_AR.txt,
which this script writes anyway, is not in the official zip.
"""
from pathlib import Path
import argparse, hashlib, json, shutil, tempfile, zipfile

REPO = Path(__file__).resolve().parent.parent
FIXED = (2026, 1, 1, 0, 0, 0)

def sha(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1 << 20), b''):
            h.update(block)
    return h.hexdigest()

def main():
    p = argparse.ArgumentParser()
    src = p.add_mutually_exclusive_group(required=True)
    src.add_argument('--runtime-zip', type=Path, help='official Windows runtime package (Rafiq-Quran-0.35-win32-x64.zip)')
    src.add_argument('--electron-zip', type=Path, help='official electron-v45.0.0-win32-x64.zip from github.com/electron/electron/releases')
    p.add_argument('--output', required=True, type=Path)
    p.add_argument('--pin', type=Path, default=REPO / 'native/desktop/windows-runtime-0.35.json', help='pinned runtime archive and per-file hashes')
    a = p.parse_args()
    pin = json.loads((REPO / 'native/desktop/build-0.35.json').read_text())['platforms']['win32-x64']
    version = '.'.join(json.loads((REPO / 'native/desktop/package.json').read_text())['version'].split('.')[:2])
    a.output.mkdir(parents=True, exist_ok=True)
    runtime = json.loads(a.pin.read_text())
    official = a.electron_zip is not None
    archive = sha(a.electron_zip if official else a.runtime_zip)
    want = runtime['officialElectronZipSha256'] if official else runtime['archiveSha256']
    if archive != want:
        raise SystemExit(f'runtime archive changed: {archive} != {want}')
    with tempfile.TemporaryDirectory() as tmp:
        if official:
            base = Path(tmp) / 'runtime'
            with zipfile.ZipFile(a.electron_zip) as z:
                for info in z.infolist():
                    assert not info.filename.startswith('/') and '..' not in Path(info.filename).parts
                z.extractall(base)
            (base / 'electron.exe').rename(base / 'Rafiq-Quran.exe')
        else:
            with zipfile.ZipFile(a.runtime_zip) as z:
                z.extractall(tmp)
            base = next(Path(tmp).glob('*/Rafiq-Quran.exe')).parent
        exe = sha(base / 'Rafiq-Quran.exe')
        if exe != pin['executableSha256']:
            raise SystemExit(f'Electron runtime changed: {exe} != {pin["executableSha256"]}')
        found = {str(f.relative_to(base)).replace('\\', '/'): f for f in base.rglob('*') if f.is_file() and not str(f.relative_to(base)).replace('\\', '/').startswith('resources/app/')}
        expected = {k: v for k, v in runtime['runtimeFiles'].items() if not (official and k == 'README_AR.txt')}
        if set(found) != set(expected):
            raise SystemExit(f'runtime files differ: missing {sorted(set(expected) - set(found))[:5]}, extra {sorted(set(found) - set(expected))[:5]}')
        for rel, f in found.items():
            if sha(f) != expected[rel]:
                raise SystemExit(f'runtime file changed: {rel}')
        app = base / 'resources/app'
        shutil.rmtree(app, ignore_errors=True)  # the official Electron zip has no resources/app
        app.mkdir(parents=True)
        shutil.copytree(REPO / 'dist', app / 'dist')
        for name in ['main.cjs', 'policy.cjs', 'package.json']:
            shutil.copyfile(REPO / 'native/desktop' / name, app / name)
        (base / 'README_AR.txt').write_text('رفيق القرآن ' + version + '\nاحتفظ بمجلد ويندوز كاملًا. الحسابات منفصلة بين المنصات؛ انقل ملفات التعلم ووثّق بطاقة المعلم. لا تحذف بيانات الحساب عند التحديث.\n', encoding='utf-8')
        root = f'Rafiq-Quran-{version}-win32-x64'
        dest = a.output / f'{root}.zip'
        files = sorted(f for f in base.rglob('*') if f.is_file() and not any(part.startswith('.') for part in f.relative_to(base).parts))
        with zipfile.ZipFile(dest, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
            for f in files:
                info = zipfile.ZipInfo(str(Path(root) / f.relative_to(base)).replace('\\', '/'), FIXED)
                info.compress_type = zipfile.ZIP_DEFLATED
                info.external_attr = 0o644 << 16
                z.writestr(info, f.read_bytes(), compresslevel=6)
        with zipfile.ZipFile(dest) as z:
            assert z.testzip() is None
        manifest = {'package': dest.name, 'sha256': sha(dest), 'bytes': dest.stat().st_size, 'runtimeArchiveSha256': archive, 'electronExecutableSha256': exe,
                    'electronVersion': json.loads((REPO / 'native/desktop/build-0.35.json').read_text())['electronVersion'],
                    'appFiles': {str(f.relative_to(app)): sha(f) for f in sorted(app.rglob('*')) if f.is_file()}}
        (a.output / f'{root}.manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=1))
        print(dest, manifest['sha256'], manifest['bytes'])

if __name__ == '__main__':
    main()
