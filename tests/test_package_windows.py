#!/usr/bin/env python3
"""N-A12-02 (review of 71ae8ef): package_windows.py accepts the pinned runtime and refuses a runtime whose DLL changed while
Rafiq-Quran.exe still matches. Synthetic runtime archives; the real pin file is not touched.
usage: python3 tests/test_package_windows.py   (exit code 0 = all passed)"""
import hashlib, json, subprocess, sys, tempfile, zipfile
from pathlib import Path
REPO = Path(__file__).resolve().parent.parent
EXE = json.loads((REPO / 'native/desktop/build-0.35.json').read_text())['platforms']['win32-x64']['executableSha256']
def run(*args):
    return subprocess.run([sys.executable, str(REPO / 'scripts/package_windows.py'), *map(str, args)], capture_output=True, text=True)
def archive(path, files):
    with zipfile.ZipFile(path, 'w') as z:
        for name, data in files.items():
            z.writestr('Rafiq-Quran-0.35-win32-x64/' + name, data)
def pin_for(path, files, out):
    out.write_text(json.dumps({'archiveSha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'runtimeFiles': {n: hashlib.sha256(d).hexdigest() for n, d in files.items() if not n.startswith('resources/app/')}}))
failures = []
def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + (' :: ' + detail[-300:] if detail and not ok else ''))
    if not ok: failures.append(name)
with tempfile.TemporaryDirectory() as t:
    t = Path(t)
    # the executable must match the real pin, so the synthetic one is built to the same bytes only if available: use the real exe from the real archive when present
    real = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    if real and real.exists():
        with zipfile.ZipFile(real) as z:
            exe = z.read(next(n for n in z.namelist() if n.endswith('/Rafiq-Quran.exe')))
    else:
        exe = None
    if exe is None or hashlib.sha256(exe).hexdigest() != EXE:
        print('SKIP needs the official runtime archive as the first argument (to take Rafiq-Quran.exe with its pinned hash)'); sys.exit(2)
    good = {'Rafiq-Quran.exe': exe, 'ffmpeg.dll': b'original dll', 'resources/app/package.json': b'{}'}
    a = t / 'good.zip'; archive(a, good); pin = t / 'pin.json'; pin_for(a, good, pin)
    r = run('--runtime-zip', a, '--output', t / 'out-good', '--pin', pin)
    check('the pinned runtime is accepted', r.returncode == 0, r.stderr + r.stdout)
    bad = dict(good); bad['ffmpeg.dll'] = b'changed dll'
    b = t / 'bad.zip'; archive(b, bad)
    r = run('--runtime-zip', b, '--output', t / 'out-bad', '--pin', pin)
    check('a changed DLL with an unchanged EXE is refused (archive hash)', r.returncode != 0 and 'runtime archive changed' in (r.stderr + r.stdout), r.stderr + r.stdout)
    check('nothing is produced for the refused input', not (t / 'out-bad').exists() or not any((t / 'out-bad').iterdir()))
    # same archive hash cannot change, so the per-file check is proven with a pin whose archive hash matches the changed archive
    pin2 = t / 'pin2.json'; p2 = json.loads(pin.read_text()); p2['archiveSha256'] = hashlib.sha256(b.read_bytes()).hexdigest(); pin2.write_text(json.dumps(p2))
    r = run('--runtime-zip', b, '--output', t / 'out-bad2', '--pin', pin2)
    check('the per-file check refuses the changed DLL on its own', r.returncode != 0 and 'runtime file changed: ffmpeg.dll' in (r.stderr + r.stdout), r.stderr + r.stdout)
    extra = dict(good); extra['injected.dll'] = b'x'; c = t / 'extra.zip'; archive(c, extra)
    pin3 = t / 'pin3.json'; p3 = json.loads(pin.read_text()); p3['archiveSha256'] = hashlib.sha256(c.read_bytes()).hexdigest(); pin3.write_text(json.dumps(p3))
    r = run('--runtime-zip', c, '--output', t / 'out-extra', '--pin', pin3)
    check('an extra runtime file is refused', r.returncode != 0 and 'runtime files differ' in (r.stderr + r.stdout), r.stderr + r.stdout)
print('SUMMARY', 5 - len(failures), '/ 5'); sys.exit(1 if failures else 0)
