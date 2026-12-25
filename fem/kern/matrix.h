// Dünn besetzte Matrix (untere Hälfte, Blöcke B×B), Vorkonditionierer auf zwei Stufen und iterative Löser.
#pragma once
#include "chol.h"
#include <functional>
using Vec = std::vector<double>;

template <int B> struct Sym {
  int n = 0; std::vector<int> ptr, col; Vec val, diag; // Block (i, j) mit j < i, zeilenweise
  // Muster aus Knotengruppen (Elemente, Kontaktpaare)
  void pattern(int nn, const std::vector<std::vector<int>>& groups, int per, const int* elems, int ne) {
    n = nn; std::vector<int> cnt(n + 1, 0);
    auto each = [&](auto fn) {
      for (int e = 0; e < ne; e++) { const int* q = elems + (size_t)e * per; for (int a = 0; a < per; a++) for (int b = 0; b < per; b++) if (q[b] < q[a]) fn(q[a], q[b]); }
      for (auto& g : groups) for (int a : g) for (int b : g) if (b < a) fn(a, b);
    };
    each([&](int a, int) { cnt[a + 1]++; });
    for (int i = 0; i < n; i++) cnt[i + 1] += cnt[i];
    std::vector<int> tmp(cnt[n]), w(cnt.begin(), cnt.end() - 1);
    each([&](int a, int b) { tmp[w[a]++] = b; });
    ptr.assign(n + 1, 0); col.clear();
    for (int i = 0; i < n; i++) { auto b = tmp.begin() + cnt[i], e = tmp.begin() + cnt[i + 1]; std::sort(b, e); e = std::unique(b, e); col.insert(col.end(), b, e); ptr[i + 1] = (int)col.size(); }
    col.shrink_to_fit();
    zero();
  }
  void zero() { val.assign(col.size() * B * B, 0.0); diag.assign((size_t)n * B * B, 0.0); }
  int find(int i, int j) const { return (int)(std::lower_bound(col.begin() + ptr[i], col.begin() + ptr[i + 1], j) - col.begin()); }
  // Block a (zeilenweise) an Stelle (i, j)
  void add(int i, int j, const double* a) {
    if (i == j) { double* d = &diag[(size_t)i * B * B]; for (int k = 0; k < B * B; k++) d[k] += a[k]; return; }
    if (j < i) { double* d = &val[(size_t)find(i, j) * B * B]; for (int k = 0; k < B * B; k++) d[k] += a[k]; }
    else { double* d = &val[(size_t)find(j, i) * B * B]; for (int r = 0; r < B; r++) for (int c = 0; c < B; c++) d[c * B + r] += a[r * B + c]; }
  }
  void mul(const double* x, double* y) const {
    std::memset(y, 0, sizeof(double) * (size_t)n * B);
    for (int i = 0; i < n; i++) {
      const double* xi = x + (size_t)i * B; double s[B] = {}; const double* d = &diag[(size_t)i * B * B];
      for (int r = 0; r < B; r++) for (int c = 0; c < B; c++) s[r] += d[r * B + c] * xi[c];
      for (int k = ptr[i]; k < ptr[i + 1]; k++) {
        const double* a = &val[(size_t)k * B * B]; const double* xj = x + (size_t)col[k] * B; double* yj = y + (size_t)col[k] * B;
        for (int r = 0; r < B; r++) for (int c = 0; c < B; c++) { s[r] += a[r * B + c] * xj[c]; yj[c] += a[r * B + c] * xi[r]; }
      }
      for (int r = 0; r < B; r++) y[(size_t)i * B + r] += s[r];
    }
  }
};

