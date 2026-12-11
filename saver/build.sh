#!/bin/sh
# builds OstrovNaReke.scr from the game's index.html (run ../build.sh first)
set -e
cd "$(dirname "$0")"
. "$HOME/.cargo/env"
T=x86_64-pc-windows-gnu
(cd app && cargo zigbuild --release --target $T)
DLL=$(ls "$HOME"/.cargo/registry/src/index.crates.io-*/webview2-com-sys-0.33.0/x64/WebView2Loader.dll | head -1)
(cd scr && OSTROV_APP="$PWD/../app/target/$T/release/ostrov-app.exe" OSTROV_DLL="$DLL" cargo zigbuild --release --target $T)
cp scr/target/$T/release/ostrov-scr.exe OstrovNaReke.scr
ls -la OstrovNaReke.scr
