#!/usr/bin/env bash
# Free local or fresh Linux host. Actual renderer tests, build, JNI, and optional strict WASM comparison.
# Never writes the existing Android binary or source tree outside engine-native's own output.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(uname -s) == Linux ]] || { echo 'This reproducible script expects a Linux host (including WSL2)' >&2; exit 1; }
[[ -f Cargo.lock ]] || { echo 'Missing reviewed Cargo.lock' >&2; exit 1; }
[[ $(rustc --version) == 'rustc 1.89.0 '* ]] || { echo 'Rust 1.89.0 required; see rust-toolchain.toml' >&2; exit 1; }
# Initial conservative floor for Typst linking/host tests; each cross target is built separately.
avail=$(df -B1 --output=avail . | tail -1)
if (( avail < 8000000000 )); then echo "At least 8GB free recommended for actual Typst build and tests; available $avail bytes" >&2; exit 1; fi
export CARGO_BUILD_JOBS=1 CARGO_INCREMENTAL=0
cargo check --locked --all-targets --jobs 1
cargo test --locked --release --jobs 1
cargo build --locked --release --jobs 1
host=$(realpath "${CARGO_TARGET_DIR:-target}/release")
scripts/test-host-jni.sh "$host"
if [[ $# -eq 4 ]]; then
  node scripts/compare-reference.mjs "$host/cvrender" "$1" "$2" "$3" "$4"
elif [[ $# -eq 0 ]]; then
  echo 'Host real render/JNI tests completed; strict reference comparison NOT RUN. Supply locked-reference-dir contracts-dir out-dir legacy|candidate to also compare.'
else
  echo 'usage: build-host.sh [locked-reference-dir contracts-dir out-dir legacy|candidate]' >&2; exit 1
fi
sha256sum "$host/cvrender" "$host/libcvtypst.so"
