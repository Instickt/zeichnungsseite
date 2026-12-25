#!/usr/bin/env bash
# Baut den FEM-Rechenkern (WebAssembly) neu: src/cad/fem/kern/{loeser,netz}.{mjs,wasm}
# Nur nötig, wenn sich fem/kern/*.cpp ändert – die fertigen Dateien liegen im Projekt.
#   FEM_BAU=<Ordner> bash fem/bauen.sh        (lädt beim ersten Mal emsdk und Netgen dorthin)
set -euo pipefail
HIER="$(cd "$(dirname "$0")" && pwd)"; BAU="${FEM_BAU:-$HIER/.bau}"; ZIEL="$HIER/../src/cad/fem/kern"
NETGEN_STAND=2b214d82bb3fb73dfc1bca0f2703604224d53350
EMSDK_VERSION=7.0.5
mkdir -p "$BAU" "$ZIEL"; cd "$BAU"
if [ ! -d emsdk ]; then git clone --depth 1 https://github.com/emscripten-core/emsdk.git; (cd emsdk && ./emsdk install $EMSDK_VERSION && ./emsdk activate $EMSDK_VERSION); fi
# shellcheck disable=SC1091
source emsdk/emsdk_env.sh 2>/dev/null
if [ ! -d netgen ]; then git init -q netgen; (cd netgen && git fetch -q --depth 1 https://github.com/NGSolve/netgen.git $NETGEN_STAND && git checkout -q FETCH_HEAD && git tag -f v6.2.0 >/dev/null); fi
if [ ! -f bw/libnglib.a ]; then
  emcmake cmake -S netgen -B bw -DUSE_SUPERBUILD=OFF -DUSE_GUI=OFF -DUSE_PYTHON=OFF -DUSE_OCC=OFF -DUSE_CSG=OFF -DUSE_STLGEOM=OFF -DUSE_GEOM2D=OFF -DUSE_INTERFACE=OFF -DUSE_NATIVE_ARCH=OFF \
    -DNGLIB_LIBRARY_TYPE=STATIC -DNGCORE_LIBRARY_TYPE=STATIC -DCMAKE_BUILD_TYPE=Release -DNG_FP_CONTRACT=OFF -DCMAKE_CXX_FLAGS="-msimd128 -fwasm-exceptions -sUSE_ZLIB=1" \
    -DZLIB_INCLUDE_DIR="$PWD/emsdk/upstream/emscripten/cache/sysroot/include" -DZLIB_LIBRARY=z
  cmake --build bw -j"$(nproc)" --target nglib
fi
GEMEINSAM="-O3 -std=c++20 -msimd128 -fwasm-exceptions -sMODULARIZE -sEXPORT_ES6 -sENVIRONMENT=web,worker,node -sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=4GB -sSTACK_SIZE=2MB -sEXPORTED_RUNTIME_METHODS=UTF8ToString,HEAPF64,HEAP32 -sINCOMING_MODULE_JS_API=locateFile,wasmBinary,print,printErr"
if [ "${1:-}" != nur-loeser ]; then
  N=netgen/libsrc
  em++ $GEMEINSAM -DNDEBUG -I$N/include -I$N/core -I$N -I$N/general -I$N/gprim -I$N/linalg -I$N/meshing -Ibw "$HIER/kern/netz.cpp" bw/libnglib.a bw/libsrc/core/libngcore.a -sUSE_ZLIB=1 -o "$ZIEL/netz.mjs"
fi
em++ $GEMEINSAM -DNDEBUG "$HIER/kern/modell.cpp" "$HIER/kern/flaeche.cpp" -o "$ZIEL/loeser.mjs"
ls -la "$ZIEL"
