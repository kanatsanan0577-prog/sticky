# Deploy the API with YOLO on a Docker host

The Vercel frontend can remain where it is. The NestJS API and YOLO runtime need
to run together in a Docker service because the detector launches Python and
loads a local model file.

This Docker image includes:

- Node.js 24 and the NestJS API
- Python with CPU-only PyTorch and Ultralytics
- `backend/yolo/detect_yolo.py`
- `backend/yolo/best.pt` (trained from `train/runs/small-insect-tiles-10/weights/best.pt`)

The container runs `prisma migrate deploy` before starting the API. Configure
`DATABASE_URL` and `JWT_SECRET` on the Docker host. The Dockerfile sets the
`YOLO_PYTHON`, `YOLO_SCRIPT`, and `YOLO_WEIGHTS` paths to the files inside the
image.

## Render setup

1. Push the contents of this `web/` folder to the GitHub repository connected
   to the app. Keep `Dockerfile`, `backend/`, and `frontend/` at the repository
   root. Include `backend/yolo/best.pt`.
2. In Render, choose **New → Web Service**, connect the repository, and select
   **Docker** as the runtime. Use the repository root as the Docker context and
   `Dockerfile` as the Dockerfile path.
3. Add `DATABASE_URL` using the Neon connection string, and add `JWT_SECRET`.
   Do not add the local Windows Python path from your PC.
4. Deploy. The service runs database migrations on startup. Check its logs for
   `Nest application successfully started`.
5. Copy the service's public `onrender.com` URL. In the Vercel **frontend**
   project, set `NEXT_PUBLIC_API_URL` to that URL and redeploy the frontend.

The old Vercel backend deployment is no longer the API URL to use after the
Docker service is live.
