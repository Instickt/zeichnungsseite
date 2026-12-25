// Suchbaum über Dreiecke: nächster Punkt und Strahl.
#pragma once
#include "vec.h"

struct Bvh {
  struct Node { V3 lo, hi; int left = -1, right = -1, start = 0, count = 0; };
  std::vector<Node> nodes;
  std::vector<int> order;
  std::vector<std::array<V3, 3>> tri; // in Reihenfolge von order

  struct Hit { double d2 = std::numeric_limits<double>::infinity(); int tri = -1; V3 p; double b[3] = {0, 0, 0}; };

  void build(const std::vector<V3>& P, const std::vector<std::array<int, 3>>& T, const std::vector<int>& ids) {
    order = ids;
    nodes.clear();
    if (ids.empty()) return;
    std::vector<V3> cen(T.size());
    for (int i : ids) cen[i] = (P[T[i][0]] + P[T[i][1]] + P[T[i][2]]) * (1.0 / 3);
    nodes.reserve(ids.size());
    split(P, T, cen, 0, (int)ids.size());
    tri.resize(order.size());
    for (size_t i = 0; i < order.size(); i++) for (int k = 0; k < 3; k++) tri[i][k] = P[T[order[i]][k]];
  }
  int split(const std::vector<V3>& P, const std::vector<std::array<int, 3>>& T, const std::vector<V3>& cen, int a, int b) {
    int id = (int)nodes.size();
    nodes.emplace_back();
    const double inf = std::numeric_limits<double>::infinity();
    V3 lo(inf, inf, inf), hi(-inf, -inf, -inf), cl = lo, ch = hi;
    for (int i = a; i < b; i++) {
      for (int k = 0; k < 3; k++) for (int c = 0; c < 3; c++) { double v = P[T[order[i]][k]][c]; lo[c] = std::min(lo[c], v); hi[c] = std::max(hi[c], v); }
      for (int c = 0; c < 3; c++) { double v = cen[order[i]][c]; cl[c] = std::min(cl[c], v); ch[c] = std::max(ch[c], v); }
    }
    nodes[id].lo = lo; nodes[id].hi = hi;
    if (b - a <= 4) { nodes[id].start = a; nodes[id].count = b - a; return id; }
    int ax = 0; V3 e = ch - cl;
    if (e.y > e.x) ax = 1;
    if (e.z > e[ax]) ax = 2;
    int m = (a + b) / 2;
    std::nth_element(order.begin() + a, order.begin() + m, order.begin() + b, [&](int i, int j) { return cen[i][ax] < cen[j][ax]; });
    int l = split(P, T, cen, a, m), r = split(P, T, cen, m, b);
    nodes[id].left = l; nodes[id].right = r;
    return id;
  }
  static double boxDist2(const Node& n, const V3& p) {
    double d = 0;
    for (int c = 0; c < 3; c++) { double v = p[c] < n.lo[c] ? n.lo[c] - p[c] : p[c] > n.hi[c] ? p[c] - n.hi[c] : 0; d += v * v; }
    return d;
  }
  // nächster Punkt auf einem Dreieck (Ericson), mit baryzentrischen Koordinaten
  static V3 closest(const V3& p, const V3& a, const V3& b, const V3& c, double* w) {
    V3 ab = b - a, ac = c - a, ap = p - a;
    double d1 = dot(ab, ap), d2 = dot(ac, ap);
    if (d1 <= 0 && d2 <= 0) { w[0] = 1; w[1] = w[2] = 0; return a; }
    V3 bp = p - b; double d3 = dot(ab, bp), d4 = dot(ac, bp);
    if (d3 >= 0 && d4 <= d3) { w[1] = 1; w[0] = w[2] = 0; return b; }
    double vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) { double v = d1 / (d1 - d3); w[0] = 1 - v; w[1] = v; w[2] = 0; return a + ab * v; }
    V3 cp = p - c; double d5 = dot(ab, cp), d6 = dot(ac, cp);
    if (d6 >= 0 && d5 <= d6) { w[2] = 1; w[0] = w[1] = 0; return c; }
    double vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) { double v = d2 / (d2 - d6); w[0] = 1 - v; w[1] = 0; w[2] = v; return a + ac * v; }
    double va = d3 * d6 - d5 * d4;
    if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { double v = (d4 - d3) / ((d4 - d3) + (d5 - d6)); w[0] = 0; w[1] = 1 - v; w[2] = v; return b + (c - b) * v; }
    double s = va + vb + vc;
    if (!(s > 0)) { w[0] = 1; w[1] = w[2] = 0; return a; }
    double v = vb / s, u = vc / s;
    w[0] = 1 - v - u; w[1] = v; w[2] = u;
    return a + ab * v + ac * u;
  }
  Hit nearest(const V3& p, double maxD2 = std::numeric_limits<double>::infinity()) const {
    Hit h; h.d2 = maxD2;
    if (nodes.empty()) return h;
    int st[96], n = 0; st[n++] = 0;
    while (n) {
      const Node& nd = nodes[st[--n]];
      if (boxDist2(nd, p) >= h.d2) continue;
      if (nd.left < 0) {
        for (int i = nd.start; i < nd.start + nd.count; i++) {
          double w[3]; V3 q = closest(p, tri[i][0], tri[i][1], tri[i][2], w); V3 e = q - p; double d = dot(e, e);
          if (d < h.d2) { h.d2 = d; h.tri = order[i]; h.p = q; h.b[0] = w[0]; h.b[1] = w[1]; h.b[2] = w[2]; }
        }
      } else {
        double dl = boxDist2(nodes[nd.left], p), dr = boxDist2(nodes[nd.right], p);
        if (dl < dr) { st[n++] = nd.right; st[n++] = nd.left; } else { st[n++] = nd.left; st[n++] = nd.right; }
      }
    }
    return h;
  }
  // Strahl o + t·d: erstes Dreieck, durch das er das Teil verlässt; -1 ohne Treffer
  double ray(const V3& o, const V3& d, double tmin, double tmax, int* which = nullptr) const {
    if (nodes.empty()) return -1;
    double best = tmax; bool hit = false;
    V3 inv(1 / (d.x == 0 ? 1e-300 : d.x), 1 / (d.y == 0 ? 1e-300 : d.y), 1 / (d.z == 0 ? 1e-300 : d.z));
    int st[96], n = 0; st[n++] = 0;
    while (n) {
      const Node& nd = nodes[st[--n]];
      double t0 = tmin, t1 = best;
      for (int c = 0; c < 3; c++) { double a = (nd.lo[c] - o[c]) * inv[c], b = (nd.hi[c] - o[c]) * inv[c]; if (a > b) std::swap(a, b); t0 = std::max(t0, a - 1e-9 * std::fabs(a)); t1 = std::min(t1, b + 1e-9 * std::fabs(b)); }
      if (t0 > t1) continue;
      if (nd.left >= 0) { st[n++] = nd.left; st[n++] = nd.right; continue; }
      for (int i = nd.start; i < nd.start + nd.count; i++) {
        V3 e1 = tri[i][1] - tri[i][0], e2 = tri[i][2] - tri[i][0], pv = cross(d, e2);
        double det = dot(e1, pv);
        if (det > -1e-300) continue; // nur Austritt aus dem Teil
        V3 tv = o - tri[i][0]; double u = dot(tv, pv) / det;
        if (u < -1e-9 || u > 1 + 1e-9) continue;
        V3 qv = cross(tv, e1); double v = dot(d, qv) / det;
        if (v < -1e-9 || u + v > 1 + 1e-9) continue;
        double t = dot(e2, qv) / det;
        if (t > tmin && t < best) { best = t; hit = true; if (which) *which = order[i]; }
      }
    }
    return hit ? best : -1;
  }
};
