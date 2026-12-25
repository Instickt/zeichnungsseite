// Räumliches Netz mit Netgen (LGPL 2.1, unverändert). Eigene Datei netz.wasm, damit sie austauschbar bleibt.
// Diese Anbindung steht wie Netgen selbst unter der LGPL 2.1 und wird mit ausgeliefert (dist/quellen/netgen).
#include <mystdlib.h>
#include <myadt.hpp>
#include <linalg.hpp>
#include <gprim.hpp>
#include <meshing.hpp>
#include <memory>
#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#else
#define EMSCRIPTEN_KEEPALIVE
#endif

// Netgen ohne 2D-Geometrie gebaut: diese Funktion wird nur bei 2D-Randschichten gebraucht und hier nie aufgerufen
namespace netgen {
enum IntersectionType { NO_INTERSECTION = 0 };
IntersectionType intersect(const Point<2>, const Point<2>, const Point<2>, const Point<2>, double&, double&) { return NO_INTERSECTION; }
}
using namespace netgen;

static std::vector<double> gP;
static std::vector<int> gT;
static std::string gErr;

struct NullBuf : std::streambuf { int overflow(int c) override { return c; } };
static NullBuf nullBuf; static std::ostream nullOut(&nullBuf);

#ifdef __EMSCRIPTEN__
// Netgen fragt nach Thread-Prioritäten; im Browser läuft es in einem Thread
#include <pthread.h>
#include <sched.h>
extern "C" { int sched_get_priority_max(int) { return 0; } int pthread_setschedparam(pthread_t, int, const struct sched_param*) { return 0; } }
#endif

extern "C" {
EMSCRIPTEN_KEEPALIVE void* netz_alloc(int bytes) { return malloc(bytes); }
EMSCRIPTEN_KEEPALIVE void netz_free(void* p) { free(p); }

// Punkte und Dreiecke (Normalen nach außen) -> Tetraeder. sizeH: Zielgröße je Punkt, extra: weitere Größenvorgaben (x, y, z, h)
EMSCRIPTEN_KEEPALIVE int netz_fuellen(int np, const double* p, int nt, const int* t, const double* sizeH, int nx, const double* extra, double maxh, double grading, int optSteps) {
  gP.clear(); gT.clear(); gErr.clear();
  testout = &nullOut;
  try {
    auto mesh = std::make_unique<Mesh>();
    mesh->SetDimension(3);
    mesh->SetGeometry(std::make_shared<NetgenGeometry>());
    double lo[3] = {1e99, 1e99, 1e99}, hi[3] = {-1e99, -1e99, -1e99};
    for (int i = 0; i < np; i++) { for (int c = 0; c < 3; c++) { lo[c] = std::min(lo[c], p[3 * i + c]); hi[c] = std::max(hi[c], p[3 * i + c]); } mesh->AddPoint(Point<3>(p[3 * i], p[3 * i + 1], p[3 * i + 2])); }
    mesh->AddFaceDescriptor(FaceDescriptor(1, 1, 0, 1));
    for (int i = 0; i < nt; i++) {
      Element2d el(TRIG);
      for (int k = 0; k < 3; k++) el[k] = PointIndex(IndexBASE<PointIndex>() + t[3 * i + k]);
      el.SetIndex(FaceRegionIndex::FromNr1(1));
      mesh->AddSurfaceElement(el);
    }
    MeshingParameters mp;
    mp.maxh = maxh; mp.grading = grading; mp.checkoverlap = 1; mp.checkoverlappingboundary = 1; mp.optsteps3d = optSteps; mp.parallel_meshing = false; mp.nthreads = 1;
    mp.elsizeweight = 0.2; mp.uselocalh = 1; mp.giveuptol = 10; mp.delaunay = true;
    mesh->SetLocalH(Point<3>(lo[0], lo[1], lo[2]), Point<3>(hi[0], hi[1], hi[2]), grading, 1);
    mesh->SetGlobalH(maxh);
    for (int i = 0; i < np; i++) mesh->RestrictLocalH(Point<3>(p[3 * i], p[3 * i + 1], p[3 * i + 2]), sizeH[i], 1);
    for (int i = 0; i < nx; i++) mesh->RestrictLocalH(Point<3>(extra[4 * i], extra[4 * i + 1], extra[4 * i + 2]), extra[4 * i + 3], 1);
    MESHING3_RESULT r = MeshVolume(mp, *mesh);
    if (r != MESHING3_OK) { gErr = "netz"; return 1; }
    if (optSteps > 0) { RemoveIllegalElements(*mesh); OptimizeVolume(mp, *mesh); }
    // die Oberfläche muss unverändert sein
    int n = mesh->GetNP();
    gP.resize(3 * n);
    for (int i = 0; i < n; i++) { auto q = (*mesh)[PointIndex(IndexBASE<PointIndex>() + i)]; for (int c = 0; c < 3; c++) gP[3 * i + c] = q(c); }
    for (const auto& e : mesh->VolumeElements()) { if (e.IsDeleted() || e.GetNP() != 4) continue; for (int k = 0; k < 4; k++) gT.push_back(int(e[k] - IndexBASE<PointIndex>())); }
    return gT.empty() ? 2 : 0;
  } catch (const std::exception& e) { gErr = e.what(); return 3; }
  catch (...) { gErr = "unbekannt"; return 4; }
}
EMSCRIPTEN_KEEPALIVE int netz_np() { return (int)gP.size() / 3; }
EMSCRIPTEN_KEEPALIVE int netz_nt() { return (int)gT.size() / 4; }
EMSCRIPTEN_KEEPALIVE const double* netz_p() { return gP.data(); }
EMSCRIPTEN_KEEPALIVE const int* netz_t() { return gT.data(); }
EMSCRIPTEN_KEEPALIVE const char* netz_fehler() { return gErr.c_str(); }
}