inline void inv3(const double* a, double* o) {
  double c0 = a[4] * a[8] - a[5] * a[7], c1 = a[5] * a[6] - a[3] * a[8], c2 = a[3] * a[7] - a[4] * a[6], d = a[0] * c0 + a[1] * c1 + a[2] * c2, i = 1 / d;
  o[0] = c0 * i; o[1] = (a[2] * a[7] - a[1] * a[8]) * i; o[2] = (a[1] * a[5] - a[2] * a[4]) * i; o[3] = c1 * i; o[4] = (a[0] * a[8] - a[2] * a[6]) * i; o[5] = (a[2] * a[3] - a[0] * a[5]) * i;
  o[6] = c2 * i; o[7] = (a[1] * a[6] - a[0] * a[7]) * i; o[8] = (a[0] * a[4] - a[1] * a[3]) * i;
}

// Zweistufiger Vorkonditionierer: Glätten auf den quadratischen Elementen, Grobrechnung (lineare Elemente) direkt gelöst
template <int B> struct Zwei {
  const Sym<B>* A = nullptr; Sym<B> C; Chol<B> ch; Vec dinv; std::vector<int> par; // je Knoten zwei Eltern (Eckknoten: zweimal er selbst)
  int nc = 0; std::vector<V3> Xc, Xf; bool ready = false;
  // kleine Aufgaben mit vielen Schritten (Fließen, große Verformung): ganze Matrix direkt zerlegen
  bool direkt = false; Chol<B> voll; bool vollMuster = false;
  void setup(int coarse, const std::vector<int>& parents, const std::vector<V3>& X, const std::vector<std::vector<int>>& groups, const int* tets, int nt) {
    nc = coarse; par = parents; Xc = X; C.pattern(nc, groups, 4, tets, nt); ch.analyse(nc, C.ptr, C.col, Xc);
  }
  // proj: Projektor je Knoten (B×B) – gesperrte Richtungen; leer = alles frei
  bool build(const Sym<B>& K, const Vec& projC) {
    A = &K;
    if (direkt) {
      if (!vollMuster) { voll.analyse(K.n, K.ptr, K.col, Xf); vollMuster = true; }
      if (voll.factor(K.ptr, K.col, K.val, K.diag)) return true;
      direkt = false; // nicht positiv definit: iterativ weiter
    }
    C.zero();
    double w[B * B];
    for (int i = 0; i < K.n; i++) {
      int p[2] = {par[2 * i], par[2 * i + 1]};
      double d[B * B]; std::memcpy(d, &K.diag[(size_t)i * B * B], sizeof d);
      if (projFine && !projFine->empty()) { // Ersatzsteifigkeit gesperrter Richtungen nicht mit in die Grobrechnung nehmen
        const double* P = &(*projFine)[(size_t)i * B * B]; double t[B * B];
        for (int r = 0; r < B; r++) for (int c = 0; c < B; c++) { t[r * B + c] = 0; for (int k = 0; k < B; k++) t[r * B + c] += P[r * B + k] * d[k * B + c]; }
        for (int r = 0; r < B; r++) for (int c = 0; c < B; c++) { d[r * B + c] = 0; for (int k = 0; k < B; k++) d[r * B + c] += t[r * B + k] * P[k * B + c]; }
      }
      for (int k = 0; k < B * B; k++) w[k] = d[k] * 0.25;
      if (p[0] == p[1]) { for (int k = 0; k < B * B; k++) w[k] *= 4; C.add(p[0], p[0], w); }
      else { C.add(p[0], p[0], w); C.add(p[1], p[1], w); C.add(p[0], p[1], w); } // (p1,p0) steckt durch Symmetrie in der unteren Hälfte
      for (int k = K.ptr[i]; k < K.ptr[i + 1]; k++) {
        int j = K.col[k]; const double* v = &K.val[(size_t)k * B * B];
        for (int a = 0; a < 2; a++) for (int b = 0; b < 2; b++) {
          int q = par[2 * j + b], pp = p[a];
          for (int x = 0; x < B * B; x++) w[x] = 0.25 * v[x];
          C.add(pp, q, w);
          if (pp == q) { double t[B * B]; for (int r = 0; r < B; r++) for (int c = 0; c < B; c++) t[r * B + c] = w[c * B + r]; C.add(pp, q, t); }
        }
      }
    }
    if (!projC.empty()) project(C, projC);
    // kleine Stütze gegen Rundung
    for (int i = 0; i < nc; i++) for (int c = 0; c < B; c++) { double& d = C.diag[(size_t)i * B * B + c * B + c]; if (d <= 0) d = 1; else d *= 1 + 1e-10; }
    if (!ch.factor(C.ptr, C.col, C.val, C.diag)) return false;
    dinv.resize((size_t)K.n * B * B);
    for (int i = 0; i < K.n; i++) { if constexpr (B == 1) dinv[i] = 1 / K.diag[i]; else inv3(&K.diag[(size_t)i * 9], &dinv[(size_t)i * 9]); }
    ready = true; return true;
  }
  // M' = P M P + a (I - P)
  static void project(Sym<B>& M, const Vec& P) {
    auto mm = [](const double* a, const double* b, double* o) { for (int r = 0; r < B; r++) for (int c = 0; c < B; c++) { double s = 0; for (int k = 0; k < B; k++) s += a[r * B + k] * b[k * B + c]; o[r * B + c] = s; } };
    std::vector<char> tr(M.n, 0);
    for (int i = 0; i < M.n; i++) for (int k = 0; k < B * B; k++) if (P[(size_t)i * B * B + k] != (k % (B + 1) == 0 ? 1.0 : 0.0)) tr[i] = 1;
    double t[B * B];
    for (int i = 0; i < M.n; i++) {
      for (int k = M.ptr[i]; k < M.ptr[i + 1]; k++) { double* v = &M.val[(size_t)k * B * B]; if (tr[i]) { mm(&P[(size_t)i * B * B], v, t); std::memcpy(v, t, sizeof t); } if (tr[M.col[k]]) { mm(v, &P[(size_t)M.col[k] * B * B], t); std::memcpy(v, t, sizeof t); } }
      if (tr[i]) {
        double* d = &M.diag[(size_t)i * B * B]; double a = 0; for (int c = 0; c < B; c++) a = std::max(a, d[c * B + c]); if (a <= 0) a = 1;
        mm(&P[(size_t)i * B * B], d, t); mm(t, &P[(size_t)i * B * B], d);
        for (int k = 0; k < B * B; k++) d[k] += a * ((k % (B + 1) == 0 ? 1.0 : 0.0) - P[(size_t)i * B * B + k]);
      }
    }
  }
  mutable Vec r1, zc, rc, kz, acc;
  void apply(const double* r, double* z) const {
    if (direkt) { voll.solve(r, z); return; }
    const Sym<B>& K = *A; size_t N = (size_t)K.n * B;
    r1.assign(N, 0); acc.assign(N, 0); kz.resize(N);
    // vorwärts: (D + L) z = r, danach r1 = -L^T z
    for (int i = 0; i < K.n; i++) {
      double s[B]; for (int c = 0; c < B; c++) s[c] = r[(size_t)i * B + c];
      for (int k = K.ptr[i]; k < K.ptr[i + 1]; k++) { const double* a = &K.val[(size_t)k * B * B]; const double* x = z + (size_t)K.col[k] * B; for (int q = 0; q < B; q++) for (int c = 0; c < B; c++) s[q] -= a[q * B + c] * x[c]; }
      double* zi = z + (size_t)i * B; const double* d = &dinv[(size_t)i * B * B];
      for (int q = 0; q < B; q++) { zi[q] = 0; for (int c = 0; c < B; c++) zi[q] += d[q * B + c] * s[c]; }
      for (int k = K.ptr[i]; k < K.ptr[i + 1]; k++) { const double* a = &K.val[(size_t)k * B * B]; double* y = &r1[(size_t)K.col[k] * B]; for (int q = 0; q < B; q++) for (int c = 0; c < B; c++) y[c] -= a[q * B + c] * zi[q]; }
    }
    // grob
    rc.assign((size_t)nc * B, 0); zc.resize((size_t)nc * B);
    for (int i = 0; i < K.n; i++) for (int e = 0; e < 2; e++) for (int c = 0; c < B; c++) rc[(size_t)par[2 * i + e] * B + c] += 0.5 * r1[(size_t)i * B + c];
    if (projCoarse) applyP(*projCoarse, rc);
    ch.solve(rc.data(), zc.data());
    if (projCoarse) applyP(*projCoarse, zc);
    Vec& e = kz; Vec& d = acc;
    for (int i = 0; i < K.n; i++) for (int c = 0; c < B; c++) d[(size_t)i * B + c] = 0.5 * (zc[(size_t)par[2 * i] * B + c] + zc[(size_t)par[2 * i + 1] * B + c]);
    if (projFine) applyP(*projFine, d);
    K.mul(d.data(), e.data());
    for (size_t i = 0; i < N; i++) { r1[i] -= e[i]; z[i] += d[i]; }
    // rückwärts: (D + L^T) x = r1
    for (int i = K.n; i-- > 0;) {
      double x[B]; const double* dd = &dinv[(size_t)i * B * B]; const double* s = &r1[(size_t)i * B];
      for (int q = 0; q < B; q++) { x[q] = 0; for (int c = 0; c < B; c++) x[q] += dd[q * B + c] * s[c]; }
      for (int k = K.ptr[i]; k < K.ptr[i + 1]; k++) { const double* a = &K.val[(size_t)k * B * B]; double* y = &r1[(size_t)K.col[k] * B]; for (int q = 0; q < B; q++) for (int c = 0; c < B; c++) y[c] -= a[q * B + c] * x[q]; }
      for (int q = 0; q < B; q++) z[(size_t)i * B + q] += x[q];
    }
  }
  const Vec* projCoarse = nullptr; const Vec* projFine = nullptr;
  static void applyP(const Vec& P, Vec& v) { applyP(P, v.data(), (int)(v.size() / B)); }
  static void applyP(const Vec& P, double* v, int n) {
    if (P.empty()) return;
    for (int i = 0; i < n; i++) { double t[B]; const double* p = &P[(size_t)i * B * B]; for (int r = 0; r < B; r++) { t[r] = 0; for (int c = 0; c < B; c++) t[r] += p[r * B + c] * v[(size_t)i * B + c]; } for (int r = 0; r < B; r++) v[(size_t)i * B + r] = t[r]; }
  }
};

