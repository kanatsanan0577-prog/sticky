# Render settings for the current GitHub layout

In the Render service form, use:

- Root Directory: leave blank (the repository root)
- Dockerfile Path: `docker-deploy/Dockerfile`
- Branch: `main`
- Language: `Docker`

The Docker build context is the repository root. It reads the NestJS source
from the root `backend/` folder and the YOLO script and model from
`docker-deploy/backend/yolo/`.

Add these service environment variables:

- `DATABASE_URL`: Neon PostgreSQL connection string
- `JWT_SECRET`: a long random secret

The Dockerfile installs Python, CPU PyTorch, and Ultralytics, then runs Prisma
migrations before starting NestJS. After Render deploys, set the Vercel
frontend's `NEXT_PUBLIC_API_URL` to this Render service's public URL and
redeploy the frontend.
