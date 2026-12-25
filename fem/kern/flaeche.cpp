// Gleichmäßiges Oberflächennetz über der feinen Vorlage aus dem CAD-Kern.
// Kanten und Ecken des Teils bleiben erhalten; neue Punkte liegen auf der gekrümmten Fläche (nicht auf der Sehne).
#include "flaeche.h"
#include <queue>
#include <map>
#include <unordered_set>
#include <cstdio>

namespace {
using std::vector;
using Tri = std::array<int, 3>;
inline uint64_t ekey(int a, int b) { if (a > b) std::swap(a, b); return ((uint64_t)a << 32) | (uint32_t)b; }

struct Curve {
  vector<V3> p, t; vector<double> s; bool closed = false; double len = 0;
  int c0 = -1, c1 = -1; // Ecken am Anfang/Ende
  int tagA = -1, tagB = -1;
  void finish() {
    int n = (int)p.size(); s.assign(n, 0); t.assign(n, {});
    for (int i = 1; i < n; i++) s[i] = s[i - 1] + norm(p[i] - p[i - 1]);
    len = s[n - 1];
    auto para = [&](V3 a, V3 b, V3 c, double ha, double hc) { // Ableitung der Parabel in b
      V3 da = (b - a) * (1 / ha), dc = (c - b) * (1 / hc);
      return (da * hc + dc * ha) * (1 / (ha + hc));
    };
    if (n == 2) { t[0] = t[1] = (p[1] - p[0]) * (1 / len); return; }
    for (int i = 1; i < n - 1; i++) t[i] = para(p[i - 1], p[i], p[i + 1], s[i] - s[i - 1], s[i + 1] - s[i]);
    if (closed) t[0] = t[n - 1] = para(p[n - 2], p[0], p[1], s[n - 1] - s[n - 2], s[1]);
    else {
      t[0] = (p[1] - p[0]) * (2 / s[1]) - t[1];
      t[n - 1] = (p[n - 1] - p[n - 2]) * (2 / (s[n - 1] - s[n - 2])) - t[n - 2];
    }
  }
  double wrap(double v) const { if (!closed) return std::min(len, std::max(0.0, v)); v = std::fmod(v, len); return v < 0 ? v + len : v; }
  V3 at(double v) const {
    v = wrap(v);
    int i = (int)(std::upper_bound(s.begin(), s.end(), v) - s.begin()) - 1;
    i = std::max(0, std::min(i, (int)p.size() - 2));
    double h = s[i + 1] - s[i], x = h > 0 ? (v - s[i]) / h : 0, x2 = x * x, x3 = x2 * x;
    return p[i] * (2 * x3 - 3 * x2 + 1) + t[i] * (h * (x3 - 2 * x2 + x)) + p[i + 1] * (3 * x2 - 2 * x3) + t[i + 1] * (h * (x3 - x2));
  }
  double curvAt(double v) const {
    v = wrap(v);
    int i = (int)(std::upper_bound(s.begin(), s.end(), v) - s.begin()) - 1;
    i = std::max(0, std::min(i, (int)p.size() - 2));
    double h = s[i + 1] - s[i];
    if (h <= 0) return 0;
    double c = dot(t[i], t[i + 1]) / (norm(t[i]) * norm(t[i + 1]) + 1e-300);
    return std::acos(std::max(-1.0, std::min(1.0, c))) / h;
  }
};

struct Vert { V3 p; int kind = 2; int curve = -1; double s = 0; int tag = -1; double h = 1; bool dead = false; V3 wp; double wh = -1; /* letzte Größenvorgabe und Ort dazu */ };

struct Mesher {
  SurfOptions o;
  // Vorlage
  vector<V3> rp; vector<Tri> rt; vector<int> rtag, rorig; vector<std::array<V3, 3>> rn; vector<double> rk;
  Bvh all; std::unordered_map<int, Bvh> face; std::unordered_map<int, std::pair<V3, V3>> plane;
  std::unordered_map<int, double> faceH;
  vector<Curve> curves; vector<int> nedge; // Kanten je Kurve
  double diag = 1;
  // Netz
  vector<Vert> v; vector<Tri> t; vector<int> tag; vector<char> dead; vector<vector<int>> vt;
  std::unordered_map<uint64_t, int> feat;
  // Größenvorgaben aus der vorigen Rechnung
  std::unordered_map<uint64_t, vector<int>> sgrid; double scell = 1; const vector<SizePoint>* sp = nullptr;
  std::string err;

  Mesher(const SurfOptions& op) : o(op) {}

