# Upgrade plan

The app has 30 calculators. This list shows what the plan covered and what is left.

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

## Next

| Upgrade | Why | Size |
|---|---|---|
| Check against worked examples in named books | Many checks are hand calculations or values known from memory. Someone with the books should confirm them | Medium |
| Walls, footings, anchors and construction stages in the finite elements | The workspace now has stress and movement by finite elements for soil, water and loads only | Large |

## Only if there is demand

- Design code checks for walls, slopes and piles. The footing check covers Eurocode 7, IS 6403 and AASHTO, and needs review by an engineer who uses each code.
- Accounts and shared projects. These bring passwords, backups and privacy duties.
- Hindi for summaries, help and pop-ups, and other languages. Menus, buttons, headings, calculator names and most inputs are done, and need review by a Hindi speaker.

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
