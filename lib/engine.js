'use strict';
const { Big } = require('./num');
const { UNITS } = require('./units');
const { INFO, MORE, CHECKED, LINKS, SECTIONS, DRAWINGS } = require('./calculators/info');

const MAX_DECIMALS = 30;
const DEFAULT_DECIMALS = 5;
const MAX_ROWS = 20;
const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d{1,2})?$/i;

/** A problem with what was typed: `fields` maps an input id to a message. */
class InputError extends Error {
  constructor(message, fields = {}) {
    super(message);
    this.fields = fields;
  }
}
const reject = (field, message) => { throw new InputError(message, { [field]: message }); };

const unitOf = (q, system) => UNITS[q || 'ratio'][system];

function parseNumber(raw, f, system) {
  const text = String(raw ?? '').trim();
  if (text === '') {
    if (f.optional) return { value: null };
    return { error: `Enter ${f.label.toLowerCase()}.` };
  }
  if (text.length > 60 || !NUMBER.test(text)) return { error: 'Enter a number, such as 2.5 or 1e3.' };
  const [label, factor] = unitOf(f.q, system);
  const value = new Big(text).times(factor);
  // Limits are defined in internal units, so show them in the unit on screen.
  const show = (limit) => `${new Big(limit).div(factor).toSignificantDigits(4).toString()}${label ? ` ${label}` : ''}`;
  if (f.above !== undefined && value.lte(f.above)) return { error: `Must be greater than ${show(f.above)}.` };
  if (f.below !== undefined && value.gte(f.below)) return { error: `Must be less than ${show(f.below)}.` };
  if (f.min !== undefined && value.lt(f.min)) return { error: `Must be at least ${show(f.min)}.` };
  if (f.max !== undefined && value.gt(f.max)) return { error: `Must be at most ${show(f.max)}.` };
  if (f.integer && !value.isInteger()) return { error: 'Enter a whole number.' };
  if (value.abs().gt('1e12')) return { error: 'This number is too large.' };
  if (!value.isZero() && value.abs().lt('1e-15')) return { error: 'This number is too close to zero.' };
  return { value };
}

const visible = (f, values) => !f.showIf || Object.entries(f.showIf).every(([k, v]) => [].concat(v).includes(values[k]));

function parseOne(f, raw, system) {
  if (f.type === 'select') {
    const value = raw === undefined || raw === '' ? f.def : raw;
    return f.options.some((o) => o.value === value) ? { value } : { error: 'Choose one of the listed options.' };
  }
  return parseNumber(raw, f, system);
}

function parseInputs(calc, inputs, system) {
  const values = {};
  const errors = {};
  // Choices first: they decide which other fields apply.
  const ordered = [...calc.fields].sort((a, b) => (b.type === 'select') - (a.type === 'select'));
  for (const f of ordered) {
    if (!visible(f, values)) continue;
    if (f.type !== 'table') {
      const { value, error } = parseOne(f, inputs[f.id], system);
      if (error) errors[f.id] = error; else values[f.id] = value;
      continue;
    }
    const rows = inputs[f.id];
    if (!Array.isArray(rows) || rows.length === 0) { errors[f.id] = 'Add at least one row.'; continue; }
    if (rows.length > MAX_ROWS) { errors[f.id] = `Use at most ${MAX_ROWS} rows.`; continue; }
    values[f.id] = rows.map((row, i) => {
      const out = {};
      for (const c of [...f.columns].sort((a, b) => (b.type === 'select') - (a.type === 'select'))) {
        if (!visible(c, out)) continue;
        const { value, error } = parseOne(c, row?.[c.id], system);
        if (error) errors[`${f.id}.${i}.${c.id}`] = error; else out[c.id] = value;
      }
      return out;
    });
  }
  const count = Object.keys(errors).length;
  if (count) throw new InputError(count === 1 ? 'Check the highlighted value.' : `Check the ${count} highlighted values.`, errors);
  return values;
}

function formatNumber(value, decimals) {
  const v = new Big(value);
  let text = v.toFixed(decimals);
  if (/^-0(\.0*)?$/.test(text)) text = text.slice(1);
  const out = { value: text };
  // A non-zero answer must never look like zero.
  if (!v.isZero() && new Big(text).isZero()) out.approx = v.toExponential(4);
  return out;
}

