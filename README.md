# PapiConnect

React / Express / tRPC / Drizzle starter, adapted from the Sandbox web-db-user template.

## Deploy to Render

1. Push this project to a Git provider supported by Render.
2. In Render, choose **New + → Blueprint**, select the repository, and deploy. Render reads `render.yaml` to build and start the web service.
3. Add the environment variables for the features you use under the service's **Environment** settings:
   - `DATABASE_URL`: required for persistent requests and the admin panel; use a MySQL-compatible connection string. Render's managed PostgreSQL is not compatible without changing the database layer.
   - `PAPICONNECT_ADMIN_EMAIL`, `PAPICONNECT_ADMIN_PASSWORD` (at least 16 characters), and `PAPICONNECT_ADMIN_SESSION_SECRET` (at least 32 characters): required for admin sign-in.
   - `MANUS_PROJECT_ID`, `MANUS_JWT_SECRET`, and `MANUS_OAUTH_API_URL`: required for the existing Manus OAuth flow. Set the OAuth callback URL in the provider to `https://<your-render-service>.onrender.com/api/oauth/callback`.
   - `OWNER_OPEN_ID`: optional; identifies the owner account.
4. Redeploy after setting environment variables. The app applies checked-in database migrations at startup. Check `/api/health` on your Render URL for `{"status":"ok"}`.

## Admin panel and private requests

Open `/admin` on the deployed site and sign in with the single admin account configured in Render.

Set `PAPICONNECT_ADMIN_EMAIL`, `PAPICONNECT_ADMIN_PASSWORD` (at least 16 characters), and `PAPICONNECT_ADMIN_SESSION_SECRET` (at least 32 characters) under the service's **Environment** settings. Generate a session secret with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`; do not commit secrets or send them in chat.

Keep `DATABASE_URL` set to a MySQL-compatible database. On startup, the app applies checked-in migrations automatically when this variable is configured.

The request form requires a phone number and 2–5 JPEG, PNG, or WebP photos (up to 4 MB each), and records consent. Selected photos are previewed before submission. Only authenticated admin API routes return those private fields or photos. The public browse page receives only approved profile details and never receives photos or phone numbers.

Admins can approve, reject, or permanently delete requests. Approval publishes only the non-private profile details listed in the form's consent text.

The deployment uses `pnpm build` and `pnpm start`; Render supplies the listening `PORT`.

## Local development

- `pnpm dev`: development server; honors `PORT` (default 3000).
- `pnpm build` / `pnpm start`: build and serve `dist/index.js` and `dist/public/`.
- `pnpm db:migrate`: apply checked-in migrations. `pnpm db:push`: generate and apply new schema changes.
- `pnpm check` / `pnpm test`: types and application tests.

`server/_core/publicConfig.ts` exposes only named public runtime values. Private keys stay server-side.
