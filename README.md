# TrapVision

This repository contains the latest frontend and backend source code.

## Project folders

- `frontend/` — Next.js frontend. Production builds export a static site to `frontend/out/`, including `frontend/out/index.html`.
- `backend/` — NestJS API and Prisma database schema/migrations.

## Run locally

Use separate terminals from this folder:

```powershell
cd frontend
Copy-Item .env.local.example .env.local
npm.cmd install
npm.cmd run dev
```

```powershell
cd backend
Copy-Item .env.example .env
# Set DATABASE_URL in backend/.env to your PostgreSQL connection string.
npm.cmd install
npm.cmd run prisma:generate
npm.cmd run start:dev
```

The frontend uses `NEXT_PUBLIC_API_URL` from `frontend/.env.local`. It defaults to `http://localhost:4000`, which matches the backend's default port.

## Build the frontend `index.html`

```powershell
cd frontend
npm.cmd run build
```

The generated entry page is `frontend/out/index.html`. Keep `frontend/src/app/page.tsx` as the source file; Next.js needs it to build the app.

## Deploy from GitHub

Push this `web/` folder as the GitHub repository contents. For the frontend deployment, set the hosting project's root directory to `frontend` and build command to `npm run build`. The static output directory is `out`.

Deploy `backend/` as a separate Node.js service with root directory `backend`, build command `npm run build`, start command `npm run start`, and environment variables `DATABASE_URL`, `PORT`, `FRONTEND_ORIGIN`, and `JWT_SECRET`. Run `npm run prisma:deploy` as the host's release command. Set database URLs and secrets in the host's environment settings; do not commit `.env` files. Set `NEXT_PUBLIC_API_URL` to the public backend URL when building the frontend.

The insect detection endpoint also needs the YOLO Python runtime, `scripts/detect_yolo.py`, and trained weights. The local defaults point to the sibling `train/` folder in the development workspace. That training folder is not part of this `web/` source package; a cloud backend needs those assets installed and the `YOLO_PYTHON`, `YOLO_SCRIPT`, and `YOLO_WEIGHTS` environment variables set to their deployed paths.

GitHub stores the source and starts deployment workflows; it does not run the NestJS API or provide PostgreSQL by itself.
