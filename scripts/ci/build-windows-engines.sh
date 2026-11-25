#!/bin/sh
# CI-only (ubuntu runner): cross-build the Windows CPU inference engines from the pinned,
# SHA256-verified official llama.cpp b12359 source tarball with MinGW-w64, mirroring
# scripts/build-windows-inference.sh. Output: $OUT/{llama-server.exe,llama-server-avx2.exe,cpu-probe.exe}
set -eu
TAG=b12359
SRC_SHA256=e2eadc0fd06f81abea3b8012584e67bea3b403d91bcd1b3072b656cbcb2fb4bb
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)
WORK=${WORK:-"$ROOT/.ci-work"}
OUT=${OUT:-"$ROOT/.ci-engines"}
mkdir -p "$WORK" "$OUT"
TARBALL="$WORK/llama-$TAG-source.tar.gz"
if [ ! -f "$TARBALL" ]; then
  curl -fsSL --retry 5 -o "$TARBALL.partial" "https://github.com/ggml-org/llama.cpp/archive/refs/tags/$TAG.tar.gz"
  mv "$TARBALL.partial" "$TARBALL"
fi
echo "$SRC_SHA256  $TARBALL" | sha256sum -c -
rm -rf "$WORK/src" && mkdir -p "$WORK/src"
tar -xzf "$TARBALL" -C "$WORK/src" --strip-components=1
for variant in avx2 generic; do
  BUILD="$WORK/build-win-static-$variant"
  SIMD=OFF; [ "$variant" != avx2 ] || SIMD=ON
  cmake -S "$WORK/src" -B "$BUILD" -G Ninja -DCMAKE_SYSTEM_NAME=Windows -DCMAKE_SYSTEM_PROCESSOR=AMD64 \
    -DCMAKE_C_COMPILER=x86_64-w64-mingw32-gcc-posix -DCMAKE_CXX_COMPILER=x86_64-w64-mingw32-g++-posix \
    -DCMAKE_RC_COMPILER=x86_64-w64-mingw32-windres -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF \
    -DGGML_BACKEND_DL=OFF -DGGML_NATIVE=OFF -DGGML_CPU_ALL_VARIANTS=OFF -DGGML_SSE42="$SIMD" -DGGML_SSSE3="$SIMD" \
    -DGGML_AVX="$SIMD" -DGGML_AVX2="$SIMD" -DGGML_F16C="$SIMD" -DGGML_FMA="$SIMD" -DGGML_BMI2="$SIMD" -DGGML_AVX512=OFF \
    -DGGML_OPENMP=OFF -DLLAMA_OPENSSL=OFF -DLLAMA_BUILD_UI=OFF -DLLAMA_USE_PREBUILT_UI=OFF -DLLAMA_BUILD_TESTS=OFF \
    -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_BUILD_TOOLS=ON -DLLAMA_BUILD_APP=OFF -DLLAMA_BUILD_SERVER=ON -DLLAMA_BUILD_IS_DEV=OFF \
    -DLLAMA_BUILD_NUMBER=12359 '-DCMAKE_EXE_LINKER_FLAGS=-static -static-libgcc -static-libstdc++'
  cmake --build "$BUILD" --target llama-server -j"$(nproc)"
  EXE=llama-server.exe; [ "$variant" != avx2 ] || EXE=llama-server-avx2.exe
  cp "$BUILD/bin/llama-server.exe" "$OUT/$EXE"
done
x86_64-w64-mingw32-gcc-posix -O2 -static "$ROOT/scripts/cpu-probe.c" -o "$OUT/cpu-probe.exe"
# Refuse dynamic MinGW runtime dependencies: the installer ships these three EXEs only.
for f in "$OUT"/*.exe; do
  if x86_64-w64-mingw32-objdump -p "$f" | grep -iE 'DLL Name: (libgcc|libstdc|libwinpthread)'; then
    echo "unexpected MinGW runtime DLL dependency in $f" >&2; exit 1
  fi
done
(cd "$OUT" && sha256sum *.exe | tee ENGINES-SHA256.txt)
