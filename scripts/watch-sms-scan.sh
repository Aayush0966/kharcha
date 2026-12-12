#!/usr/bin/env bash
set -euo pipefail

if command -v adb >/dev/null 2>&1; then
  adb_bin=adb
else
  adb_bin="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}}/platform-tools/adb"
fi

if ! command -v "$adb_bin" >/dev/null 2>&1; then
  echo "Android platform-tools (adb) were not found." >&2
  exit 1
fi

if ! "$adb_bin" get-state >/dev/null 2>&1; then
  echo "Connect one Android phone with USB debugging enabled and approve the prompt." >&2
  exit 1
fi

echo "Waiting for Kharcha SMS scan diagnostics. Run a scan in the debug app. Ctrl+C to stop."
exec "$adb_bin" logcat -T 1 -v brief KharchaSmsScan:I '*:S'
