// FEM-Rechenkern: Tetraeder mit 10 Knoten (quadratisch), Einheiten mm, N, MPa (N/mm²), t (Dichte t/mm³), s, K, mW.
// Festigkeit, große Verformung, Fließen, Kontakt, Eigenfrequenzen, Beulen, Wärme, Leichtbau.
#include "matrix.h"
#include "flaeche.h"
#include <map>
#include <unordered_map>
#include <cstdio>
#include <cstdlib>
#include <string>
#ifdef __EMSCRIPTEN__
#include <emscripten.h>
EM_JS(void, js_progress, (double f, const char* w), { if (Module.fortschritt) Module.fortschritt(f, UTF8ToString(w)); });
#else
#define EMSCRIPTEN_KEEPALIVE
void (*gProgress)(double, const char*) = nullptr;
static void js_progress(double f, const char* w) { if (gProgress) gProgress(f, w); }
#endif
void progress(double f, const char* w) { js_progress(f, w); }

using std::vector;
namespace {
struct Mat { double E = 210000, nu = 0.3, rho = 7.85e-9, alpha = 1.2e-5, k = 50, cp = 4.6e8, sy = 0, H = 0; };
struct STri { int n[6]; int tag, body, tet; };
struct Con { int id; int node; V3 n; double v; };            // gesperrte Richtung n mit Vorgabe v
struct Spring { int id; int tag; double kn, kt; };           // elastische Bettung (N/mm³)
struct CGP { int s, m; double Ns[6], Nm[6]; V3 n; double w, gap; bool on; int type; int id; double lam; }; // Kontaktpunkt: s Fläche, m Gegenfläche (-1 = fester Boden)
constexpr double GA = 0.58541019662496845, GB = 0.13819660112501052;
const double GP4[4][4] = {{GA, GB, GB, GB}, {GB, GA, GB, GB}, {GB, GB, GA, GB}, {GB, GB, GB, GA}};
// 14 Punkte, Grad 5 (Walkington): für Masse und Wärmekapazität
double GP14[14][4], GW14[14];
// Dreieck, 7 Punkte, Grad 5
const double T7[7][4] = {{1. / 3, 1. / 3, 1. / 3, .225}, {.059715871789770, .470142064105115, .470142064105115, .132394152788506}, {.470142064105115, .059715871789770, .470142064105115, .132394152788506}, {.470142064105115, .470142064105115, .059715871789770, .132394152788506},
  {.797426985353087, .101286507323456, .101286507323456, .125939180544827}, {.101286507323456, .797426985353087, .101286507323456, .125939180544827}, {.101286507323456, .101286507323456, .797426985353087, .125939180544827}};
const int ED[6][2] = {{0, 1}, {1, 2}, {0, 2}, {0, 3}, {1, 3}, {2, 3}};

void initGP() {
  double a1 = .31088591926330060980, w1 = .11268792571801585080 , a2 = .092735250310891226402, w2 = .073493043116361949544, a3 = .045503704125649649492, w3 = .042546020777081466438;
  int n = 0;
  for (auto [a, w] : {std::pair<double, double>{a1, w1}, {a2, w2}}) for (int i = 0; i < 4; i++) { for (int j = 0; j < 4; j++) GP14[n][j] = j == i ? 1 - 3 * a : a; GW14[n++] = w; }
  for (int i = 0; i < 4; i++) for (int j = i + 1; j < 4; j++) { for (int k = 0; k < 4; k++) GP14[n][k] = (k == i || k == j) ? a3 : 0.5 - a3; GW14[n++] = w3; }
}
inline void shape10(const double* L, double* N) { for (int i = 0; i < 4; i++) N[i] = L[i] * (2 * L[i] - 1); for (int e = 0; e < 6; e++) N[4 + e] = 4 * L[ED[e][0]] * L[ED[e][1]]; }
inline void dshape10(const double* L, double (*d)[4]) { // Ableitung nach L0..L3
  for (int i = 0; i < 10; i++) for (int j = 0; j < 4; j++) d[i][j] = 0;
  for (int i = 0; i < 4; i++) d[i][i] = 4 * L[i] - 1;
  for (int e = 0; e < 6; e++) { d[4 + e][ED[e][0]] = 4 * L[ED[e][1]]; d[4 + e][ED[e][1]] = 4 * L[ED[e][0]]; }
}
inline void shape6(const double* L, double* N) { for (int i = 0; i < 3; i++) N[i] = L[i] * (2 * L[i] - 1); N[3] = 4 * L[0] * L[1]; N[4] = 4 * L[1] * L[2]; N[5] = 4 * L[2] * L[0]; }
inline void dshape6(const double* L, double (*d)[2]) { // nach r = L1, s = L2 (L0 = 1 - r - s)
  d[0][0] = d[0][1] = 1 - 4 * L[0]; d[1][0] = 4 * L[1] - 1; d[1][1] = 0; d[2][0] = 0; d[2][1] = 4 * L[2] - 1;
  d[3][0] = 4 * (L[0] - L[1]); d[3][1] = -4 * L[1]; d[4][0] = 4 * L[2]; d[4][1] = 4 * L[1]; d[5][0] = -4 * L[2]; d[5][1] = 4 * (L[0] - L[2]);
}
inline double mises(const double* s) { return std::sqrt(std::max(0.0, 0.5 * ((s[0] - s[1]) * (s[0] - s[1]) + (s[1] - s[2]) * (s[1] - s[2]) + (s[2] - s[0]) * (s[2] - s[0])) + 3 * (s[3] * s[3] + s[4] * s[4] + s[5] * s[5]))); }

struct Modell {
  // Netz
  vector<V3> X; int nv = 0; vector<int> T; vector<int> tb; vector<STri> S; vector<int> par; vector<int> nbody; int nb = 0;
  vector<Mat> mat;
  // Vorgaben
  vector<Con> con; vector<Spring> springs; vector<CGP> cgp; bool uni = false;
  Vec F, FT; bool hasDT = false; Vec dT; // Lasten, Temperaturdifferenz je Knoten
  Vec TK; vector<std::pair<int, double>> tfix; struct Film { int tag; double h, Ta, eps; }; vector<Film> films; Vec Q;
  // Ergebnis
  Vec U, Sig, Ep, Temp, Flux, eta, UPerm, RF; vector<Vec> modes; Vec lam, part, hist, dens; double errRel = 0; double energy = 0; int iters = 0; std::string msg; Vec elemH;
  // Rechnen
  Sym<3> K; Zwei<3> M; bool patt = false; Vec Pf, Pc, u0;
  Sym<1> K1; Zwei<1> M1; bool patt1 = false; Vec Pf1, Pc1;
  Vec geo; // Ableitungen je Element und Punkt: 4 * (30 + 1)
  Vec scale; // Steifigkeitsfaktor je Element (Leichtbau)

  void clear() { *this = Modell(); }
  // ---- Netz ----
  // Körper anfügen: Ecken der Oberfläche zuerst, dann innere Punkte
  std::string addBody(const SurfMesh& s, int np, const double* P, int nt, const int* t) {
    int off = (int)raw.size(), body = nb++;
    for (int i = 0; i < np; i++) raw.push_back(i < s.nCorner ? s.p[i] : V3(P[3 * i], P[3 * i + 1], P[3 * i + 2]));
    for (int i = 0; i < np; i++) rawBody.push_back(body);
    for (int e = 0; e < nt; e++) {
      std::array<int, 4> q; for (int k = 0; k < 4; k++) q[k] = off + t[4 * e + k];
      if (dot(raw[q[1]] - raw[q[0]], cross(raw[q[2]] - raw[q[0]], raw[q[3]] - raw[q[0]])) < 0) std::swap(q[2], q[3]);
      rawT.push_back(q); tb.push_back(body);
    }
    for (size_t i = 0; i < s.t.size(); i++) { RawS r; for (int k = 0; k < 3; k++) { r.c[k] = off + s.t[i][k]; r.m[k] = s.p[s.t[i][3 + k]]; } r.tag = s.tag[i]; r.body = body; rawS.push_back(r); }
    if ((int)mat.size() < nb) mat.resize(nb);
    return "";
  }
  struct RawS { int c[3]; V3 m[3]; int tag, body; };
  vector<V3> raw; vector<int> rawBody; vector<std::array<int, 4>> rawT; vector<RawS> rawS;
  static uint64_t key(int a, int b) { if (a > b) std::swap(a, b); return ((uint64_t)a << 32) | (uint32_t)b; }
  static uint32_t morton(const V3& p, const V3& lo, double inv) { auto sp = [](uint32_t v) { v &= 1023; v = (v | (v << 16)) & 0x030000FF; v = (v | (v << 8)) & 0x0300F00F; v = (v | (v << 4)) & 0x030C30C3; v = (v | (v << 2)) & 0x09249249; return v; }; return sp((uint32_t)((p.x - lo.x) * inv)) | (sp((uint32_t)((p.y - lo.y) * inv)) << 1) | (sp((uint32_t)((p.z - lo.z) * inv)) << 2); }
  int finish() {
    int ne = (int)rawT.size();
    std::unordered_map<uint64_t, int> mid; mid.reserve(ne * 2);
    vector<V3> P = raw; vector<int> pr; for (int i = 0; i < (int)raw.size(); i++) { pr.push_back(i); pr.push_back(i); }
    vector<int> pb = rawBody;
    vector<int> t10((size_t)ne * 10);
    for (int e = 0; e < ne; e++) {
      for (int k = 0; k < 4; k++) t10[10 * e + k] = rawT[e][k];
      for (int k = 0; k < 6; k++) {
        int a = rawT[e][ED[k][0]], b = rawT[e][ED[k][1]]; auto r = mid.emplace(key(a, b), (int)P.size());
        if (r.second) { P.push_back(lerp(P[a], P[b], 0.5)); pr.push_back(a); pr.push_back(b); pb.push_back(pb[a]); }
        t10[10 * e + 4 + k] = r.first->second;
      }
    }
    // gekrümmte Kanten; zurücknehmen, wo ein Element umklappen würde
    vector<V3> straight = P; vector<int> curved;
    for (auto& s : rawS) for (int k = 0; k < 3; k++) { auto it = mid.find(key(s.c[k], s.c[(k + 1) % 3])); if (it == mid.end()) continue; P[it->second] = s.m[k]; curved.push_back(it->second); }
    int relaxed = 0;
    for (int pass = 0; pass < 12; pass++) {
      int bad = 0;
      for (int e = 0; e < ne; e++) {
        const int* q = &t10[10 * (size_t)e]; V3 A = P[q[0]], B = P[q[1]], C = P[q[2]], D = P[q[3]]; double v6 = dot(B - A, cross(C - A, D - A)); double mn = 1e300;
        for (int g = 0; g < 8; g++) { double L[4]; if (g < 4) for (int k = 0; k < 4; k++) L[k] = GP4[g][k]; else for (int k = 0; k < 4; k++) L[k] = k == g - 4 ? 1 : 0; mn = std::min(mn, jac(P, q, L)); }
        if (mn < 0.12 * v6) { bad++; for (int k = 4; k < 10; k++) P[q[k]] = lerp(P[q[k]], straight[q[k]], pass < 8 ? 0.5 : 1.0); }
      }
      relaxed += bad; if (!bad) break;
    }
    // Knoten räumlich sortieren: Ecken zuerst (Grobrechnung), dann Kantenmitten
    int n = (int)P.size(), nc = (int)raw.size(); V3 lo(1e300, 1e300, 1e300), hi(-1e300, -1e300, -1e300);
    for (auto& p : P) for (int c = 0; c < 3; c++) { lo[c] = std::min(lo[c], p[c]); hi[c] = std::max(hi[c], p[c]); }
    double inv = 1023 / std::max(1e-9, std::max(hi.x - lo.x, std::max(hi.y - lo.y, hi.z - lo.z)));
    vector<int> o(n), rk(n); vector<uint32_t> mk(n); for (int i = 0; i < n; i++) { o[i] = i; mk[i] = morton(P[i], lo, inv); }
    std::vector<char> used(n, 0); for (int q : t10) used[q] = 1;
    auto less = [&](int a, int b) { return mk[a] < mk[b] || (mk[a] == mk[b] && a < b); };
    // Eckknoten haben kleine Nummern in der Grobmatrix, im Feinnetz stehen alle Knoten gemischt nach Lage
    vector<int> all; for (int i = 0; i < n; i++) if (used[i]) all.push_back(i); std::sort(all.begin(), all.end(), less);
    vector<int> cn(nc, -1); nv = 0; for (int i : all) if (i < nc) cn[i] = nv++;
    for (size_t i = 0; i < all.size(); i++) rk[all[i]] = (int)i;
    n = (int)all.size(); X.resize(n); par.resize(2 * n); nbody.resize(n); vOf.resize(nv);
    for (int i = 0; i < n; i++) { int q = all[i]; X[i] = P[q]; par[2 * i] = cn[pr[2 * q]]; par[2 * i + 1] = cn[pr[2 * q + 1]]; nbody[i] = pb[q]; if (q < nc) vOf[cn[q]] = i; }
    T.resize(t10.size()); for (size_t i = 0; i < t10.size(); i++) T[i] = rk[t10[i]];
    T4.resize((size_t)ne * 4); for (int e = 0; e < ne; e++) for (int k = 0; k < 4; k++) T4[4 * e + k] = cn[rawT[e][k]];
    // Elemente räumlich sortieren wäre möglich; die Reihenfolge von Netgen ist schon weitgehend örtlich
    std::unordered_map<uint64_t, int> ftet; auto fk = [&](int a, int b, int c) { if (a > b) std::swap(a, b); if (b > c) std::swap(b, c); if (a > b) std::swap(a, b); return ((uint64_t)a << 42) ^ ((uint64_t)b << 21) ^ (uint64_t)c; };
    for (int e = 0; e < ne; e++) for (int k = 0; k < 4; k++) ftet[fk(rawT[e][(k + 1) % 4], rawT[e][(k + 2) % 4], rawT[e][(k + 3) % 4])] = e;
    for (auto& s : rawS) {
      STri q; q.tag = s.tag; q.body = s.body; auto f = ftet.find(fk(s.c[0], s.c[1], s.c[2])); if (f == ftet.end()) return 1; q.tet = f->second;
      for (int k = 0; k < 3; k++) { q.n[k] = rk[s.c[k]]; auto it = mid.find(key(s.c[k], s.c[(k + 1) % 3])); if (it == mid.end()) return 1; q.n[3 + k] = rk[it->second]; }
      S.push_back(q);
    }
    raw.clear(); rawT.clear(); rawS.clear(); rawBody.clear();
    // Ableitungen vorbereiten
    geo.resize((size_t)ne * 4 * 31); elemH.resize(ne);
    for (int e = 0; e < ne; e++) { double v = 0; for (int g = 0; g < 4; g++) { double* q = &geo[((size_t)e * 4 + g) * 31]; q[30] = grads(&T[10 * (size_t)e], GP4[g], q) / 24; if (!(q[30] > 0)) return 2; v += q[30]; } elemH[e] = std::cbrt(6 * std::sqrt(2) * v); }
    F.assign(3 * (size_t)n, 0); U.assign(3 * (size_t)n, 0); Q.assign(n, 0);
    for (auto& m : mat) (void)m;
    return 0;
  }
  vector<int> T4, vOf;
  int n() const { return (int)X.size(); }
  int ne() const { return (int)tb.size(); }
  static double jac(const vector<V3>& P, const int* q, const double* L) {
    double d[10][4]; dshape10(L, d); V3 J[3]; for (int i = 0; i < 10; i++) for (int c = 0; c < 3; c++) J[c] += P[q[i]] * (d[i][c + 1] - d[i][0]);
    return dot(J[0], cross(J[1], J[2]));
  }
  // Ableitungen der Formfunktionen nach x, y, z (30 Zahlen); Rückgabe det J
  double grads(const int* q, const double* L, double* g) const {
    double d[10][4]; dshape10(L, d); double J[9] = {};
    for (int i = 0; i < 10; i++) for (int c = 0; c < 3; c++) { double w = d[i][c + 1] - d[i][0]; const V3& x = X[q[i]]; J[3 * c] += w * x.x; J[3 * c + 1] += w * x.y; J[3 * c + 2] += w * x.z; }
    double I[9]; inv3(J, I); double det = J[0] * (J[4] * J[8] - J[5] * J[7]) - J[1] * (J[3] * J[8] - J[5] * J[6]) + J[2] * (J[3] * J[7] - J[4] * J[6]);
    for (int i = 0; i < 10; i++) for (int r = 0; r < 3; r++) { double s = 0; for (int c = 0; c < 3; c++) s += I[3 * r + c] * (d[i][c + 1] - d[i][0]); g[3 * i + r] = s; }
    return det;
  }
  // Flächenpunkt: Lage, Normale (Länge = Flächenelement)
  void surfPoint(const STri& s, const double* L, double* N, V3& x, V3& nrm) const {
    double d[6][2]; shape6(L, N); dshape6(L, d); V3 a, b; x = V3(); for (int k = 0; k < 6; k++) { x += X[s.n[k]] * N[k]; a += X[s.n[k]] * d[k][0]; b += X[s.n[k]] * d[k][1]; }
    nrm = cross(a, b) * 0.5;
  }
  template <class Fn> void eachSurf(const vector<int>& tags, Fn fn) const { // fn(STri, N, x, n (Einheit), w (Fläche))
    for (auto& s : S) if (std::find(tags.begin(), tags.end(), s.tag) != tags.end()) for (auto& g : T7) { double N[6]; V3 x, nn; surfPoint(s, g, N, x, nn); double a = norm(nn); fn(s, N, x, nn * (1 / a), a * g[3]); }
  }
  vector<int> nodesOf(const vector<int>& tags) const { vector<char> m(n(), 0); vector<int> o; for (auto& s : S) if (std::find(tags.begin(), tags.end(), s.tag) != tags.end()) for (int k : s.n) if (!m[k]) { m[k] = 1; o.push_back(k); } return o; }

