# Dual-Channel Love Language Assessment

A static, browser-only assessment of how a person **receives** and **expresses** affection. It measures the five love languages twice — once as a Receptive (Input) profile and once as an Expressive (Output) profile — and reports two independent metrics for each language:

- **Absolute intensity (`A_L`)** — where the language mean sits on a 0–100% scale.
- **Relative share (`R_L`)** — how the five language means divide 100% of a profile.

The questionnaire, scoring, results page, sharing, and exports run entirely in the browser. There is no backend, account system, analytics, or third-party tracking.

Two forms share one item bank:

- **Fast** — 50 scored items (5 per subscale), 10 reverse-keyed (20%), about 10 minutes.
- **Deep** — 100 scored items (10 per subscale), 20 reverse-keyed (20%), plus 2 unscored attention checks, about 20 minutes.

Both use a 6-point response scale with no neutral midpoint and interleaved presentation.

---

## Quick start

Requirements: a modern browser and any static file server. Node 18+ is only needed for the automated tests.

```bash
# from the repository root
python -m http.server 8000
```

Open <http://localhost:8000/>.

Do **not** open `index.html` as a `file://` URL. ES modules and `fetch` of the CSV files need an HTTP origin.

Other static servers work too, for example:

```bash
npx serve .
```

There is no build step and no runtime dependency.

---

## GitHub Pages deployment

1. Push the repository to GitHub.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Select the branch (usually `main`) and the **/ (root)** folder, then save.
5. Wait for the Pages deployment to finish.

The site works at both:

- a root domain such as `https://example.com/`
- a project path such as `https://username.github.io/repository/`

All HTML, CSS, and module references are relative. The CSVs are loaded from `data/` relative to the module URL, so project-site base paths work without configuration. `.nojekyll` is included so GitHub Pages serves the repository as static files.

A shared result works directly, including after refresh:

```text
https://username.github.io/repository/results/?answer_key=BASE64URL_STRING
```

`/repository/results/` serves `results/index.html` because it is a directory index. No URL rewriting or router is involved. The query string is preserved by the browser on reload.

---

## How the method is implemented

`method.md` is the authoritative methodology. The implementation follows its arithmetic exactly:

### Response scale

| Value | Label |
| --- | --- |
| 1 | Completely Untrue of Me |
| 2 | Mostly Untrue of Me |
| 3 | Slightly Untrue of Me |
| 4 | Slightly True of Me |
| 5 | Mostly True of Me |
| 6 | Completely True of Me |

### Reverse keying

Negatively keyed items are inverted before averaging:

```text
x_corrected = 7 - x_raw
```

### Category mean, absolute intensity, relative share

For each channel (Input / Output) and language `L`:

```text
x̄_L = (1 / k_L) × Σ x_L,i
A_L = ((x̄_L - 1) / (6 - 1)) × 100
R_L = (x̄_L / Σ_j x̄_j) × 100
```

- Item counts may differ by language; unit weighting by category mean means a language with more items cannot inflate its score.
- Relative shares sum to 100% within a profile.
- Overall absolute intensity is the arithmetic mean of the five `A_L` values, matching the method's “Average Absolute Intensity”.
- Ranks use competition ranking, so exact ties share a rank (for example 01, 01, 03).
- Input and Output are scored independently. The scoring engine never receives or trusts externally supplied scores.

### Interpretation bands

The method defines the arithmetic but only illustrates descriptive words in its example report. It does not state numeric cut-points. The app uses the following **presentation-only** convention, which reproduces the example readings (52 → Low priority, 66/74 → Moderate, 80 → Strong, 92 → Essential; overall 81 → High):

| Absolute intensity | Label |
| --- | --- |
| 0–59.99 | Low priority |
| 60–79.99 | Moderate |
| 80–89.99 | Strong |
| 90–100 | Essential |

| Overall average absolute intensity | Label |
| --- | --- |
| 0–39.99 | Low |
| 40–59.99 | Moderate |
| 60–79.99 | Elevated |
| 80–100 | High |

