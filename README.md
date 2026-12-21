# MARWAL ERP v4.2.0

Architecture studio ERP — Studio Board, project sheets, stage pipeline, drawing register. Starts empty. Keep one working copy.

## Run
1. `npm install`
2. `npm run dev`
3. http://localhost:5173

Build: `npm run build` · Preview: `npm run preview` · Types: `npm run typecheck`

## Database
SQLite `data/marwal.db` (auto). Turso: `DATABASE_URL` + `DATABASE_AUTH_TOKEN`.
Files: `uploads/` (not persistent on serverless).

## Note
Role switcher = preview, not login. Public link se pehle Vercel
Authentication on + incognito test. PAN/bank tabhi daalein.