  // ---- Lager ----
  // sammelt je Knoten unabhängige gesperrte Richtungen und baut Projektor + Vorgabe
  void buildProj() {
    int N = n(); u0.assign(3 * (size_t)N, 0); vector<vector<std::pair<V3, double>>> q(N);
    for (auto& c : con) {
      V3 d = unit(c.n); double v = c.v / std::max(norm(c.n), 1e-300);
      for (auto& e : q[c.node]) { double s = dot(d, e.first); d -= e.first * s; v -= e.second * s; }
      double l = norm(d); if (l < 0.02 || q[c.node].size() >= 3) continue; q[c.node].push_back({d * (1 / l), v / l});
    }
    Pf.assign(9 * (size_t)N, 0); Pc.assign(9 * (size_t)nv, 0);
    for (int i = 0; i < N; i++) { double* p = &Pf[9 * (size_t)i]; p[0] = p[4] = p[8] = 1; V3 u; for (auto& e : q[i]) { for (int r = 0; r < 3; r++) for (int c = 0; c < 3; c++) p[3 * r + c] -= e.first[r] * e.first[c]; u += e.first * e.second; } if (q[i].size() == 3) for (int k = 0; k < 9; k++) p[k] = 0; for (int c = 0; c < 3; c++) u0[3 * (size_t)i + c] = u[c]; }
    for (int i = 0; i < nv; i++) std::memcpy(&Pc[9 * (size_t)i], &Pf[9 * (size_t)vOf[i]], 72);
  }
  // ---- Kontakt ----
  int contacts(int type, double tol, int ba, int bb) { // Flächenpaare zwischen Körpern a und b suchen (-1 = alle)
    vector<V3> P; vector<std::array<int, 3>> t; vector<vector<int>> ids(nb);
    for (size_t i = 0; i < S.size(); i++) { t.push_back({S[i].n[0], S[i].n[1], S[i].n[2]}); ids[S[i].body].push_back((int)i); }
    int cnt = 0;
    vector<Bvh> bv(nb); for (int b = 0; b < nb; b++) bv[b].build(X, t, ids[b]);
    for (auto& s : S) for (int b = s.body + 1; b < nb; b++) {
      if (ba >= 0 && !((s.body == ba && b == bb) || (s.body == bb && b == ba))) continue;
      const auto& nd = bv[b].nodes[0]; if (Bvh::boxDist2(nd, X[s.n[0]]) > 1e6 * tol * tol && Bvh::boxDist2(nd, X[s.n[1]]) > 1e6 * tol * tol && norm(X[s.n[0]] - X[s.n[1]]) * 3 < std::sqrt(Bvh::boxDist2(nd, X[s.n[0]]))) continue;
      for (auto& g : T7) {
        CGP c; V3 x, nn; surfPoint(s, g, c.Ns, x, nn); double a = norm(nn); nn = nn * (1 / a);
        Bvh::Hit h = bv[b].nearest(x, tol * tol * 25); if (h.tri < 0) continue;
        // auf die gekrümmte Gegenfläche gehen (ein paar Schritte)
        const STri& m = S[h.tri]; double L[3] = {h.b[0], h.b[1], h.b[2]}; V3 y, my;
        for (int it = 0; it < 4; it++) { surfPoint(m, L, c.Nm, y, my); double d[6][2]; dshape6(L, d); V3 a1, a2; for (int k = 0; k < 6; k++) { a1 += X[m.n[k]] * d[k][0]; a2 += X[m.n[k]] * d[k][1]; } V3 r = x - y; double g11 = dot(a1, a1), g12 = dot(a1, a2), g22 = dot(a2, a2), r1 = dot(r, a1), r2 = dot(r, a2), det = g11 * g22 - g12 * g12; L[1] = std::min(1.0, std::max(0.0, L[1] + (g22 * r1 - g12 * r2) / det)); L[2] = std::min(1.0 - L[1], std::max(0.0, L[2] + (g11 * r2 - g12 * r1) / det)); L[0] = 1 - L[1] - L[2]; }
        surfPoint(m, L, c.Nm, y, my); my = unit(my); if (dot(nn, my) > -0.7) continue;
        if (norm(x - y) > tol) continue;
        c.s = (int)(&s - S.data()); c.m = h.tri; c.n = unit(nn - my); c.w = a * g[3]; c.gap = dot(y - x, c.n); if (std::fabs(c.gap) < 0.1 * tol) c.gap = 0; c.on = true; c.type = type; c.id = -1; c.lam = 0; cgp.push_back(c); cnt++;
      }
    }
    if (type == 2) uni = true;
    patt = false; return cnt;
  }
  void ground(int id, const vector<int>& tags) { for (size_t i = 0; i < S.size(); i++) if (std::find(tags.begin(), tags.end(), S[i].tag) != tags.end()) for (auto& g : T7) { CGP c; V3 x, nn; surfPoint(S[i], g, c.Ns, x, nn); double a = norm(nn); c.s = (int)i; c.m = -1; c.n = nn * (1 / a); c.w = a * g[3]; c.gap = 0; c.on = true; c.type = 2; c.id = id; c.lam = 0; cgp.push_back(c); } uni = true; }
  double penalty(const CGP& c) const { const Mat& a = mat[S[c.s].body]; double E = a.E; if (c.m >= 0) E = std::min(E, mat[S[c.m].body].E); return 30 * E / elemH[S[c.s].tet]; }

  void pattern() {
    if (patt) return;
    vector<vector<int>> g, gc; std::map<std::pair<int, int>, char> seen;
    auto cid = [&](int x, vector<int>& o) { for (int e = 0; e < 2; e++) { int p = par[2 * x + e]; if (std::find(o.begin(), o.end(), p) == o.end()) o.push_back(p); } };
    for (auto& c : cgp) if (c.m >= 0 && !seen[{c.s, c.m}]) { seen[{c.s, c.m}] = 1; vector<int> q, qc; for (int k : S[c.s].n) { q.push_back(k); cid(k, qc); } for (int k : S[c.m].n) { q.push_back(k); cid(k, qc); } g.push_back(q); gc.push_back(qc); }
    K.pattern(n(), g, 10, T.data(), ne());
    vector<V3> Xc(nv); for (int i = 0; i < nv; i++) Xc[i] = X[vOf[i]];
    M.setup(nv, par, Xc, gc, T4.data(), ne()); patt = true;
  }
  // Bettung und Kontakt zur Steifigkeit (und wahlweise zum Gleichgewicht)
  void addSprings(Vec* R, const Vec& u, bool matrix) {
    for (auto& sp : springs) for (auto& s : S) if (s.tag == sp.tag) for (auto& g : T7) {
      double N[6]; V3 x, nn; surfPoint(s, g, N, x, nn); double a = norm(nn), w = a * g[3]; nn = nn * (1 / a);
      double D[9]; for (int r = 0; r < 3; r++) for (int c = 0; c < 3; c++) D[3 * r + c] = w * ((sp.kn - sp.kt) * nn[r] * nn[c] + (r == c ? sp.kt : 0));
      if (matrix) for (int i = 0; i < 6; i++) for (int j = 0; j < 6; j++) if (s.n[j] <= s.n[i]) { double b[9]; for (int k = 0; k < 9; k++) b[k] = D[k] * N[i] * N[j]; K.add(s.n[i], s.n[j], b); }
      if (R) { V3 v; for (int k = 0; k < 6; k++) for (int c = 0; c < 3; c++) v[c] += N[k] * u[3 * (size_t)s.n[k] + c]; for (int k = 0; k < 6; k++) for (int r = 0; r < 3; r++) for (int c = 0; c < 3; c++) (*R)[3 * (size_t)s.n[k] + r] += N[k] * D[3 * r + c] * v[c]; }
    }
  }
  V3 slip(const CGP& c, const Vec& u) const { V3 v; const STri& s = S[c.s]; for (int k = 0; k < 6; k++) for (int q = 0; q < 3; q++) v[q] += c.Ns[k] * u[3 * (size_t)s.n[k] + q]; if (c.m >= 0) { const STri& m = S[c.m]; for (int k = 0; k < 6; k++) for (int q = 0; q < 3; q++) v[q] -= c.Nm[k] * u[3 * (size_t)m.n[k] + q]; } return v; }
  void addContact(Vec* R, const Vec& u, bool matrix) {
    for (auto& c : cgp) {
      if (!c.on) continue;
      double e = penalty(c) * c.w; double D[9]; for (int r = 0; r < 3; r++) for (int q = 0; q < 3; q++) D[3 * r + q] = c.type == 0 ? (r == q ? e : 0) : e * c.n[r] * c.n[q];
      if (c.type == 2) for (int k = 0; k < 3; k++) D[4 * k] += 1e-7 * e; // winzige Reibung gegen Wegrutschen
      const STri& s = S[c.s]; int nn = c.m >= 0 ? 12 : 6; int id[12]; double N[12];
      for (int k = 0; k < 6; k++) { id[k] = s.n[k]; N[k] = c.Ns[k]; if (c.m >= 0) { id[6 + k] = S[c.m].n[k]; N[6 + k] = -c.Nm[k]; } }
      if (matrix) for (int i = 0; i < nn; i++) for (int j = 0; j < nn; j++) if (id[j] <= id[i]) { double b[9]; for (int k = 0; k < 9; k++) b[k] = D[k] * N[i] * N[j]; K.add(id[i], id[j], b); }
      if (R) { V3 v = slip(c, u), t; for (int r = 0; r < 3; r++) for (int q = 0; q < 3; q++) t[r] += D[3 * r + q] * v[q]; if (c.type) t -= c.n * (e * (c.gap > 0 ? c.gap : 0)); for (int k = 0; k < nn; k++) for (int r = 0; r < 3; r++) (*R)[3 * (size_t)id[k] + r] += N[k] * t[r]; }
    }
  }
  int updateContact(const Vec& u) { int ch = 0; for (auto& c : cgp) if (c.type == 2) { double g = dot(slip(c, u), c.n) - std::max(0.0, c.gap); bool on = g > 0; if (on != c.on) { c.on = on; ch++; } } return ch; }

