# SCF

Search or scan food and beauty products to see what is in them.

Product data comes from [Open Food Facts](https://world.openfoodfacts.org) and [Open Beauty Facts](https://world.openbeautyfacts.org) (Open Database License). Barcode reading uses zxing-wasm (MIT) and zxing-cpp (Apache 2.0). SCF gives general information, not medical advice.

## How it is built

- `index.html`: the page and its styles
- `app.js`: product search, scanner and product receipt
- `engine.js`: reads an ingredient list, looks up each item and works out the score (no page code, so it can be reused)
- `screens.js`: ingredient guide, ingredient page, label check, comparison and scoring guide
- `lists.js`: finds missing ingredient lists in the FDA and NIH label databases
- `swaps.js`: healthier alternatives for low-scoring products
- `data/ingredients.json`: the ingredient database
- `ocr/`: Tesseract.js, which reads label photos on the device

No API keys are needed. Live data comes from Open Food Facts, Open Beauty Facts, Open Products Facts, PubMed, PubChem, openFDA and the NIH Dietary Supplement Label Database.

### Adding an ingredient

Add an object to `items` in `data/ingredients.json`:

| Field | Meaning |
| --- | --- |
| `id`, `n`, `aka` | id, name, other names (INCI, E numbers, CI numbers) |
| `l`, `r`, `f` | score out of 100 when left on skin, rinsed off, or eaten (`null` if not rated) |
| `w`, `b`, `se`, `sk`, `d`, `rule` | what it does, benefit, side effects, irritation, daily use, rules |
| `h`, `c` | hormone and cancer notes: `[level, text]`, level is `proven`, `likely`, `limited`, `theory` or `none` |
| `co` | pore-clogging rating from 0 to 5 |
| `act` | 1 if it matters even in tiny amounts |
| `ev`, `refs` | evidence strength, and keys from `refs` |

Only add references you have opened and checked. The ratings were written with AI and have not been checked by a toxicologist.

## Style system
All design values live in `:root` in `index.html`: spacing `--s1` to `--s6` (4 to 32px), type `--t1` to `--t3`, `--body`, `--small`, `--tiny`, corners `--r` and `--r2`, and lines `--cut` and `--dot`. Buttons: `.btn` is the main action, `.quiet` the second choice, `.back` goes back, `.dark` is search and stop, `.wide` fills the row.

Score colors come from one function, `color` in `engine.js`: 90+ `great`, 75+ `good`, 50+ `fair`, 25+ `poor`, below that `low`. Motion is off for people who ask their device for less of it.

## Newer parts
- `logic.js`: formula changes, routine checks and data labels. No page code, so it can be tested alone.
- `extras.js`: routine, report card, saved-product checks, data labels, backup and delete.
- `tests/`: run `node --test tests/scoring.test.js`. GitHub runs it on every change, and runs `tests/health.js` weekly for links, databases and coverage.
- `CHANGELOG.md`: history of scoring changes. Suggestions and corrections come in as GitHub issues.

Rule for combinations: only add one with a source you have read, and say how strong the evidence is.

## Not built, because it needs a paid or private server
Accounts and sync, an admin login, push notifications, live prices, and product recognition from a package photo.

## Pages, Back and offline
`nav.js` loads last. It wraps each page function so the phone's Back button moves inside SCF. `sw.js` keeps copies of the site and the last 80 opened products for use with no internet; online, the newest version always wins. When a file changes, raise the `?v` number in `index.html` and `VERSION` in `app.js`.
