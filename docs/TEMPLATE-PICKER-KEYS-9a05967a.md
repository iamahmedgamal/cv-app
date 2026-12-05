# Strings the template picker needs (proposal, not in the contract)

The picker screen (`ui/screens/16-templates.*`) renders these locally so contract parity stays at
367 keys. They are NOT written to `ui.ar.json` / `ui.en.json`. Nothing here ships until the architect
adds them.

Current keys that already exist and are reused: `ui.design.tpl`, `ui.design.accent`, `ui.common.done`,
`ui.template.name.clean-1`, `ui.template.name.classic-1`, `ui.template.name.compact-1`.

## New keys (13)

| key | ar | en |
|---|---|---|
| `ui.tpl.intro` | التنظيف الافتراضي هو عمود واحد بالحبر. البقية اختيارك، وكلها تُصدَّر بنص حقيقي وعمود واحد وصفحة A4 واحدة. | The default is the clean ink single column. Everything else is your choice, and all of them export as real text, one column, one A4 page. |
| `ui.tpl.group.ink` | نظيف بالحبر — الافتراضي | Clean ink, the default |
| `ui.tpl.group.colour` | بألوان | With colour |
| `ui.tpl.accentFirst` | اللون الأول لون القالب نفسه | The first swatch is the template's own colour |
| `ui.tpl.accentRule` | يُطبَّق اللون على الاسم والخطوط والكتل، لا على نص المتن. أي لون لا يبلغ 7:1 على الورق يُرفض قبل أن يُحفظ. | The colour lands on the name, rules and blocks, never on body text. A colour under 7:1 on paper is refused before it is saved. |

## Template names still needed (8)

The picker shows 20 templates. Three have names (`clean-1`, `classic-1`, `compact-1`); the other
seventeen need `ui.template.name.<id>`. Eight are listed here as the ones the colour group needs
first; the nine ink names follow the same shape.

| key | ar | en |
|---|---|---|
| `ui.template.name.organised` | منظّم | Organised |
| `ui.template.name.bandcolour` | شريط ملوّن | Colour band |
| `ui.template.name.sidebarcolour` | عمود جانبي ملوّن | Colour sidebar |
| `ui.template.name.boldheaders` | عناوين بارزة | Bold headers |
| `ui.template.name.twotone` | لوح ملوّن | Colour panel |
| `ui.template.name.magazine` | مجلة | Magazine |
| `ui.template.name.cards` | بطاقات | Cards |
| `ui.template.name.tabular` | جدولي | Tabular |
| `ui.template.name.marker` | علامات | Marker |
| `ui.template.name.framed` | مؤطّر | Framed |

That is ten names plus six other strings: sixteen keys in total. The report said thirteen, then fifteen;
sixteen is the number now that ui.ats.arNote is added below.

## Added after approval (1)

| key | ar | en |
|---|---|---|
| `ui.ats.arNote` | بعض الأدوات تقرأ ترتيب الكلمات العربية معكوسًا. هذا العرض يظهر ترتيب القراءة الصحيح. | Some tools read Arabic word order reversed. This view shows the correct reading order. |

Approved by Ahmed's side and wired in the Arabic "What an ATS sees" screen. It only shows on the
Arabic build, because the statement is about Arabic parsing.

## Ink names (nine, same shape)

`single` عمود واحد / Single column · `sidebar` عمود جانبي / Sidebar · `band` شريط / Band ·
`timeline` خط زمني / Timeline · `minimal` بسيط / Minimal · `executive` تنفيذي / Executive ·
`creative` إبداعي / Creative · `compact` مضغوط / Compact · `academic` أكاديمي / Academic ·
`institutional` مؤسسي / Institutional.

## What the picker does, for the architect

- Two groups: the ink default set, then the colour set. The ink default carries the selected state.
- The accent row starts on the template's own colour, then the six contract accent tokens.
- A colour that fails the floor is refused before it is saved: 7:1 where the colour is text on paper,
  7:1 for white text on the colour as a fill, 3:1 for the fill against paper.

## What the screens now show (built and shot)

- `13-design`: the accent row starts on ink (`--color-ink`) with the ring on it, then the six contract
  tokens. Before this it started on accent-1, which is teal, and contradicted the ink default.
- `16-templates`: all twenty in two groups, the ink default carrying the selected state, the accent
  row starting on the selected template's own colour with ink and the six tokens beside it, and a
  refusal example: a pale swatch with a warning chip saying the colour is too faint (2.1:1) and will
  not be saved.
- Both screens pass the tap-size and overflow audit (0 small targets, no page overflow) and contract
  parity stays at 367 keys, because every new string renders through a local helper that is never
  written to `ui.ar.json` / `ui.en.json`.