  // Beweglichkeit prüfen: welche starre Bewegung ist noch frei? Ergebnis in msg/part (6 Zahlen je Körper)
  int freeMotions(vector<Vec>* rigid) {
    int N = n(); int m = 6 * nb; vector<V3> c(nb); vector<int> cnt(nb, 0); for (int i = 0; i < N; i++) { c[nbody[i]] += X[i]; cnt[nbody[i]]++; } vector<double> R(nb, 0); for (int b = 0; b < nb; b++) c[b] = c[b] * (1.0 / cnt[b]);
    for (int i = 0; i < N; i++) R[nbody[i]] = std::max(R[nbody[i]], norm(X[i] - c[nbody[i]]));
    vector<double> G((size_t)m * m, 0); auto addRow = [&](const vector<std::pair<int, double>>& r, double w) { for (auto& a : r) for (auto& b : r) G[a.first * m + b.first] += w * a.second * b.second; };
    auto row = [&](vector<std::pair<int, double>>& r, int b, const V3& x, const V3& d, double s) { V3 q = cross(x - c[b], d) * (1 / R[b]); for (int k = 0; k < 3; k++) { r.push_back({6 * b + k, s * d[k]}); r.push_back({6 * b + 3 + k, s * q[k]}); } };
    double wn = 1.0 / std::max<size_t>(1, con.size());
    for (auto& k : con) { vector<std::pair<int, double>> r; row(r, nbody[k.node], X[k.node], unit(k.n), 1); addRow(r, wn); }
    for (auto& sp : springs) for (auto& s : S) if (s.tag == sp.tag) for (int k : s.n) { double N[6]; V3 x, nn; const double L[3] = {1. / 3, 1. / 3, 1. / 3}; surfPoint(s, L, N, x, nn); nn = unit(nn); if (sp.kn > 0) { vector<std::pair<int, double>> r; row(r, s.body, X[k], nn, 1); addRow(r, 0.01); } if (sp.kt > 0) for (int a = 0; a < 3; a++) { V3 e; e[a] = 1; e -= nn * dot(e, nn); vector<std::pair<int, double>> r; row(r, s.body, X[k], e, 1); addRow(r, 0.01); } }
    double wc = 1.0 / std::max<size_t>(1, cgp.size());
    for (auto& k : cgp) { double N[6]; (void)N; V3 x; for (int i = 0; i < 6; i++) x += X[S[k.s].n[i]] * k.Ns[i]; for (int a = 0; a < (k.type == 0 ? 3 : 1); a++) { V3 d = k.n; if (k.type == 0) { d = V3(); d[a] = 1; } vector<std::pair<int, double>> r; row(r, S[k.s].body, x, d, 1); if (k.m >= 0) row(r, S[k.m].body, x, d, -1); addRow(r, wc); } }
    vector<double> w, V; jacobi(G, m, w, V); int nf = 0; double mx = std::max(w[m - 1], 1e-30); part.clear(); if (rigid) rigid->clear();
    for (int j = 0; j < m; j++) if (w[j] < 1e-9 * mx || w[m - 1] < 1e-20) {
      nf++; for (int k = 0; k < 6; k++) { double bs = 0; int bb = 0; for (int b = 0; b < nb; b++) { double s = 0; for (int q = 0; q < 6; q++) s += V[(6 * b + q) * m + j] * V[(6 * b + q) * m + j]; if (s > bs) { bs = s; bb = b; } } part.push_back(V[(6 * bb + k) * m + j] / (k > 2 ? R[bb] : 1)); if (k == 5) { part.push_back(bb); part.push_back(c[bb].x); part.push_back(c[bb].y); part.push_back(c[bb].z); } }
      if (rigid) { Vec r(3 * (size_t)N); for (int i = 0; i < N; i++) { int b = nbody[i]; V3 t(V[(6 * b) * m + j], V[(6 * b + 1) * m + j], V[(6 * b + 2) * m + j]), o(V[(6 * b + 3) * m + j], V[(6 * b + 4) * m + j], V[(6 * b + 5) * m + j]); V3 u = t + cross(o, X[i] - c[b]) * (1 / R[b]); for (int k = 0; k < 3; k++) r[3 * (size_t)i + k] = u[k]; } rigid->push_back(std::move(r)); }
    }
    return nf;
  }

  // ---- Steifigkeit ----
  void stiffLinear() {
    pattern(); K.zero(); int N = ne();
    for (int e = 0; e < N; e++) {
      const int* q = &T[10 * (size_t)e]; const Mat& a = mat[tb[e]]; double la = a.E * a.nu / ((1 + a.nu) * (1 - 2 * a.nu)), mu = a.E / (2 * (1 + a.nu)); if (!scale.empty()) { la *= scale[e]; mu *= scale[e]; }
      double k[55][9] = {};
      for (int g = 0; g < 4; g++) {
        const double* d = &geo[((size_t)e * 4 + g) * 31]; double w = d[30], wl = w * la, wm = w * mu; int z = 0;
        for (int i = 0; i < 10; i++) for (int j = 0; j <= i; j++, z++) { const double *a1 = d + 3 * i, *b = d + 3 * j; double s = wm * (a1[0] * b[0] + a1[1] * b[1] + a1[2] * b[2]); double* o = k[z]; for (int r = 0; r < 3; r++) { for (int c = 0; c < 3; c++) o[3 * r + c] += wl * a1[r] * b[c] + wm * a1[c] * b[r]; o[4 * r] += s; } }
      }
      int z = 0; for (int i = 0; i < 10; i++) for (int j = 0; j <= i; j++, z++) K.add(q[i], q[j], k[z]);
    }
    Vec none; addSprings(nullptr, none, true); addContact(nullptr, none, true);
  }
  // geometrische Steifigkeit aus Spannungen an den 4 Punkten (6 je Punkt)
  static void Bnl(const double* d, const double* f, double (*b)[6][3]) { // f: Verformungsgradient (zeilenweise), b[Knoten][Spannung][Richtung]
    for (int i = 0; i < 10; i++) { const double* g = d + 3 * i; for (int c = 0; c < 3; c++) { const double* F = f + 3 * c; b[i][0][c] = F[0] * g[0]; b[i][1][c] = F[1] * g[1]; b[i][2][c] = F[2] * g[2]; b[i][3][c] = F[0] * g[1] + F[1] * g[0]; b[i][4][c] = F[1] * g[2] + F[2] * g[1]; b[i][5][c] = F[0] * g[2] + F[2] * g[0]; } }
  }
  static double sSs(const double* a, const double* s, const double* b) { return a[0] * (s[0] * b[0] + s[3] * b[1] + s[5] * b[2]) + a[1] * (s[3] * b[0] + s[1] * b[1] + s[4] * b[2]) + a[2] * (s[5] * b[0] + s[4] * b[1] + s[2] * b[2]); }
  static void dmat(const Mat& a, double* D) { double la = a.E * a.nu / ((1 + a.nu) * (1 - 2 * a.nu)), mu = a.E / (2 * (1 + a.nu)); std::memset(D, 0, 288); for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) D[6 * i + j] = la + (i == j ? 2 * mu : 0); for (int i = 3; i < 6; i++) D[7 * i] = mu; }
  double gT(const int* q, int g) const { if (!hasDT) return 0; double Nn[10], t = 0; shape10(GP4[g], Nn); for (int i = 0; i < 10; i++) t += Nn[i] * dT[q[i]]; return t; }

  // Lösen K' x = b' mit Projektor
  bool prepare() { buildProj(); return true; }
  bool factorK() { Zwei<3>::project(K, Pf); M.projFine = &Pf; M.projCoarse = &Pc; return M.build(K, Pc); }
  PcgInfo solveK(Vec b, Vec& x, double tol, int maxit, double p0, double p1, const char* what) {
    Zwei<3>::applyP(Pf, b); double first = 0;
    return pcg<3>(K, M, b, x, tol, maxit, [&](int it, double rel) { if (!it) first = std::max(rel, 1e-30); if (what && it % 2 == 0) { double f = rel > 0 ? std::log(first / rel) / std::log(first / tol) : 1; progress(p0 + (p1 - p0) * std::min(1.0, std::max(0.0, f)), what); } });
  }
  void thermalLoad(Vec& f) const { if (!hasDT) return; for (int e = 0; e < ne(); e++) { const int* q = &T[10 * (size_t)e]; const Mat& a = mat[tb[e]]; double be = a.E / (1 - 2 * a.nu) * a.alpha; for (int g = 0; g < 4; g++) { const double* d = &geo[((size_t)e * 4 + g) * 31]; double t = gT(q, g) * be * d[30]; for (int i = 0; i < 10; i++) for (int c = 0; c < 3; c++) f[3 * (size_t)q[i] + c] += d[3 * i + c] * t; } } }

