"""Exact source gates; does not invoke Gradle, JNI, Firebase or real credentials."""
from pathlib import Path
import hashlib,json,re,xml.etree.ElementTree as ET
base=Path(__file__).resolve().parents[2]
a=base/'android/app'; src=a/'src/main/kotlin'; tests=0
def check(condition,label):
 global tests
 assert condition,label
 tests+=1;print('PASS',label)
def text(path):return path.read_text()
g=text(a/'build.gradle.kts'); vm=text(src/'cv/app/AppViewModel.kt')
boot=text(src/'app/cv/pdf/PdfBootstrap.kt'); main=text(src/'cv/app/MainActivity.kt')
check('val versionedExport = offlineLab || requestedVersionedExport == "true"' in g and 'CV_VERSIONED_EXPORT' in g,'independent capability gate, offline implies strict')
check('check(!offlineLab || requestedVersionedExport != "false")' in g and 'cvVersionedNativeDir' in g,'explicit candidate path and offline false rejected')
check('e168baa299c6204870a5a0163c7d1a5435d9857eb97f8f03d810428706b67ba6' in g and 'candidate.isFile' in g,'candidate file and exact digest fail closed')
check('if (versionedExport) variant.enable = false' in g,'release disabled for both candidate modes')
check('if (versionedExport) {\n        sourceSets.getByName("main").jniLibs.setSrcDirs' in g and 'if (offlineLab) {\n        sourceSets.getByName("debug").manifest.srcFile' in g,'renderer assets isolated from manifest selection')
ns='{http://schemas.android.com/apk/res/android}'; tools='{http://schemas.android.com/tools}'
m=ET.parse(a/'src/offlineLab/AndroidManifest.xml').getroot()
check(any(x.attrib.get(ns+'name')=='android.permission.INTERNET' and x.attrib.get(tools+'node')=='remove' for x in m.findall('uses-permission')) and any(x.attrib.get(ns+'name')=='com.google.firebase.provider.FirebaseInitProvider' and x.attrib.get(tools+'node')=='remove' for x in m.findall('.//provider')),'offline default manifest strips network and Firebase initializer')
check('CV_VERSIONED_EXPORT' not in main and 'if (BuildConfig.CV_OFFLINE_LAB)' in main and 'GoogleAccountController(this)' in main,'online candidate does not bypass normal account gate')
check('CV_VERSIONED_EXPORT' in boot and 'Versioned renderer is missing' in boot and 'PdfBundle.createVersioned' in boot and 'CV_OFFLINE_LAB' not in boot,'strict JNI and bundle routing independent of auth')
for name in ('FitPanel.kt','CvEditor.kt'):
 check('CV_VERSIONED_EXPORT' in text(src/'cv/app'/name) and 'CV_OFFLINE_LAB' not in text(src/'cv/app'/name),name+' renderer gate')
other=text(src/'cv/app/OtherScreens.kt')
check('PdfExportPreflight.canLaunch(!noSections, !unavailable, BuildConfig.CV_VERSIONED_EXPORT,' in other and 'if (!BuildConfig.CV_OFFLINE_LAB || BuildConfig.CV_ONBOARDING_LAB)' in other,'export preflight strict and account UI still offline-specific')
check('VersionedResolver.normalizeWorkspace(d,BuildConfig.CV_OFFLINE_LAB||collections.uid==null)' in vm and 'knownNativeLayouts(target.load() ?: _doc.value)' in vm and 'VersionedResolver.markUnknown(loaded)' in vm,'account sync/read/restore does not guess native origin')
versions=base/'contracts/layout-versions';manifest=json.loads((versions/'manifest.json').read_text())
check(all(hashlib.sha256((versions/v['template']).read_bytes()).hexdigest()==v['sha256'] for v in manifest['versions'].values()),'all exact contract layout asset hashes')
print(f'PASS {tests} source gates (no Android runtime)')