These bands live in `assets/js/config.js` and are not part of any score. They can be edited without changing the scoring engine.

**Method note:** the illustrative table in `method.md` does not exactly reconcile its relative-share column with its absolute-intensity column. The formulas are treated as authoritative; the example is treated as illustrative. This is why the engine is tested against formula-derived examples.

### Psychometric safeguards

- **Fast form:** 5 languages × 2 channels × 5 items = 50 scored items, with 10 reverse-keyed items (20%) and exactly one reverse item per subscale.
- **Deep form:** the same five facets measured twice, giving 5 languages × 2 channels × 10 items = 100 scored items, with 20 reverse-keyed items (20%) and exactly two reverse items per subscale.
- **Attention checks:** the deep form adds 2 unscored instruction checks because it exceeds the method's 50-item threshold. They are excluded from every category mean and reported separately as a quality flag.
- Items are interleaved across languages. Each five-item “round” contains one item from each language, and the seed prevents adjacent same-language items and long straightlining runs.
- Reverse-keyed items are assigned to different rounds, so they do not cluster at the end. Both forms keep one reverse item per five scored items.
- Input and Output are separate sections so the response frame stays clear.

### Item design rules

The bank is written to be as clean as a short self-report inventory can be:

- **One construct per item.** No item compares two love languages or makes the respondent choose a “more important” expression.
- **Input vs. Output is unambiguous.** Receptive items describe how care is experienced; expressive items describe enacted care, not wishes or ideals.
- **Five distinct facets per subscale.** For example, Receptive Physical Touch covers comfort, proximity, safety, everyday affection, and a reverse-keyed low-closeness facet. The fast form measures each facet once; the deep form measures each facet twice.
- **Balanced keying.** The fast form has four positively keyed and one negatively keyed item per subscale; the deep form has eight and two. Acquiescence is corrected identically across all ten subscales.
- **Reverse items are low-trait statements.** They are not double negatives or trick questions. For example, “I rarely initiate physical affection, even with people I feel close to.”
- **No idioms or task-specific proxies.** Items target underlying constructs such as initiative, reliability, presence, or remembrance, not “make coffee” or “buy flowers.”
- **Readable and single-barreled.** Items are short statements, use a consistent first-person frame, and avoid “and/or” bundles.

`tests/item-bank.test.js` enforces the fast-form structure, and `tests/deep-form.test.js` enforces the deep-form structure (counts, facets, facet-set reuse, reverse distribution, attention checks, duplicate content, length, punctuation, and scoring). Semantic wording still deserves human review whenever the CSVs change.

---

## Questionnaire data (`data/questions.csv` + `data/questions-deep.csv`)

The fast form is `data/questions.csv`. The deep form is the fast file **plus** `data/questions-deep.csv`: the supplement adds one item for every fast-form facet (50 scored items) and two attention checks. This keeps shared questions in one place instead of duplicating the fast bank.

Both CSVs are UTF-8 and follow RFC 4180 quoting: wrap fields containing commas, quotation marks, or line breaks in double quotes, and escape a literal quote by doubling it.

### Schema

| Column | Required | Meaning |
| --- | --- | --- |
| `id` | yes | Stable, unique question ID. Starts with a letter, then letters/numbers/`-`/`_`; 2–32 characters. Keep this stable once results have been shared. |
| `channel` | yes | `input` (Receptive) or `output` (Expressive). Attention rows use `attention`. |
| `language` | yes | Exactly one of: `Words of Affirmation`, `Quality Time`, `Physical Touch`, `Acts of Service`, `Receiving Gifts`. Attention rows use `Attention`. |
| `facet` | yes | Sub-facet label used for content planning and exports (for example `presence`, `reliability`, `memory`). |
| `reverse` | yes | `true`/`false` or `1`/`0`. `true` means reverse-keyed. Attention checks must be `false`. |
| `text` | yes | The statement shown to the respondent. |
| `type` | no | `scored` (default) or `attention`. |
| `expected` | no | Required for attention checks: the 1–6 value the respondent is instructed to select. |

Example scored row:

```csv
in01,input,Words of Affirmation,reassurance,false,"I feel cared for when someone tells me plainly what I mean to them.",scored,
```

Example attention row:

```csv
att01,attention,Attention,attention,false,"Attention check: please select ""Slightly Untrue of Me"" (3).",attention,3
```

### Validation

On load, each CSV is parsed and validated. Any critical problem prevents that form from starting and shows every problem with a source line. The loader rejects:

- missing or duplicate required headers
- duplicate IDs
- unknown channel or language values on scored rows
- invalid `reverse` values
- blank IDs, facets, or item text
- row column-count mismatches
- any missing channel-language combination
- malformed quoting or unclosed quoted fields
- an attention check without a valid `expected` value
- a reverse-keyed attention check

It warns (without blocking) about:

- unknown extra columns (they are ignored)
- fewer than 2 items in a subscale
- a reverse-keyed ratio outside 10–20%
- reverse-keyed items distributed unevenly across subscales
- more than 50 scored items without attention checks
- more than 2 attention checks

### Editing questions

- Add, remove, or reorder rows as needed.
- Keep IDs unique and stable.
- Every one of the ten channel-language combinations must retain at least one item.
- The fast and deep forms have separate content hashes (`surveyId`). The fast hash is unchanged by adding the deep supplement; the deep hash includes the supplement and attention checks.
- Changing either bank changes the relevant identity. Old shared links and saved progress are then rejected with an explicit message rather than silently scored against different content. This is deliberate.
- Presentation order is generated at runtime from the CSVs, not hardcoded in JavaScript. Attention checks are inserted between scored questions.

---

## Results, answer keys, and exports

### Answer key format

The results URL contains a Base64URL-encoded JSON payload:

```json
{
  "v": 1,
  "s": "dual-28fae3e551712067",
  "a": {
    "in01": 4,
    "in02": 5
  }
}
```

- `v` — answer-key format version.
- `s` — content-derived survey identity. The ID identifies the form; there is no separate form field.
- `a` — responses keyed by stable question ID. Deep keys include the two attention responses.
- The payload is compact: about 700 URL characters for the fast form and about 1,400 for the deep form.
- The results page tries both the fast and deep surveys, matches the key's `s`, validates version, completeness, IDs, and 1–6 integer ranges, then **recalculates** the scores locally. Any extra supplied “scores” are ignored.

The URL format is:

```text
/results/?answer_key=BASE64URL_STRING
```

### Results page behaviour

- With a valid key: renders both profiles, the matched form label, the scored item count, and any attention-check result.
- Deep results show `2/2 attention checks` when both checks pass, or a visible reliability warning when one fails.
- With no key: offers a “View my results” action for the most recent completed assessment saved on this device, plus a form to paste another results link or answer key.
- With an invalid, incomplete, or unsupported key: shows a readable error and keeps the recovery actions available.
- **Generate AI explanation prompt** opens a consent dialog. It warns that the results are personal, recommends a private/incognito window instead of a signed-in AI account, and only reveals the prompt after **I understand**.
- The generated prompt contains both profiles, relative shares, absolute intensities, bands, ties, a full “how to read” section, and instructions that keep the AI non-diagnostic. It contains aggregated scores only — no name, item-level responses, or answer key.
- The prompt can be copied with one button and reviewed in a scrollable plain-text block before sharing.
- The AI feature lives in its own centered section with a short title, description, and centered actions.
- Share link, JSON export, human-readable text report, and print/PDF are available from the results page.
- A dedicated **Method & data** page explains the scale, formulas, safeguards, bands, and limits, and renders either form’s item bank with each item’s derived unit weight (`1 / k_L`) live from the CSVs.
- The JSON export contains individual responses, corrected responses, both profiles, the formulas, and a disclaimer.
- The text report is a fixed-width, human-readable profile summary.

### Sharing warning

Base64 is encoding, **not encryption**. A results URL contains the responses. No name, email, or other identifying information is included, but anyone with the link can decode the answers. The UI states this next to the share controls.

---

## Privacy and local storage