  int solveStatic() {
    msg.clear(); buildProj(); progress(0.02, "Steifigkeit"); stiffLinear();
    Vec b = F; thermalLoad(b); Vec Ku(b.size()); K.mul(u0.data(), Ku.data()); for (size_t i = 0; i < b.size(); i++) b[i] -= Ku[i];
    Vec x; progress(0.15, "Gleichungen vorbereiten"); if (!factorK()) { msg = "singulaer"; return 2; }
    progress(0.35, "Gleichungen lösen"); PcgInfo i = solveK(b, x, 1e-9, 600, 0.35, 0.9, "Gleichungen lösen"); iters = i.it; if (!i.ok && i.rel > 1e-5) { msg = "konvergenz"; return 3; }
    U = x; for (size_t k = 0; k < U.size(); k++) U[k] += u0[k];
    stressLinear(U, true); reactions(nullptr); progress(1, "Fertig"); return 0;
  }
  // Spannung an einem Punkt (linear)
  void sigLin(const double* d, const int* q, const Mat& a, const Vec& u, double t, double* s) const {
    double e[6] = {}; for (int i = 0; i < 10; i++) { const double* g = d + 3 * i; const double* v = &u[3 * (size_t)q[i]]; e[0] += g[0] * v[0]; e[1] += g[1] * v[1]; e[2] += g[2] * v[2]; e[3] += g[1] * v[0] + g[0] * v[1]; e[4] += g[2] * v[1] + g[1] * v[2]; e[5] += g[2] * v[0] + g[0] * v[2]; }
    double la = a.E * a.nu / ((1 + a.nu) * (1 - 2 * a.nu)), mu = a.E / (2 * (1 + a.nu)); for (int k = 0; k < 3; k++) e[k] -= a.alpha * t; double tr = la * (e[0] + e[1] + e[2]); for (int k = 0; k < 3; k++) { s[k] = tr + 2 * mu * e[k]; s[3 + k] = mu * e[3 + k]; }
  }
  // von den 4 Rechenpunkten auf die Knoten (gewichtet gemittelt), Fehlerabschätzung nach Zienkiewicz-Zhu
  void smoothStress(const Vec& gp, bool err) {
    int N = n(); Sig.assign(6 * (size_t)N, 0); Vec W(N, 0); const double a = (GA - GB), c0 = 1 / a, c1 = -GB / a;
    for (int e = 0; e < ne(); e++) {
      const int* q = &T[10 * (size_t)e]; const double* s = &gp[24 * (size_t)e]; double v = 0, c[4][6]; for (int g = 0; g < 4; g++) v += geo[((size_t)e * 4 + g) * 31 + 30];
      for (int k = 0; k < 6; k++) { double sum = s[k] + s[6 + k] + s[12 + k] + s[18 + k]; for (int i = 0; i < 4; i++) c[i][k] = c0 * s[6 * i + k] + c1 * sum; }
      for (int i = 0; i < 10; i++) { double* o = &Sig[6 * (size_t)q[i]]; W[q[i]] += v; for (int k = 0; k < 6; k++) o[k] += v * (i < 4 ? c[i][k] : 0.5 * (c[ED[i - 4][0]][k] + c[ED[i - 4][1]][k])); }
    }
    for (int i = 0; i < N; i++) for (int k = 0; k < 6; k++) Sig[6 * (size_t)i + k] /= W[i];
    if (!err) return;
    eta.assign(ne(), 0); double E2 = 0, U2 = 0;
    for (int e = 0; e < ne(); e++) {
      const int* q = &T[10 * (size_t)e]; const Mat& m = mat[tb[e]]; double Nn[10], x = 0;
      for (int g = 0; g < 4; g++) { shape10(GP4[g], Nn); double w = geo[((size_t)e * 4 + g) * 31 + 30], d[6], s[6]; for (int k = 0; k < 6; k++) { double t = 0; for (int i = 0; i < 10; i++) t += Nn[i] * Sig[6 * (size_t)q[i] + k]; s[k] = gp[24 * (size_t)e + 6 * g + k]; d[k] = t - s[k]; }
        auto en = [&](const double* z) { double tr = z[0] + z[1] + z[2]; return ((1 + m.nu) * (z[0] * z[0] + z[1] * z[1] + z[2] * z[2] + 2 * (z[3] * z[3] + z[4] * z[4] + z[5] * z[5])) - m.nu * tr * tr) / m.E; };
        x += w * en(d); U2 += w * en(s); }
      eta[e] = std::sqrt(std::max(0.0, x)); E2 += x;
    }
    errRel = U2 > 0 ? std::sqrt(E2 / (U2 + E2)) : 0; energy = 0.5 * U2;
  }
  Vec gpS;
  void stressLinear(const Vec& u, bool err) { gpS.resize(24 * (size_t)ne()); for (int e = 0; e < ne(); e++) for (int g = 0; g < 4; g++) sigLin(&geo[((size_t)e * 4 + g) * 31], &T[10 * (size_t)e], mat[tb[e]], u, gT(&T[10 * (size_t)e], g), &gpS[24 * (size_t)e + 6 * g]); smoothStress(gpS, err); Ep.clear(); }
  // Auflagerkräfte je Lager: innere Kräfte minus Lasten an den gesperrten Knoten. Je Lager: Kraft, Moment um den Ursprung
  std::map<int, std::array<double, 6>> react;
  void reactions(const Vec* fint) {
    int N = n(); Vec R;
    if (fint) R = *fint; else { R.assign(3 * (size_t)N, 0); for (int e = 0; e < ne(); e++) { const int* q = &T[10 * (size_t)e]; for (int g = 0; g < 4; g++) { const double* d = &geo[((size_t)e * 4 + g) * 31]; const double* s = &gpS[24 * (size_t)e + 6 * g]; double w = d[30]; for (int i = 0; i < 10; i++) { const double* b = d + 3 * i; double* r = &R[3 * (size_t)q[i]]; r[0] += w * (b[0] * s[0] + b[1] * s[3] + b[2] * s[5]); r[1] += w * (b[0] * s[3] + b[1] * s[1] + b[2] * s[4]); r[2] += w * (b[0] * s[5] + b[1] * s[4] + b[2] * s[2]); } } } addSprings(&R, U, false); addContact(&R, U, false); }
    RF.assign(3 * (size_t)N, 0); react.clear(); vector<char> done(N, 0);
    for (auto& c : con) { if (done[c.node]) continue; done[c.node] = 1; const double* P = &Pf[9 * (size_t)c.node]; V3 r(R[3 * (size_t)c.node] - F[3 * (size_t)c.node], R[3 * (size_t)c.node + 1] - F[3 * (size_t)c.node + 1], R[3 * (size_t)c.node + 2] - F[3 * (size_t)c.node + 2]), t = r; for (int k = 0; k < 3; k++) t[k] -= P[3 * k] * r.x + P[3 * k + 1] * r.y + P[3 * k + 2] * r.z; for (int k = 0; k < 3; k++) RF[3 * (size_t)c.node + k] = t[k]; addReact(c.id, X[c.node], t); }
    Vec& u = U;
    for (auto& sp : springs) for (auto& s : S) if (s.tag == sp.tag) for (auto& g : T7) { double N6[6]; V3 x, nn, v; surfPoint(s, g, N6, x, nn); double a = norm(nn), w = a * g[3]; nn = nn * (1 / a); for (int k = 0; k < 6; k++) for (int c = 0; c < 3; c++) v[c] += N6[k] * u[3 * (size_t)s.n[k] + c]; V3 f = (nn * ((sp.kn - sp.kt) * dot(nn, v)) + v * sp.kt) * -w; addReact(sp.id, x, f); }
    for (auto& c : cgp) if (c.m < 0) { std::array<double, 6> z{}; react.emplace(c.id, z); if (!c.on) continue; double e = penalty(c) * c.w; V3 v = slip(c, u), x; for (int i = 0; i < 6; i++) x += X[S[c.s].n[i]] * c.Ns[i]; addReact(c.id, x, c.n * (-e * dot(v, c.n))); }
  }
  void addReact(int id, const V3& x, const V3& f) { auto& r = react[id]; V3 m = cross(x, f); for (int k = 0; k < 3; k++) { r[k] += f[k]; r[3 + k] += m[k]; } }

