// Direkter Löser für dünn besetzte, symmetrisch positiv definite Matrizen (Blockgröße B).
// Zerlegung nach Lage (nested dissection), je Teilgebiet eine dichte Front (multifrontal).
#pragma once
#include "vec.h"
#include <cstring>
#include <memory>

typedef double vd2 __attribute__((vector_size(16), aligned(8)));

namespace dicht {
constexpr int NB = 48;
// C -= A · B^T, nur Zeilen/Spalten im unteren Dreieck (C: n×n ab Spalte 0, A = B: n×k), Spalten hintereinander
inline void kern44(int k, const double* a, const double* b, double* c, int ldc) {
  vd2 s[4][2] = {};
  for (int p = 0; p < k; p++) {
    vd2 a0 = {a[0], a[1]}, a1 = {a[2], a[3]};
    for (int j = 0; j < 4; j++) { vd2 x = {b[j], b[j]}; s[j][0] += a0 * x; s[j][1] += a1 * x; }
    a += 4; b += 4;
  }
  for (int j = 0; j < 4; j++) { double* q = c + (size_t)j * ldc; q[0] -= s[j][0][0]; q[1] -= s[j][0][1]; q[2] -= s[j][1][0]; q[3] -= s[j][1][1]; }
}
// F: Front m×m (unteres Dreieck, spaltenweise), die ersten k Spalten zerlegen, Rest als Schur-Komplement. false = nicht positiv definit
inline bool front(double* F, int m, int k, std::vector<double>& pack) {
  auto at = [&](int i, int j) -> double& { return F[i + (size_t)j * m]; };
  for (int s = 0; s < k; s += NB) {
    int e = std::min(k, s + NB), w = e - s;
    for (int j = s; j < e; j++) {
      double d = at(j, j);
      for (int p = s; p < j; p++) d -= at(j, p) * at(j, p);
      if (!(d > 0)) return false;
      d = std::sqrt(d); at(j, j) = d;
      double* cj = &at(0, j);
      for (int p = s; p < j; p++) { const double* cp = &at(0, p); double x = cp[j]; if (x != 0) for (int i = j + 1; i < m; i++) cj[i] -= cp[i] * x; }
      double inv = 1 / d; for (int i = j + 1; i < m; i++) cj[i] *= inv;
    }
    int n = m - e;
    if (n <= 0) continue;
    int np = (n + 3) / 4;
    pack.assign((size_t)np * 4 * w, 0);
    for (int r = 0; r < np; r++) { double* q = &pack[(size_t)r * 4 * w]; int cnt = std::min(4, n - 4 * r); for (int p = 0; p < w; p++) for (int i = 0; i < cnt; i++) q[4 * p + i] = at(e + 4 * r + i, s + p); }
    for (int c = 0; c < np; c++) for (int r = c; r < np; r++) {
      int nr = std::min(4, n - 4 * r), nc = std::min(4, n - 4 * c);
      const double *a = &pack[(size_t)r * 4 * w], *b = &pack[(size_t)c * 4 * w];
      if (nr == 4 && nc == 4 && r != c) kern44(w, a, b, &at(e + 4 * r, e + 4 * c), m);
      else { double t[16] = {}; kern44(w, a, b, t, 4); for (int j = 0; j < nc; j++) for (int i = 0; i < nr; i++) if (4 * r + i >= 4 * c + j) at(e + 4 * r + i, e + 4 * c + j) += t[i + 4 * j]; }
    }
  }
  return true;
}
}