/** Compares a result with a limit, in words as well as true or false. */
function judge(value, { min, max }, unit, factor) {
  const limit = `${new Big(min ?? max).div(factor).toSignificantDigits(4).toString()}${unit ? ` ${unit}` : ''}`;
  if (max !== undefined) return new Big(value).lte(max) ? { ok: true, text: `Within ${limit}` } : { ok: false, text: `Above ${limit}` };
  return new Big(value).gte(min) ? { ok: true, text: `Meets ${limit}` } : { ok: false, text: `Below ${limit}` };
}

function present(item, system, decimals) {
  const { value, q, check, ...rest } = item;
  if (typeof value === 'string') return { ...rest, value, unit: '' };
  const [unit, factor] = unitOf(q, system);
  const shown = new Big(value).div(factor);
  if (check) rest.check = judge(value, check, unit, factor);
  // `full` keeps enough figures to pass the result on, whatever number of decimals is on show.
  return { ...rest, ...formatNumber(shown, decimals), full: shown.toSignificantDigits(15).toString(), unit };
}

function presentChart(chart, system) {
  const scale = (axis) => {
    const [unit, factor] = unitOf(axis.q, system);
    const f = factor.toNumber();
    return { axis: { ...axis, unit }, to: (n) => (n === null ? null : n / f) };
  };
  const x = scale(chart.x), y = scale(chart.y);
  if (chart.type === 'xy') {
    return {
      ...chart, x: x.axis, y: y.axis,
      series: chart.series.map((s) => ({ ...s, points: s.points.map(([a, b]) => [x.to(a), y.to(b)]) })),
      marker: chart.marker && { ...chart.marker, x: x.to(chart.marker.x), y: y.to(chart.marker.y) },
    };
  }
  const v = scale(chart.value);
  return {
    ...chart, x: x.axis, y: y.axis, value: v.axis,
    xs: chart.xs.map(x.to), ys: chart.ys.map(y.to),
    grid: chart.grid.map((row) => row.map((n) => Number(v.to(n).toPrecision(6)))),
    levels: niceLevels(v.to(chart.reference)),
    loads: chart.loads.map((l) => ({ ...l, x1: x.to(l.x1), x2: x.to(l.x2) })),
    marker: { x: x.to(chart.marker.x), y: y.to(chart.marker.y) },
  };
}

// Isobars at fixed fractions of a reference stress, rounded to two figures.
const niceLevels = (ref) => [...new Set([0.05, 0.1, 0.2, 0.4, 0.6, 0.8].map((f) => Number((f * ref).toPrecision(2))))];

function normaliseOptions({ units, decimals } = {}) {
  const system = units === undefined || units === '' ? 'si' : units;
  if (system !== 'si' && system !== 'us') reject('units', 'Units must be "si" or "us".');
  const dp = decimals === undefined || decimals === '' ? DEFAULT_DECIMALS : Number(decimals);
  if (!Number.isInteger(dp) || dp < 0 || dp > MAX_DECIMALS) {
    reject('decimals', `Decimal places must be a whole number from 0 to ${MAX_DECIMALS}.`);
  }
  return { system, dp };
}

function calculate(calc, inputs, options) {
  const { system, dp } = normaliseOptions(options);
  const values = parseInputs(calc, inputs || {}, system);
  const out = calc.compute(values);
  const show = (item) => present(item, system, dp);
  return {
    calculator: calc.id,
    units: system,
    decimals: dp,
    results: out.results.map(show),
    working: (out.working || []).map(show),
    notes: out.notes || [],
    charts: (out.charts || []).map((c) => presentChart(c, system)),
  };
}

/** The parts of a calculator the interface needs. */
function describe(calc) {
  const { compute, ...meta } = calc;
  const info = INFO[calc.id];
  const more = MORE[calc.id] || [];
  return {
    ...meta,
    checked: CHECKED[calc.id],
    links: LINKS[calc.id] || [],
    sections: SECTIONS[calc.id]?.map(([title, ...fields]) => ({ title, fields })),
    drawing: DRAWINGS[calc.id],
    fields: calc.fields.map(({ help, ...f }) => ({
      ...f,
      info: info[f.id],
      more: more.includes(f.id) || undefined,
      columns: f.columns?.map((c) => ({ ...c, info: info[`${f.id}.${c.id}`] })),
    })),
  };
}

const unitTable = () => Object.fromEntries(Object.entries(UNITS).map(([q, s]) => [q, {
  si: { label: s.si[0], factor: s.si[1].toString() },
  us: { label: s.us[0], factor: s.us[1].toString() },
}]));

module.exports = {
  calculate, describe, unitTable, InputError, reject, MAX_DECIMALS, DEFAULT_DECIMALS, MAX_ROWS,
};