- No server, database, account, analytics, or third-party requests.
- The questionnaire is fetched as a local static file; scoring and export happen in the browser.
- Progress is stored under `ll.progress.v2` in `localStorage`, including answers, current question, survey ID, presentation order/seed, and last update time.
- Manual theme preference is stored under `ll.theme.v1`.
- On reload with partial progress, the landing screen shows **Continue assessment** and **Start over** instead of a fresh Begin button. Continue restores the last unanswered question; the saved question number and time are shown. If everything is complete, the completion state is shown.
- There is no Restart control inside the questionnaire. Starting over is a deliberate action from the landing screen or completion screen, and it warns before erasing saved answers and beginning a new assessment.
- **Erase local data** clears progress and theme preference. A copied results URL remains usable because it carries its own answer key.
- A results page opened from a link does not transmit the key anywhere; the key stays in the URL and is decoded locally.
- The AI explanation prompt is generated locally on the results page. Nothing is sent anywhere when it is generated. If the user copies it into an external AI service, that service's privacy and retention policies apply; the UI recommends a private/incognito window and shows the warning before revealing the prompt.

The site sets `referrer` to `no-referrer`, uses no external fonts or scripts, and includes no analytics.

---

## Architecture

```text
/
├── index.html                  Landing, questionnaire, completion, method summary, privacy
├── results/index.html          Shareable, locally recalculated results
├── method/index.html           Full method explanation + live fast/deep item banks and weights
├── assets/
│   ├── css/
│   │   ├── themes.css          Light/dark tokens, all theme colour
│   │   ├── base.css            Reset, typography, focus, accessibility primitives
│   │   ├── layout.css          Editorial grid, page structure, responsive layout
│   │   ├── components.css      Buttons, answer controls, profiles, dialogs, print
│   │   └── method.css          Method page, scale table, weight cards, item banks
│   ├── js/
│   │   ├── config.js           Forms, channels, languages, scale, bands, storage keys
│   │   ├── csv.js              RFC 4180 parser + schema validation + attention rows
│   │   ├── survey.js           Form loading, content identity, interleaved order, resume helpers
│   │   ├── scoring.js          Pure scoring engine (means, A_L, R_L, ranks, attention flags)
│   │   ├── interpretation.js   Presentation-only band and formatting helpers
│   │   ├── ai-prompt.js        Local, non-diagnostic AI explanation prompt builder
│   │   ├── answer-key.js       Base64URL encode/decode + strict validation
│   │   ├── storage.js          Versioned localStorage progress
│   │   ├── presentation.js     Score → display view model
│   │   ├── report.js           JSON export and human-readable text report
│   │   ├── questionnaire.js    One-question-at-a-time UI controller
│   │   ├── results.js          Results page controller
│   │   ├── method-page.js      Live fast/deep item banks, subscale counts, derived weights
│   │   ├── nav.js              Mobile burger menu disclosure and focus/close behaviour
│   │   ├── theme.js            System default, manual override, persistence
│   │   ├── ui.js               Safe DOM helpers, clipboard, downloads, status panels
│   │   ├── local-data.js       Shared “erase local data” action
│   │   └── app.js              Questionnaire bootstrap
│   └── favicon.svg
├── data/questions.csv          Fast-form item bank (50 scored)
├── data/questions-deep.csv      Deep supplement (50 scored + 2 attention checks)
├── tests/                      Node built-in test suite
├── method.md                   Authoritative methodology
├── package.json                Test script, no runtime dependencies
├── .nojekyll
└── README.md
```

### Separation of concerns

- **Content** lives only in the CSVs. No question text is hardcoded in UI code.
- **Scoring** is pure and DOM-free; it validates complete answer sets and never reads storage, the URL, or the DOM.
- **Answer keys** validate before scoring; they carry responses only.
- **Presentation** handles labels, rounding, and bands. It does not recompute scores.
- **UI controllers** own DOM, local persistence, keyboard handling, and navigation.
- **Theme tokens** are CSS custom properties, so no component owns theme colour.

---

## Tests

```bash
npm test
```

