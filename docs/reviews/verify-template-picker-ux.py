"""Source guard for this narrow UX patch; not a Compose/device render test."""
from pathlib import Path
import json,re
ROOT=Path(__file__).resolve().parents[2]
s=(ROOT/'android/app/src/main/kotlin/cv/app/CvEditor.kt').read_text()
ar=json.loads((ROOT/'android/app/src/main/assets/ui/ar.json').read_text())
en=json.loads((ROOT/'android/app/src/main/assets/ui/en.json').read_text())
keys=['templateSelected','templateAtsHint','templateEmptyHint','templateChosen','layoutCompatibility','layoutOriginHint','layoutPinnedHint','layoutAndroid','layoutWeb','layoutOlderAts','layoutNewTest','layoutNeedsTemplate','layoutNeedsChoice','layoutAppearance','layoutAppearanceA','layoutAppearanceB']
for k in keys:
 key='ui.cv.'+k
 assert key in ar and key in en and ar[key].strip() and en[key].strip(),key
 assert re.findall(r'\{\d+\}',ar[key])==re.findall(r'\{\d+\}',en[key]),key
 assert key in s,key
assert 'No template guarantees ATS results' in en['ui.cv.templateAtsHint']
assert 'مفيش قالب يضمن نتيجة ATS' in ar['ui.cv.templateAtsHint']
assert '.selectable(selected = selected, role = Role.RadioButton' in s
assert 'if (!selected) vm.applyTemplate(cv.id, look)' in s
assert '.selectableGroup()' in s
assert '.clearAndSetSemantics { }' in s
assert 'if (selected) Text(env.t("ui.cv.templateChosen")' in s
assert 'val templateFirst = !BuildConfig.CV_VERSIONED_EXPORT || selected != null' in s
assert s.index('if (templateFirst) item(key = "template")') < s.index('if (BuildConfig.CV_VERSIONED_EXPORT) item(key = "layout-compatibility")') < s.index('if (!templateFirst) item(key = "template")')
assert 'if (selected?.version=="ats-v2") add("ats-v2"' in s
assert 'if(v=="native-legacy")"a" else selected?.variant?:"b"' in s
assert 'if (cv.render!=null) pending=v to variant else vm.chooseLayout(id,v,variant)' in s
assert 'onClick={pending=null;vm.chooseLayout(id,v,variant)}' in s
assert 'LayoutVersion.Route.Blocked' in s and 'ui.cv.layoutNeedsTemplate' in s
print('PASS paired 16 AR/EN keys, selected radio semantics, honest guidance, pinned/unresolved ordering, historical ats-v2 display-only, unchanged default variant and explicit snapshot confirmation')
