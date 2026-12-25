#!/usr/bin/env bash
# Build only the isolated candidate. Never copies into android/app/src/main/jniLibs.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_NDK_HOME:?set ANDROID_NDK_HOME to an official NDK r28c+ installation}"
[[ -f Cargo.lock ]] || { echo 'Generate/review and commit Cargo.lock before building' >&2; exit 1; }
rev=$(sed -n 's/^Pkg.Revision = //p' "$ANDROID_NDK_HOME/source.properties")
[[ "$rev" =~ ^([0-9]+)\. ]] && (( BASH_REMATCH[1] >= 28 )) || { echo 'NDK r28+ required' >&2; exit 1; }
[[ $(uname -s) == Linux && $(uname -m) == x86_64 ]] || { echo 'This script is for Linux x86_64 hosts' >&2; exit 1; }
tool="$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64/bin"
[[ -x "$tool/llvm-nm" && -x "$tool/llvm-readelf" ]] || { echo 'missing NDK tools' >&2; exit 1; }
[[ $# -eq 1 ]] || { echo 'usage: build-android.sh arm64-v8a|x86_64 (one target per run)' >&2; exit 1; }
case "$1" in
  arm64-v8a) target=aarch64-linux-android; clang=aarch64-linux-android24-clang; export CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER="$tool/$clang"; export CC_aarch64_linux_android="$tool/$clang" AR_aarch64_linux_android="$tool/llvm-ar" CXX_aarch64_linux_android="$tool/aarch64-linux-android24-clang++";;
  x86_64) target=x86_64-linux-android; clang=x86_64-linux-android24-clang; export CARGO_TARGET_X86_64_LINUX_ANDROID_LINKER="$tool/$clang"; export CC_x86_64_linux_android="$tool/$clang" AR_x86_64_linux_android="$tool/llvm-ar" CXX_x86_64_linux_android="$tool/x86_64-linux-android24-clang++";;
  *) echo 'unsupported ABI' >&2; exit 1;;
esac
export CARGO_BUILD_JOBS=1
# r28+ aligns by default; explicit per-target linker options document and reinforce 16KiB policy.
case "$1" in
  arm64-v8a) export CARGO_TARGET_AARCH64_LINUX_ANDROID_RUSTFLAGS='-C link-arg=-Wl,-z,max-page-size=16384 -C link-arg=-Wl,-z,common-page-size=16384';;
  x86_64) export CARGO_TARGET_X86_64_LINUX_ANDROID_RUSTFLAGS='-C link-arg=-Wl,-z,max-page-size=16384 -C link-arg=-Wl,-z,common-page-size=16384';;
esac
cargo build --locked --release --lib --target "$target" --jobs 1
src="${CARGO_TARGET_DIR:-target}/$target/release/libcvtypst.so"
python3 scripts/verify-elf.py "$src" "$1"
for symbol in Java_com_cvapp_pdf_TypstNative_renderLevel Java_com_cvapp_pdf_TypstNative_renderLevelFoot; do
  "$tool/llvm-nm" -D --defined-only "$src" | grep -E "[[:space:]]${symbol}$"
done
mkdir -p "out/$1"
cp "$src" "out/$1/libcvtypst.so"
sha256sum "out/$1/libcvtypst.so"
echo "Candidate only: out/$1/libcvtypst.so. No incumbent binary replaced."
