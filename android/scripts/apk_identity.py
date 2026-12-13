#!/usr/bin/env python3
"""What is inside an APK, checked without a device.

Answers the questions that decide whether an install is even meaningful before anyone taps it: which package and version
it claims to be, which ABIs it carries, whether the engine is in it, and whether it is signed. Every line it prints is
read from the file it was given; nothing is inferred from a build log.

    python3 scripts/apk_identity.py <file.apk>

Exit code is 1 when a check that matters for this project fails (wrong package, no arm64 engine, no dex), so it can gate
a handover rather than only describe one.
"""
import sys, os, zipfile, hashlib

EXPECT_PACKAGE = 'app.cvbuilder.local'
ENGINE = 'lib/arm64-v8a/libcvtypst.so'


def main(path):
    if not os.path.isfile(path):
        print(f'not a file: {path}')
        return 2
    size = os.path.getsize(path)
    digest = hashlib.sha256(open(path, 'rb').read()).hexdigest()
    print(f'file      {path}')
    print(f'bytes     {size:,}')
    print(f'sha256    {digest}')

    problems = []
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        dex = sorted(n for n in names if n.startswith('classes') and n.endswith('.dex'))
        libs = sorted(n for n in names if n.startswith('lib/'))
        abis = sorted({n.split('/')[1] for n in libs})
        engine = ENGINE if ENGINE in names else None
        print(f'entries   {len(names)}')
        print(f'dex       {", ".join(dex) if dex else "none"}')
        print(f'abis      {", ".join(abis) if abis else "none"}')
        print(f'engine    {engine + " (" + f"{z.getinfo(engine).file_size:,}" + " bytes)" if engine else "MISSING " + ENGINE}')
        if not dex:
            problems.append('no dex: nothing to run')
        if not engine:
            problems.append(f'no arm64 engine at {ENGINE}: the app would have no renderer')

    # The manifest is binary XML. pyaxmlparser reads it properly; without it, say so rather than guess a package name.
    try:
        from pyaxmlparser import APK
        a = APK(path)
        print(f'package   {a.package}')
        print(f'version   {a.versionName} (code {a.versionCode})')
        print(f'minSdk    {a.get_min_sdk_version()}   targetSdk {a.get_target_sdk_version()}')
        print(f'signed    {"yes" if a.is_signed() else "no"}   v2 {a.is_signed_v2()}   v3 {a.is_signed_v3()}')
        if a.package != EXPECT_PACKAGE:
            problems.append(f'package is {a.package}, expected {EXPECT_PACKAGE}')
        if not a.is_signed():
            problems.append('not signed: it will not install')
    except ImportError:
        print('package   unknown (pyaxmlparser not installed; the manifest is binary XML and is not guessed here)')
        problems.append('manifest not read: install pyaxmlparser to check the package and the signature')
    except Exception as e:  # a malformed manifest is a finding, not a crash
        print(f'package   unreadable: {e}')
        problems.append(f'manifest unreadable: {e}')

    print()
    if problems:
        for p in problems:
            print('FAIL ' + p)
        return 1
    print('OK: package, dex, engine and signature all present')
    return 0


if __name__ == '__main__':
    if len(sys.argv) != 2:
        print(__doc__)
        raise SystemExit(2)
    raise SystemExit(main(sys.argv[1]))
