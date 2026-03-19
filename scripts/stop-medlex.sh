#!/bin/sh

set -eu

ROOT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
LOG_DIR="$ROOT_DIR/.medlex-runtime"
FRONTEND_PID_FILE="$LOG_DIR/frontend.pid"
API_PID_FILE="$LOG_DIR/api.pid"

stop_pid_file() {
  PID_FILE="$1"
  NAME="$2"
  if [ -f "$PID_FILE" ]; then
    PID="$(cat "$PID_FILE")"
    if kill -0 "$PID" 2>/dev/null; then
      kill "$PID" 2>/dev/null || true
      echo "Stopped $NAME (PID $PID)"
    fi
    rm -f "$PID_FILE"
  fi
}

stop_pid_file "$FRONTEND_PID_FILE" "frontend"
stop_pid_file "$API_PID_FILE" "api"