template <int B> struct Chol {
  struct Sn { std::vector<int> own, rows; int l = -1, r = -1; std::vector<double> L; };
  std::vector<Sn> sn; std::vector<int> pos, post; int n = 0; double nnz = 0;
  // Muster: strikte untere Hälfte (ptr/col); Koordinaten für die Zerlegung
  void analyse(int nn, const std::vector<int>& ptr, const std::vector<int>& col, const std::vector<V3>& X) {
    n = nn; sn.clear(); post.clear();
    std::vector<int> ap(n + 1, 0);
    for (int i = 0; i < n; i++) for (int k = ptr[i]; k < ptr[i + 1]; k++) { ap[i + 1]++; ap[col[k] + 1]++; }
    for (int i = 0; i < n; i++) ap[i + 1] += ap[i];
    std::vector<int> ac(ap[n]), w(ap.begin(), ap.end() - 1);
    for (int i = 0; i < n; i++) for (int k = ptr[i]; k < ptr[i + 1]; k++) { ac[w[i]++] = col[k]; ac[w[col[k]]++] = i; }
    std::vector<int> all(n); for (int i = 0; i < n; i++) all[i] = i;
    std::vector<int> mark(n, 0); int stamp = 0;
    std::vector<int> owner(n, -1);
    // rekursiv teilen
    struct Rec { static int go(Chol& c, std::vector<int> v, const std::vector<int>& ap, const std::vector<int>& ac, const std::vector<V3>& X, std::vector<int>& mark, int& stamp) {
      int id = (int)c.sn.size(); c.sn.emplace_back();
      if ((int)v.size() <= (B == 1 ? 60 : 24)) { c.sn[id].own = std::move(v); c.post.push_back(id); return id; }
      V3 lo = X[v[0]], hi = lo;
      for (int i : v) for (int k = 0; k < 3; k++) { lo[k] = std::min(lo[k], X[i][k]); hi[k] = std::max(hi[k], X[i][k]); }
      V3 e = hi - lo; int o[3] = {0, 1, 2}; std::sort(o, o + 3, [&](int a, int b) { return e[a] > e[b]; });
      std::vector<int> best, A, Bv; size_t bs = (size_t)-1;
      for (int t = 0; t < 2; t++) {
        int ax = o[t]; if (t && e[ax] < 0.5 * e[o[0]]) break;
        std::vector<int> u = v; size_t m = u.size() / 2;
        std::nth_element(u.begin(), u.begin() + m, u.end(), [&](int a, int b) { return X[a][ax] < X[b][ax] || (X[a][ax] == X[b][ax] && a < b); });
        int sa = ++stamp, sb = ++stamp;
        for (size_t i = 0; i < u.size(); i++) mark[u[i]] = i < m ? sa : sb;
        std::vector<int> s1, s2;
        for (size_t i = 0; i < u.size(); i++) { int x = u[i], ot = i < m ? sb : sa; for (int k = ap[x]; k < ap[x + 1]; k++) if (mark[ac[k]] == ot) { (i < m ? s1 : s2).push_back(x); break; } }
        std::vector<int>& s = s1.size() < s2.size() ? s1 : s2;
        if (s.size() < bs) { bs = s.size(); best = s; int st = ++stamp; for (int x : s) mark[x] = st; A.clear(); Bv.clear(); for (size_t i = 0; i < u.size(); i++) if (mark[u[i]] != st) (i < m ? A : Bv).push_back(u[i]); }
      }
      c.sn[id].own = best; v.clear(); v.shrink_to_fit();
      int l = A.empty() ? -1 : go(c, std::move(A), ap, ac, X, mark, stamp), r = Bv.empty() ? -1 : go(c, std::move(Bv), ap, ac, X, mark, stamp);
      c.sn[id].l = l; c.sn[id].r = r; c.post.push_back(id); return id;
    } };
    if (n) Rec::go(*this, all, ap, ac, X, mark, stamp);
    pos.assign(n, 0); int q = 0;
    for (int s : post) for (int i : sn[s].own) { pos[i] = q++; owner[i] = s; }
    nnz = 0;
    for (int s : post) {
      Sn& f = sn[s]; int st = ++stamp; for (int i : f.own) mark[i] = st;
      auto add = [&](int x) { if (mark[x] != st) { mark[x] = st; f.rows.push_back(x); } };
      for (int c : {f.l, f.r}) if (c >= 0) for (int x : sn[c].rows) add(x);
      int last = f.own.empty() ? -1 : pos[f.own.back()];
      for (int i : f.own) for (int k = ap[i]; k < ap[i + 1]; k++) if (pos[ac[k]] > last) add(ac[k]);
      std::sort(f.rows.begin(), f.rows.end(), [&](int a, int b) { return pos[a] < pos[b]; });
      double a = f.own.size() * B, b = f.rows.size() * B; nnz += a * (a + 1) / 2 + a * b;
    }
  }
  bool factor(const std::vector<int>& ptr, const std::vector<int>& col, const std::vector<double>& val, const std::vector<double>& diag) {
    // Einträge den Teilgebieten zuordnen: (i, j) gehört zum früher eliminierten Knoten
    std::vector<int> cp(n + 1, 0), ci, ck;
    for (int i = 0; i < n; i++) for (int k = ptr[i]; k < ptr[i + 1]; k++) cp[(pos[i] < pos[col[k]] ? i : col[k]) + 1]++;
    for (int i = 0; i < n; i++) cp[i + 1] += cp[i];
    ci.resize(cp[n]); ck.resize(cp[n]); { std::vector<int> w(cp.begin(), cp.end() - 1); for (int i = 0; i < n; i++) for (int k = ptr[i]; k < ptr[i + 1]; k++) { int j = col[k], a = pos[i] < pos[j] ? i : j, b = a == i ? j : i; ci[w[a]] = b; ck[w[a]++] = a == i ? k : ~k; } }
    std::vector<int> loc(n, -1); std::vector<double> pack;
    std::vector<std::vector<double>> upd(sn.size());
    for (int s : post) {
      Sn& f = sn[s]; int no = (int)f.own.size(), m = (no + (int)f.rows.size()) * B, k = no * B;
      std::vector<double> F((size_t)m * m, 0.0);
      for (int i = 0; i < no; i++) loc[f.own[i]] = i;
      for (size_t i = 0; i < f.rows.size(); i++) loc[f.rows[i]] = no + (int)i;
      auto put = [&](int r, int c, double v) { if (r >= c) F[r + (size_t)c * m] += v; };
      for (int i = 0; i < no; i++) {
        int a = f.own[i];
        for (int r = 0; r < B; r++) for (int c = 0; c <= r; c++) put(i * B + r, i * B + c, diag[(size_t)a * B * B + r * B + c]);
        for (int q = cp[a]; q < cp[a + 1]; q++) {
          int b = loc[ci[q]]; bool tr = ck[q] >= 0; const double* v = &val[(size_t)(tr ? ck[q] : ~ck[q]) * B * B]; // tr: Block ist A(a,b), gebraucht wird A(b,a) = A(a,b)^T
          for (int r = 0; r < B; r++) for (int c = 0; c < B; c++) F[b * B + r + (size_t)(i * B + c) * m] += tr ? v[c * B + r] : v[r * B + c];
        }
      }
      for (int ch : {f.l, f.r}) if (ch >= 0) {
        auto& U = upd[ch]; const auto& R = sn[ch].rows; int u = (int)R.size() * B;
        for (size_t cj = 0; cj < R.size(); cj++) { int tj = loc[R[cj]]; for (size_t ri = cj; ri < R.size(); ri++) { int ti = loc[R[ri]];
          for (int c = 0; c < B; c++) for (int r = (ri == cj ? c : 0); r < B; r++) { double v = U[ri * B + r + (cj * B + c) * (size_t)u]; int x = ti * B + r, y = tj * B + c; if (x < y) std::swap(x, y); F[x + (size_t)y * m] += v; } } }
        std::vector<double>().swap(U);
      }
      if (!dicht::front(F.data(), m, k, pack)) return false;
      f.L.resize((size_t)m * k); std::memcpy(f.L.data(), F.data(), sizeof(double) * (size_t)m * k);
      int u = m - k;
      if (u) { auto& U = upd[s]; U.resize((size_t)u * u); for (int j = 0; j < u; j++) std::memcpy(&U[j + (size_t)j * u], &F[k + j + (size_t)(k + j) * m], sizeof(double) * (u - j)); }
    }
    return true;
  }
  void solve(const double* b, double* x) const {
    std::vector<double> y(b, b + (size_t)n * B), t;
    for (int s : post) {
      const Sn& f = sn[s]; int k = (int)f.own.size() * B, m = k + (int)f.rows.size() * B; if (!k) continue;
      t.assign(m, 0); for (size_t i = 0; i < f.own.size(); i++) for (int c = 0; c < B; c++) t[i * B + c] = y[(size_t)f.own[i] * B + c];
      for (int j = 0; j < k; j++) { const double* L = &f.L[(size_t)j * m]; double v = t[j] / L[j]; t[j] = v; for (int i = j + 1; i < m; i++) t[i] -= L[i] * v; }
      for (size_t i = 0; i < f.own.size(); i++) for (int c = 0; c < B; c++) y[(size_t)f.own[i] * B + c] = t[i * B + c];
      for (size_t i = 0; i < f.rows.size(); i++) for (int c = 0; c < B; c++) y[(size_t)f.rows[i] * B + c] += t[k + i * B + c];
    }
    for (size_t q = post.size(); q-- > 0;) {
      const Sn& f = sn[post[q]]; int k = (int)f.own.size() * B, m = k + (int)f.rows.size() * B; if (!k) continue;
      t.resize(m); for (size_t i = 0; i < f.own.size(); i++) for (int c = 0; c < B; c++) t[i * B + c] = y[(size_t)f.own[i] * B + c];
      for (size_t i = 0; i < f.rows.size(); i++) for (int c = 0; c < B; c++) t[k + i * B + c] = y[(size_t)f.rows[i] * B + c];
      for (int j = k; j-- > 0;) { const double* L = &f.L[(size_t)j * m]; double v = t[j]; for (int i = j + 1; i < m; i++) v -= L[i] * t[i]; t[j] = v / L[j]; }
      for (size_t i = 0; i < f.own.size(); i++) for (int c = 0; c < B; c++) y[(size_t)f.own[i] * B + c] = t[i * B + c];
    }
    std::memcpy(x, y.data(), sizeof(double) * (size_t)n * B);
  }
};
