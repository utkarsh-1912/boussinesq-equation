# Upgrade plan

The app has 33 calculators. This list shows what the plan covered and what is left.

## Done in version 2

- Site tests: SPT correction, CPT interpretation, liquefaction.
- Foundations: footing size, settlement through layers, pile groups in clay, sideways load on piles.
- Walls and slopes: retaining wall stability, slip circles with a search.
- Working with results: save in the browser, compare two cases, pass a result to another calculator, printed report.
- Safety net: automatic tests on GitHub, browser tests in the project, a limit on requests, a health check, and hosting
  settings for Render.
- Each calculator says how it was checked, under "Formula and assumptions".

## Done since

- Lab tests: shear strength and soil classification. Foundations: vertical drains.
- Workspace: boreholes from AGS 4 or CSV files, joined into layers.
- Home page: jump links, common workflows and clearer card text. A page that lists every method, source and check.

- One soil profile per project, used to fill any calculator that asks for soil values. Projects with rename, duplicate,
  search and backup files.
- Works without internet after the first visit.
- Pile groups in sand, and a load behind the crest in the slip circle calculator. Layers, a water line and part loads are
  in the workspace.

- Projects as the centre of the app: an open project on every page, calculations linked to its ground, drawings kept in it,
  one report, and search across everything.

## Next

| Upgrade | Why | Size |
|---|---|---|
| More worked examples from named books | `test/books.test.js` holds published examples for bearing capacity, consolidation, slopes, earth pressure, retaining walls, liquefaction, and Eurocode 7 footings, walls and piles. The IS, AASHTO wall and AASHTO pile checks are tested against the printed factors and formulas; a complete worked example of each, and of a slope checked to a code, is still wanted | Medium |

## Only if there is demand

- Review of the design code checks (footing, wall, slope, pile) by an engineer who uses each code.
- Turning on accounts and shared projects. They are built, and need a database and an owner for the data.
- Legal pages in Hindi, Chinese and French (these need a lawyer), and other languages. The rest is done and needs review by an engineer who speaks each one.

## Rules for every upgrade

- A new formula needs a source and an independent check before it ships.
- Each input needs its "i" text, unit and limits.
- Pages stay blank at the start, and results stay hidden until Calculate.

## Interface plan

Done: Calculate always in view, inputs under headings, searchable side list, clearer result buttons, results compared
with limits, live drawings for loads, soil layers, footings, piles, walls and slopes, charts that enlarge and save as
images, projects, recent and favourite calculators, inputs and results in turn on phones, and a title block and logo on
reports.

## Section workspace: towards a GEO5-style platform

Built: drawing with snapping and typed coordinates, layers, water, loads, boreholes, search for circular and other slips, anchors, standing water, construction stages with cut and fill, walls and footings linked to their calculators, DXF in and out.
Also steady water flow, tension cracks, and settlement between two stages.
