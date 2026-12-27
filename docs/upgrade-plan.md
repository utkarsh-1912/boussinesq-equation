# Upgrade plan

The app has 29 calculators. This list shows what the plan covered and what is left.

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

## Next

| Upgrade | Why | Size |
|---|---|---|
| Check against worked examples in named books | Many checks are hand calculations or values known from memory. Someone with the books should confirm them | Medium |
| One soil profile used everywhere | Enter the site's layers once and reuse them | Medium |
| Works without internet | Needs the engine to run in the browser as well as on the server | Medium |
| Pile groups in sand, layered slopes, surcharge and water in slip circles | Not covered by the new calculators | Large |

## Only if there is demand

- Design code checks with partial factors, one code at a time, each checked by an engineer who uses it.
- Accounts and shared projects. These bring passwords, backups and privacy duties.
- Hindi and other languages.

## Rules for every upgrade

- A new formula needs a source and an independent check before it ships.
- Each input needs its "i" text, unit and limits.
- Pages stay blank at the start, and results stay hidden until Calculate.

## Interface plan

Done: Calculate always in view, inputs under headings, searchable side list, clearer result buttons, results compared
with limits, and live drawings for the footing, retaining wall and slope.

Next: drawings for piles, loads and soil layers; charts that enlarge and download; projects with rename and duplicate;
recent and favourite calculators; inputs and results as tabs on phones; a title block and logo on reports.

## Section workspace: towards a GEO5-style platform

Built: drawing with snapping and typed coordinates, layers, water, loads, boreholes, search for circular and other slips, anchors, standing water, construction stages with cut and fill, walls and footings linked to their calculators, DXF in and out.

Next, in this order:
1. Settlement under an embankment from the same layers.
2. Tension cracks, seepage and finite elements. These need a much larger engine and their own checks.
