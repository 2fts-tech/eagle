#!/usr/bin/env bash

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$REPO_ROOT" || exit 1

# Set here, not left to .env, so that the sample data can never go to a real database.
export GOOGLE_CLOUD_PROJECT=demo-eagle
export FIRESTORE_EMULATOR_HOST=127.0.0.1:8080

# Only the database runs in Docker: the API runs locally under uvicorn below, so the
# backend container must not hold port 8000.
echo "Starting the database..."
docker compose stop backend 2>/dev/null
if ! docker compose up -d --wait --remove-orphans firestore; then
    echo "The database did not start — check 'docker logs vgs_firestore'."
    exit 1
fi

cd backend || exit 1
echo "Loading squadrons, winches and sample users..."
# The real ones go first, because a winch that is already saved is left alone.
if [ -f database/real_seed.json ]; then
    uv run python seed.py database/real_seed.json || exit 1
fi
uv run python seed.py database/seed.json || exit 1

echo "Starting Backend API in the background..."
uv run uvicorn main:app &
BACKEND_PID=$!
# Stop the API when this script exits (including Ctrl+C), so it does not keep
# holding port 8000. This must be set before the foreground Vite server starts.
trap 'kill $BACKEND_PID 2>/dev/null' EXIT
cd ..

echo "Backend ready at http://localhost:8000/docs"
echo "Starting Vite dev server (foreground)..."
cd vikingwinch-frontend || exit 1
npm run dev
