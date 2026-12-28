# CiviLITE

Geotechnical calculators with working, charts, sources and 0 to 30 decimal places (5 by default).

| Group | Calculators |
|---|---|
| Stress under loads | Point, line, strip, rectangular and circular loads (Boussinesq, with Westergaard for point and rectangular loads), several loads together |
| Soil and water | Effective stress in layers, weight and volume relations, permeability tests, upward seepage |
| Site and lab tests | SPT correction, CPT interpretation, liquefaction, shear strength (direct shear and triaxial), soil classification (USCS and IS 1498) |
| Foundations | Bearing capacity (Vesic, Hansen, Meyerhof, Terzaghi), footing size, immediate settlement, consolidation in one or several layers, vertical drains, single piles, pile groups, lateral load on piles |
| Walls and slopes | Rankine, Coulomb and Mononobe-Okabe earth pressure, retaining wall stability, infinite slopes, slip circles (Bishop) |

For study and preliminary checks. Confirm any design with site data and the local code.

Inputs start empty. The **i** beside each one explains it and lists typical values. Results appear after
**Calculate** and then follow every change, with safety factors compared with common limits. Load, footing, pile,
wall and slope pages have a drawing that follows the inputs. Results can be saved in the browser, compared with another case, passed to
a related calculator, exported as CSV or printed as a report.

**Projects** tie the work on a site together. The open project stays in a bar on every page, with its overview, ground,
calculations, drawings and report (`/project`). Soil layers are entered once. **Fill soil from a project** copies them into a
calculator, and the project marks a calculation as out of date when that soil changes later. Section drawings can be kept in a
project and take its soils. The report gathers the ground, results, checks, working and drawings. Everything stays in the
browser, and backups are JSON files. **Ctrl K** searches calculators, projects, calculations and drawings.

After the first visit the app also works without a connection. `lib/offline.js` turns the calculation engine into a browser
module and lists the files to keep. The network always comes first, so new versions show up at once. Browsers allow this on
https and on localhost only.

## Run

Needs Node.js 20 or newer.

```sh
npm install
npm start      # http://localhost:2000, or set PORT
npm test
```

Browser tests: `npx playwright install chromium` once, then `npm run test:ui`. GitHub runs both sets on every push.

## Put it online

`render.yaml` sets the app up on Render from this repository. Elsewhere, run `npm ci --omit=dev` and `npm start`.

| Setting | Use |
|---|---|
| `PORT` | Port to listen on, 2000 by default |
| `TRUST_PROXY` | Set to `1` behind one hosting proxy, so the request limit applies to each visitor |
| `RATE_LIMIT` | Calculations allowed per visitor each minute, 180 by default |

`GET /healthz` answers when the app is running.

The terms and privacy pages are `views/terms.ejs` and `views/privacy.ejs`. Update them, and the date in `app.js`, if the
app starts to store or share anything new.

## Precision

Inputs are read as exact decimals and calculated with 80 significant digits, so all 30 decimals shown are
correct for the formula. That is accuracy of arithmetic, not of the soil data or the theory. Charts use ordinary
double precision.

## API

```sh
curl localhost:2000/api/calculate/point-load -H 'content-type: application/json' \
  -d '{"inputs":{"Q":"1000","x":"1","y":"0","z":"2","nu":"0.3"},"units":"si","decimals":30}'
```

- `GET /api/calculators` lists every calculator with its inputs and units.
- `POST /api/calculate/:id` takes `inputs` (send numbers as strings to keep every digit), `units` (`si` or `us`) and
  `decimals` (0 to 30). Bad input returns status 422 with a message for each field.

## Add a calculator

Add an object with its fields, sources and a `compute` function to a file in `lib/calculators/`, and describe each
input in `lib/calculators/info.js`. The page, checks,
units, API, print and CSV follow from it. Add a test that compares it with a published or independent value.

## Section workspace

`/section` is a drawing workspace: ground, soil layers, water and loads drawn to scale, then a search for the slip, circular or not, with the lowest factor of safety. Anchors, walls, footings, standing water and construction stages are included. Borehole logs can be typed in or imported from AGS 4 and CSV files, and joined into layers. It runs in the browser.

- `public/js/section/engine.mjs`: the analysis (Bishop, Spencer, Fellenius) on any layered section. No dependencies, also used by the tests.
- `public/js/section/model.mjs`: the drawing as data, checks on opened files, DXF import and export (text DXF, metres).
- `public/js/section/app.mjs`: drawing, command line, side panel, undo, files and printing.

- `public/js/section/seepage.mjs`: steady water flow by finite elements. `settle.mjs`: settlement between two drawings, and how long it takes to drain.

- `public/js/section/drain.mjs`: movement and draining water together over time (Biot), on the same elements.
- `public/js/section/fem.mjs`: ground stress and movement by finite elements (plane strain, eight-node elements, Mohr-Coulomb), between stages, with concrete, anchors, standing water and earthquakes, and a factor of safety by strength reduction. Soil can slip along concrete in a thin skin with part of its strength, and can crack where it is pulled.

Limits: metric units only.

## Design codes and languages

- `lib/calculators/codes.js`: footing, wall, slope and pile checks to Eurocode 7, Indian Standards and AASHTO LRFD. The Eurocode 7 footing, wall and pile checks reproduce published examples (`test/books.test.js`). The AASHTO footing factors agree with FHWA NHI-06-089. The IS factors agree with IS 6403:1981, IS 456:2000 and IS 2911 (Part 1/Sec 2): 2010, and the AASHTO wall, slope and pile factors with the Wisconsin DOT Bridge Manual and the Caltrans amendments. Codes change, so compare them with your own edition before relying on a result.
- `public/js/lang/`: Hindi, Chinese and French wording, one `English|own` pair to a line and the same keys in each file. Text without a pair stays in English. None of it has been reviewed by an engineer who speaks the language.

## Accounts and shared projects

Off unless a PostgreSQL database is given, so everything stays in the browser by default.

- `DATABASE_URL=postgres://...` turns accounts on. The tables are made on the first request. Use `?sslmode=require` if your host asks for it, and set `TRUST_PROXY=1` behind a hosting proxy so that the sign-in cookie is marked secure.
- `ACCOUNTS=memory npm start` tries them out with a throwaway database that is lost when the app stops. On Windows PowerShell: `$env:ACCOUNTS="memory"; npm.cmd start`.

`lib/accounts.js` holds sign-in and sharing, `lib/db.js` the tables, and `public/js/cloud.js` keeps browser copies in step. People choose a user name, with no email address, so a recovery code is the only way back after a forgotten password. Whoever turns this on is responsible for the stored data: read the privacy page and the law that applies, and set up database backups.
