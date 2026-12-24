# Upgrade plan

Where the app is now: 17 calculators, 0 to 30 decimals, metric and imperial units, charts, print, CSV, share links, a
JSON API and 37 automated tests. This plan lists what to add next, in order. Nothing here is built yet.

## Stage 1: Make it trustworthy and live

| Upgrade | Why | Size | Done when |
|---|---|---|---|
| Check against published examples | Several methods are tested by hand calculation only | Medium | Each calculator reproduces at least one worked example from a named book, and its page says which |
| Run the tests on every push | Nothing stops a broken change reaching `main` today | Small | GitHub shows pass or fail on each change |
| Browser tests kept in the project | The browser checks used so far are not in the repository | Small | Blank start, pop-ups, units, errors, print and phone layout are tested on every push |
| Put it online | The old Heroku address was removed and there is no live version | Small | A public address runs `main`, with a health check |
| Limit API requests | A public address can be flooded with heavy calculations | Small | Too many requests from one source get a clear "try again" answer |

## Stage 2: Finish the common design jobs

| Upgrade | What it adds | Size |
|---|---|---|
| Retaining wall stability | Sliding, overturning and bearing under the base, using the existing earth pressure results | Medium |
| Settlement through layers | Consolidation of several clay layers, with the added stress taken from the footing load automatically | Medium |
| Footing sizing | Enter a column load and get the smallest footing that passes both bearing and settlement | Medium |
| SPT and CPT | Corrected blow counts, estimated friction angle, strength and stiffness, passed on to other calculators | Medium |
| Slip circle stability | Bishop's method with a search for the worst circle, drawn on the slope | Large |
| Pile groups and lateral load | Group efficiency, block failure, and Broms' method for sideways load | Medium |
| Liquefaction check | Safety at each depth from SPT values and earthquake size | Medium |

## Stage 3: Work like a project tool

| Upgrade | What it adds | Size |
|---|---|---|
| Send a result to another calculator | For example, stress under a load goes straight into consolidation | Small |
| Soil profile used everywhere | Enter the site's layers once and reuse them in every calculator | Medium |
| Saved projects on the device | Name, reopen and duplicate calculations, with no account needed | Medium |
| Compare cases | Two or three sets of inputs side by side | Medium |
| Calculation report | Project name, engineer, date, inputs, working, charts and sources in one PDF | Medium |
| Works without internet | Install on a phone for site use. Needs the engine to run in the browser as well as on the server | Medium |

## Stage 4: Only if there is demand

- Design code checks with partial factors. One code at a time, each checked by an engineer who uses it.
- Accounts and shared team projects. This brings passwords, backups and privacy duties, so it should wait for real users.
- Hindi and other languages.

## Rules for every upgrade

- A new formula needs a source and an independent check before it ships.
- Each input needs its "i" text, unit and limits.
- Pages stay blank at the start, and results stay hidden until Calculate.

## Decisions needed

1. Who it is mainly for: students, or engineers preparing real calculations. Students make Stage 1 and pop-up teaching
   content the priority; engineers make reports and saved projects the priority.
2. Which design code matters first: IS, Eurocode 7 or AASHTO.
3. Where to host it.