  void weld(const vector<V3>& P, const vector<V3>& N, const vector<Tri>& T, const vector<int>& G) {
    V3 lo(1e300, 1e300, 1e300), hi(-1e300, -1e300, -1e300);
    for (auto& p : P) for (int c = 0; c < 3; c++) { lo[c] = std::min(lo[c], p[c]); hi[c] = std::max(hi[c], p[c]); }
    diag = norm(hi - lo);
    double eps = std::max(1e-6, diag * 1e-7);
    std::unordered_map<uint64_t, vector<int>> grid;
    auto key = [&](int64_t a, int64_t b, int64_t c) { return ((uint64_t)(a & 0x1fffff) << 42) | ((uint64_t)(b & 0x1fffff) << 21) | (uint64_t)(c & 0x1fffff); };
    double cell = eps * 4;
    vector<int> id(P.size());
    for (size_t i = 0; i < P.size(); i++) {
      int64_t g[3]; for (int c = 0; c < 3; c++) g[c] = (int64_t)std::floor((P[i][c] - lo[c]) / cell);
      int f = -1;
      for (int a = -1; a <= 1 && f < 0; a++) for (int b = -1; b <= 1 && f < 0; b++) for (int c = -1; c <= 1 && f < 0; c++) {
        auto it = grid.find(key(g[0] + a, g[1] + b, g[2] + c));
        if (it != grid.end()) for (int j : it->second) if (norm(rp[j] - P[i]) <= eps) { f = j; break; }
      }
      if (f < 0) { f = (int)rp.size(); rp.push_back(P[i]); grid[key(g[0], g[1], g[2])].push_back(f); }
      id[i] = f;
    }
    for (size_t i = 0; i < T.size(); i++) {
      Tri q = {id[T[i][0]], id[T[i][1]], id[T[i][2]]};
      if (q[0] == q[1] || q[1] == q[2] || q[2] == q[0]) continue;
      V3 g = cross(rp[q[1]] - rp[q[0]], rp[q[2]] - rp[q[0]]);
      std::array<V3, 3> nn;
      for (int k = 0; k < 3; k++) { nn[k] = N.empty() ? unit(g) : unit(N[T[i][k]]); if (norm(nn[k]) < 0.5) nn[k] = unit(g); }
      rt.push_back(q); rn.push_back(nn); rtag.push_back(G[i]);
    }
    rorig = rtag;
  }

