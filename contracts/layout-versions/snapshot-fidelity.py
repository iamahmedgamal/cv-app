"""Compare stored-vs-derived candidate B snapshots on actual prior no-photo host CLI."""
import pathlib,json,subprocess,hashlib,tempfile,sys
root=pathlib.Path(__file__).resolve().parents[2]
inp,out,cli=map(pathlib.Path,sys.argv[1:4])
tpl=root/'contracts/layout-versions/ats-v3.typ'
fonts=root/'contracts/fonts-pdf'
digest=hashlib.sha256(tpl.read_bytes()).hexdigest()[:12]
count=0;bad=[]
with tempfile.TemporaryDirectory() as t:
 t=pathlib.Path(t)
 for lang in ('ar','en'):
  for look in ('clean-1','classic-1','minimal-1','executive-1','organised-1','creative-1'):
   stem=f'style-{lang}-{look}-b'
   d=json.loads((inp/(stem+'.web.json')).read_text());d['header']['photo']=None
   dat=t/'d.json';dat.write_text(json.dumps(d,ensure_ascii=False));pdf=t/'bare.pdf'
   cmd=[str(cli),'--template',str(tpl),'--data',str(dat),'--level','3','--fonts',str(fonts),'--tplhash',digest,'--out',str(pdf)]
   subprocess.run(cmd+['--foot','0'],check=True,stdout=subprocess.DEVNULL)
   snap=out/(stem+'-snapshot-3-L3.host.pdf')
   def text(f,raw=False):return subprocess.check_output(['pdftotext']+(['-raw']if raw else [])+[str(f),'-'])
   def raster(f):return subprocess.check_output(['pdftoppm','-r','96','-singlefile',str(f)])
   tests=[text(pdf)==text(snap),text(pdf,True)==text(snap,True),raster(pdf)==raster(snap)]
   print(stem,tests)
   if all(tests):count+=1
   else:bad.append(stem)
 print('actual candidate stored-vs-derived level3 snapshot fidelity',count,'/12',bad)
 assert not bad
