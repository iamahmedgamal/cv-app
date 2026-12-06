# Photo slot — what the contract needs

Every template in the v3 set has an optional photo. The plain variant is the default everywhere; the
photo variant is opt-in. Nothing here is invented on the fly: the placement tokens below are the ones
the layouts are built against.

## Document fields

```
header.photo = null | {
  bytes: <image bytes, kept client-side only, never uploaded>,
  mime:  "image/jpeg" | "image/png" | "image/webp",
  focal: {x: 0..1, y: 0..1},        // optional centre-crop focal point, default {0.5, 0.42}
  shape: "square" | "circle" | "rounded",
  size:  number                     // mm, one edge; default per layout, see the table
}
```

- Never uploaded, never in the text layer, never in the PDF as selectable text. It is an image object.
- Server-side rendering is out of scope: the app writes the PDF on device.
- No photo means `null`, not an empty object, so the layout can close up without a conditional gap.

## Placement tokens

`header.photo.slot` takes one of these, and each mirrors under RTL by writing-mode, not by a separate
token:

| Token | LTR position | RTL position |
|---|---|---|
| `header-start` | left of the name block | right of the name block |
| `header-end` | right of the name block | left of the name block |
| `band-inline-start` | inside the header band, at its left edge | inside the band, at its right edge |
| `sidebar-top` | top of the sidebar column | top of the sidebar column (mirrored column) |

## Per layout

| Layout | Slot | Shape | Size | No photo |
|---|---|---|---|---|
| single column | header-end | square | 22 mm | name block takes the full measure |
| two-column sidebar | sidebar-top | circle | 26 mm | sidebar starts with contacts, no frame |
| header band | band-inline-start | square | 24 mm | band text takes the full band width |
| timeline | header-end | square | 20 mm | header is type only |
| minimal | none | — | — | always plain |
| executive | header-end | square | 24 mm | header is type only |
| creative | header-start | circle | 24 mm | the accent block closes up to the name |
| compact | header-end | square | 18 mm | header is one line shorter |
| academic | none | — | — | always plain |
| institutional | none by default | square, optional | 20 mm | masthead stays centred |

Centred mastheads with a photo choose their shape by measured fit, not by look: the corner-photo shape is used only when the name fits one line and the contact row fits one line in the width the photo leaves, and the symmetric grid is used otherwise, because a contact row that overlaps the headline is worse than a header that is merely ordinary.


## Crop rules

- Centre crop on the focal point, never a stretch. One edge is `size` mm; the other follows the source
  aspect, then the crop takes the square or circle.
- Circle is a clipped square: the same crop, a border radius of 50%. No ring, no border, no shadow.
- Minimum source: 2x the rendered size at 300 dpi (so 22 mm needs about 520 px on the short edge). Under
  that the UI should warn, not refuse.
- The photo is never placed behind text and never bleeds into a margin.

## ATS

- The plain variant is the default for every template, and it is what the "ATS-safe" badge refers to.
- The photo variant is flagged once, in the template chooser, in the user's own words: a photo can be
  read differently by different screeners, and some markets expect one. No score, no warning wall.
- The photo never enters the text layer, so it cannot break extraction; the risk is a human or a
  screening policy, not the parser. That distinction belongs in the UI copy.

## What the layouts must prove

For each of the ten layouts: one render with a photo and one without, in Arabic and English, and the
no-photo version must close up with no leftover frame, no extra gap, and no shifted baseline. The
contact sheets carry both states side by side.

The placeholder is a neutral silhouette, drawn as a vector, never a real person's photograph.