  void mergeFacets() {
    // kleine ebene Facetten (STL) mit flachem Winkel zu einer Rundung verbinden
    std::unordered_map<int, double> area; std::unordered_map<int, V3> nrm;
    for (size_t i = 0; i < rt.size(); i++) { V3 g = cross(rp[rt[i][1]] - rp[rt[i][0]], rp[rt[i][2]] - rp[rt[i][0]]) * 0.5; area[rtag[i]] += norm(g); nrm[rtag[i]] += g; }
    std::unordered_map<int, int> par; for (auto& a : area) par[a.first] = a.first;
    auto find = [&](int x) { while (par[x] != x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    std::unordered_map<uint64_t, int> e1;
    std::unordered_map<int, V3> dummy;
    for (size_t i = 0; i < rt.size(); i++) for (int k = 0; k < 3; k++) {
      uint64_t q = ekey(rt[i][k], rt[i][(k + 1) % 3]);
      auto it = e1.find(q);
      if (it == e1.end()) { e1[q] = (int)i; continue; }
      int a = rtag[it->second], b = rtag[i];
      if (a == b) continue;
      double lim = 6 * o.h * o.h;
      double el = norm(rp[rt[i][k]] - rp[rt[i][(k + 1) % 3]]);
      // schmale Streifen (Zylinder aus Facetten) zählen über ihre Breite
      bool sa = area[a] < lim || area[a] / el < o.h, sb = area[b] < lim || area[b] / el < o.h;
      if ((sa && sb) && dot(unit(nrm[a]), unit(nrm[b])) > std::cos(32 * M_PI / 180)) par[find(a)] = find(b);
    }
    std::unordered_map<int, int> cnt; for (auto& a : area) cnt[find(a.first)]++;
    for (auto& g : rtag) g = find(g);
    // gemittelte Normalen in den verbundenen Flächen
    std::map<std::pair<int, int>, V3> vn;
    for (size_t i = 0; i < rt.size(); i++) if (cnt[rtag[i]] > 1) for (int k = 0; k < 3; k++) {
      V3 a = rp[rt[i][(k + 1) % 3]] - rp[rt[i][k]], b = rp[rt[i][(k + 2) % 3]] - rp[rt[i][k]];
      V3 g = unit(cross(a, b)); double w = std::atan2(norm(cross(a, b)), dot(a, b));
      vn[{rt[i][k], rtag[i]}] += g * w;
    }
    for (size_t i = 0; i < rt.size(); i++) if (cnt[rtag[i]] > 1) for (int k = 0; k < 3; k++) rn[i][k] = unit(vn[{rt[i][k], rtag[i]}]);
  }

  bool prepare() {
    int n = (int)rt.size();
    // Kegelspitzen u. ä.: dort liefert der CAD-Kern keine brauchbare Normale -> Mittel der beiden anderen Ecken nehmen
    for (int i = 0; i < n; i++) {
      V3 g = unit(cross(rp[rt[i][1]] - rp[rt[i][0]], rp[rt[i][2]] - rp[rt[i][0]]));
      bool bad[3]; int nb = 0; for (int k = 0; k < 3; k++) { bad[k] = dot(rn[i][k], g) < 0.87; nb += bad[k]; }
      if (!nb) continue;
      V3 m; for (int k = 0; k < 3; k++) if (!bad[k]) m += rn[i][k];
      m = nb == 3 ? g : unit(m); for (int k = 0; k < 3; k++) if (bad[k]) rn[i][k] = m;
    }
    rk.assign(n, 0);
    std::unordered_map<int, vector<int>> ids; vector<int> every(n);
    for (int i = 0; i < n; i++) {
      every[i] = i; ids[rtag[i]].push_back(i);
      for (int k = 0; k < 3; k++) {
        double l = norm(rp[rt[i][k]] - rp[rt[i][(k + 1) % 3]]);
        if (l > 1e-9 * diag) rk[i] = std::max(rk[i], norm(rn[i][k] - rn[i][(k + 1) % 3]) / l);
      }
    }
    all.build(rp, rt, every);
    for (auto& f : ids) {
      bool flat = true; V3 n0 = rn[f.second[0]][0], p0 = rp[rt[f.second[0]][0]];
      for (int i : f.second) for (int k = 0; k < 3; k++) if (dot(rn[i][k], n0) < 1 - 1e-10 || std::fabs(dot(rp[rt[i][k]] - p0, n0)) > 1e-6 * diag) { flat = false; break; }
      if (flat) plane[f.first] = {p0, n0};
      face[f.first].build(rp, rt, f.second);
    }
    // Kanten des Teils: Grenze zwischen zwei Flächen
    std::unordered_map<uint64_t, std::array<int, 3>> e; // Anzahl, Dreieck a, b
    for (int i = 0; i < n; i++) for (int k = 0; k < 3; k++) { auto& x = e[ekey(rt[i][k], rt[i][(k + 1) % 3])]; if (x[0] < 2) x[1 + x[0]] = i; x[0]++; }
    vector<vector<int>> nb(rp.size());
    for (auto& x : e) {
      if (x.second[0] != 2) { err = "offen"; return false; }
      int a = (int)(x.first >> 32), b = (int)(x.first & 0xffffffff);
      if (rtag[x.second[1]] != rtag[x.second[2]]) { nb[a].push_back(b); nb[b].push_back(a); }
    }
    vector<char> corner(rp.size(), 0);
    for (size_t i = 0; i < rp.size(); i++) if (!nb[i].empty()) {
      if (nb[i].size() != 2) { corner[i] = 1; continue; }
      V3 a = unit(rp[i] - rp[nb[i][0]]), b = unit(rp[nb[i][1]] - rp[i]);
      if (dot(a, b) < std::cos(28 * M_PI / 180)) corner[i] = 1;
      else { // Flächenpaar wechselt
        auto& x = e[ekey((int)i, nb[i][0])]; auto& y = e[ekey((int)i, nb[i][1])];
        std::pair<int, int> p{std::min(rtag[x[1]], rtag[x[2]]), std::max(rtag[x[1]], rtag[x[2]])}, q{std::min(rtag[y[1]], rtag[y[2]]), std::max(rtag[y[1]], rtag[y[2]])};
        if (p != q) corner[i] = 1;
      }
    }
    // Spitzen mitten in einer Fläche (Kegel) bleiben als Ecke erhalten
    vector<V3> ns(rp.size()); vector<int> nc(rp.size(), 0);
    for (int i = 0; i < n; i++) for (int k = 0; k < 3; k++) { ns[rt[i][k]] += rn[i][k]; nc[rt[i][k]]++; }
    for (size_t i = 0; i < rp.size(); i++) if (nb[i].empty() && nc[i] && norm(ns[i]) < 0.9 * nc[i]) corner[i] = 1;
    // Arbeitsnetz = Vorlage
    v.resize(rp.size());
    vt.assign(rp.size(), {});
    t = rt; tag = rtag; dead.assign(n, 0);
    for (int i = 0; i < n; i++) for (int k = 0; k < 3; k++) { vt[rt[i][k]].push_back(i); Vert& w = v[rt[i][k]]; w.p = rp[rt[i][k]]; w.tag = rtag[i]; }
    auto trace = [&](int a, int b, bool loop) {
      Curve c; int id = (int)curves.size(); c.p.push_back(rp[a]);
      auto& x0 = e[ekey(a, b)]; c.tagA = rtag[x0[1]]; c.tagB = rtag[x0[2]];
      int p = a, q = b, cnt = 0; vector<int> chain{a};
      while (true) {
        feat[ekey(p, q)] = id; cnt++; c.p.push_back(rp[q]); chain.push_back(q);
        if (corner[q] || q == a) break;
        int r = nb[q][0] == p ? nb[q][1] : nb[q][0];
        p = q; q = r;
      }
      c.closed = loop || (a == q);
      c.finish();
      for (size_t i = 0; i < chain.size(); i++) if (!corner[chain[i]]) { if (loop && i + 1 == chain.size()) continue; Vert& w = v[chain[i]]; w.kind = 1; w.curve = id; w.s = c.s[i]; }
      c.c0 = corner[a] ? a : -1; c.c1 = corner[q] ? q : -1;
      if (c.closed && corner[a]) { // geschlossener Zug durch eine Ecke: Tangenten dort nicht glätten
        int m = (int)c.p.size();
        if (m > 2) { c.t[0] = (c.p[1] - c.p[0]) * (2 / c.s[1]) - c.t[1]; c.t[m - 1] = (c.p[m - 1] - c.p[m - 2]) * (2 / (c.s[m - 1] - c.s[m - 2])) - c.t[m - 2]; }
      }
      curves.push_back(std::move(c)); nedge.push_back(cnt);
    };
    for (size_t i = 0; i < rp.size(); i++) if (corner[i]) { v[i].kind = 0; for (int b : nb[i]) if (!feat.count(ekey((int)i, b))) trace((int)i, b, false); }
    for (size_t i = 0; i < rp.size(); i++) if (!corner[i] && nb[i].size() == 2) for (int b : nb[i]) if (!feat.count(ekey((int)i, b))) trace((int)i, b, true);
    return true;
  }

  // Lage auf der gekrümmten Fläche (Vorlage mit Normalen, quadratisch genau)
  V3 project(int g, const V3& p, int* ref = nullptr) const {
    auto pl = plane.find(g);
    if (pl != plane.end()) return p - pl->second.second * dot(p - pl->second.first, pl->second.second);
    Bvh::Hit h = face.at(g).nearest(p);
    if (h.tri < 0) return p;
    if (ref) *ref = h.tri;
    V3 q = h.p, d;
    for (int k = 0; k < 3; k++) { const V3& n = rn[h.tri][k]; d += n * (h.b[k] * dot(rp[rt[h.tri][k]] - q, n)); }
    return q + d * 0.5;
  }
  V3 normalAt(int g, const V3& p, double* k = nullptr) const {
    auto pl = plane.find(g);
    if (pl != plane.end()) { if (k) *k = 0; return pl->second.second; }
    Bvh::Hit h = face.at(g).nearest(p);
    if (h.tri < 0) return {0, 0, 1};
    if (k) *k = rk[h.tri];
    return unit(rn[h.tri][0] * h.b[0] + rn[h.tri][1] * h.b[1] + rn[h.tri][2] * h.b[2]);
  }

  uint64_t skey(const V3& p, int a, int b, int c) const { return ((uint64_t)(((int64_t)std::floor(p.x / scell) + a) & 0x1fffff) << 42) | ((uint64_t)(((int64_t)std::floor(p.y / scell) + b) & 0x1fffff) << 21) | (uint64_t)(((int64_t)std::floor(p.z / scell) + c) & 0x1fffff); }
  double sizeAt(const V3& p, int g, bool thick) const {
    double kv = 0, h = o.h;
    V3 n = normalAt(g, p, &kv);
    if (kv > 0) h = std::min(h, 2 * M_PI / o.perCircle / kv);
    auto f = faceH.find(g);
    if (f != faceH.end()) h = std::min(h, f->second);
    if (thick && o.layers > 0) {
      double d = all.ray(p - n * (diag * 1e-6), n * -1.0, diag * 1e-6, o.h * o.layers * 1.05);
      if (d > 0) h = std::min(h, std::max(d / o.layers, o.h / 5)); // spitze Keile nicht endlos verfeinern
    }
    return h;
  }
  double wish(const Vert& w) const {
    double h = o.h;
    if (w.kind == 2) h = sizeAt(w.p, w.tag, true);
    else if (w.kind == 1) {
      const Curve& c = curves[w.curve];
      h = std::min(sizeAt(w.p, c.tagA, false), sizeAt(w.p, c.tagB, false));
      double k = c.curvAt(w.s);
      if (k > 0) h = std::min(h, 2 * M_PI / o.perCircle / k);
      if (c.closed) h = std::min(h, c.len / 5);
    }
    if (sp && !sp->empty()) {
      double best = 1e300, sh = h;
      for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) for (int c = -1; c <= 1; c++) {
        auto it = sgrid.find(skey(w.p, a, b, c));
        if (it != sgrid.end()) for (int i : it->second) { V3 e = (*sp)[i].p - w.p; double d = dot(e, e); if (d < best) { best = d; sh = (*sp)[i].h; } }
      }
      if (best < 1e299) h = std::min(h, sh);
    }
    return std::max(h, o.hmin);
  }

  void sizes(bool fresh) {
    int n = (int)v.size();
    if (fresh) for (int i = 0; i < n; i++) if (!v[i].dead) {
      Vert& w = v[i];
      if (w.wh < 0 || norm(w.p - w.wp) > 0.15 * w.wh) { w.wh = wish(w); w.wp = w.p; }
      w.h = w.wh;
    }
    // schmale Streifen zwischen zwei Kanten
    for (size_t i = 0; i < t.size(); i++) if (!dead[i]) {
      double A2 = norm(tnorm(t[i])); int fk = -1, nf = 0;
      for (int k = 0; k < 3; k++) if (feat.count(ekey(t[i][k], t[i][(k + 1) % 3]))) { fk = k; nf++; }
      int c = nf == 1 ? t[i][(fk + 2) % 3] : -1;
      if (c < 0 || v[c].kind == 2) continue;
      if (v[c].kind == 1 && v[c].curve == feat[ekey(t[i][fk], t[i][(fk + 1) % 3])]) continue;
      double alt = A2 / elen(t[i][fk], t[i][(fk + 1) % 3]);
      if (alt > 0) for (int k = 0; k < 3; k++) if (v[t[i][k]].kind == 1) v[t[i][k]].h = std::max(o.hmin, std::min(v[t[i][k]].h, 2.5 * alt));
    }
    using Q = std::pair<double, int>;
    std::priority_queue<Q, vector<Q>, std::greater<Q>> q;
    for (int i = 0; i < n; i++) if (!v[i].dead) q.push({v[i].h, i});
    while (!q.empty()) {
      auto [h, i] = q.top(); q.pop();
      if (h > v[i].h) continue;
      for (int f : vt[i]) for (int k = 0; k < 3; k++) { int j = t[f][k]; if (j == i) continue; double nh = h + o.grading * norm(v[i].p - v[j].p); if (nh < v[j].h - 1e-9) { v[j].h = nh; q.push({nh, j}); } }
    }
  }

  // Parameter eines Punkts auf der Kurve (Ecken: Anfang oder Ende)
  double sOn(int i, int c, double other) const {
    const Curve& C = curves[c];
    if (v[i].kind == 1) return v[i].s;
    if (C.closed) return other < C.len / 2 ? 0 : C.len;
    return C.c0 == i ? 0 : C.len;
  }
  double sMid(int a, int b, int c) const {
    const Curve& C = curves[c];
    double sa, sb;
    if (v[a].kind == 1) { sa = v[a].s; sb = sOn(b, c, sa); } else { sb = sOn(b, c, 0); sa = sOn(a, c, sb); }
    if (C.closed && std::fabs(sa - sb) > C.len / 2) { if (sa < sb) sa += C.len; else sb += C.len; }
    return C.wrap((sa + sb) / 2);
  }
  double elen(int a, int b) const { return norm(v[a].p - v[b].p); }
  double hm(int a, int b) const { return 0.5 * (v[a].h + v[b].h); }
  V3 tnorm(const Tri& q) const { return cross(v[q[1]].p - v[q[0]].p, v[q[2]].p - v[q[0]].p); }
  // Dreiecke an einer Kante
  int edgeTris(int a, int b, int* f) const { int n = 0; for (int i : vt[a]) if (t[i][0] == b || t[i][1] == b || t[i][2] == b) { if (n < 2) f[n] = i; n++; } return n; }
  static int opp(const Tri& q, int a, int b) { for (int k = 0; k < 3; k++) if (q[k] != a && q[k] != b) return q[k]; return -1; }
  void unlink(int i, int f) { auto& x = vt[i]; for (size_t k = 0; k < x.size(); k++) if (x[k] == f) { x[k] = x.back(); x.pop_back(); return; } }

  bool split(int a, int b) {
    int f[2]; if (edgeTris(a, b, f) != 2) return false;
    int m = (int)v.size(); Vert w;
    auto it = feat.find(ekey(a, b));
    if (it != feat.end()) {
      int c = it->second; w.kind = 1; w.curve = c; w.s = sMid(a, b, c); w.p = curves[c].at(w.s); w.tag = tag[f[0]];
      feat.erase(it); feat[ekey(a, m)] = c; feat[ekey(m, b)] = c; nedge[c]++;
    } else { w.tag = tag[f[0]]; w.p = project(w.tag, lerp(v[a].p, v[b].p, 0.5)); }
    w.wh = wish(w); w.wp = w.p; w.h = std::min(hm(a, b), w.wh);
    v.push_back(w); vt.emplace_back();
    for (int k = 0; k < 2; k++) {
      Tri q = t[f[k]], q2 = q; int c = opp(q, a, b);
      for (int j = 0; j < 3; j++) { if (q[j] == b) q[j] = m; if (q2[j] == a) q2[j] = m; }
      t[f[k]] = q; int nf = (int)t.size(); t.push_back(q2); tag.push_back(tag[f[k]]); dead.push_back(0);
      unlink(b, f[k]); vt[b].push_back(nf); vt[c].push_back(nf); vt[m].push_back(f[k]); vt[m].push_back(nf);
    }
    return true;
  }

  bool rough = false; // erster Durchgang: Vorlage ausdünnen, lange Dreiecke erlaubt
  bool collapse(int u, int w) { // u verschwindet in w
    if (v[u].kind == 0) return false;
    auto it = feat.find(ekey(u, w));
    if (v[u].kind == 1 && it == feat.end()) return false;
    int f[2]; if (edgeTris(u, w, f) != 2) return false;
    int c0 = opp(t[f[0]], u, w), c1 = opp(t[f[1]], u, w), common = 0;
    if (vt[c0].size() <= 3 || vt[c1].size() <= 3) return false;
    std::unordered_set<int> nw; for (int i : vt[w]) for (int k = 0; k < 3; k++) nw.insert(t[i][k]);
    std::unordered_set<int> nu; for (int i : vt[u]) for (int k = 0; k < 3; k++) nu.insert(t[i][k]);
    for (int x : nu) if (x != u && x != w && nw.count(x)) common++;
    if (common != 2) return false;
    int other = -1, cur = -1;
    if (v[u].kind == 1) {
      cur = it->second;
      for (int x : nu) if (x != w && x != u && feat.count(ekey(u, x))) other = x;
      if (other < 0 || other == c0 || other == c1) return false;
      if (curves[cur].closed && nedge[cur] <= 4) return false;
      if (elen(other, w) > 1.35 * hm(other, w)) return false;
      // Sehne darf nicht zu weit von der Kurve abweichen
    }
    for (int i : vt[u]) {
      if (i == f[0] || i == f[1]) continue;
      Tri q = t[i]; V3 n0 = tnorm(q);
      for (int k = 0; k < 3; k++) if (q[k] == u) q[k] = w;
      V3 n1 = tnorm(q);
      double l1 = norm(n1);
      if (!(l1 > 1e-14 * diag * diag)) return false;
      if (dot(n0, n1) < 0.55 * norm(n0) * l1) return false;
      if (!rough) for (int k = 0; k < 3; k++) if (q[k] != w && elen(q[k], w) > 1.4 * hm(q[k], w)) return false;
      V3 rnm = normalAt(tag[i], (v[q[0]].p + v[q[1]].p + v[q[2]].p) * (1.0 / 3));
      if (dot(rnm, n1) < 0.5 * l1) return false;
      if (rough) continue;
      double L = 0; for (int k = 0; k < 3; k++) L = std::max(L, elen(q[k], q[(k + 1) % 3]));
      if (l1 / (L * L) < 0.08 && l1 / (L * L) < 0.9 * norm(n0) / (L * L)) return false;
    }
    if (v[u].kind == 1) { feat.erase(ekey(u, w)); feat.erase(ekey(u, other)); feat[ekey(w, other)] = cur; nedge[cur]--; }
    for (int k = 0; k < 2; k++) { dead[f[k]] = 1; for (int j = 0; j < 3; j++) if (t[f[k]][j] != u) unlink(t[f[k]][j], f[k]); }
    for (int i : vt[u]) { if (dead[i]) continue; for (int k = 0; k < 3; k++) if (t[i][k] == u) t[i][k] = w; vt[w].push_back(i); }
    vt[u].clear(); v[u].dead = true;
    return true;
  }

  double angle(int a, int b, int c) const { V3 x = v[b].p - v[a].p, y = v[c].p - v[a].p; return std::atan2(norm(cross(x, y)), dot(x, y)); }
  bool flip(int a, int b) {
    if (feat.count(ekey(a, b))) return false;
    int f[2]; if (edgeTris(a, b, f) != 2 || tag[f[0]] != tag[f[1]]) return false;
    int c = opp(t[f[0]], a, b), d = opp(t[f[1]], a, b);
    if (c == d || vt[a].size() <= 3 || vt[b].size() <= 3) return false;
    for (int i : vt[c]) if (t[i][0] == d || t[i][1] == d || t[i][2] == d) return false;
    if (angle(c, a, b) + angle(d, a, b) <= M_PI + 1e-3) return false;
    // Umlaufsinn: t[f0] enthält a->b oder b->a
    Tri q = t[f[0]]; bool ab = false; for (int k = 0; k < 3; k++) if (q[k] == a && q[(k + 1) % 3] == b) ab = true;
    Tri n0 = ab ? Tri{a, d, c} : Tri{a, c, d}, n1 = ab ? Tri{d, b, c} : Tri{c, b, d};
    V3 g0 = tnorm(t[f[0]]), g1 = tnorm(t[f[1]]), G = unit(unit(g0) + unit(g1)), m0 = tnorm(n0), m1 = tnorm(n1);
    double l0 = norm(m0), l1 = norm(m1);
    if (!(l0 > 0) || !(l1 > 0)) return false;
    V3 ref = normalAt(tag[f[0]], (v[a].p + v[b].p + v[c].p + v[d].p) * 0.25);
    (void)G;
    if (dot(m0, ref) < 0.6 * l0 || dot(m1, ref) < 0.6 * l1) return false;
    t[f[0]] = n0; t[f[1]] = n1;
    unlink(b, f[0]); unlink(a, f[1]); vt[d].push_back(f[0]); vt[c].push_back(f[1]);
    return true;
  }

  void smooth(double w8) {
    for (int i = 0; i < (int)v.size(); i++) {
      Vert& w = v[i];
      if (w.dead || w.kind == 0) continue;
      V3 np; double ns = 0;
      if (w.kind == 1) {
        const Curve& C = curves[w.curve];
        int nb[2], n = 0;
        for (int f : vt[i]) for (int k = 0; k < 3; k++) { int j = t[f][k]; if (j == i) continue; auto it = feat.find(ekey(i, j)); if (it == feat.end()) continue; if (n == 1 && nb[0] == j) continue; if (n < 2 && (n == 0 || nb[0] != j)) nb[n++] = j; }
        if (n != 2) continue;
        double s0 = sOn(nb[0], w.curve, w.s), s1 = sOn(nb[1], w.curve, w.s), L = C.len;
        if (C.closed) { if (s0 - w.s > L / 2) s0 -= L; if (w.s - s0 > L / 2) s0 += L; if (s1 - w.s > L / 2) s1 -= L; if (w.s - s1 > L / 2) s1 += L; }
        double h0 = hm(i, nb[0]), h1 = hm(i, nb[1]);
        ns = C.wrap(w.s + w8 * ((s0 * h1 + s1 * h0) / (h0 + h1) - w.s));
        np = C.at(ns);
      } else {
        V3 c; double W = 0;
        for (int f : vt[i]) {
          const Tri& q = t[f]; double A = norm(tnorm(q)), hh = (v[q[0]].h + v[q[1]].h + v[q[2]].h) / 3, g = A / (hh * hh);
          c += (v[q[0]].p + v[q[1]].p + v[q[2]].p) * (g / 3); W += g;
        }
        if (!(W > 0)) continue;
        c = c * (1 / W);
        V3 n; for (int f : vt[i]) n += tnorm(t[f]);
        n = unit(n); V3 d = c - w.p; d -= n * dot(n, d);
        np = project(w.tag, w.p + d * w8);
      }
      bool ok = true; V3 old = w.p;
      vector<V3> before; for (int f : vt[i]) before.push_back(tnorm(t[f]));
      double q0 = 1e300, q1 = 1e300;
      auto qual = [&](int f) { double A = norm(tnorm(t[f])), L = 0; for (int k = 0; k < 3; k++) { double l = elen(t[f][k], t[f][(k + 1) % 3]); L += l * l; } return A / L; };
      for (int f : vt[i]) q0 = std::min(q0, qual(f));
      w.p = np;
      for (size_t k = 0; k < vt[i].size() && ok; k++) { V3 n = tnorm(t[vt[i][k]]); double l = norm(n); if (!(l > 0) || dot(n, before[k]) < 0.6 * l * norm(before[k])) ok = false; q1 = std::min(q1, qual(vt[i][k])); }
      if (ok && q1 < 0.12 && q1 < q0) ok = false;
      if (!ok) w.p = old; else if (w.kind == 1) w.s = ns;
    }
  }

  int alive() const { int n = 0; for (char d : dead) n += !d; return n; }

  int join() {
    int n = 0;
    vector<std::pair<double, std::pair<int, int>>> es;
    for (size_t i = 0; i < t.size(); i++) if (!dead[i]) for (int k = 0; k < 3; k++) { int a = t[i][k], b = t[i][(k + 1) % 3]; if (a < b) { double r = elen(a, b) / hm(a, b); if (r < 0.78) es.push_back({r, {a, b}}); } }
    std::sort(es.begin(), es.end());
    for (auto& x : es) {
      int a = x.second.first, b = x.second.second;
      if (v[a].dead || v[b].dead) continue;
      int f[2]; if (edgeTris(a, b, f) != 2 || elen(a, b) > 0.78 * hm(a, b)) continue;
      if (v[a].kind < v[b].kind) std::swap(a, b);
      n += collapse(a, b) || collapse(b, a);
    }
    return n;
  }
  // Zahl der Dreiecke vorab schätzen und Rundungen so weit gröber teilen, dass die Vorgabe eingehalten wird
  void fit() {
    if (o.budget <= 0) return;
    for (int k = 0; k < 12; k++) {
      double c = 0;
      for (size_t i = 0; i < rt.size(); i++) {
        V3 m = (rp[rt[i][0]] + rp[rt[i][1]] + rp[rt[i][2]]) * (1.0 / 3); double h = o.h;
        if (rk[i] > 0) h = std::min(h, 2 * M_PI / o.perCircle / rk[i]);
        auto f = faceH.find(rtag[i]); if (f != faceH.end()) h = std::min(h, f->second);
        if (o.layers > 0) { double d = all.ray(m - unit(rn[i][0]) * (diag * 1e-6), unit(rn[i][0]) * -1.0, diag * 1e-6, o.h * o.layers * 1.05); if (d > 0) h = std::min(h, std::max(d / o.layers, o.h / 5)); }
        h = std::max(h, o.hmin);
        c += 0.5 * norm(cross(rp[rt[i][1]] - rp[rt[i][0]], rp[rt[i][2]] - rp[rt[i][0]])) / (0.42 * h * h);
      }
      if (c * 1.25 < o.budget || (o.perCircle <= 5 && o.layers <= 0.3)) return;
      o.perCircle = std::max(5.0, o.perCircle * 0.84); o.layers = std::max(0.3, o.layers * 0.88);
    }
  }
  bool run() {
    fit();
    sizes(true);
    rough = true; for (int k = 0; k < 3; k++) { if (!join()) break; flips(3); } rough = false;
    for (int it = 0; it < 9; it++) {
      sizes(true);
      if (it == 0) sizes(false);
      int changed = 0;
      // teilen
      for (int pass = 0; pass < (it == 0 ? 14 : 3); pass++) {
        vector<std::pair<double, std::pair<int, int>>> es;
        for (size_t i = 0; i < t.size(); i++) if (!dead[i]) for (int k = 0; k < 3; k++) { int a = t[i][k], b = t[i][(k + 1) % 3]; if (a < b) { double r = elen(a, b) / hm(a, b); if (r > 4.0 / 3) es.push_back({r, {a, b}}); } }
        if (es.empty()) break;
        std::sort(es.begin(), es.end(), [](auto& x, auto& y) { return x.first > y.first; });
        // im ersten Schritt nur die längsten zuerst, sonst entstehen Splitter
        for (auto& x : es) changed += split(x.second.first, x.second.second);
        if ((int)t.size() > 6 * o.maxTri) { err = "zu fein"; return false; }
        flips(2);
        sizes(false);
      }
      changed += join();
      flips(3);
      smooth(0.8);
      flips(2);
      smooth(0.5);
      if (it >= 3 && changed * 60 < alive()) break;
    }
    flips(2);
    return true;
  }
  void flips(int n) {
    for (int k = 0; k < n; k++) {
      int c = 0;
      for (size_t i = 0; i < t.size(); i++) if (!dead[i]) for (int j = 0; j < 3; j++) { int a = t[i][j], b = t[i][(j + 1) % 3], o3 = t[i][(j + 2) % 3]; if (dot(v[a].p - v[o3].p, v[b].p - v[o3].p) > 0) continue; /* nur gegenüber stumpfer Winkel lohnt Tauschen */ if (flip(a, b)) { c++; break; } }
      if (!c) break;
    }
  }

  SurfMesh out() {
    SurfMesh m; vector<int> id(v.size(), -1);
    for (size_t i = 0; i < v.size(); i++) if (!v[i].dead && !vt[i].empty()) { id[i] = (int)m.p.size(); m.p.push_back(v[i].p); m.h.push_back(v[i].h); m.kind.push_back((uint8_t)v[i].kind); }
    m.nCorner = (int)m.p.size();
    std::unordered_map<uint64_t, int> mid;
    for (size_t i = 0; i < t.size(); i++) if (!dead[i]) {
      std::array<int, 6> q;
      for (int k = 0; k < 3; k++) {
        int a = t[i][k], b = t[i][(k + 1) % 3]; q[k] = id[a];
        auto r = mid.emplace(ekey(a, b), (int)m.p.size());
        if (r.second) {
          auto it = feat.find(ekey(a, b));
          m.p.push_back(it != feat.end() ? curves[it->second].at(sMid(a, b, it->second)) : project(tag[i], lerp(v[a].p, v[b].p, 0.5)));
        }
        q[3 + k] = r.first->second;
      }
      m.t.push_back(q);
      int g = tag[i];
      if (o.mergeFacets) { Bvh::Hit h = face.at(g).nearest((v[t[i][0]].p + v[t[i][1]].p + v[t[i][2]].p) * (1.0 / 3)); if (h.tri >= 0) g = rorig[h.tri]; }
      m.tag.push_back(g);
    }
    return m;
  }
};
} // namespace

SurfMesh remesh(const vector<V3>& P, const vector<V3>& N, const vector<Tri>& T, const vector<int>& G, const SurfOptions& opt,
                const std::unordered_map<int, double>& faceH, const vector<SizePoint>& sizes) {
  Mesher m(opt); SurfMesh bad;
  m.weld(P, N, T, G);
  if (m.rt.empty()) { bad.error = "leer"; return bad; }
  if (opt.mergeFacets) m.mergeFacets();
  m.faceH = faceH;
  if (!sizes.empty()) {
    m.sp = &sizes; m.scell = opt.h;
    for (size_t i = 0; i < sizes.size(); i++) m.sgrid[m.skey(sizes[i].p, 0, 0, 0)].push_back((int)i);
  }
  if (!m.prepare() || !m.run()) { bad.error = m.err; return bad; }
  SurfMesh s = m.out();
  if ((int)s.t.size() > opt.maxTri) s.error = "zu fein";
  return s;
}
