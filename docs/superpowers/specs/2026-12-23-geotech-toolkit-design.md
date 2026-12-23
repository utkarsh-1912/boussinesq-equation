# CiviLITE geotechnical toolkit: design

**Why:** the app was a three-formula Boussinesq calculator, and two of its formulas were wrong. It becomes a
general geotechnical calculator that students and engineers can use for checks they can trust.

**Goals**
- Cover stress distribution, in-situ stress and soil properties, foundations, retaining walls, slopes and piles.
- Results to 0-30 decimal places, default 5. Inputs are read as exact decimals.
- Show working, assumptions and sources for every result. Metric and imperial units.
- Charts, printable sheet, CSV and shareable links.

**Non-goals:** accounts, saved projects, finite elements, code-compliance design (Eurocode 7 / IS / AASHTO factors).
**Must not:** present 30-digit arithmetic as 30-digit accuracy about soil.

**Approaches considered**
1. *Registry of calculators on the server, one generic interface (chosen).* A calculator is one object: fields,
   formulas, sources. Pages, validation, units, API, print and CSV come for free.
2. *One hand-written page per calculator*, as before. Simple, but 19 near-copies that drift apart.
3. *Everything in the browser.* Works offline, but drops the backend and the API.

**How**
- `lib/num.js`: decimal.js at 80 significant digits, plus a float class with the same methods, so one copy of each
  stress formula serves both exact answers and fast charts.
- `lib/kernels.js`: stress formulas. `lib/calculators/*`: the registry. `lib/engine.js`: parse, validate, convert, format.
- `app.js`: pages and JSON API. `server.js`: starts it. `public/`: interface without a framework or build step.
- Old `/Point`, `/Linear`, `/Circular` links redirect to their replacements.

**Proof:** each stress formula against independent numerical integration; other methods against textbook values;
API and browser checks.
