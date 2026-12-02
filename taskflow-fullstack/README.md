# TaskFlow — Full-stack Task Management App

A complete task management app using:
- **Frontend:** HTML, CSS, vanilla JavaScript
- **Backend:** Node.js + Express REST API
- **Database:** SQLite (persistent local database)

## Requirements
Install Node.js 18 or newer: https://nodejs.org/

## Run locally
1. Extract the ZIP.
2. Open a terminal / Command Prompt inside the extracted `taskflow-fullstack` folder.
3. Install dependencies:
   ```bash
   npm install
   ```
4. Start the app:
   ```bash
   npm start
   ```
5. Open http://localhost:3000 in your browser.

For development with auto-restart:
```bash
npm run dev
```

## API endpoints
All responses are JSON. Tasks are stored in `taskflow.db`, created automatically on first launch.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Server health check |
| GET | `/api/tasks` | List tasks; optional `?q=...&status=...&category=...` |
| GET | `/api/tasks/:id` | Get one task |
| POST | `/api/tasks` | Create a task |
| PUT | `/api/tasks/:id` | Update a task |
| PATCH | `/api/tasks/:id/status` | Update task status |
| DELETE | `/api/tasks/:id` | Delete a task |
| GET | `/api/stats` | Dashboard statistics |

Example create request:
```json
{
  "title": "Finish project report",
  "description": "Review the final draft",
  "category": "Work",
  "priority": "High",
  "due": "2026-12-10",
  "status": "todo"
}
```

## Notes
- No account/login is included in this starter project.
- SQLite data persists in `taskflow.db` in this folder.
- To reset sample tasks, stop the server and delete `taskflow.db`; it will be recreated with demo tasks next start.
- This is intended as a local/demo project. For public deployment, add authentication, rate limiting, HTTPS, backups, and stricter production configuration.