inline double vdot(const Vec& a, const Vec& b) { double s = 0; for (size_t i = 0; i < a.size(); i++) s += a[i] * b[i]; return s; }

struct PcgInfo { int it = 0; double rel = 1; bool ok = false; };
// Verfahren der konjugierten Gradienten; x enthält den Startwert
template <int B> PcgInfo pcg(const Sym<B>& K, const Zwei<B>& M, const Vec& b, Vec& x, double tol, int maxit, const std::function<void(int, double)>& tick = nullptr) {
  size_t N = b.size(); Vec r(N), z(N), p, q(N); PcgInfo inf;
  if (x.size() != N) x.assign(N, 0);
  K.mul(x.data(), r.data()); for (size_t i = 0; i < N; i++) r[i] = b[i] - r[i];
  double bn = std::sqrt(vdot(b, b)); if (bn == 0) { x.assign(N, 0); inf.ok = true; inf.rel = 0; return inf; }
  double rz = 0;
  for (int it = 0; it <= maxit; it++) {
    inf.rel = std::sqrt(vdot(r, r)) / bn; inf.it = it;
    if (tick) tick(it, inf.rel);
    if (inf.rel <= tol) { inf.ok = true; return inf; }
    if (!(inf.rel < 1e30) || it == maxit) return inf;
    M.apply(r.data(), z.data()); double n = vdot(r, z);
    if (!it) p = z; else { double be = n / rz; for (size_t i = 0; i < N; i++) p[i] = z[i] + be * p[i]; }
    rz = n; K.mul(p.data(), q.data()); double pq = vdot(p, q);
    if (!(pq > 0)) return inf; // nicht positiv definit
    double a = rz / pq; for (size_t i = 0; i < N; i++) { x[i] += a * p[i]; r[i] -= a * q[i]; }
  }
  return inf;
}

