<div align="center">

<img src="vikingwinch-frontend/src/assets/SkylaunchWinchPixel.png" width="64" alt="Pixel art winch">

# EAGLE

**E**lectronic **A**rchive of **G**round **L**aunch **E**vents

</div>

## Run a test copy on your computer

You need Linux, a Mac, or WSL on Windows.

1. Install [Docker](https://docs.docker.com/get-started/get-docker/), [Node.js](https://nodejs.org/) 22.12 or newer, and [Python](https://www.python.org/downloads/) 3.11 or newer (on Ubuntu, also `python3-venv`).
2. Get the code: `git clone https://github.com/2fts-tech/eagle.git && cd eagle`
3. Make your settings files: `cp .env.example .env && cp vikingwinch-frontend/.env.example vikingwinch-frontend/.env`
4. Ask a maintainer for a test account and the test Clerk keys, and put the keys in those two files.
5. Run `./start.sh`, open <http://localhost:5173> and sign in.

Apart from sign-in, everything runs on your computer, with made-up data. Ctrl+C stops the app and `./stop.sh` stops the database, which then forgets everything.

## How it fits together

```mermaid
flowchart LR
    browser["Browser<br/>(React app)"] -->|"1. signs in"| clerk["Clerk"]
    browser -->|"2. sends /api request with token"| hosting["Firebase Hosting"]
    hosting -->|"3. passes it on"| api["API on Cloud Run<br/>(FastAPI)"]
    api -->|"4. checks token"| clerk
    api -->|"5. reads and writes"| firestore[("Firestore")]
```

The browser never talks to Firestore itself. Every read and write goes through the API, which checks who is asking and what they may see.

| Part | What it does | Online | On your computer |
|---|---|---|---|
| App (`vikingwinch-frontend/`) | The screens. React and TypeScript | Firebase Hosting | Vite, port 5173 |
| API (`backend/`) | The rules and permissions. Python and FastAPI | Cloud Run | uvicorn, port 8000 |
| Database | Winches, launches and people | Firestore | Firestore emulator in Docker, port 8080 |
| Sign-in | Accounts and passwords | Clerk | Clerk, with the test keys |

On your computer there is no Firebase Hosting, so the app calls the API directly.

Inside the code:

- **API:** `backend/domain/` has a folder for each subject, such as `launch`. A request goes router → service → repository. [Diagram and rules](docs/diagrams/backend-domain-diagram.md)
- **App:** `src/app/` puts together the screens from `src/features/`, and both use `src/core/`. [Diagram and rules](docs/diagrams/frontend-feature-diagram.md)
- **Database:** [what is stored where](docs/adr/0004-firestore.md)
- **Sign-in:** [how it works, and every setting](docs/authentication.md)

## Working on the code

While the app is running, the API's own documentation is at <http://localhost:8000/docs>.

Run `./start.sh` once before the tests, and start each of these from the top folder. The backend tests need the database it starts, but keep their data apart from yours.

```bash
# Backend
cd backend
.venv/bin/pip install -r requirements-dev.txt
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 .venv/bin/python -m pytest

# Frontend
cd vikingwinch-frontend
npx vitest run
```
