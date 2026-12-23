'use strict';
// Vertical stress increase in an elastic half-space (compression positive).
// N is the number type (Big or Flt); every other argument is an N. z > 0 throughout.

const sq = (a) => a.times(a);

/** Boussinesq point load Q at horizontal distance r. 3Qz^3 / (2 pi R^5) */
function point(N, Q, r, z) {
  const R2 = sq(r).plus(sq(z));
  return Q.times(3).times(z).times(sq(z)).div(N.PI.times(2).times(sq(R2)).times(R2.sqrt()));
}

/** Westergaard point load; nu is Poisson's ratio (< 0.5). */
function westergaardPoint(N, Q, r, z, nu) {
  const one = new N(1);
  const eta2 = one.minus(nu.times(2)).div(new N(2).minus(nu.times(2)));
  const s = eta2.plus(sq(r.div(z)));
  return Q.times(eta2.sqrt()).div(N.PI.times(2).times(sq(z)).times(s).times(s.sqrt()));
}

/** Infinite line load q per unit length at offset x. 2qz^3 / (pi (x^2+z^2)^2) */
function line(N, q, x, z) {
  return q.times(2).times(z).times(sq(z)).div(N.PI.times(sq(sq(x).plus(sq(z)))));
}

/** Line load along y from y1 to y2 (relative to the point), offset x. */
function finiteLine(N, q, x, y1, y2, z) {
  const c2 = sq(x).plus(sq(z));
  const F = (y) => {
    const R2 = sq(y).plus(c2);
    const R = R2.sqrt();
    return y.div(c2.times(R2).times(R)).plus(y.times(2).div(sq(c2).times(R)));
  };
  // The factor 3 of the kernel cancels the 1/3 of the antiderivative.
  return q.times(z).times(sq(z)).div(N.PI.times(2)).times(F(y2).minus(F(y1)));
}

/** Uniform strip of width B centred at x = 0. */
function strip(N, q, B, x, z) {
  const F = (u) => u.div(z).atan().plus(u.times(z).div(sq(u).plus(sq(z))));
  const b = B.div(2);
  return q.div(N.PI).times(F(x.plus(b)).minus(F(x.minus(b))));
}

/** Strip whose pressure rises from 0 at x = 0 to q at x = B. */
function triangularStrip(N, q, B, x, z) {
  const F = (u) => {
    const s = sq(u).plus(sq(z));
    return x.times(u.times(z).div(s).plus(u.div(z).atan())).minus(z.times(sq(z)).div(s));
  };
  return q.div(N.PI.times(B)).times(F(B.minus(x)).minus(F(x.neg())));
}

/** Beneath the corner of a uniform a x b rectangle; odd in a and in b, which makes superposition exact. */
function rectCorner(N, q, a, b, z) {
  const a2 = sq(a).plus(sq(z));
  const b2 = sq(b).plus(sq(z));
  const R = sq(a).plus(b2).sqrt();
  const ab = a.times(b);
  const angle = ab.div(z.times(R)).atan();
  const rest = ab.times(z).div(R).times(new N(1).div(a2).plus(new N(1).div(b2)));
  return q.div(N.PI.times(2)).times(angle.plus(rest));
}

function overRect(corner, B, L, x, y) {
  const x1 = x.minus(B.div(2)), x2 = x.plus(B.div(2));
  const y1 = y.minus(L.div(2)), y2 = y.plus(L.div(2));
  return corner(x2, y2).minus(corner(x1, y2)).minus(corner(x2, y1)).plus(corner(x1, y1));
}

/** Uniform B (along x) by L (along y) rectangle centred at the origin, any point (x, y, z). */
const rectangle = (N, q, B, L, x, y, z) => overRect((a, b) => rectCorner(N, q, a, b, z), B, L, x, y);

/** The same rectangle on Westergaard's laterally reinforced medium. */
function westergaardRectangle(N, q, B, L, x, y, z, nu) {
  const eta = new N(1).minus(nu.times(2)).div(new N(2).minus(nu.times(2))).sqrt();
  const ez = eta.times(z);
  const corner = (a, b) => q.div(N.PI.times(2))
    .times(a.times(b).div(ez.times(sq(a).plus(sq(b)).plus(sq(ez)).sqrt())).atan());
  return overRect(corner, B, L, x, y);
}

/**
 * Complete elliptic integrals K(k), E(k), Pi(n, k) by the arithmetic-geometric mean (DLMF 19.8).
 * Takes kc2 = 1 - k^2 and p0 = sqrt(1 - n) directly: near the edge of a circle both are tiny, and forming them
 * by subtraction would lose every digit.
 */
function elliptic(N, k2, kc2, n, p0) {
  const one = new N(1);
  let a = one;
  let g = kc2.sqrt();
  let p = p0;
  let Q = one;
  let sumQ = one;
  let sumC = k2.div(2);
  let weight = one;
  for (let i = 0; i < 40; i++) {
    const c = a.minus(g).div(2);
    sumC = sumC.plus(weight.times(sq(c)));
    weight = weight.times(2);
    const p2 = sq(p);
    const ag = a.times(g);
    const eps = p2.minus(ag).div(p2.plus(ag));
    p = p2.plus(ag).div(p.times(2));
    Q = Q.times(eps).div(2);
    sumQ = sumQ.plus(Q);
    const a1 = a.plus(g).div(2);
    g = ag.sqrt();
    a = a1;
    if (c.abs().lt(N.EPS) && Q.abs().lt(N.EPS.times(sumQ.abs()))) break;
  }
  const K = N.PI.div(a.times(2));
  return {
    K,
    E: K.times(one.minus(sumC)),
    Pi: K.div(2).times(new N(2).plus(n.div(sq(p0)).times(sumQ))),
  };
}

/**
 * Uniform circle of radius a, at horizontal distance r from its centre.
 * Uses 3z^3/R^5 = w - z dw/dz with w = z/R^3, so stress = q/(2 pi) (W - z dW/dz), W the solid angle of the disc.
 */
function circle(N, q, a, r, z) {
  const sum = a.plus(r), diff = a.minus(r);
  const L2 = sq(sum).plus(sq(z));
  const L = L2.sqrt();
  const k2 = a.times(r).times(4).div(L2);
  const atEdge = diff.isZero();
  const n = atEdge ? new N(0) : a.times(r).times(4).div(sq(sum));
  const kc2 = sq(diff).plus(sq(z)).div(L2);
  const { K, E, Pi } = elliptic(N, k2, kc2, n, atEdge ? new N(1) : diff.abs().div(sum));
  const jump = atEdge ? N.PI : diff.gt(0) ? N.PI.times(2) : new N(0);
  const tail = atEdge ? K : K.plus(diff.div(sum).times(Pi));
  const W = jump.minus(z.times(2).div(L).times(tail));
  const dW = K.plus(sq(a).minus(sq(r)).minus(sq(z)).div(sq(diff).plus(sq(z))).times(E)).times(-2).div(L);
  return q.div(N.PI.times(2)).times(W.minus(z.times(dW)));
}

module.exports = {
  point, westergaardPoint, line, finiteLine, strip, triangularStrip, rectCorner, rectangle, westergaardRectangle,
  elliptic, circle,
};