// kleine dichte symmetrische Eigenwertaufgabe (Jacobi); A wird überschrieben, V spaltenweise, aufsteigend sortiert
inline void jacobi(std::vector<double>& A, int n, std::vector<double>& w, std::vector<double>& V) {
  V.assign((size_t)n * n, 0); for (int i = 0; i < n; i++) V[i * n + i] = 1;
  for (int sw = 0; sw < 60; sw++) {
    double off = 0, dg = 0; for (int i = 0; i < n; i++) { dg += A[i * n + i] * A[i * n + i]; for (int j = 0; j < i; j++) off += A[i * n + j] * A[i * n + j]; }
    if (off <= 1e-30 * dg || off == 0) break;
    for (int p = 0; p < n; p++) for (int q = p + 1; q < n; q++) {
      double apq = A[p * n + q]; if (std::fabs(apq) < 1e-300) continue;
      double th = (A[q * n + q] - A[p * n + p]) / (2 * apq), t = (th >= 0 ? 1 : -1) / (std::fabs(th) + std::sqrt(th * th + 1)), c = 1 / std::sqrt(t * t + 1), s = t * c;
      for (int k = 0; k < n; k++) { double a = A[k * n + p], b = A[k * n + q]; A[k * n + p] = c * a - s * b; A[k * n + q] = s * a + c * b; }
      for (int k = 0; k < n; k++) { double a = A[p * n + k], b = A[q * n + k]; A[p * n + k] = c * a - s * b; A[q * n + k] = s * a + c * b; }
      for (int k = 0; k < n; k++) { double a = V[k * n + p], b = V[k * n + q]; V[k * n + p] = c * a - s * b; V[k * n + q] = s * a + c * b; }
    }
  }
  std::vector<int> o(n); for (int i = 0; i < n; i++) o[i] = i;
  std::sort(o.begin(), o.end(), [&](int a, int b) { return A[a * n + a] < A[b * n + b]; });
  w.resize(n); std::vector<double> U((size_t)n * n); for (int j = 0; j < n; j++) { w[j] = A[o[j] * n + o[j]]; for (int k = 0; k < n; k++) U[k * n + j] = V[k * n + o[j]]; }
  V.swap(U);
}

