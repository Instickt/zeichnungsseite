// Oberflächennetz: aus der feinen Vorlage des CAD-Kerns wird ein gleichmäßiges Dreiecksnetz.
#pragma once
#include "bvh.h"
#include <unordered_map>
#include <string>

struct SurfOptions {
  double h = 5;           // gewünschte Kantenlänge
  double hmin = 0.2;      // kleinste Kantenlänge
  double perCircle = 20;  // Elemente je Vollkreis
  double layers = 1.5;    // Elemente über die Wanddicke
  double grading = 0.35;  // wie schnell die Größe wachsen darf
  int maxTri = 150000;
  int budget = 0;         // grobe Obergrenze der Dreiecke: Rundungen werden gröber geteilt, bis es passt (0 = aus)
  bool mergeFacets = false; // STL: flache Facetten zu Rundungen zusammenfassen
};
struct SizePoint { V3 p; double h; };

struct SurfMesh {
  std::vector<V3> p;                       // Ecken, danach Kantenmitten
  int nCorner = 0;
  std::vector<std::array<int, 6>> t;       // 3 Ecken + Mitten (01, 12, 20)
  std::vector<int> tag;                    // Fläche im CAD-Modell
  std::vector<double> h;                   // Zielgröße je Ecke
  std::vector<uint8_t> kind;               // 0 Ecke, 1 Kante, 2 Fläche
  std::string error;
};

SurfMesh remesh(const std::vector<V3>& rawP, const std::vector<V3>& rawN, const std::vector<std::array<int, 3>>& rawT, const std::vector<int>& rawTag,
                const SurfOptions& opt, const std::unordered_map<int, double>& faceH, const std::vector<SizePoint>& sizes);
