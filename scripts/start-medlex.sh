#!/bin/sh

set -eu

ROOT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
LOG_DIR="$ROOT_DIR/.medlex-runtime"
FRONTEND_LOG="$LOG_DIR/frontend.log"
API_LOG="$LOG_DIR/api.log"
FRONTEND_PID_FILE="$LOG_DIR/frontend.pid"
API_PID_FILE="$LOG_DIR/api.pid"

mkdir -p "$LOG_DIR"

if [ -f "$FRONTEND_PID_FILE" ] && kill -0 "$(cat "$FRONTEND_PID_FILE")" 2>/dev/null; then
  echo "Frontend already running on PID $(cat "$FRONTEND_PID_FILE")"
else
  (
    cd "$ROOT_DIR"
    nohup npm run dev -- --host 0.0.0.0 >"$FRONTEND_LOG" 2>&1 &
    echo $! >"$FRONTEND_PID_FILE"
  )
  echo "Started frontend. Log: $FRONTEND_LOG"
fi

if [ -f "$API_PID_FILE" ] && kill -0 "$(cat "$API_PID_FILE")" 2>/dev/null; then
  echo "API already running on PID $(cat "$API_PID_FILE")"
else
  (
    cd "$ROOT_DIR"
    nohup npm run server >"$API_LOG" 2>&1 &
    echo $! >"$API_PID_FILE"
  )
  echo "Started API. Log: $API_LOG"
fi

echo "MEDLEX is available at:"
echo "  Frontend: http://localhost:5173"
echo "  API:      http://127.0.0.1:3001"
