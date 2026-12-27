'use strict';
const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const { rateLimit } = require('express-rate-limit');
const { groups, byId } = require('./lib/calculators');
const offline = require('./lib/offline');
const db = require('./lib/db').open();
const accounts = require('./lib/accounts');
const { CHECKED } = require('./lib/calculators/info');
const { calculate, describe, unitTable, InputError, MAX_DECIMALS, DEFAULT_DECIMALS, MAX_ROWS } = require('./lib/engine');

const app = express();
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');
// Behind one hosting proxy the visitor's address is in a header. Only trust it when told to.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));
app.get('/healthz', (req, res) => res.json({ ok: true }));
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:'], fontSrc: ["'self'"],
      // The app is also run over plain http on a local machine.
      upgradeInsecureRequests: null,
    },
  },
}));
app.use(compression());
app.use(express.static(path.join(__dirname, 'public')));
for (const font of ['barlow', 'barlow-semi-condensed', 'dm-mono']) {
  const dir = path.dirname(require.resolve(`@fontsource/${font}/package.json`));
  app.use(`/fonts/${font}`, express.static(path.join(dir, 'files'), { maxAge: '30d' }));
}
app.locals.groups = groups;
app.locals.names = Object.fromEntries([...byId].map(([id, c]) => [id, c.title.toLowerCase().replace(/^(spt|cpt)/, (m) => m.toUpperCase())]));
app.locals.unitTable = unitTable();
app.locals.limits = { maxDecimals: MAX_DECIMALS, defaultDecimals: DEFAULT_DECIMALS, maxRows: MAX_ROWS };
// Safe to place inside a <script type="application/json"> element.
app.locals.json = (data) => JSON.stringify(data).replace(/</g, '\\u003c');

app.get('/', (req, res) => res.render('home', { title: 'Geotechnical design', current: null }));

app.get('/calculators/:id', (req, res, next) => {
  const calc = byId.get(req.params.id);
  if (!calc) return next();
  res.render('calculator', { title: calc.title, current: calc.id, calc: describe(calc) });
});

app.locals.wide = false;
app.locals.accounts = Boolean(db);
app.locals.contact = 'https://github.com/utkarsh-1912/boussinesq-equation/issues';
// Change this date whenever the wording of either page changes.
app.locals.legalDate = '27 December 2026';
app.get('/section', (req, res) => res.render('section', { title: 'Section workspace', current: null, wide: true }));
app.get('/project', (req, res) => res.render('project', { title: 'Project', current: null }));
app.get('/projects', (req, res) => res.render('projects', { title: 'Projects', current: null }));
if (db) app.get('/account', (req, res) => res.render('account', { title: 'Account', current: null }));
app.get('/methods', (req, res) => res.render('methods', { title: 'Methods and sources', current: null, checked: CHECKED }));
app.get('/terms', (req, res) => res.render('terms', { title: 'Terms of use', current: null }));
app.get('/privacy', (req, res) => res.render('privacy', { title: 'Privacy', current: null }));

const made = { engine: offline.engine(), catalogue: JSON.stringify([...byId.values()].map(describe)), worker: offline.serviceWorker(['/', '/section', '/project', '/projects', '/catalogue.json', '/methods', '/terms', '/privacy', ...[...byId.keys()].map((id) => `/calculators/${id}`)]) };
app.get('/catalogue.json', (req, res) => res.type('json').set('Cache-Control', 'no-cache').send(made.catalogue));
app.get('/engine.js', (req, res) => res.type('js').send(made.engine));
app.get('/sw.js', (req, res) => res.type('js').set('Cache-Control', 'no-cache').send(made.worker));

// Addresses from the first version of the app.
app.get('/Point', (req, res) => res.redirect(301, '/calculators/point-load'));
app.get('/Linear', (req, res) => res.redirect(301, '/calculators/line-load'));
app.get('/Circular', (req, res) => res.redirect(301, '/calculators/circular-load'));

if (db) app.use('/api/online', accounts(db, { strict: !process.env.RATE_LIMIT }));
const api = express.Router();
api.use(express.json({ limit: '32kb' }));
api.get('/calculators', (req, res) => {
  res.json({
    units: app.locals.unitTable,
    groups: groups.map((g) => ({ id: g.id, title: g.title, calculators: g.items.map(describe) })),
  });
});
api.get('/calculators/:id', (req, res, next) => {
  const calc = byId.get(req.params.id);
  if (!calc) return next();
  res.json(describe(calc));
});
// Enough for steady typing, not for a flood.
const limiter = rateLimit({
  windowMs: 60_000, limit: Number(process.env.RATE_LIMIT) || 180, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Too many calculations in a short time. Wait a minute, then try again.' },
});
api.post('/calculate/:id', limiter, (req, res, next) => {
  const calc = byId.get(req.params.id);
  if (!calc) return next();
  const { inputs, units, decimals } = req.body || {};
  res.json(calculate(calc, inputs, { units, decimals }));
});
api.use((req, res) => res.status(404).json({ error: 'There is no such calculator or address.' }));
// eslint-disable-next-line no-unused-vars
api.use((err, req, res, next) => {
  if (err instanceof InputError) return res.status(422).json({ error: err.message, fields: err.fields });
  if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'The request could not be read. Send JSON.' });
  console.error(err);
  res.status(500).json({ error: 'The calculation failed. Check the inputs and try again.' });
});
app.use('/api', api);

app.use((req, res) => res.status(404).render('missing', { title: 'Page not found', current: null }));

module.exports = app;
