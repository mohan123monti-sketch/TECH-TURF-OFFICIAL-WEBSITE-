# Tech Turf Production Deployment Guide

## Deployment Model

This repository is production-ready with a single backend service that can:
- serve all API routes under /api
- serve uploaded media under /uploads
- serve frontend static files from frontend/ when NODE_ENV=production (or SERVE_FRONTEND=true)

Recommended production target options:
- Render Web Service (single service deployment)
- Railway service
- VPS + PM2

## Required Environment Variables

Use backend/.env.example as the baseline.

Required:
- PORT: service port (platform-provided in most PaaS)
- NODE_ENV=production
- JWT_SECRET: strong random secret
- DATABASE_URL: path to SQLite DB file on persistent volume (example: /data/database.sqlite)
- CORS_ORIGIN: comma-separated public origins

Optional:
- SERVE_FRONTEND=true
- FRONTEND_BASE_URL=https://your-domain.com (used for dev-style redirects when frontend is separate)
- EMAIL_USER, EMAIL_PASS, GOOGLE_CLIENT_ID
- WORKSPACE_API_KEY: lets the Tech Turf Workspace manage the website (see below)

## Managing The Website From The Workspace

The Workspace app (a separate project) has a "Website Manager" page. It reaches this website only
through the API; the two apps share no database or files.

| Setting | Where | Value |
|---|---|---|
| WORKSPACE_API_KEY | this backend | a random secret, 32+ characters |
| WEBSITE_API_KEY | Workspace backend | the same secret |
| WEBSITE_API_URL | Workspace backend | this backend's address, for example http://localhost:5001 |
| WEBSITE_PUBLIC_URL | Workspace backend | the public site's address, for example http://localhost:3601 |

- The key works only on content, shop, ticket and newsletter routes. Users, settings, backups and
  system commands answer 403 (backend/config/workspace-link.js).
- Each change is recorded in access_logs with the email of the person who made it.
- To switch the link off, empty WORKSPACE_API_KEY and restart. To replace a leaked key, change it in both apps.
- When the two apps run on different servers, WEBSITE_API_URL must use https://, because the key
  travels with every request.
- Changes are stored in this backend's database and uploads folder, so both need persistent storage
  (see "Persistent Storage"). On Vercel they are temporary and edits would be lost.

Page text edited there is stored in the page_content table and put on the page by
frontend/src/js/core/layout.js. The HTML files are not changed, so a deploy does not undo an edit.
If the original text of a page changes in the code, edits made to that text stop applying; the
Website Manager lists them.

## Build And Start Commands

Backend service:
- Build: npm install --prefix backend
- Start: npm start --prefix backend

If deploying as one service (recommended), ensure:
- NODE_ENV=production
- SERVE_FRONTEND=true

## Health Checks

Use:
- GET /health

Expected response:
- success: true
- message: Tech Turf Unified Backend is healthy

## Persistent Storage (SQLite)

SQLite requires persistent disk.

Set DATABASE_URL to a persistent path:
- /data/database.sqlite

Mount/attach persistent storage before first boot.

## Local Production Smoke Test

From repo root:

1. Build frontend CSS (optional if already generated):
- npm run build --prefix frontend

2. Start backend in production mode:
- PowerShell:
  $env:NODE_ENV='production'; $env:SERVE_FRONTEND='true'; npm start --prefix backend

3. Verify:
- http://localhost:5001/ (frontend page)
- http://localhost:5001/health
- http://localhost:5001/api/blog

## PM2 Deployment (VPS)

Example ecosystem usage:
- pm2 start ecosystem.config.js --only TT-Backend

Or run backend only in production:
- pm2 start backend/server.js --name TT-Backend --time

Then configure env in PM2 ecosystem or host environment.

## Post-Deploy Checklist

- /health returns success
- /api/auth/login works
- /api/blog and /api/search respond
- admin page loads (either /admin on unified deployment or frontend host /admin/index.html)
- uploads are writable and served from /uploads (they are always stored in backend/uploads, however the server is started)
- CORS allows only intended domains
- JWT_SECRET is strong and not default

## Naming Policy Guard

Run before release:
- npm run validate:naming

This verifies route/controller/page naming conventions and blocks legacy references.
