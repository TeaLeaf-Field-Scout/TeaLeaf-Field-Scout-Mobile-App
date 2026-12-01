#!/usr/bin/env bash
# Phase 2E: samples ANDROID PROCESS memory of the trial app from outside, with ADB (read-only on the device).
# These are process figures (PSS, Java heap, native heap, peak/current resident size). They are NOT Hermes heap figures:
# the Hermes figures come from the app's own PHASE2E_TRIAL log lines.
#
# Usage (Git Bash):  sample-memory.sh [interval_seconds] [output.csv]
# Stop with Ctrl+C. Each row carries the DEVICE clock in milliseconds (date +%s%3N), the same clock as the `t` field of the
# PHASE2E_TRIAL log lines, so rows can be matched to the `checkpoint` and `result` lines.
#
# Columns: device_ms,pid,pss_kb,java_heap_pss_kb,native_heap_pss_kb,vm_hwm_kb,vm_rss_kb
# vm_hwm_kb is the process peak resident size since it started (high-water mark); it is not PSS.

PKG="com.tealeaf.fieldscout.trial"
INTERVAL="${1:-1}"
OUT="${2:-trial-memory.csv}"
export MSYS_NO_PATHCONV=1

echo "device_ms,pid,pss_kb,java_heap_pss_kb,native_heap_pss_kb,vm_hwm_kb,vm_rss_kb" > "$OUT"
while true; do
  raw=$(adb shell "echo T=\$(date +%s%3N); pid=\$(pidof $PKG); echo PID=\$pid; dumpsys meminfo $PKG; [ -n \"\$pid\" ] && grep -E 'VmHWM|VmRSS' /proc/\$pid/status" | tr -d '\r')
  t=$(echo "$raw" | sed -n 's/^T=//p')
  pid=$(echo "$raw" | sed -n 's/^PID=//p')
  pss=$(echo "$raw" | grep -m1 'TOTAL PSS:' | sed 's/.*TOTAL PSS: *\([0-9]*\).*/\1/')
  if [ -z "$pss" ]; then pss=$(echo "$raw" | grep -m1 -E '^ *TOTAL +[0-9]' | awk '{print $2}'); fi
  java=$(echo "$raw" | grep -m1 'Java Heap:' | awk '{print $3}')
  native=$(echo "$raw" | grep -m1 'Native Heap:' | awk '{print $3}')
  hwm=$(echo "$raw" | grep -m1 'VmHWM:' | awk '{print $2}')
  rss=$(echo "$raw" | grep -m1 'VmRSS:' | awk '{print $2}')
  echo "$t,$pid,$pss,$java,$native,$hwm,$rss" >> "$OUT"
  sleep "$INTERVAL"
done
