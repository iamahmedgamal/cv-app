#!/usr/bin/env python3
"""Verify actual ELF64 little-endian ET_DYN PT_LOAD page congruence; no output is built or modified."""
import argparse, pathlib, struct
p=argparse.ArgumentParser();p.add_argument('file',type=pathlib.Path);p.add_argument('abi',choices=['arm64-v8a','x86_64']);a=p.parse_args()
expected={'arm64-v8a':183,'x86_64':62}[a.abi]
with a.file.open('rb') as f:
    e=f.read(64)
    if len(e)!=64 or e[:6]!=b'\x7fELF\x02\x01': raise SystemExit('not ELF64 little-endian')
    typ,machine=struct.unpack_from('<HH',e,16)
    if typ!=3 or machine!=expected: raise SystemExit('wrong ELF shared-object type or machine')
    phoff=struct.unpack_from('<Q',e,32)[0]; entsize,num=struct.unpack_from('<HH',e,54)
    if entsize<56 or num==0: raise SystemExit('invalid program headers')
    loads=0
    for i in range(num):
        f.seek(phoff+i*entsize); h=f.read(56)
        if len(h)!=56: raise SystemExit('truncated program header')
        typ,fl,off,va,pa,fsz,msz,align=struct.unpack('<IIQQQQQQ',h)
        if typ!=1:continue
        loads+=1;print(f'PT_LOAD {i}: align={align:#x}, file modulo={off%16384}, virtual modulo={va%16384}')
        if align<16384 or align&(align-1) or off%16384!=va%16384: raise SystemExit('16KiB segment verification failed')
    if not loads: raise SystemExit('no loadable segments')
print(f'PASS {a.abi}: {loads} PT_LOAD segments; ELF is 16KiB compatible (not device/ZIP proof)')