The suite uses Node's built-in test runner and has no dependencies. It covers:

- RFC 4180 CSV parsing: quoting, commas, escaped quotes, multiline fields, CRLF, BOM, malformed quoting
- CSV schema and validation failures, duplicate IDs, missing combinations, warnings, attention rows
- Fast/deep bank structure, 100 scored items, 20 reverse keys, two attention checks
- Reverse correction, scale endpoints, the method's formula examples, unequal item counts, ties, incomplete/invalid answer rejection, attention scoring
- Answer-key round trips, Base64URL alphabet, malformed/unsupported keys, survey mismatch, incomplete keys, extra keys, invalid ranges, fast/deep separation
- Survey identity determinism, interleaving, attention insertion, order validation, resume logic
- Progress persistence, corruption handling, storage unavailability, form-specific keys, clearing
- Interpretation band boundaries and report/export construction
- AI prompt construction, privacy exclusions, metric explanations, and tie handling

Manual/browser checks performed during development:

- questionnaire loads from CSV and displays exactly one question
- progress bar, numbering, previous/next, review, continue/start over
- answer changes save and survive reload; resume chooses the first gap
- keyboard shortcuts (`1`–`6`, `P`, `N`, arrows outside the option group)
- completion state and generation of a shareable results key
- shared key opens directly and survives reload
- fast/deep selector changes item count, time estimate, progress total, and saved progress
- deep form presents 100 scored questions plus 2 attention checks and flags a failed check on results
- method page switches between fast and deep, computes each subscale’s item weight, and lists both banks
- mobile burger menu contains navigation, theme, GitHub, and erase-data actions; closes on link, Escape, and outside click
- GitHub icon and external link in the header
- invalid keys show a safe error state
- no-key results page offers local completed results and import
- JSON/text downloads and print styles
- light/dark theme toggle, system default, persistence, reset
- responsive 390px layout with no horizontal overflow
- Lighthouse accessibility/best-practices/SEO: 100 on landing, questionnaire, results, and method pages

---

## Design notes

The visual language is Swiss/International Typographic Style:

- 1px rules, zero border radius, no decorative shadows
- a 12-column-like editorial grid, restrained warm-paper/ink palette, one red accent
- strong display typography with a system Helvetica/Segoe stack
- dense data tables rendered as responsive definition rows
- stacked relative-share bars and independent absolute-intensity bars
- `prefers-color-scheme` default plus a persisted manual toggle
- print styles that keep both profiles on paper

The interface is vanilla HTML/CSS/ES modules. No framework, bundler, external font, icon library, chart library, or analytics package is used.

---

## Scope and limitations

- This is a structured self-reflection tool, not a diagnosis and not a substitute for professional relationship counselling.
- Love languages are treated as a communication heuristic, not a comprehensive theory of relationships.
- Scores are self-report and can change with context and time.
- Receptive items ask how care is experienced; expressive items ask what the respondent reports doing. Absolute input–output comparisons are approximate and can be affected by self-presentation.
- Receptive Physical Touch includes physical proximity as well as tactile contact; expressive Physical Touch is tactile. Cross-channel Touch contrasts are not strictly equivalent.
- The deep form measures the same five facets twice rather than adding new facets. This adds precision, not breadth, and local item dependence can inflate reliability estimates. A CFA should allow paired residuals or use a testlet/bifactor model.
- Automated tests enforce structure, exact-text uniqueness, and facet-set reuse; they do not detect semantic paraphrase or positive/negative mirror wording. That still needs human review.
- The three deep-only ceiling items (`in21b`, `out09b`, `out18b`) were revised in the current bank. The deep survey hash changes, so existing deep links and saved deep progress are intentionally invalidated; the fast form's content and hash are unchanged.
- The method's descriptive bands are a presentation convention (see above); the arithmetic is implemented exactly.
- The answer-key survey hash intentionally invalidates old links and saved progress when the relevant item bank changes. This protects against silently reinterpreting old responses.
- Base64URL answer keys are not encrypted. Do not put names, emails, or other identifying information in a results link; the app never collects them.
