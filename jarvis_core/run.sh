#!/usr/bin/with-contenv bashio
set -e
bashio::log.info "Starting JARVIS Core"
export JARVIS_OPTIONS_PATH="/data/options.json"
export JARVIS_DB_PATH="/data/jarvis.sqlite3"
cd /opt/jarvis
exec /opt/venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