  // ---- nichtlinear: große Verformung, Fließen, Kontakt ----
  struct Pt { double ep[6] = {}; double a = 0; };
  // Rückprojektion (von Mises, lineare Verfestigung). e: elastische Prüfdehnung (Gleitungen doppelt), s: Spannung, D: Tangente
  static void ret(const Mat& m, const double* et, const Pt& o, Pt& nw, double* s, double* D) {
    double mu = m.E / (2 * (1 + m.nu)), ka = m.E / (3 * (1 - 2 * m.nu)); double e[6]; for (int k = 0; k < 6; k++) e[k] = et[k] - o.ep[k]; double tr = e[0] + e[1] + e[2], dv[6]; for (int k = 0; k < 3; k++) { dv[k] = 2 * mu * (e[k] - tr / 3); dv[3 + k] = mu * e[3 + k]; }
    double nr = std::sqrt(dv[0] * dv[0] + dv[1] * dv[1] + dv[2] * dv[2] + 2 * (dv[3] * dv[3] + dv[4] * dv[4] + dv[5] * dv[5])), q = std::sqrt(1.5) * nr; nw = o; double f = m.sy > 0 ? q - (m.sy + m.H * o.a) : -1;
    if (f <= 1e-8 * m.sy) { for (int k = 0; k < 3; k++) { s[k] = dv[k] + ka * tr; s[3 + k] = dv[3 + k]; } if (D) dmat(m, D); return; }
    double dg = f / (3 * mu + m.H), th = 1 - 3 * mu * dg / q; double N[6]; for (int k = 0; k < 6; k++) N[k] = dv[k] / nr; nw.a = o.a + dg; for (int k = 0; k < 3; k++) { nw.ep[k] = o.ep[k] + dg * std::sqrt(1.5) * N[k]; nw.ep[3 + k] = o.ep[3 + k] + 2 * dg * std::sqrt(1.5) * N[3 + k]; }
    for (int k = 0; k < 3; k++) { s[k] = th * dv[k] + ka * tr; s[3 + k] = th * dv[3 + k]; }
    if (D) { double tb = 3 * mu / (3 * mu + m.H) - (1 - th); std::memset(D, 0, 288); for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) D[6 * i + j] = ka + 2 * mu * th * ((i == j ? 1.0 : 0) - 1.0 / 3); for (int i = 3; i < 6; i++) D[7 * i] = mu * th; for (int i = 0; i < 6; i++) for (int j = 0; j < 6; j++) D[6 * i + j] -= 2 * mu * tb * N[i] * N[j]; }
  }
  // innere Kräfte und (wahlweise) Tangente
  bool inner(const Vec& u, bool large, double tf, const vector<Pt>& old, vector<Pt>& nw, Vec& R, bool tang) {
    R.assign(u.size(), 0); if (tang) K.zero(); gpS.resize(24 * (size_t)ne());
    for (int e = 0; e < ne(); e++) {
      const int* q = &T[10 * (size_t)e]; const Mat& a = mat[tb[e]]; double k[55][9] = {};
      for (int g = 0; g < 4; g++) {
        const double* d = &geo[((size_t)e * 4 + g) * 31]; double w = d[30], H[9] = {}; for (int i = 0; i < 10; i++) for (int r = 0; r < 3; r++) for (int c = 0; c < 3; c++) H[3 * r + c] += u[3 * (size_t)q[i] + r] * d[3 * i + c];
        double E[6] = {H[0], H[4], H[8], H[1] + H[3], H[5] + H[7], H[2] + H[6]}, Fm[9] = {1, 0, 0, 0, 1, 0, 0, 0, 1};
        if (large) { for (int r = 0; r < 3; r++) { E[0] += .5 * H[3 * r] * H[3 * r]; E[1] += .5 * H[3 * r + 1] * H[3 * r + 1]; E[2] += .5 * H[3 * r + 2] * H[3 * r + 2]; E[3] += H[3 * r] * H[3 * r + 1]; E[4] += H[3 * r + 1] * H[3 * r + 2]; E[5] += H[3 * r] * H[3 * r + 2]; } for (int i = 0; i < 9; i++) Fm[i] += H[i]; double det = Fm[0] * (Fm[4] * Fm[8] - Fm[5] * Fm[7]) - Fm[1] * (Fm[3] * Fm[8] - Fm[5] * Fm[6]) + Fm[2] * (Fm[3] * Fm[7] - Fm[4] * Fm[6]); if (!(det > 0.02)) return false; }
        double t = gT(q, g) * tf * a.alpha; for (int i = 0; i < 3; i++) E[i] -= t;
        double s[6], D[36]; size_t id = (size_t)e * 4 + g; ret(a, E, old[id], nw[id], s, tang ? D : nullptr);
        double B[10][6][3]; Bnl(d, Fm, B); for (int i = 0; i < 10; i++) for (int c = 0; c < 3; c++) { double x = 0; for (int z = 0; z < 6; z++) x += B[i][z][c] * s[z]; R[3 * (size_t)q[i] + c] += w * x; }
        if (tang) { double DB[10][6][3]; for (int i = 0; i < 10; i++) for (int z = 0; z < 6; z++) for (int c = 0; c < 3; c++) { double x = 0; for (int y = 0; y < 6; y++) x += D[6 * z + y] * B[i][y][c]; DB[i][z][c] = w * x; } int z0 = 0; for (int i = 0; i < 10; i++) for (int j = 0; j <= i; j++, z0++) { double* o = k[z0]; for (int r = 0; r < 3; r++) for (int c = 0; c < 3; c++) { double x = 0; for (int y = 0; y < 6; y++) x += B[i][y][r] * DB[j][y][c]; o[3 * r + c] += x; } if (large) { double x = w * sSs(d + 3 * i, s, d + 3 * j); o[0] += x; o[4] += x; o[8] += x; } } }
        // wahre Spannung (Cauchy) für die Anzeige
        double* o = &gpS[24 * (size_t)e + 6 * g];
        if (!large) std::memcpy(o, s, 48); else { double Sm[9] = {s[0], s[3], s[5], s[3], s[1], s[4], s[5], s[4], s[2]}, A[9] = {}, C[9] = {}; for (int r = 0; r < 3; r++) for (int c = 0; c < 3; c++) for (int y = 0; y < 3; y++) A[3 * r + c] += Fm[3 * r + y] * Sm[3 * y + c]; double det = Fm[0] * (Fm[4] * Fm[8] - Fm[5] * Fm[7]) - Fm[1] * (Fm[3] * Fm[8] - Fm[5] * Fm[6]) + Fm[2] * (Fm[3] * Fm[7] - Fm[4] * Fm[6]); for (int r = 0; r < 3; r++) for (int c = 0; c < 3; c++) { for (int y = 0; y < 3; y++) C[3 * r + c] += A[3 * r + y] * Fm[3 * c + y]; C[3 * r + c] /= det; } o[0] = C[0]; o[1] = C[4]; o[2] = C[8]; o[3] = C[1]; o[4] = C[5]; o[5] = C[2]; }
      }
      if (tang) { int z = 0; for (int i = 0; i < 10; i++) for (int j = 0; j <= i; j++, z++) K.add(q[i], q[j], k[z]); }
    }
    addSprings(&R, u, tang); addContact(&R, u, tang); return true;
  }
  int solveNonlinear(bool large, bool plastic, int steps, bool unload) {
    msg.clear(); buildProj(); pattern(); vector<Mat> keep = mat; M.Xf = X; M.direkt = n() < 6000; if (!plastic) for (auto& m : mat) m.sy = 0;
    size_t N = U.size(); U.assign(N, 0); vector<Pt> st(4 * (size_t)ne()), tr = st; Vec R; hist.clear(); hist.push_back(0); hist.push_back(0); UPerm.clear();
    Vec Fth(N, 0); thermalLoad(Fth); double fn = std::sqrt(vdot(F, F) + vdot(Fth, Fth)); { Vec ku(N, 0); if (vdot(u0, u0) > 0) { stiffLinear(); K.mul(u0.data(), ku.data()); fn = std::max(fn, std::sqrt(vdot(ku, ku))); } } if (fn == 0) fn = 1;
    vector<double> targets; for (int i = 1; i <= steps; i++) targets.push_back((double)i / steps); if (unload) targets.push_back(0);
    double cur = 0; size_t ti = 0; double h = 0; int total = 0, cuts = 0; iters = 0; int rc = 0; double done = 0, all = 1 + (unload ? 0.5 : 0);
    Vec Ufull, SigFull, EpFull, RFull; vector<Pt> stFull; auto finishFull = [&]() { inner(U, large, cur, st, tr, R, false); smoothStress(gpS, true); epNodes(st); Vec Fk = F; for (auto& v : F) v *= cur; reactions(&R); F = Fk; };
    while (ti < targets.size()) {
      double goal = targets[ti]; if (h == 0) h = goal - cur; double lam = std::fabs(goal - cur) <= std::fabs(h) * 1.0001 ? goal : cur + h;
      Vec u = U; bool ok = false; double last = 1e300; vector<char> con0; for (auto& c : cgp) con0.push_back(c.on);
      if (vdot(u0, u0) > 0) { for (size_t i = 0; i < N; i++) u[i] += (lam - cur) * u0[i]; }
      int maxit = 25; double p0 = 0.05 + 0.9 * done / all;
      for (int it = 0; it < maxit; it++) {
        int ch = it ? updateContact(u) : 0;
        if (!inner(u, large, lam, st, tr, R, true)) break;
        Vec r(N); for (size_t i = 0; i < N; i++) r[i] = lam * F[i] - R[i]; Zwei<3>::applyP(Pf, r); double rn = std::sqrt(vdot(r, r)) / fn; total++;
        { char b[96]; std::snprintf(b, sizeof b, "Last %d %%, Schritt %d", (int)std::lround(100 * lam), it + 1); progress(p0, b); }
        if (rn < 1e-6 && !ch && it) { ok = true; break; } if (rn < 1e-9 && !ch) { ok = true; break; }
        if (!(rn < 1e6) || (it > 8 && rn > 2 * last && rn > 1 && !ch)) break; last = rn;
        if (!factorK()) break; Vec dx; PcgInfo pi = solveK(r, dx, 1e-6, 250, 0, 0, nullptr); iters += pi.it; if (pi.it > 120 && n() < 30000) M.direkt = true; if (!pi.ok && pi.rel > 1e-2) break;
        double al = 1;
        if (it && !ch) { // Schrittweite nur kürzen, wenn es sonst schlechter wird
          Vec Rt, ut(N); vector<Pt> tt = tr; for (int ls = 0; ls < 5; ls++) { for (size_t i = 0; i < N; i++) ut[i] = u[i] + al * dx[i]; if (inner(ut, large, lam, st, tt, Rt, false)) { Vec q(N); for (size_t i = 0; i < N; i++) q[i] = lam * F[i] - Rt[i]; Zwei<3>::applyP(Pf, q); if (std::sqrt(vdot(q, q)) / fn < std::max(rn * 1.5, 1e-8)) break; } al *= 0.5; } }
        for (size_t i = 0; i < N; i++) u[i] += al * dx[i];
        double um = 0; for (double v : u) um = std::max(um, std::fabs(v)); if (um > 1e3 * diag()) break;
      }
      if (ok) { done += std::fabs(lam - cur); cur = lam; U = u; st = tr; double um = 0; for (size_t i = 0; i < N; i += 3) um = std::max(um, std::sqrt(U[i] * U[i] + U[i + 1] * U[i + 1] + U[i + 2] * U[i + 2])); hist.push_back(cur); hist.push_back(um); if (std::fabs(cur - goal) < 1e-12) { ti++; h = 0; if (cur == 1 && unload) { finishFull(); Ufull = U; SigFull = Sig; EpFull = Ep; RFull = RF; stFull = st; } } }
      else { h = (lam - cur) / 4; for (size_t i = 0; i < cgp.size(); i++) cgp[i].on = con0[i]; if (++cuts > 7 || std::fabs(h) < 2e-3) { rc = 4; break; } }
    }
    if (unload && !Ufull.empty()) { UPerm = U; SigRes = Sig; { inner(U, large, cur, st, tr, R, false); smoothStress(gpS, false); SigRes = Sig; } U = Ufull; Sig = SigFull; Ep = EpFull; RF = RFull; cur = 1; if (rc == 4) { rc = 0; UPerm.clear(); } inner(U, large, 1, stFull, tr, R, false); smoothStress(gpS, true); epNodes(stFull); reactions(&R); }
    else finishFull();
    M.direkt = false; reached = cur; mat = keep; iters = std::max(iters, total); if (rc) msg = "last"; progress(1, "Fertig"); return rc;
  }
  Vec SigRes; double reached = 1;
  double diag() const { V3 lo = X[0], hi = lo; for (auto& p : X) for (int c = 0; c < 3; c++) { lo[c] = std::min(lo[c], p[c]); hi[c] = std::max(hi[c], p[c]); } return norm(hi - lo); }
  void epNodes(const vector<Pt>& st) { int N = n(); Ep.assign(N, 0); Vec W(N, 0); const double c0 = 1 / (GA - GB), c1 = -GB / (GA - GB); for (int e = 0; e < ne(); e++) { const int* q = &T[10 * (size_t)e]; double s = 0, v = 0; for (int g = 0; g < 4; g++) { s += st[4 * (size_t)e + g].a; v += geo[((size_t)e * 4 + g) * 31 + 30]; } if (v <= 0) continue; double c[4]; for (int i = 0; i < 4; i++) c[i] = std::max(0.0, c0 * st[4 * (size_t)e + i].a + c1 * s); for (int i = 0; i < 10; i++) { W[q[i]] += v; Ep[q[i]] += v * (i < 4 ? c[i] : .5 * (c[ED[i - 4][0]] + c[ED[i - 4][1]])); } } for (int i = 0; i < N; i++) Ep[i] /= W[i]; }

  // ---- Masse ----
  Sym<1> MM; // Massenmatrix (je Richtung gleich)
  void mass(bool heat) { MM.pattern(n(), {}, 10, T.data(), ne()); for (int e = 0; e < ne(); e++) { const int* q = &T[10 * (size_t)e]; const Mat& a = mat[tb[e]]; double r = heat ? a.rho * a.cp : a.rho, k[55] = {}; if (!scale.empty()) r *= scale[e]; for (int g = 0; g < 14; g++) { double N[10]; shape10(GP14[g], N); double w = jac(X, q, GP14[g]) / 6 * GW14[g] * r; int z = 0; for (int i = 0; i < 10; i++) for (int j = 0; j <= i; j++, z++) k[z] += w * N[i] * N[j]; } int z = 0; for (int i = 0; i < 10; i++) for (int j = 0; j <= i; j++, z++) MM.add(q[i], q[j], &k[z]); } }
  void mulM3(const double* x, double* y) const { size_t N = (size_t)n() * 3; std::memset(y, 0, N * 8); for (int i = 0; i < MM.n; i++) { double d = MM.diag[i]; const double* xi = x + 3 * (size_t)i; double s[3] = {d * xi[0], d * xi[1], d * xi[2]}; for (int k = MM.ptr[i]; k < MM.ptr[i + 1]; k++) { double v = MM.val[k]; const double* xj = x + 3 * (size_t)MM.col[k]; double* yj = y + 3 * (size_t)MM.col[k]; for (int c = 0; c < 3; c++) { s[c] += v * xj[c]; yj[c] += v * xi[c]; } } for (int c = 0; c < 3; c++) y[3 * (size_t)i + c] += s[c]; } }

  // Eigenfrequenzen; pre: Vorspannung aus der letzten Rechnung berücksichtigen
  int solveModes(int want, bool pre) {
    msg.clear(); for (auto& c : con) c.v = 0; buildProj(); progress(0.02, "Steifigkeit"); Vec g0 = gpS; stiffLinear(); if (pre && g0.size() == 24 * (size_t)ne()) addKg(K, g0, 1); mass(false); vector<Vec> rig; int nf = freeMotions(&rig); size_t N = 3 * (size_t)n();
    Zwei<3>::project(K, Pf);
    auto mulB = [&](const double* x, double* y) { Vec t(x, x + N); Zwei<3>::applyP(Pf, t); mulM3(t.data(), y); Zwei<3>::applyP(Pf, y, n()); };
    // starre Bewegungen M-normieren und ausschließen
    for (size_t i = 0; i < rig.size(); i++) { Zwei<3>::applyP(Pf, rig[i]); Vec b(N); for (int r = 0; r < 2; r++) for (size_t j = 0; j < i; j++) { mulB(rig[j].data(), b.data()); double s = vdot(b, rig[i]); for (size_t k = 0; k < N; k++) rig[i][k] -= s * rig[j][k]; } mulB(rig[i].data(), b.data()); double s = 1 / std::sqrt(vdot(b, rig[i])); for (auto& v : rig[i]) v *= s; }
    Sym<3> Kf; const Sym<3>* Kp = &K; Vec none; 
    if (nf) { // ungelagert: Vorkonditionierer mit kleiner Verschiebung
      double tk = 0, tm = 0; for (int i = 0; i < n(); i++) { tk += K.diag[9 * (size_t)i]; tm += MM.diag[i]; } double L = diag(); double sig = tk / tm * 1e-6; (void)L; Kf = K; for (int i = 0; i < n(); i++) for (int c = 0; c < 3; c++) Kf.diag[9 * (size_t)i + 4 * c] += sig * MM.diag[i]; for (size_t k = 0; k < MM.val.size(); k++) { int kk = (int)k; for (int c = 0; c < 3; c++) Kf.val[9 * (size_t)kk + 4 * c] += sig * MM.val[k]; } Kp = &Kf; }
    progress(0.12, "Gleichungen vorbereiten"); M.projFine = &Pf; M.projCoarse = &Pc; if (!M.build(*Kp, Pc)) { msg = "singulaer"; return 2; }
    int m = want + std::max(4, want / 3); vector<Vec> x(m, Vec(N)); unsigned sd = 12345; for (auto& v : x) { Vec r(N); for (auto& t : r) { sd = sd * 1103515245u + 12345u; t = ((sd >> 16) & 32767) / 16384.0 - 1; } for (int i = 0; i < n(); i++) for (int c = 0; c < 3; c++) r[3 * (size_t)i + c] *= K.diag[9 * (size_t)i + 4 * c]; Zwei<3>::applyP(Pf, r); M.apply(r.data(), v.data()); Zwei<3>::applyP(Pf, v); }
    EigInfo inf = lobpcg(N, want, m, [&](const double* a, double* b) { K.mul(a, b); Vec t(b, b + N); Zwei<3>::applyP(Pf, t); std::memcpy(b, t.data(), 8 * N); }, mulB, [&](const double* a, double* b) { Vec t(a, a + N); Zwei<3>::applyP(Pf, t); M.apply(t.data(), b); Zwei<3>::applyP(Pf, b, n()); }, rig, x, lam, 2e-4, 120, false, [&](int it, int c) { progress(0.2 + 0.75 * std::max((double)c / want, 1 - std::exp(-it / 12.0)) * 0.98, "Schwingformen suchen"); });
    iters = inf.it; modes.assign(x.begin(), x.begin() + std::min((size_t)want, x.size())); lam.resize(modes.size());
    // Anteil der Masse, der in x, y, z mitschwingt
    part.clear(); double mt = 0; Vec one[3]; for (int c = 0; c < 3; c++) { one[c].assign(N, 0); for (size_t i = c; i < N; i += 3) one[c][i] = 1; Vec t(N); mulM3(one[c].data(), t.data()); if (!c) for (size_t i = 0; i < N; i += 3) mt += t[i]; one[c] = t; } mass_ = mt; for (auto& v : modes) for (int c = 0; c < 3; c++) { double s = vdot(one[c], v); part.push_back(s); }
    progress(1, "Fertig"); if (!inf.ok) msg = "konvergenz"; return inf.ok ? 0 : 5;
  }
  double mass_ = 0;
  void addKg(Sym<3>& A, const Vec& s, double f) const { for (int e = 0; e < ne(); e++) { const int* q = &T[10 * (size_t)e]; double k[55] = {}; for (int g = 0; g < 4; g++) { const double* d = &geo[((size_t)e * 4 + g) * 31]; const double* t = &s[24 * (size_t)e + 6 * g]; int z = 0; for (int i = 0; i < 10; i++) for (int j = 0; j <= i; j++, z++) k[z] += f * d[30] * sSs(d + 3 * i, t, d + 3 * j); } int z = 0; for (int i = 0; i < 10; i++) for (int j = 0; j <= i; j++, z++) { double b[9] = {k[z], 0, 0, 0, k[z], 0, 0, 0, k[z]}; A.add(q[i], q[j], b); } } }
  // Beulen/Knicken: kleinste Faktoren, bei denen das Teil unter der Last ausweicht
  int solveBuckling(int want) {
    int r = solveStatic(); if (r) return r; progress(0.5, "Knicklast vorbereiten"); Vec s = gpS; for (auto& c : con) c.v = 0; buildProj(); size_t N = U.size(); Vec us = U, ss = Sig;
    // K und Zerlegung stehen noch aus der Festigkeitsrechnung
    Sym<3> G; G.n = K.n; G.ptr = K.ptr; G.col = K.col; G.zero(); addKg(G, s, 1);
    auto mulA = [&](const double* x, double* y) { G.mul(x, y); Zwei<3>::applyP(Pf, y, n()); }; auto mulB = [&](const double* x, double* y) { K.mul(x, y); Zwei<3>::applyP(Pf, y, n()); };
    int m = want + 4; vector<Vec> x(m, Vec(N)); unsigned sd = 777; for (auto& v : x) { Vec q(N); for (int i = 0; i < n(); i++) for (int c = 0; c < 3; c++) { sd = sd * 1103515245u + 12345u; q[3 * (size_t)i + c] = (((sd >> 16) & 32767) / 16384.0 - 1) * MMdiag(i); } Zwei<3>::applyP(Pf, q); M.apply(q.data(), v.data()); Zwei<3>::applyP(Pf, v); }
    EigInfo inf = lobpcg(N, want, m, mulA, mulB, [&](const double* a, double* b) { Vec t(a, a + N); Zwei<3>::applyP(Pf, t); M.apply(t.data(), b); Zwei<3>::applyP(Pf, b, n()); }, {}, x, lam, 3e-4, 150, true, [&](int it, int c) { progress(0.55 + 0.4 * std::max((double)c / want, 1 - std::exp(-it / 15.0)), "Knickformen suchen"); });
    modes.clear(); Vec l; for (size_t i = 0; i < x.size() && (int)i < want; i++) if (lam[i] < -1e-12) { l.push_back(-1 / lam[i]); modes.push_back(x[i]); } lam = l; iters = inf.it; U = us; Sig = ss; progress(1, "Fertig"); if (modes.empty()) { msg = "keinknick"; return 0; } if (!inf.ok) { msg = "konvergenz"; return 5; } return 0;
  }
  double MMdiag(int i) const { return K.diag[9 * (size_t)i]; }

  // ---- Wärme ----
  void pattern1() { if (patt1) return; vector<vector<int>> g, gc; std::map<std::pair<int, int>, char> seen; auto cid = [&](int x, vector<int>& o) { for (int e = 0; e < 2; e++) { int p = par[2 * x + e]; if (std::find(o.begin(), o.end(), p) == o.end()) o.push_back(p); } }; for (auto& c : cgp) if (c.m >= 0 && !seen[{c.s, c.m}]) { seen[{c.s, c.m}] = 1; vector<int> q, qc; for (int k : S[c.s].n) { q.push_back(k); cid(k, qc); } for (int k : S[c.m].n) { q.push_back(k); cid(k, qc); } g.push_back(q); gc.push_back(qc); }
    K1.pattern(n(), g, 10, T.data(), ne()); vector<V3> Xc(nv); for (int i = 0; i < nv; i++) Xc[i] = X[vOf[i]]; M1.setup(nv, par, Xc, gc, T4.data(), ne()); patt1 = true; }
  static constexpr double SB = 5.670374419e-11; // Stefan-Boltzmann in mW/(mm² K^4)
  // Leitfähigkeit + Übergang nach außen; Tq = aktuelle Temperatur (für Strahlung), b = rechte Seite
  void heatMatrix(const Vec& Tq, Vec& b) {
    pattern1(); K1.zero(); b = Q;
    for (int e = 0; e < ne(); e++) { const int* q = &T[10 * (size_t)e]; double c = mat[tb[e]].k, k[55] = {}; for (int g = 0; g < 4; g++) { const double* d = &geo[((size_t)e * 4 + g) * 31]; int z = 0; for (int i = 0; i < 10; i++) for (int j = 0; j <= i; j++, z++) k[z] += c * d[30] * (d[3 * i] * d[3 * j] + d[3 * i + 1] * d[3 * j + 1] + d[3 * i + 2] * d[3 * j + 2]); } int z = 0; for (int i = 0; i < 10; i++) for (int j = 0; j <= i; j++, z++) K1.add(q[i], q[j], &k[z]); }
    for (auto& f : films) for (auto& s : S) if (s.tag == f.tag) for (auto& g : T7) { double N[6]; V3 x, nn; surfPoint(s, g, N, x, nn); double w = norm(nn) * g[3], h = f.h, rhs = f.h * f.Ta; if (f.eps > 0) { double t = 0; for (int i = 0; i < 6; i++) t += N[i] * Tq[s.n[i]]; double a = t + 273.15, u = f.Ta + 273.15; double hr = 4 * f.eps * SB * a * a * a, qr = f.eps * SB * (a * a * a * a - u * u * u * u); h += hr; rhs += hr * t - qr; } for (int i = 0; i < 6; i++) { b[s.n[i]] += w * N[i] * rhs; for (int j = 0; j < 6; j++) if (s.n[j] <= s.n[i]) { double v = w * h * N[i] * N[j]; K1.add(s.n[i], s.n[j], &v); } } }
    for (auto& c : cgp) if (c.m >= 0) { const STri &s = S[c.s], &m = S[c.m]; double hc = 100 * std::min(mat[s.body].k, mat[m.body].k) / elemH[s.tet]; int id[12]; double N[12]; for (int k = 0; k < 6; k++) { id[k] = s.n[k]; N[k] = c.Ns[k]; id[6 + k] = m.n[k]; N[6 + k] = -c.Nm[k]; } for (int i = 0; i < 12; i++) for (int j = 0; j < 12; j++) if (id[j] <= id[i]) { double v = hc * c.w * N[i] * N[j]; K1.add(id[i], id[j], &v); } }
  }
  void proj1(Vec& T0) { Pf1.assign(n(), 1); T0.assign(n(), 0); for (auto& f : tfix) { Pf1[f.first] = 0; T0[f.first] = f.second; } Pc1.assign(nv, 1); for (int i = 0; i < nv; i++) Pc1[i] = Pf1[vOf[i]]; }
  int solveHeat(double tEnd, int steps, double tStart) {
    msg.clear(); Vec T0; proj1(T0); size_t N = n(); bool trans = tEnd > 0; if (!trans && tfix.empty() && films.empty()) { msg = "waermefrei"; return 6; }
    bool rad = false; for (auto& f : films) rad |= f.eps > 0; Vec t(N, tStart), b; if (!trans && !rad) t.assign(N, 0); else if (!trans) { double a = 0; int c = 0; for (auto& f : films) { a += f.Ta; c++; } for (auto& f : tfix) { a += f.second; c++; } t.assign(N, a / c); }
    for (auto& f : tfix) t[f.first] = f.second; hist.clear(); if (trans) mass(true); double dt = trans ? tEnd / steps : 0; snaps.clear(); if (trans) { snaps.push_back(t); pushHist(0, t); }
    bool built = false; Sym<1> Ks; Vec bs;
    for (int st = 0; st < (trans ? steps : 1); st++) {
      Vec told = t;
      for (int it = 0; it < (rad ? 25 : 1); it++) {
        if (!built || rad) { heatMatrix(t, b); if (trans) for (size_t k = 0; k < MM.diag.size(); k++) K1.diag[k] += MM.diag[k] / dt; if (trans) { for (int i = 0; i < MM.n; i++) for (int k = MM.ptr[i]; k < MM.ptr[i + 1]; k++) K1.val[K1.find(i, MM.col[k])] += MM.val[k] / dt; } bs = b; if (!rad) Ks = K1; Zwei<1>::project(K1, Pf1); M1.projFine = &Pf1; M1.projCoarse = &Pc1; if (!M1.build(K1, Pc1)) { msg = "singulaer"; return 2; } if (rad) { heatMatrixRaw = K1; } built = true; }
        b = bs; if (trans) { Vec m(N); MM.mul(told.data(), m.data()); for (size_t i = 0; i < N; i++) b[i] += m[i] / dt; }
        // Vorgaben abziehen: K x = b - K T0 (mit der unprojizierten Matrix)
        Vec kt(N, 0); if (!tfix.empty()) { if (rad) { heatMatrix(t, bs); if (trans) { for (size_t k = 0; k < MM.diag.size(); k++) K1.diag[k] += MM.diag[k] / dt; for (int i = 0; i < MM.n; i++) for (int k = MM.ptr[i]; k < MM.ptr[i + 1]; k++) K1.val[K1.find(i, MM.col[k])] += MM.val[k] / dt; } K1.mul(T0.data(), kt.data()); K1 = heatMatrixRaw; M1.A = &K1; } else Ks.mul(T0.data(), kt.data()); }
        for (size_t i = 0; i < N; i++) b[i] = Pf1[i] * (b[i] - kt[i]); Vec x(N); for (size_t i = 0; i < N; i++) x[i] = Pf1[i] * t[i];
        PcgInfo p = pcg<1>(K1, M1, b, x, 1e-10, 400, [&](int i, double rel) { if (!trans && i % 4 == 0) progress(0.2 + 0.7 * std::min(1.0, -std::log10(std::max(rel, 1e-10)) / 10), "Wärmestrom rechnen"); }); iters = p.it; if (!p.ok && p.rel > 1e-6) { msg = "konvergenz"; return 3; }
        double ch = 0, mx = 1e-9; for (size_t i = 0; i < N; i++) { double v = x[i] + T0[i]; ch = std::max(ch, std::fabs(v - t[i])); mx = std::max(mx, std::fabs(v)); t[i] = v; } if (ch < 1e-5 * mx + 1e-6) break;
      }
      if (trans) { pushHist((st + 1) * dt, t); snaps.push_back(t); progress((double)(st + 1) / steps, "Zeitverlauf rechnen"); }
    }
    Temp = t; heatFlux(); progress(1, "Fertig"); return 0;
  }
  Sym<1> heatMatrixRaw; vector<Vec> snaps;
  void pushHist(double t, const Vec& v) { double a = 1e300, b = -1e300; for (double x : v) { a = std::min(a, x); b = std::max(b, x); } hist.push_back(t); hist.push_back(a); hist.push_back(b); }
  void heatFlux() { int N = n(); Flux.assign(3 * (size_t)N, 0); Vec W(N, 0); eta.assign(ne(), 0); const double c0 = 1 / (GA - GB), c1 = -GB / (GA - GB); Vec gf(12 * (size_t)ne()); for (int e = 0; e < ne(); e++) { const int* q = &T[10 * (size_t)e]; double* f = &gf[12 * (size_t)e]; double v = 0; for (int g = 0; g < 4; g++) { const double* d = &geo[((size_t)e * 4 + g) * 31]; v += d[30]; for (int c = 0; c < 3; c++) { f[3 * g + c] = 0; for (int i = 0; i < 10; i++) f[3 * g + c] -= mat[tb[e]].k * d[3 * i + c] * Temp[q[i]]; } } for (int i = 0; i < 10; i++) { W[q[i]] += v; for (int c = 0; c < 3; c++) { double s = f[c] + f[3 + c] + f[6 + c] + f[9 + c]; auto cr = [&](int k) { return c0 * f[3 * k + c] + c1 * s; }; Flux[3 * (size_t)q[i] + c] += v * (i < 4 ? cr(i) : .5 * (cr(ED[i - 4][0]) + cr(ED[i - 4][1]))); } } } for (int i = 0; i < N; i++) for (int c = 0; c < 3; c++) Flux[3 * (size_t)i + c] /= W[i];
    double A = 0, B = 0; for (int e = 0; e < ne(); e++) { const int* q = &T[10 * (size_t)e]; double x = 0; for (int g = 0; g < 4; g++) { double Nn[10]; shape10(GP4[g], Nn); double w = geo[((size_t)e * 4 + g) * 31 + 30]; for (int c = 0; c < 3; c++) { double s = 0; for (int i = 0; i < 10; i++) s += Nn[i] * Flux[3 * (size_t)q[i] + c]; double h = gf[12 * (size_t)e + 3 * g + c]; x += w * (s - h) * (s - h) / mat[tb[e]].k; B += w * h * h / mat[tb[e]].k; } } eta[e] = std::sqrt(x); A += x; } errRel = B > 0 ? std::sqrt(A / (A + B)) : 0; }

  // ---- Leichtbau: Material dort lassen, wo es trägt ----
  int solveTopo(double frac, int maxit, const vector<int>& keepTags) {
    msg.clear(); buildProj(); int N = ne(); vector<double> vol(N); vector<V3> cen(N); double vt = 0; for (int e = 0; e < N; e++) { vol[e] = 0; for (int g = 0; g < 4; g++) vol[e] += geo[((size_t)e * 4 + g) * 31 + 30]; vt += vol[e]; for (int k = 0; k < 4; k++) cen[e] += X[T[10 * (size_t)e + k]] * 0.25; }
    vector<char> fix(N, 0); { vector<char> nd(n(), 0); for (auto& s : S) if (std::find(keepTags.begin(), keepTags.end(), s.tag) != keepTags.end()) for (int k : s.n) nd[k] = 1; for (int e = 0; e < N; e++) for (int k = 0; k < 4; k++) if (nd[T[10 * (size_t)e + k]]) fix[e] = 1; }
    // Filter: Nachbarn im Umkreis
    double hm = 0; for (int e = 0; e < N; e++) hm += elemH[e]; hm /= N; double rm = 1.9 * hm; vector<int> fp(N + 1, 0), fi; vector<float> fw; { std::unordered_map<uint64_t, vector<int>> g; auto k = [&](const V3& p, int a, int b, int c) { return ((uint64_t)(((int64_t)std::floor(p.x / rm) + a) & 0x1fffff) << 42) | ((uint64_t)(((int64_t)std::floor(p.y / rm) + b) & 0x1fffff) << 21) | (uint64_t)(((int64_t)std::floor(p.z / rm) + c) & 0x1fffff); }; for (int e = 0; e < N; e++) g[k(cen[e], 0, 0, 0)].push_back(e); for (int e = 0; e < N; e++) { double s = 0; size_t st = fi.size(); for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) for (int c = -1; c <= 1; c++) { auto it = g.find(k(cen[e], a, b, c)); if (it != g.end()) for (int j : it->second) { double d = rm - norm(cen[j] - cen[e]); if (d > 0) { d *= vol[j]; fi.push_back(j); fw.push_back((float)d); s += d; } } } for (size_t q = st; q < fi.size(); q++) fw[q] /= (float)s; fp[e + 1] = (int)fi.size(); } }
    Vec x(N, frac), xf(N), dc(N), dv(N); for (int e = 0; e < N; e++) if (fix[e]) x[e] = 1; dens.assign(n(), 1); Vec u; double c0 = 0; hist.clear(); scale.assign(N, 1); const double Emin = 1e-4;
    auto filt = [&]() { for (int e = 0; e < N; e++) { double s = 0; for (int q = fp[e]; q < fp[e + 1]; q++) s += fw[q] * x[fi[q]]; xf[e] = s; } };
    double beta = 1; auto H = [&](double r) { double et = 0.5; return (std::tanh(beta * et) + std::tanh(beta * (r - et))) / (std::tanh(beta * et) + std::tanh(beta * (1 - et))); }; auto dH = [&](double r) { double et = 0.5, t = std::tanh(beta * (r - et)); return beta * (1 - t * t) / (std::tanh(beta * et) + std::tanh(beta * (1 - et))); };
    int it; Vec xr(N);
    { // Vergleich: volles Teil, damit am Ende steht, wie viel weicher das leichte Teil ist
      stiffLinear(); Vec b = F, ku(b.size()); K.mul(u0.data(), ku.data()); for (size_t i = 0; i < b.size(); i++) b[i] -= ku[i];
      if (!factorK()) { msg = "singulaer"; scale.clear(); return 2; }
      PcgInfo pi = solveK(b, u, 1e-5, 300, 0, 0, nullptr); if (!pi.ok && pi.rel > 0.05) { msg = "konvergenz"; scale.clear(); return 3; }
      for (size_t i = 0; i < b.size(); i++) c0 += F[i] * (u[i] + u0[i]);
    }
    for (it = 0; it < maxit; it++) {
      double w0 = (double)it / maxit, p = std::min(3.0, 1.5 + 6 * w0); beta = w0 < 0.35 ? 1 : std::min(16.0, std::pow(2.0, 1 + std::floor((w0 - 0.35) / 0.15))); filt(); for (int e = 0; e < N; e++) { xr[e] = H(xf[e]); scale[e] = Emin + (1 - Emin) * std::pow(xr[e], p); }
      stiffLinear(); Vec b = F; Vec ku(b.size()); K.mul(u0.data(), ku.data()); for (size_t i = 0; i < b.size(); i++) b[i] -= ku[i]; if (!factorK()) { msg = "singulaer"; scale.clear(); return 2; }
      PcgInfo pi = solveK(b, u, it < maxit - 1 ? 1e-4 : 1e-6, 300, 0, 0, nullptr); if (!pi.ok && pi.rel > 0.05) { msg = "konvergenz"; scale.clear(); return 3; } U = u; for (size_t i = 0; i < U.size(); i++) U[i] += u0[i];
      double comp = 0; for (int e = 0; e < N; e++) { double w = 0; for (int g = 0; g < 4; g++) { double s[6]; const double* d = &geo[((size_t)e * 4 + g) * 31]; const Mat& m = mat[tb[e]]; sigLin(d, &T[10 * (size_t)e], m, U, 0, s); double tr = s[0] + s[1] + s[2]; w += d[30] * ((1 + m.nu) * (s[0] * s[0] + s[1] * s[1] + s[2] * s[2] + 2 * (s[3] * s[3] + s[4] * s[4] + s[5] * s[5])) - m.nu * tr * tr) / m.E; } comp += scale[e] * w; dc[e] = -p * (1 - Emin) * std::pow(std::max(xr[e], 1e-9), p - 1) * w * dH(xf[e]); dv[e] = vol[e] * dH(xf[e]); }
      Vec d1(N, 0), v1(N, 0); for (int e = 0; e < N; e++) for (int q = fp[e]; q < fp[e + 1]; q++) { d1[fi[q]] += fw[q] * dc[e]; v1[fi[q]] += fw[q] * dv[e]; }
      double lo = 0, hi = 1e30, V = 0; Vec xn(N); { double mx = 0; for (int e = 0; e < N; e++) if (v1[e] > 0) mx = std::max(mx, -d1[e] / v1[e]); hi = mx * 1e3; lo = mx * 1e-12; } const double mv = 0.2;
      Vec xs = x; for (int bi = 0; bi < 60; bi++) { double l = std::sqrt(lo * hi); V = 0; for (int e = 0; e < N; e++) { if (fix[e]) { xn[e] = 1; continue; } double be = v1[e] > 1e-300 ? std::sqrt(std::max(0.0, -d1[e] / (l * v1[e]))) : 0; xn[e] = std::min(std::min(1.0, xs[e] + mv), std::max(std::max(0.001, xs[e] - mv), xs[e] * be)); } x.swap(xn); filt(); for (int e = 0; e < N; e++) V += vol[e] * H(xf[e]); x.swap(xn); if (V > frac * vt) lo = l; else hi = l; if (hi / lo < 1 + 1e-5) break; }
      double ch = 0; for (int e = 0; e < N; e++) ch = std::max(ch, std::fabs(xn[e] - x[e])); x = xn; hist.push_back(it); hist.push_back(comp / c0); hist.push_back(V / vt);
      // Dichte an den Knoten (Anzeige)
      filt(); Vec W(n(), 0); dens.assign(n(), 0); for (int e = 0; e < N; e++) { double r = H(xf[e]); for (int k = 0; k < 10; k++) { W[T[10 * (size_t)e + k]] += vol[e]; dens[T[10 * (size_t)e + k]] += vol[e] * r; } } for (int i = 0; i < n(); i++) dens[i] /= W[i];
      { char b2[64]; std::snprintf(b2, sizeof b2, "Form %d von %d", it + 1, maxit); progress((it + 1.0) / maxit, b2); }
      if (w0 > 0.85 && ch < 0.02) break;
    }
    { // Nachrechnung mit klarer Grenze: Material da oder nicht (Grenze so, dass die Restmenge stimmt)
      filt(); vector<int> o(N); for (int e = 0; e < N; e++) { o[e] = e; xr[e] = H(xf[e]); } std::sort(o.begin(), o.end(), [&](int a, int b) { return xr[a] > xr[b]; });
      double V = 0; for (int e : o) { scale[e] = V < frac * vt ? 1 : 1e-5; V += vol[e]; }
      stiffLinear(); Vec b = F, ku(b.size()); K.mul(u0.data(), ku.data()); for (size_t i = 0; i < b.size(); i++) b[i] -= ku[i];
      if (factorK()) { PcgInfo pi = solveK(b, u, 1e-6, 400, 0, 0, nullptr); if (pi.ok || pi.rel < 0.02) { double c = 0; for (size_t i = 0; i < b.size(); i++) { U[i] = u[i] + u0[i]; c += F[i] * U[i]; } hist.push_back(it); hist.push_back(c / c0); hist.push_back(frac); } }
    }
    iters = it; stressLinear(U, false); for (int i = 0; i < n(); i++) if (dens[i] < 0.5) for (int k = 0; k < 6; k++) Sig[6 * (size_t)i + k] = 0; scale.clear(); progress(1, "Fertig"); return 0;
  }
};
Modell G; SurfMesh surf; vector<double> outD; vector<int> outI;
vector<int> tagsOf(const int* t, int n) { return vector<int>(t, t + n); }
}

