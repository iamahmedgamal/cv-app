#!/usr/bin/env python3
# NEGATIVE CONTROL ONLY. Runs the real cvrender, then on exactly call number MUT_CALL (1-based) inserts a 0.5 pt advance
# (TJ number -25 at 20 pt) after the first glyph of the first text run on page 1. Every other call is untouched.
import os,subprocess,sys,re,zlib
real=os.environ['REAL_CVRENDER']; cnt=os.environ['MUT_COUNTER']; target=int(os.environ['MUT_CALL'])
n=(int(open(cnt).read()) if os.path.exists(cnt) else 0)+1; open(cnt,'w').write(str(n))
r=subprocess.run([real]+sys.argv[1:],capture_output=True,text=True); sys.stdout.write(r.stdout); sys.stderr.write(r.stderr)
if r.returncode: sys.exit(r.returncode)
if n==target:
    out=sys.argv[sys.argv.index('--out')+1]; b=open(out,'rb').read(); done=False
    for m in re.finditer(rb'stream\r?\n',b):
        s=m.end(); e=b.find(b'endstream',s)
        try: d=zlib.decompress(b[s:e].rstrip(b'\r\n'))
        except Exception: continue
        mm=re.search(rb'\[\(\\000\\001(\\000\\00[2-9])',d)
        if mm and b'BT' in d:
            nd=d[:mm.start()]+b'[(\\000\\001) -25 ('+d[mm.start()+len(b'[(\\000\\001'):].replace(b'',b'',0)
            nd=d[:mm.start()]+b'[(\\000\\001) -25 ('+d[mm.start()+len(b'[(\\000\\001'):]
            c=zlib.compress(nd); b=b[:s]+c+b'\n'+b[e:]; done=True
            # fix this stream's /Length
            hs=b.rfind(b'obj',0,s); hdr=b[hs:s]; nh=re.sub(rb'/Length \d+',b'/Length '+str(len(c)+1).encode(),hdr,1); b=b[:hs]+nh+b[s:]
            break
    open(out,'wb').write(b); sys.stderr.write('MUTATED call %d: done=%s\n'%(n,done))
