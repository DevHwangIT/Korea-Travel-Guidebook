# Adding a locale / i18n layout

Languages are **data-driven** in `js/i18n.js` via `GUIDE_LANGS`:

```js
var GUIDE_LANGS = [
  { code: "ko", label: "한국어" },
  { code: "en", label: "English" },
  { code: "ja", label: "日本語" },
  { code: "zh", label: "简体中文" },
  { code: "zh-Hant", label: "繁體中文" },
  { code: "vi", label: "Tiếng Việt" },
  { code: "th", label: "ภาษาไทย" },
  { code: "ru", label: "Русский" },
];
```

## Source layout

Locale strings live under `i18n/` as **common + page groups** (not one file per HTML page):

```
i18n/
  common/{lang}.json           # common, cities, areas, restaurantFields, misc
  pages/
    home/{lang}.json
    before-trip/{lang}.json    # beforeTrip, prepTips
    travel-tips/{lang}.json    # tips
    travel-courses/{lang}.json # travelCourses (when present)
    apps/{lang}.json
    foods/{lang}.json          # dishes, restaurants, food hubs, …
    prep/{lang}.json
    transport/{lang}.json      # transport, places
    fun/{lang}.json
    shopping/{lang}.json       # shopping, souvenir, buyHub
    convenience/{lang}.json
    emergency/{lang}.json
    festivals/{lang}.json
    korean/{lang}.json
    misc/{lang}.json           # privacy, welcome, travelUtils
    _other/{lang}.json         # unknown top-level keys
  {lang}.json                  # assembled mirror (CMS-friendly)
  locale_routing.py            # key → folder map, bundle split (SPLIT_KEYS / PATH_PARTS)
  build-bundle.py              # merge → dist/ + messages.js loader (+ refresh assembled)
  messages.js                  # runtime loader (~5 KB, generated)
  dist/{lang}/core.js          # runtime strings for one language (fallbacks baked in)
  dist/{lang}/{part}.js        # heavy keys: places, restaurants, souvenir, …
```

Ownership map is defined once in `i18n/locale_routing.py` (`KEY_OWNERS`).

Merge order for each language: residual `{lang}.json` (fallback) → `common/` → `pages/**`.

## Steps (new language)

1. Add `{ code, label }` to `GUIDE_LANGS` (label in that language’s own script).
2. Add `{code}.json` under `i18n/common/` and each needed `i18n/pages/<group>/` (copy from `en` as a base for incomplete locales; for Traditional Chinese start from `zh` then convert). Or copy assembled `en.json` then re-run the split script.
3. Keep in sync:
   - `i18n/build-bundle.py` / `i18n/locale_routing.py` `LANGS`
   - `js/site-config.js` `LANGS`
   - `tool/lib/i18n_store.py` `LANGS` / `BUNDLE_LANGS`
   - `tool/lib/translate.py` `TARGET_LANGS` (everything except `ko`)
4. Rebuild:

   ```bash
   python i18n/build-bundle.py
   ```

5. Bump `js/cache-version.js` (or run `tool/update-version.py`) so browsers pick up `messages.js`.

## One-time split (already done if folders exist)

```bash
python tool/_jobs/migrate_i18n_split.py          # write sources + verify
python tool/_jobs/migrate_i18n_split.py --dry-run
```

## CMS / auto-translate

Admin forms are **Korean-first**. On save, `tool/lib/translate.py` fills:

- Primary: `en` / `ja` / `zh` (from KO via DeepL / Google / OpenAI / deep-translator)
- Secondary: `zh-Hant` / `vi` / `th` / `ru` (same engines when supported; otherwise **copy English**)

`i18n_store.load_*` returns the **merged** dict. `save_*` routes each top-level key into the correct `common/` or `pages/<group>/` file and refreshes the assembled `i18n/{lang}.json` mirror, then callers rebuild `messages.js` as before.

Dish/shop/place/section scaffolds write keys into **all** `i18n_store.LANGS`. Body text blocks keep per-lang keys for the full set.

## Runtime bundles (dist/)

`build-bundle.py` writes one folder per language. Each file already contains the
fallback chain (lang → zh → en → ko), so a page needs only **one** language:

| File | Contents | Loaded on |
|------|----------|-----------|
| `dist/{lang}/core.js` | every key not listed in `SPLIT_KEYS` (~100 KB) | every page |
| `dist/{lang}/places.js` | `places` (~1.6 MB) | `pages/transportation/`, `pages/travel-courses/` |
| `dist/{lang}/restaurants.js` | `restaurants` | `pages/foods/` |
| `dist/{lang}/souvenir.js`, `fun.js` | | `pages/buy/`, `pages/souvenir/`, `pages/fun/` |
| `dist/{lang}/beforeTrip.js`, `tips.js`, `shopping.js` | | `pages/before-trip/` |
| `dist/{lang}/convenience.js` | | `pages/convenience-store/` |
| `dist/{lang}/travelCourses.js` | | `pages/travel-courses/` |

- Which parts a page preloads comes from `PATH_PARTS` in `locale_routing.py` (matched on the URL path). A page can ask for more with `<html data-i18n-parts="places restaurants">`.
- If a page looks up a key from a part it did not preload, `js/i18n.js` fetches that part, re-applies the page and fires `guide:langchange` with `detail.reason === "parts"` (analytics ignores it). So a new page never breaks — it is only a little slower until `PATH_PARTS` covers it.
- Switching language downloads only the new language's core + the parts in use.
- Adding a new heavy top-level key: add it to `SPLIT_KEYS` and a `PATH_PARTS` rule, then run `build-bundle.py`.

Before this split, `messages.js` held all 8 languages (~32 MB) and every page downloaded it.

## Fallback (public site)

Runtime lookup uses **selected → (zh for zh-Hant) → en → ko**.
Incomplete locale strings can still fall back, but new CMS saves should populate every locale file.

## UI switcher

`.lang-switch` navs are **rebuilt at runtime** as a dropdown from `GUIDE_LANGS`.
Pages may keep empty `<nav class="lang-switch" aria-label="Language"></nav>`.

`window.GuideI18n.languages` / `.supported` / `.fallbackLangs` expose the same config.
