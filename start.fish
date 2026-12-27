#!/usr/bin/env fish
set -l repo_root ~/PycharmProjects/vikingwinch
cd $repo_root

# Set here, not left to .env, so that the sample data can never go to a real database.
set -gx GOOGLE_CLOUD_PROJECT demo-eagle
set -gx FIRESTORE_EMULATOR_HOST 127.0.0.1:8080

# Only the database runs in Docker: the API runs locally under uvicorn below, so the
# backend container must not hold port 8000.
echo "Starting the database..."
docker compose stop backend 2>/dev/null
if not docker compose up -d --wait --remove-orphans firestore
    echo "The database did not start — check 'docker logs vgs_firestore'."
    exit 1
end

cd backend
echo "Loading squadrons, winches and sample users..."
# The real ones go first, because a winch that is already saved is left alone.
if test -f database/real_seed.json
    uv run python seed.py database/real_seed.json; or exit 1
end
uv run python seed.py database/seed.json; or exit 1

echo "Starting Backend API in the background..."
uv run uvicorn main:app &
set -l backend_pid $last_pid
cd ..

echo "Backend ready at http://localhost:8000/docs"
echo "Starting Vite dev server (foreground)..."
cd vikingwinch-frontend
npm run dev

# Cleanup when script is terminated
function cleanup --on-job-exit %self
    kill $backend_pid
end