// Kleinste Eigenwerte von A x = l B x (LOBPCG). Y: bekannte Vektoren, B-normiert, werden ausgeschlossen.
struct EigInfo { int it = 0; bool ok = false; };
template <class MA, class MB, class PC>
EigInfo lobpcg(size_t N, int want, int m, const MA& mulA, const MB& mulB, const PC& prec, const std::vector<Vec>& Y, std::vector<Vec>& X, Vec& lam, double tol, int maxit, bool precIsB, const std::function<void(int, int)>& tick) {
  EigInfo inf; std::vector<Vec> BY(Y.size(), Vec(N)); for (size_t i = 0; i < Y.size(); i++) mulB(Y[i].data(), BY[i].data());
  auto noY = [&](Vec& v) { for (size_t i = 0; i < Y.size(); i++) { double s = vdot(BY[i], v); for (size_t k = 0; k < N; k++) v[k] -= s * Y[i][k]; } };
  struct Blk { std::vector<Vec> v, a, b; };
  auto comb = [&](const std::vector<const Vec*>& s, const std::vector<double>& C, int nr, int nc) { // Spalten kombinieren
    std::vector<Vec> o(nc, Vec(N, 0.0)); const size_t BL = 2048;
    for (size_t k0 = 0; k0 < N; k0 += BL) { size_t k1 = std::min(N, k0 + BL); for (int c = 0; c < nc; c++) { double* q = o[c].data(); for (int r = 0; r < nr; r++) { double f = C[r * nc + c]; if (f == 0) continue; const double* p = s[r]->data(); for (size_t k = k0; k < k1; k++) q[k] += f * p[k]; } } }
    return o; };
  auto gram = [&](const std::vector<const Vec*>& a, const std::vector<const Vec*>& b, bool sym) {
    int p = (int)a.size(), q = (int)b.size(); std::vector<double> G((size_t)p * q, 0); const size_t BL = 2048;
    for (size_t k0 = 0; k0 < N; k0 += BL) { size_t k1 = std::min(N, k0 + BL); for (int i = 0; i < p; i++) for (int j = sym ? i : 0; j < q; j++) { double s = 0; const double *x = a[i]->data(), *y = b[j]->data(); for (size_t k = k0; k < k1; k++) s += x[k] * y[k]; G[i * q + j] += s; } }
    if (sym) for (int i = 0; i < p; i++) for (int j = 0; j < i; j++) G[i * q + j] = G[j * q + i];
    return G; };
  auto ptrs = [](const std::vector<Vec>& v) { std::vector<const Vec*> p; for (auto& x : v) p.push_back(&x); return p; };
  // B-orthonormal machen (mit Aussortieren abhängiger Vektoren)
  auto ortho = [&](Blk& w, bool withA) {
    int k = (int)w.v.size(); if (!k) return;
    auto G = gram(ptrs(w.v), ptrs(w.b), true); std::vector<double> d(k); for (int i = 0; i < k; i++) d[i] = G[i * k + i] > 0 ? 1 / std::sqrt(G[i * k + i]) : 0;
    for (int i = 0; i < k; i++) for (int j = 0; j < k; j++) G[i * k + j] *= d[i] * d[j];
    std::vector<double> e, V; jacobi(G, k, e, V); std::vector<int> keep; for (int i = 0; i < k; i++) if (e[i] > 1e-12 * e[k - 1] && e[i] > 1e-14) keep.push_back(i);
    int c = (int)keep.size(); std::vector<double> C((size_t)k * c); for (int i = 0; i < k; i++) for (int j = 0; j < c; j++) C[i * c + j] = d[i] * V[i * k + keep[j]] / std::sqrt(e[keep[j]]);
    auto v = comb(ptrs(w.v), C, k, c), b = comb(ptrs(w.b), C, k, c); if (withA) w.a = comb(ptrs(w.a), C, k, c); w.v.swap(v); w.b.swap(b);
  };
  Blk x, p; x.v = X; for (auto& v : x.v) noY(v); m = (int)x.v.size();
  x.b.assign(m, Vec(N)); for (int i = 0; i < m; i++) mulB(x.v[i].data(), x.b[i].data());
  ortho(x, false); m = (int)x.v.size(); x.a.assign(m, Vec(N)); for (int i = 0; i < m; i++) mulA(x.v[i].data(), x.a[i].data());
  { auto G = gram(ptrs(x.v), ptrs(x.a), true); std::vector<double> V; jacobi(G, m, lam, V); auto v = comb(ptrs(x.v), V, m, m), a = comb(ptrs(x.a), V, m, m), b = comb(ptrs(x.b), V, m, m); x.v.swap(v); x.a.swap(a); x.b.swap(b); }
  for (int it = 0; it < maxit; it++) {
    inf.it = it; Blk w; int conv = 0; bool lead = true;
    for (int i = 0; i < m; i++) {
      Vec r(N); double rn = 0; for (size_t k = 0; k < N; k++) { r[k] = x.a[i][k] - lam[i] * x.b[i][k]; }
      Vec z(N); prec(r.data(), z.data());
      rn = std::sqrt(std::fabs(vdot(r, z))); // Fehler in der Energienorm
      double sc = (precIsB ? std::fabs(lam[i]) : std::sqrt(std::fabs(lam[i]))) + 1e-300;
      bool c = rn < tol * sc; if (c && lead) conv++; else lead = false;
      if (!c || i >= conv) { noY(z); w.v.push_back(std::move(z)); }
    }
    if (tick) tick(it, std::min(conv, want));
    if (conv >= want) { inf.ok = true; break; }
    int k = (int)w.v.size();
    for (int rep = 0; rep < 2; rep++) { auto C = gram(ptrs(x.b), ptrs(w.v), false); for (int j = 0; j < k; j++) for (int i = 0; i < m; i++) { double f = C[i * k + j]; for (size_t q = 0; q < N; q++) w.v[j][q] -= f * x.v[i][q]; } }
    w.b.assign(k, Vec(N)); for (int i = 0; i < k; i++) mulB(w.v[i].data(), w.b[i].data());
    ortho(w, false); k = (int)w.v.size(); w.a.assign(k, Vec(N)); for (int i = 0; i < k; i++) mulA(w.v[i].data(), w.a[i].data());
    std::vector<const Vec*> S, AS, BS; auto push = [&](Blk& b) { for (size_t i = 0; i < b.v.size(); i++) { S.push_back(&b.v[i]); AS.push_back(&b.a[i]); BS.push_back(&b.b[i]); } };
    push(x); push(w); push(p); int t = (int)S.size();
    auto GA = gram(S, AS, true), GB = gram(S, BS, true); std::vector<double> d(t); for (int i = 0; i < t; i++) d[i] = 1 / std::sqrt(std::max(GB[i * t + i], 1e-300));
    for (int i = 0; i < t; i++) for (int j = 0; j < t; j++) { GA[i * t + j] *= d[i] * d[j]; GB[i * t + j] *= d[i] * d[j]; }
    std::vector<double> e, V; jacobi(GB, t, e, V); std::vector<int> keep; for (int i = 0; i < t; i++) if (e[i] > 1e-10) keep.push_back(i);
    int c = (int)keep.size(); if (c < m) break; std::vector<double> Q((size_t)t * c); for (int i = 0; i < t; i++) for (int j = 0; j < c; j++) Q[i * c + j] = V[i * t + keep[j]] / std::sqrt(e[keep[j]]);
    std::vector<double> T((size_t)t * c, 0), H((size_t)c * c, 0); for (int i = 0; i < t; i++) for (int j = 0; j < t; j++) for (int q = 0; q < c; q++) T[i * c + q] += GA[i * t + j] * Q[j * c + q];
    for (int i = 0; i < c; i++) for (int j = 0; j < c; j++) for (int q = 0; q < t; q++) H[i * c + j] += Q[q * c + i] * T[q * c + j];
    std::vector<double> l, U; jacobi(H, c, l, U); std::vector<double> Z((size_t)t * m, 0); for (int i = 0; i < t; i++) for (int j = 0; j < m; j++) { for (int q = 0; q < c; q++) Z[i * m + j] += Q[i * c + q] * U[q * c + j]; Z[i * m + j] *= d[i]; }
    for (int i = 0; i < m; i++) lam[i] = l[i];
    std::vector<double> ZP = Z; for (int i = 0; i < m; i++) for (int j = 0; j < m; j++) ZP[i * m + j] = 0;
    Blk nx, np; nx.v = comb(S, Z, t, m); nx.a = comb(AS, Z, t, m); nx.b = comb(BS, Z, t, m); np.v = comb(S, ZP, t, m); np.a = comb(AS, ZP, t, m); np.b = comb(BS, ZP, t, m);
    x = std::move(nx); p = std::move(np); ortho(p, true);
  }
  X = std::move(x.v); return inf;
}
