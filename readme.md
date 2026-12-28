# 🚁 Viking Winch 

> A digital solution to modernize physical winch logkeeping.

Viking Winch is a comprehensive full-stack application designed to replace traditional paper-based winch logs. Built for reliability and ease of use, it streamlines the recording of launch data, providing real-time insights and a durable digital trail for soaring and gliding operations.

## 🏗️ Architecture & Tech Stack

Viking Winch is built with a modern, robust technology stack designed for performance and maintainability:

- **Frontend**: React, TypeScript, and Vite for a lightning-fast, responsive user interface. ⚛️
- **Backend**: FastAPI (Python) for a high-performance, asynchronous REST API. ⚡
- **Database**: Firestore, with its emulator for local work and tests. 🗄️
- **Infrastructure**: Docker for containerized database provisioning. 🐳

## 📋 Prerequisites

Ensure your development environment meets the following requirements:

- **Python**: `>=3.11` 🐍
- **Node.js**: `>=18` recommended 🟢
- **Docker**: Installed and running (along with Docker Compose) 📦
- **uv**: Fast Python package installer and resolver (`curl -LsSf https://astral.sh/uv/install.sh | sh`) 🚀

## 🚀 Quick Start

We provide convenience scripts to start and stop the entire stack effortlessly.

### Using Fish Shell 🐟

```fish
./start.fish
./stop.fish
```

### Using Bash Shell 🐚

```bash
./start.sh
./stop.sh
```

## 🛠️ Manual Setup & Configuration

If you prefer to run the components manually, follow these instructions.

### 1. Environment Configuration ⚙️

Both the frontend and backend require environment variables to function correctly.

**Frontend Configuration:**
Copy the template and set your Clerk keys.
```bash
cd vikingwinch-frontend
cp .env.example .env
```
Ensure `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `VITE_CLERK_JWT_TEMPLATE` are set (see `docs/authentication.md` §8).

**Backend Configuration:**
Create a `.env` file in the `backend/` directory:
```env
GOOGLE_CLOUD_PROJECT=demo-eagle
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
ENVIRONMENT=local
```

### 2. Database Initialization 🗄️

Ensure the Docker daemon is running, then start the Firestore emulator:
```bash
sudo systemctl enable --now docker
docker compose up -d --wait firestore
```
The emulator forgets everything when it stops.

### 3. Backend Setup 🐍

Load the squadrons, winches and sample users, then start the API server:
```bash
cd backend
# Adds what is missing and leaves everything else alone
uv run python seed.py database/seed.json

# Start the API server
uv run uvicorn main:app
```
*(A `503 Service Unavailable` error means the API cannot reach the emulator. Check that it is running.)*

The interactive API documentation will be available at: **[http://127.0.0.1:8000/docs#/](http://127.0.0.1:8000/docs#/)**

The backend tests use the emulator too, in a project of their own, so your local data is safe:
```bash
uv pip install -r requirements-dev.txt
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 uv run pytest
```

How the data is laid out is in [ADR 0004](docs/adr/0004-firestore.md).

### 4. Frontend Setup 💻

In a new terminal window, install dependencies and start the Vite development server:
```bash
cd vikingwinch-frontend
npm install
npm run dev
```

The application will be accessible at the local URL provided by Vite (typically `http://localhost:5173`).
