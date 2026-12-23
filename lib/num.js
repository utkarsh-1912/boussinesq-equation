'use strict';
// Two number types with one interface, so every formula is written once:
//   Big - decimal.js at 80 significant digits, for reported answers
//   Flt - ordinary double precision, for the thousands of points in a chart
const Decimal = require('decimal.js');

const Big = Decimal.clone({ precision: 80, rounding: Decimal.ROUND_HALF_UP, toExpNeg: -40, toExpPos: 60 });
Big.PI = Big.acos(-1);
// Smallest relative change that still matters; iterations stop below it.
Big.EPS = new Big('1e-76');

const val = (x) => (x instanceof Flt ? x.v : Number(x));
class Flt {
  constructor(x) { this.v = val(x); }
  plus(b) { return new Flt(this.v + val(b)); }
  minus(b) { return new Flt(this.v - val(b)); }
  times(b) { return new Flt(this.v * val(b)); }
  div(b) { return new Flt(this.v / val(b)); }
  pow(b) { return new Flt(this.v ** val(b)); }
  sqrt() { return new Flt(Math.sqrt(this.v)); }
  atan() { return new Flt(Math.atan(this.v)); }
  abs() { return new Flt(Math.abs(this.v)); }
  neg() { return new Flt(-this.v); }
  isZero() { return this.v === 0; }
  gt(b) { return this.v > val(b); }
  gte(b) { return this.v >= val(b); }
  lt(b) { return this.v < val(b); }
  lte(b) { return this.v <= val(b); }
  eq(b) { return this.v === val(b); }
  toNumber() { return this.v; }
}
Flt.PI = new Flt(Math.PI);
Flt.EPS = new Flt(1e-15);

const rad = (deg) => new Big(deg).times(Big.PI).div(180);
const deg = (r) => new Big(r).times(180).div(Big.PI);

module.exports = { Big, Flt, rad, deg };
