# App name candidates

Four candidates, each checked the same way: an exact-name search on Google Play (`play.google.com/store/search?q=<name>&c=apps`) and the `.com` registration through Verisign's RDAP endpoint (`rdap.verisign.com/com/v1/domain/<name>.com`, HTTP 200 = registered, 404 = free). Checked 9 December 2026.

Nothing here is a pick. The name is Ahmed's decision.

| # | Name | Arabic | Meaning | On Google Play | `<name>.com` |
|---|------|--------|---------|----------------|--------------|
| 1 | **Warqty** | ورقتي | "my sheet" | No app with this name; the search returns nothing at all | Free |
| 2 | **Nuskhaty** | نسختي | "my copy" | No app with this name; the search returns nothing | Free |
| 3 | **Khutwa** | خطوة | "a step" | No app with this name; the search returns nothing | Registered (expires per RDAP record); `khutwacv.com` is free |
| 4 | **Warqa** | ورقة | "a sheet of paper" | No exact match; results are war games (`War.app`, `Warcodes`, ...) | Registered; `getwarqa.com` is free |

## Why each one

1. **Warqty** — the possessive is the point: it is the user's own sheet, not a company's document. Spelled in Latin it reads unambiguously to an Arabic speaker (war-qa-ty), and the `.com` is free, so the brand and the domain can match from day one.
2. **Nuskhaty** — "my copy" names the feature the app is actually proudest of: versions, named snapshots, and a trash you can restore from. Free `.com`.
3. **Khutwa** — "a step" fits a builder that walks you through sections, and it is short enough to sit under the icon. The `.com` is gone, so the domain would carry a suffix.
4. **Warqa** — the plainest word for what the app produces. Strongest meaning of the four, weakest domain situation: the `.com` belongs to someone else, so the domain would be `getwarqa.com`.

## What is not checked yet

- Google Play's real name check happens inside Play Console when the app record is created; the search above is a public proxy, and a name with no search result can still be refused there.
- Only `.com` was checked through RDAP. `.app`, `.io` and `.cv` were not.
- No trademark search was run. For a name with an Arabic dictionary meaning, the trademark risk is low but not zero.
- None of this touches `app-name.json` or the package id; both stay as they are until a name is chosen.

## One line each on what is still unproven

1. **Warqty** — `warqty.com` was free at RDAP today and Play returns no app of that name, but neither is a reservation: the domain can be bought by anyone tonight, and Play's real check happens in the console.
2. **Nuskhaty** — same standing: free `.com` at the moment of checking, no Play result, no reservation held on either.
3. **Khutwa** — the Play name looks free, but `khutwa.com` is registered; the domain would have to be `khutwacv.com` or similar, and that variant was not checked for Play collisions.
4. **Warqa** — the Play search shows only war games, not an exact name match, which is weaker evidence than an empty result; `warqa.com` is registered and `getwarqa.com` was free, untested for collisions.

For all four: Play's public search is a proxy for the console's name check, only `.com` was checked, and no trademark search was run.