#define API extern "C" EMSCRIPTEN_KEEPALIVE
API void* fem_alloc(int b) { return malloc(b); }
API void fem_free(void* p) { free(p); }
API void fem_neu() { initGP(); G.clear(); surf = SurfMesh(); }
// Oberfläche neu vernetzen
API int fem_flaeche(int nv, const double* p, const double* nr, int nt, const int* t, const int* tag, double h, double hmin, double perCircle, double layers, double grading, int maxTri, int budget, int facets, int nf, const int* ft, const double* fh, int ns, const double* sz) {
  vector<V3> P(nv), N(nv); for (int i = 0; i < nv; i++) { P[i] = V3(p[3 * i], p[3 * i + 1], p[3 * i + 2]); N[i] = V3(nr[3 * i], nr[3 * i + 1], nr[3 * i + 2]); }
  vector<std::array<int, 3>> Tt(nt); vector<int> g(tag, tag + nt); for (int i = 0; i < nt; i++) Tt[i] = {t[3 * i], t[3 * i + 1], t[3 * i + 2]};
  SurfOptions o; o.h = h; o.hmin = hmin; o.perCircle = perCircle; o.layers = layers; o.grading = grading; o.maxTri = maxTri; o.budget = budget; o.mergeFacets = facets;
  std::unordered_map<int, double> fm; for (int i = 0; i < nf; i++) fm[ft[i]] = fh[i]; vector<SizePoint> sp(ns); for (int i = 0; i < ns; i++) sp[i] = {V3(sz[4 * i], sz[4 * i + 1], sz[4 * i + 2]), sz[4 * i + 3]};
  surf = remesh(P, N, Tt, g, o, fm, sp); if (!surf.error.empty()) return surf.error == "zu fein" ? 2 : surf.error == "offen" ? 1 : 3;
  outD.clear(); for (int i = 0; i < surf.nCorner; i++) { outD.push_back(surf.p[i].x); outD.push_back(surf.p[i].y); outD.push_back(surf.p[i].z); } for (double x : surf.h) outD.push_back(x); outI.clear(); for (auto& q : surf.t) { outI.push_back(q[0]); outI.push_back(q[1]); outI.push_back(q[2]); } return 0;
}
API int fem_flaeche_np() { return surf.nCorner; }
API int fem_flaeche_nt() { return (int)surf.t.size(); }
API const double* fem_outd() { return outD.data(); }
API const int* fem_outi() { return outI.data(); }
API void fem_koerper(int np, const double* P, int nt, const int* t) { G.addBody(surf, np, P, nt, t); }
API int fem_fertig() { return G.finish(); }
API void fem_werkstoff(int b, double E, double nu, double rho, double al, double k, double cp, double sy, double H) { if ((int)G.mat.size() <= b) G.mat.resize(b + 1); G.mat[b] = {E, nu, rho, al, k, cp, sy, H}; }
API int fem_kontakt(int type, double tol, int a, int b) { return G.contacts(type, tol, a, b); }
// Lager löschen/setzen
API void fem_reset() { G.con.clear(); G.springs.clear(); vector<CGP> k; G.uni = false; for (auto& c : G.cgp) if (c.m >= 0) { c.on = true; k.push_back(c); G.uni |= c.type == 2; } G.cgp = k; std::fill(G.F.begin(), G.F.end(), 0); std::fill(G.Q.begin(), G.Q.end(), 0); G.tfix.clear(); G.films.clear(); G.hasDT = false; }
API int fem_lager_richtung(int id, int nt, const int* t, double x, double y, double z, double v) { auto n = G.nodesOf(tagsOf(t, nt)); for (int i : n) G.con.push_back({id, i, V3(x, y, z), v}); return (int)n.size(); }
API int fem_lager_normal(int id, int nt, const int* t, double v) { auto tg = tagsOf(t, nt); std::map<std::pair<int, int>, V3> nn; for (auto& s : G.S) if (std::find(tg.begin(), tg.end(), s.tag) != tg.end()) for (int k = 0; k < 6; k++) { double L[3] = {}; if (k < 3) L[k] = 1; else L[k - 3] = L[(k - 2) % 3] = 0.5; double N[6]; V3 x, m; G.surfPoint(s, L, N, x, m); nn[{s.n[k], s.tag}] += m; } for (auto& q : nn) G.con.push_back({id, q.first.first, unit(q.second), v}); return (int)nn.size(); }
API int fem_lager_zylinder(int id, int nt, const int* t, double px, double py, double pz, double dx, double dy, double dz, int rad, int tan, int ax) { V3 p(px, py, pz), d = unit(V3(dx, dy, dz)); auto n = G.nodesOf(tagsOf(t, nt)); for (int i : n) { V3 r = G.X[i] - p; r -= d * dot(r, d); if (norm(r) < 1e-9) continue; r = unit(r); if (rad) G.con.push_back({id, i, r, 0}); if (tan) G.con.push_back({id, i, cross(d, r), 0}); if (ax) G.con.push_back({id, i, d, 0}); } return (int)n.size(); }
API void fem_bettung(int id, int nt, const int* t, double kn, double kt) { for (int i = 0; i < nt; i++) G.springs.push_back({id, t[i], kn, kt}); }
API void fem_auflage(int id, int nt, const int* t) { G.ground(id, tagsOf(t, nt)); }
// Knoten auf einer Kante (Linienzug) suchen; Ergebnis in outi, Länge je Knoten in outd
API int fem_kante(int np, const double* p, double tol) { outI.clear(); outD.clear(); vector<double> s(np, 0); auto P = [&](int i) { return V3(p[3 * i], p[3 * i + 1], p[3 * i + 2]); }; for (int i = 1; i < np; i++) s[i] = s[i - 1] + norm(P(i) - P(i - 1)); vector<std::pair<double, int>> q; vector<char> on(G.n(), 0); for (auto& t : G.S) for (int k : t.n) on[k] = 1; for (int i = 0; i < G.n(); i++) if (on[i]) { double best = tol * tol, bs = -1; for (int k = 0; k + 1 < np; k++) { V3 a = P(k), d = P(k + 1) - a; double l2 = dot(d, d), u = l2 > 0 ? std::min(1.0, std::max(0.0, dot(G.X[i] - a, d) / l2)) : 0; V3 e = a + d * u - G.X[i]; double r = dot(e, e); if (r < best) { best = r; bs = s[k] + u * (s[k + 1] - s[k]); } } if (bs >= 0) q.push_back({bs, i}); } std::sort(q.begin(), q.end()); bool cl = norm(P(0) - P(np - 1)) < 1e-6 * s[np - 1]; int m = (int)q.size(); for (int i = 0; i < m; i++) { double a = i ? q[i].first - q[i - 1].first : cl && m > 1 ? q[0].first + s[np - 1] - q[m - 1].first : 0, b = i + 1 < m ? q[i + 1].first - q[i].first : cl && m > 1 ? q[0].first + s[np - 1] - q[m - 1].first : 0; outI.push_back(q[i].second); outD.push_back((a + b) / 2); } return m; }
API void fem_lager_knoten(int id, int n, const int* k, double x, double y, double z, double v) { for (int i = 0; i < n; i++) G.con.push_back({id, k[i], V3(x, y, z), v}); }
API void fem_last_knoten(int n, const int* k, const double* f) { for (int i = 0; i < n; i++) for (int c = 0; c < 3; c++) G.F[3 * (size_t)k[i] + c] += f[3 * i + c]; }
API double fem_flaechenmass(int nt, const int* t) { double A = 0; V3 c; G.eachSurf(tagsOf(t, nt), [&](const STri&, const double*, const V3& x, const V3&, double w) { A += w; c += x * w; }); outD = {A, c.x / A, c.y / A, c.z / A}; return A; }
// Kraft F (greift im Punkt p an, use=0: im Flächenschwerpunkt) und Moment M, gleichmäßig auf die Flächen verteilt
API int fem_last_kraft(int nt, const int* t, const double* Fv, const double* Mv, int use, const double* p) {
  auto tg = tagsOf(t, nt); double A = 0; V3 c; G.eachSurf(tg, [&](const STri&, const double*, const V3& x, const V3&, double w) { A += w; c += x * w; }); if (!(A > 0)) return 1; c = c * (1 / A); V3 f(Fv[0], Fv[1], Fv[2]), m(Mv[0], Mv[1], Mv[2]); if (use) m += cross(V3(p[0], p[1], p[2]) - c, f);
  double J[9] = {}; G.eachSurf(tg, [&](const STri&, const double*, const V3& x, const V3&, double w) { V3 r = x - c; double q = dot(r, r); for (int a = 0; a < 3; a++) for (int b = 0; b < 3; b++) J[3 * a + b] += w * ((a == b ? q : 0) - r[a] * r[b]); }); V3 om;
  if (norm(m) > 0) { double I[9]; double tr = J[0] + J[4] + J[8]; for (int k = 0; k < 3; k++) J[4 * k] += 1e-12 * tr; inv3(J, I); for (int a = 0; a < 3; a++) om[a] = I[3 * a] * m.x + I[3 * a + 1] * m.y + I[3 * a + 2] * m.z; }
  G.eachSurf(tg, [&](const STri& s, const double* N, const V3& x, const V3&, double w) { V3 q = (f * (1 / A) + cross(om, x - c)) * w; for (int k = 0; k < 6; k++) for (int a = 0; a < 3; a++) G.F[3 * (size_t)s.n[k] + a] += N[k] * q[a]; }); return 0;
}
API void fem_last_druck(int nt, const int* t, double p) { G.eachSurf(tagsOf(t, nt), [&](const STri& s, const double* N, const V3&, const V3& n, double w) { for (int k = 0; k < 6; k++) for (int a = 0; a < 3; a++) G.F[3 * (size_t)s.n[k] + a] -= N[k] * p * w * n[a]; }); }
// Flüssigkeit: Druck wächst mit der Tiefe unter dem Spiegel; g = Richtung nach unten (Einheit), rg = Dichte · g
API void fem_last_wasser(int nt, const int* t, double rg, const double* g, double spiegel) { V3 d(g[0], g[1], g[2]); G.eachSurf(tagsOf(t, nt), [&](const STri& s, const double* N, const V3& x, const V3& n, double w) { double h = dot(x, d) - spiegel; if (h <= 0) return; for (int k = 0; k < 6; k++) for (int a = 0; a < 3; a++) G.F[3 * (size_t)s.n[k] + a] -= N[k] * rg * h * w * n[a]; }); }
// Lagerkraft: Welle drückt in eine Bohrung (Druck wie Kosinus über die belastete Hälfte)
API int fem_last_lager(int nt, const int* t, const double* Fv) { V3 f(Fv[0], Fv[1], Fv[2]), d = unit(f); auto tg = tagsOf(t, nt); double s0 = 0; G.eachSurf(tg, [&](const STri&, const double*, const V3&, const V3& n, double w) { double c = -dot(n, d); (void)c; double k = std::max(0.0, -dot(n, d)); s0 += w * k * k; }); if (!(s0 > 0)) return 1; double p0 = norm(f) / s0; G.eachSurf(tg, [&](const STri& s, const double* N, const V3&, const V3& n, double w) { double k = std::max(0.0, -dot(n, d)); if (k <= 0) return; for (int i = 0; i < 6; i++) for (int a = 0; a < 3; a++) G.F[3 * (size_t)s.n[i] + a] -= N[i] * p0 * k * w * n[a]; }); return 0; }
// Beschleunigung a (mm/s²) und Drehung um eine Achse (rad/s)
API void fem_last_masse(const double* a, const double* p, const double* d, double om) { V3 A(a[0], a[1], a[2]), P(p[0], p[1], p[2]), D = unit(V3(d[0], d[1], d[2])); for (int e = 0; e < G.ne(); e++) { const int* q = &G.T[10 * (size_t)e]; double r = G.mat[G.tb[e]].rho; for (int g = 0; g < 14; g++) { double N[10]; shape10(GP14[g], N); V3 x; for (int i = 0; i < 10; i++) x += G.X[q[i]] * N[i]; V3 b = A; if (om != 0) { V3 v = x - P; v -= D * dot(v, D); b += v * (om * om); } double w = Modell::jac(G.X, q, GP14[g]) / 6 * GW14[g] * r; for (int i = 0; i < 10; i++) for (int c = 0; c < 3; c++) G.F[3 * (size_t)q[i] + c] += w * N[i] * b[c]; } } }
API void fem_temperatur(int modus, double t, double ref) { G.hasDT = modus != 0; if (modus == 1) G.dT.assign(G.n(), t - ref); if (modus == 2) { G.dT = G.Temp; for (auto& x : G.dT) x -= ref; } }
// Wärme
API int fem_waerme_fest(int nt, const int* t, double T) { auto n = G.nodesOf(tagsOf(t, nt)); for (int i : n) G.tfix.push_back({i, T}); return (int)n.size(); }
API void fem_waerme_strom(int nt, const int* t, double q) { G.eachSurf(tagsOf(t, nt), [&](const STri& s, const double* N, const V3&, const V3&, double w) { for (int k = 0; k < 6; k++) G.Q[s.n[k]] += N[k] * q * w; }); }
API void fem_waerme_film(int nt, const int* t, double h, double Ta, double eps) { for (int i = 0; i < nt; i++) G.films.push_back({t[i], h, Ta, eps}); }
API void fem_waerme_quelle(int body, double q) { for (int e = 0; e < G.ne(); e++) if (body < 0 || G.tb[e] == body) { const int* t = &G.T[10 * (size_t)e]; for (int g = 0; g < 4; g++) { double N[10]; shape10(GP4[g], N); double w = G.geo[((size_t)e * 4 + g) * 31 + 30] * q; for (int i = 0; i < 10; i++) G.Q[t[i]] += w * N[i]; } } }
// Rechnungen
API int fem_frei() { return G.freeMotions(nullptr); }
API int fem_statik() { return G.solveStatic(); }
API int fem_nichtlinear(int large, int plastic, int steps, int unload) { return G.solveNonlinear(large, plastic, steps, unload); }
API int fem_moden(int n, int pre) { return G.solveModes(n, pre); }
API int fem_knicken(int n) { return G.solveBuckling(n); }
API int fem_waerme(double tEnd, int steps, double t0) { return G.solveHeat(tEnd, steps, t0); }
API int fem_leichtbau(double frac, int it, int nk, const int* keep) { return G.solveTopo(frac, it, tagsOf(keep, nk)); }
// Zielgröße je Knoten für ein besseres Netz: Fehler gleichmäßig verteilen. ziel = gewünschter relativer Fehler (Energie)
API int fem_verfeinern(double ziel, double hmin, double hmax, double maxNodes) {
  // neue Größe je Element aus dem Fehleranteil, danach mit begrenztem Wachstum über die Nachbarn (wie später im Netz) zählen
  int N = G.ne(); double E2 = 0; for (double x : G.eta) E2 += x * x;
  double U2 = 2 * G.energy + E2; if (!(U2 > 0) || G.eta.empty()) return 0;
  double s = ziel * std::sqrt(U2 / N); vector<double> h(G.n());
  auto calc = [&](double s) {
    std::fill(h.begin(), h.end(), 1e300);
    for (int e = 0; e < N; e++) {
      double f = std::min(1.5, std::max(0.22, std::sqrt(s / std::max(G.eta[e], 1e-30)))), hn = std::min(hmax, std::max(hmin, G.elemH[e] * f));
      for (int k = 0; k < 4; k++) { double& q = h[G.T[10 * (size_t)e + k]]; q = std::min(q, hn); }
    }
    for (int it = 0; it < 6; it++) for (int e = 0; e < N; e++) { const int* q = &G.T[10 * (size_t)e]; for (int a = 0; a < 4; a++) for (int b = 0; b < 4; b++) if (a != b) h[q[b]] = std::min(h[q[b]], h[q[a]] + 0.35 * norm(G.X[q[a]] - G.X[q[b]])); }
    double c = 0; for (int e = 0; e < N; e++) { const int* q = &G.T[10 * (size_t)e]; c += std::pow(4 * G.elemH[e] / (h[q[0]] + h[q[1]] + h[q[2]] + h[q[3]]), 3); }
    return c * G.n() / N;
  };
  for (int i = 0; i < 14 && calc(s) > maxNodes; i++) s *= 1.45;
  outD.clear();
  for (int i = 0; i < G.n(); i++) if (h[i] < 1e299) { outD.push_back(G.X[i].x); outD.push_back(G.X[i].y); outD.push_back(G.X[i].z); outD.push_back(h[i]); }
  return (int)outD.size() / 4;
}
API int fem_anzahl(int was) { switch (was) { case 0: return G.n(); case 1: return G.ne(); case 2: return (int)G.S.size(); case 3: return (int)G.modes.size(); case 4: return (int)G.hist.size(); case 5: return (int)G.snaps.size(); case 6: return G.iters; case 7: return (int)G.part.size(); case 8: return (int)G.react.size(); case 9: return (int)G.UPerm.size(); case 10: return (int)G.cgp.size(); case 11: return (int)G.Ep.size(); } return 0; }
API double fem_wert(int was) { switch (was) { case 0: return G.errRel; case 1: return G.energy; case 2: return G.reached; case 3: return G.mass_; } return 0; }
API const char* fem_meldung() { return G.msg.c_str(); }
API const double* fem_feld(int was, int i) {
  switch (was) { case 0: return &G.X[0].x; case 1: return G.U.data(); case 2: return G.Sig.data(); case 3: return G.Ep.data(); case 4: return G.Temp.data(); case 5: return G.Flux.data(); case 6: return G.modes[i].data(); case 7: return G.lam.data(); case 8: return G.hist.data(); case 9: return G.snaps[i].data(); case 10: return G.part.data(); case 11: return G.UPerm.data(); case 12: return G.dens.data(); case 13: return G.SigRes.data(); case 14: return G.RF.data(); case 15: return G.eta.data(); case 16: return G.F.data();
    case 17: { outD.clear(); for (auto& r : G.react) { outD.push_back(r.first); for (double x : r.second) outD.push_back(x); } return outD.data(); }
    case 18: { outD.clear(); for (auto& c : G.cgp) { V3 x; for (int k = 0; k < 6; k++) x += G.X[G.S[c.s].n[k]] * c.Ns[k]; outD.push_back(x.x); outD.push_back(x.y); outD.push_back(x.z); outD.push_back(c.on); } return outD.data(); } }
  return nullptr;
}
// Spannungen einer Schwing- oder Knickform (Größe der Form beliebig)
API const double* fem_form_spannung(int i) { static Vec keep; Vec s = G.Sig, g = G.gpS, ep = G.Ep; bool h = G.hasDT; G.hasDT = false; G.stressLinear(G.modes[i], false); keep = G.Sig; G.Sig = s; G.gpS = g; G.Ep = ep; G.hasDT = h; return keep.data(); }
API const int* fem_netz(int was) { static vector<int> o; if (was == 0) return G.T.data(); if (was == 1) { o.clear(); for (auto& s : G.S) for (int k : s.n) o.push_back(k); return o.data(); } if (was == 2) { o.clear(); for (auto& s : G.S) { o.push_back(s.tag); o.push_back(s.body); } return o.data(); } return G.tb.data(); }
