#!/bin/sh
# Developer-only cross build; end users receive the resulting EXEs in the installer.
set -eu
ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)
SRC="$ROOT/runtime-sources/llama.cpp-b12359"
for variant in avx2 generic; do
 BUILD="$ROOT/runtime-sources/build-win-static-$variant"
 SIMD=OFF; [ "$variant" != avx2 ] || SIMD=ON
 cmake -S "$SRC" -B "$BUILD" -G Ninja -DCMAKE_SYSTEM_NAME=Windows -DCMAKE_SYSTEM_PROCESSOR=AMD64 -DCMAKE_C_COMPILER=x86_64-w64-mingw32-gcc-posix -DCMAKE_CXX_COMPILER=x86_64-w64-mingw32-g++-posix -DCMAKE_RC_COMPILER=x86_64-w64-mingw32-windres -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_BACKEND_DL=OFF -DGGML_NATIVE=OFF -DGGML_CPU_ALL_VARIANTS=OFF -DGGML_SSE42="$SIMD" -DGGML_SSSE3="$SIMD" -DGGML_AVX="$SIMD" -DGGML_AVX2="$SIMD" -DGGML_F16C="$SIMD" -DGGML_FMA="$SIMD" -DGGML_BMI2="$SIMD" -DGGML_AVX512=OFF -DGGML_OPENMP=OFF -DLLAMA_OPENSSL=OFF -DLLAMA_BUILD_UI=OFF -DLLAMA_USE_PREBUILT_UI=OFF -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_BUILD_TOOLS=ON -DLLAMA_BUILD_APP=OFF -DLLAMA_BUILD_SERVER=ON -DLLAMA_BUILD_IS_DEV=OFF -DLLAMA_BUILD_NUMBER=12359 '-DCMAKE_EXE_LINKER_FLAGS=-static -static-libgcc -static-libstdc++'
 cmake --build "$BUILD" --target llama-server -j4
 DEST="$ROOT/desktop-app/local-bundle/packaged/engines/win32-x64"
 mkdir -p "$DEST"
 EXE=llama-server.exe; [ "$variant" != avx2 ] || EXE=llama-server-avx2.exe
 cp "$BUILD/bin/llama-server.exe" "$DEST/$EXE"
done
x86_64-w64-mingw32-gcc-posix -O2 -static "$ROOT/desktop-app/scripts/cpu-probe.c" -o "$DEST/cpu-probe.exe"
