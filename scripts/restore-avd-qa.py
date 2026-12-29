"""Explicit synthetic-only restore crash matrix. No install, data clear or real account; exact AVD lab package."""
import argparse, hashlib, json, pathlib, re, subprocess, time, xml.etree.ElementTree as ET
P=argparse.ArgumentParser();P.add_argument('--adb',required=True);P.add_argument('--serial',required=True);P.add_argument('--repo',required=True);P.add_argument('--out',required=True);P.add_argument('--synthetic-fault-test',action='store_true',required=True);P.add_argument('--resume',action='store_true');P.add_argument('--faults-only',action='store_true');a=P.parse_args()
APP='app.cvbuilder.local.lab.restore';PK='com.google.android.documentsui';ROOT='files/cv';PENDING='.cv-restore-pending';NAMES=('document.json','versions.json','sync.json','draft.json')
D=pathlib.Path(a.out);D.mkdir(parents=True,exist_ok=True);R=pathlib.Path(a.repo)
def adb(*x,binary=False,check=True):
 p=subprocess.run([a.adb,'-s',a.serial,*x],stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=check)
 return p.stdout if binary else p.stdout.decode('utf-8',errors='replace')
assert adb('shell','getprop','ro.kernel.qemu').strip()=='1'
assert 'base.apk' in adb('shell','pm','path',APP)
assert adb('shell','settings','get','global','wifi_on').strip()=='0' and adb('shell','settings','get','global','mobile_data').strip()=='0'
assert not adb('reverse','--list').strip()
# Private isolated package paths only; raw values are never printed or put in evidence.
def read(name):
 probe=subprocess.run([a.adb,'-s',a.serial,'shell','run-as',APP,'test','-f',ROOT+'/'+name],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 if probe.returncode!=0:return None
 p=subprocess.run([a.adb,'-s',a.serial,'exec-out','run-as',APP,'cat',ROOT+'/'+name],stdout=subprocess.PIPE,stderr=subprocess.PIPE)
 return p.stdout if p.returncode==0 else None
def write(name,b):
 assert all(i not in name for i in ("..",'"',"'",";"," ","\\")),name
 subprocess.run([a.adb,'-s',a.serial,'shell','-T',f"run-as {APP} sh -c 'cat > {ROOT}/{name}'"],input=b,check=True)
 assert read(name)==b
def hashes():
 return {n:None if (b:=read(n)) is None else hashlib.sha256(b).hexdigest() for n in NAMES}
def pid():return adb('shell','pidof',APP,check=False).strip()
def launch():
 adb('shell','am','start','-n',APP+'/cv.app.MainActivity');time.sleep(.8)
def stop():adb('shell','am','force-stop',APP)
last_dump=None
def capture(tag):
 assert last_dump is not None
 (D/(tag+'.xml')).write_bytes(last_dump);(D/(tag+'.png')).write_bytes(adb('exec-out','screencap','-p',binary=True))
def state(tag=None,picker=False):
 global last_dump
 dest='/sdcard/Download/CVLineo-QA/restore-lab-ui.xml'
 adb('shell','uiautomator','dump',dest)
 raw=adb('exec-out','cat',dest,binary=True);last_dump=raw
 r=ET.fromstring(raw);assert any(n.attrib.get('package') in ([APP,PK] if picker else [APP]) for n in r.iter('node')), 'not intended QA screen'
 if tag:capture(tag)
 return r
def find(r,text,pkg=APP,attr='text'):
 nodes=[n for n in r.iter('node') if n.get('package')==pkg and n.get(attr)==text]
 assert len(nodes)==1,(text,pkg,len(nodes),visible(r,pkg))
 return nodes[0]
def visible(r,pkg=APP):return [n.get('text') for n in r.iter('node') if n.get('package')==pkg and n.get('text')]
def tap(n):
 x1,y1,x2,y2=map(int,re.findall(r'\d+',n.get('bounds')));assert x2>x1 and y2>y1
 adb('shell','input','tap',str((x1+x2)//2),str((y1+y2)//2));time.sleep(.4)
def wait(name,tag=None,pkg=APP,n=6):
 for _ in range(n):
  try:r=state(picker=pkg==PK)
  except (AssertionError,ET.ParseError,subprocess.CalledProcessError):time.sleep(.5);continue
  if name in visible(r,pkg):
   if tag:capture(tag)
   return r
  time.sleep(.4)
 raise AssertionError(('missing',name,pkg))
def open_backup():
 r=state()
 tap(find(r,'Settings',attr='content-desc'));r=wait('Backup and restore');tap(find(r,'Backup and restore'));return wait('Restore from a backup file')
def pick(r,filename,tag):
 tap(find(r,'Restore from a backup file'));r=state(tag+'-picker',picker=True)
 def rows(tree):return [n for n in tree.iter('node') if n.get('package')==PK and n.get('text')==filename and n.get('class')=='android.widget.TextView']
 # DocumentsUI Downloads provider omits newly pushed JSON; internal storage shows the physical QA folder.
 if not rows(r) and not any(n.get('class')=='android.widget.AutoCompleteTextView' for n in r.iter('node')) and ('CVLineo-QA' not in visible(r,PK) or 'sdk_gphone64_x86_64' not in visible(r,PK)):
  roots=[n for n in r.iter('node') if n.get('package')==PK and n.get('content-desc') in ('Show roots','Open navigation drawer')]
  if roots:
   assert len(roots)==1;tap(roots[0]);r=state(picker=True)
  if 'sdk_gphone64_x86_64' in visible(r,PK):
   tap(find(r,'sdk_gphone64_x86_64',PK));r=state(picker=True);tap(find(r,'Download',PK));r=state(picker=True)
  elif 'Downloads' in visible(r,PK):
   tap(find(r,'Downloads',PK));r=state(picker=True)
  if 'CVLineo-QA' in visible(r,PK):tap(find(r,'CVLineo-QA',PK));r=state(picker=True)
 if not rows(r):
  search=[n for n in r.iter('node') if n.get('package')==PK and n.get('content-desc')=='Search']
  if search:assert len(search)==1;tap(search[0]);r=state(picker=True)
  fields=[n for n in r.iter('node') if n.get('package')==PK and n.get('class') in ('android.widget.AutoCompleteTextView','android.widget.EditText')]
  assert len(fields)==1,'Expected one focused internal search input'
  if fields[0].get('focused')!='true':tap(fields[0])
  old=fields[0].get('text') or ''
  if old and old not in ('Search…','Search'):
   adb('shell','input','keyevent','123',*(['67']*len(old)))
  adb('shell','input','text',filename);adb('shell','input','keyevent','66')
  for _ in range(4):
   r=state(picker=True)
   if rows(r):break
   time.sleep(.4)
 assert len(rows(r))==1,(filename,visible(r,PK))
 tap(rows(r)[0]);return wait('Replace current CVs?',tag+'-confirm')
def kill_after(r,index,tag):
 write('.cv-test-crash-after',str(index).encode());before=pid();assert before
 tap(find(r,'Restore from a backup file'))
 for _ in range(12):
  current=pid()
  if current!=before:break
  time.sleep(.4)
 assert pid()!=before,('process did not die',index)
 assert read(PENDING+'/.manifest') is not None,('missing armed journal',index)
 print('Actual process terminated',tag,'before',before,'after',pid() or 'stopped',flush=True)
def sha_evidence(label,expected):
 actual=hashes();assert actual==expected,(label,actual,expected)
 (D/(label+'-hashes.json')).write_text(json.dumps(actual,indent=2),encoding='utf-8')
 print('PASS',label,'all four exact file states/bytes',flush=True)
def json_bytes(doc):return json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode()
fixture=json.loads((R/'android/app/src/test/resources/harness/home-three-cvs.json').read_text(encoding='utf-8'))
assert [v['id'] for v in fixture['cvs']]==['cv1','cv2','cv3']
for i,v in enumerate(fixture['cvs']):v['name']=f'QA original restore {i+1}'
fixture['profile']['personal']['fullName']={'ar':'','en':'Synthetic Restore Original'}
target=json.loads(json.dumps(fixture))
for i,v in enumerate(target['cvs']):v['name']=f'QA replacement restore {i+1}'
target['profile']['personal']['fullName']={'ar':'','en':'Synthetic Restore Replacement'}
version=lambda d:[{'id':501,'cvId':d['cvs'][0]['id'],'savedAtMillis':1000,'cv':d['cvs'][0]}]
good='CVLineo-restore-journal-good.json';bad='CVLineo-restore-journal-damaged.json'
for fname,raw in [(good,json_bytes({'format':'cv-backup','backupVersion':1,'createdAtMillis':1000,'document':target,'versions':version(target)})),(bad,b'{"format":"cv-backup","broken":')]:
 local=D/fname;local.write_bytes(raw);adb('shell','mkdir','-p','/sdcard/Download/CVLineo-QA');adb('push',str(local),'/sdcard/Download/CVLineo-QA/'+fname)
stop()
if read('document.json') is None:
 assert not a.resume,'Resume requires the known previous synthetic fixture'
 adb('shell','run-as',APP,'mkdir','-p',ROOT)
 write('document.json',json_bytes(fixture));write('versions.json',json_bytes(version(fixture)));write('sync.json',json_bytes({'profileChangedAt':1000,'deletedAt':{},'base':{}}))
 original=hashes();(D/'original-hashes.json').write_text(json.dumps(original),encoding='utf-8')
else:
 assert a.resume and (D/'original-hashes.json').is_file(),'Refusing to overwrite existing collection, use a fresh dedicated QA package'
 original=json.loads((D/'original-hashes.json').read_text())
 assert read(PENDING+'/.manifest') is None and hashes()==original,'Resume only from exact original fixture, not a partial or changed restore'
adb('shell','am','start','-f','0x10008000','-n',APP+'/cv.app.MainActivity');wait('QA original restore 1','00-original-home')
for i in range(4):
 if a.resume and (D/('fault-'+str(i)+'-recovered-hashes.json')).is_file():
  assert json.loads((D/('fault-'+str(i)+'-recovered-hashes.json')).read_text())==original;continue
 r=open_backup();r=pick(r,good,'fault-'+str(i));kill_after(r,i,'fault-'+str(i))
 launch();wait('QA original restore 1','fault-'+str(i)+'-recovered')
 assert read(PENDING+'/.manifest') is None
 sha_evidence('fault-'+str(i)+'-recovered',original)
if a.faults_only:
 print('PASS actual all four kill points; additional pending/damaged/success cases not run',flush=True)
 raise SystemExit(0)
# Synthetic pending editor draft reaches the fourth replacement (draft deletion).
# The private file is explicitly injected to exercise the real startup recovery path.
r=open_backup();r=pick(r,good,'pending-draft')
draft=json.loads(json.dumps(fixture));draft['profile']['personal']['fullName']['en']='Synthetic Pending Original Draft'
raw_draft=json_bytes(draft);write('draft.json',raw_draft)
kill_after(r,3,'pending-draft')
assert read(PENDING+'/draft.json')==raw_draft
launch();wait('QA original restore 1','pending-draft-recovered')
stored=json.loads(read('document.json'))
assert stored['profile']['personal']['fullName']['en']=='Synthetic Pending Original Draft'
assert read('draft.json') is None and read(PENDING+'/.manifest') is None
print('PASS pending original draft survived actual process death after deletion and was saved before retirement',flush=True)
original=hashes();(D/'pending-draft-recovered-hashes.json').write_text(json.dumps(original),encoding='utf-8')
# Invalid backup: confirmation may be asked before parsing, but never changes files.
r=open_backup();r=pick(r,bad,'invalid');tap(find(r,'Restore from a backup file'))
wait('This backup file is damaged. Nothing was changed.','invalid-rejected');sha_evidence('invalid-rejected',original)
# Return to Home, then run normal successful path and relaunch.
r=state();tap(find(r,'Back',attr='content-desc'));r=state();tap(find(r,'Back',attr='content-desc'))
r=open_backup();r=pick(r,good,'success');tap(find(r,'Restore from a backup file'));wait('Restored.','success-confirmed')
stop();launch();wait('QA replacement restore 1','success-process-home');assert 'QA replacement restore 1' in read('document.json').decode()
assert read(PENDING+'/.manifest') is None
print('PASS actual valid restore committed and survived process restart',flush=True)
# Damage only original journal payload in known synthetic package, prove fail-closed and retry.
committed=hashes();r=open_backup();r=pick(r,good,'damaged-journal');kill_after(r,1,'damaged-journal')
payload=read(PENDING+'/versions.json');assert payload
(D/'synthetic-missing-payload-private.bin').write_bytes(payload)
adb('shell','run-as',APP,'rm',ROOT+'/'+PENDING+'/versions.json')
damaged=hashes();launch();r=wait('Storage recovery required','damaged-journal-blocked')
sha_evidence('damaged-journal-blocked',damaged);assert 'New CV' not in visible(r)
tap(find(r,'Retry recovery'));wait('Retry recovery','damaged-journal-retry-failed');sha_evidence('damaged-journal-retry-failed',damaged)
# Reinsert exact saved synthetic original bytes (test-only fault repair) then retry recovery.
write(PENDING+'/versions.json',payload)
r=state();tap(find(r,'Retry recovery'));wait('QA replacement restore 1','damaged-journal-repaired')
sha_evidence('damaged-journal-repaired',committed);assert read(PENDING+'/.manifest') is None
print('PASS damaged journal stayed blocked without mutation; exact restoration of missing test payload allowed retry',flush=True)