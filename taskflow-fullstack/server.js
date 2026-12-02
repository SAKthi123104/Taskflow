const express = require("express");
const path = require("path");
const Database = require("better-sqlite3");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const db = new Database(path.join(__dirname, "taskflow.db"));

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 100),
    description TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'Work' CHECK(category IN ('Work','Design','Personal')),
    priority TEXT NOT NULL DEFAULT 'Medium' CHECK(priority IN ('High','Medium','Low')),
    due TEXT,
    status TEXT NOT NULL DEFAULT 'todo' CHECK(status IN ('todo','active','completed')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

const count = db.prepare("SELECT COUNT(*) AS n FROM tasks").get().n;
if (count === 0) {
  const insert = db.prepare(`
    INSERT INTO tasks (title, description, category, priority, due, status)
    VALUES (@title, @description, @category, @priority, @due, @status)
  `);
  const today = new Date();
  const dateOffset = (n) => {
    const d = new Date(today);
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  };
  const seed = [
    {title:"Finalize homepage design",description:"Review UI feedback and polish the landing page layout.",category:"Design",priority:"High",due:dateOffset(0),status:"active"},
    {title:"Prepare sprint planning notes",description:"Collect team updates and outline goals for the next sprint.",category:"Work",priority:"Medium",due:dateOffset(1),status:"todo"},
    {title:"Send project proposal",description:"Make final edits and share the proposal with the client.",category:"Work",priority:"High",due:dateOffset(2),status:"active"},
    {title:"Update portfolio projects",description:"Add recent work and refresh project descriptions.",category:"Design",priority:"Low",due:dateOffset(4),status:"todo"},
    {title:"Plan weekend activities",description:"List places to visit and things to do.",category:"Personal",priority:"Low",due:dateOffset(6),status:"completed"}
  ];
  const transaction = db.transaction((items) => items.forEach(item => insert.run(item)));
  transaction(seed);
}

app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "public")));

const VALID_STATUS = new Set(["todo", "active", "completed"]);
const VALID_PRIORITY = new Set(["High", "Medium", "Low"]);
const VALID_CATEGORY = new Set(["Work", "Design", "Personal"]);

function validateTask(input, partial = false) {
  const errors = [];
  const out = {};
  const fields = ["title", "description", "category", "priority", "due", "status"];
  for (const key of fields) {
    if (!(key in input)) {
      if (!partial && key === "title") errors.push("Title is required.");
      continue;
    }
    const value = input[key];
    if (key === "title") {
      if (typeof value !== "string" || !value.trim()) errors.push("Title is required.");
      else if (value.trim().length > 100) errors.push("Title must be 100 characters or fewer.");
      else out.title = value.trim();
    } else if (key === "description") {
      if (typeof value !== "string") errors.push("Description must be text.");
      else if (value.length > 2000) errors.push("Description must be 2000 characters or fewer.");
      else out.description = value.trim();
    } else if (key === "category") {
      if (!VALID_CATEGORY.has(value)) errors.push("Category must be Work, Design, or Personal.");
      else out.category = value;
    } else if (key === "priority") {
      if (!VALID_PRIORITY.has(value)) errors.push("Priority must be High, Medium, or Low.");
      else out.priority = value;
    } else if (key === "status") {
      if (!VALID_STATUS.has(value)) errors.push("Status must be todo, active, or completed.");
      else out.status = value;
    } else if (key === "due") {
      if (value === "" || value === null) out.due = null;
      else if (typeof value !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) {
        errors.push("Due date must be a valid YYYY-MM-DD date.");
      } else out.due = value;
    }
  }
  if (errors.length) return { errors };
  if (!partial) {
    out.description ??= "";
    out.category ??= "Work";
    out.priority ??= "Medium";
    out.due ??= null;
    out.status ??= "todo";
  }
  return { data: out };
}

const taskSelect = `
SELECT id, title, description, category, priority, due, status, created_at, updated_at
FROM tasks
`;

app.get("/api/health", (req, res) => res.json({ status: "ok", service: "TaskFlow API" }));

app.get("/api/tasks", (req, res) => {
  const { q = "", status, category } = req.query;
  const where = [];
  const params = {};
  if (q) {
    where.push("(title LIKE @q OR description LIKE @q)");
    params.q = `%${String(q).slice(0, 100)}%`;
  }
  if (status && VALID_STATUS.has(status)) {
    where.push("status = @status");
    params.status = status;
  }
  if (category && VALID_CATEGORY.has(category)) {
    where.push("category = @category");
    params.category = category;
  }
  const sql = taskSelect + (where.length ? ` WHERE ${where.join(" AND ")}` : "") + " ORDER BY CASE WHEN status='completed' THEN 1 ELSE 0 END, CASE WHEN due IS NULL THEN 1 ELSE 0 END, due ASC, id DESC";
  res.json({ tasks: db.prepare(sql).all(params) });
});

app.get("/api/tasks/:id", (req, res) => {
  const task = db.prepare(taskSelect + " WHERE id = ?").get(Number(req.params.id));
  if (!task) return res.status(404).json({ error: "Task not found." });
  res.json({ task });
});

app.post("/api/tasks", (req, res) => {
  const result = validateTask(req.body || {});
  if (result.errors) return res.status(400).json({ error: result.errors.join(" ") });
  const t = result.data;
  const info = db.prepare(`
    INSERT INTO tasks (title, description, category, priority, due, status)
    VALUES (@title, @description, @category, @priority, @due, @status)
  `).run(t);
  const task = db.prepare(taskSelect + " WHERE id = ?").get(info.lastInsertRowid);
  res.status(201).json({ task });
});

app.put("/api/tasks/:id", (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "Invalid task ID." });
  const exists = db.prepare("SELECT id FROM tasks WHERE id = ?").get(id);
  if (!exists) return res.status(404).json({ error: "Task not found." });
  const result = validateTask(req.body || {});
  if (result.errors) return res.status(400).json({ error: result.errors.join(" ") });
  const t = result.data;
  db.prepare(`
    UPDATE tasks SET title=@title, description=@description, category=@category,
      priority=@priority, due=@due, status=@status, updated_at=datetime('now')
    WHERE id=@id
  `).run({ ...t, id });
  res.json({ task: db.prepare(taskSelect + " WHERE id = ?").get(id) });
});

app.patch("/api/tasks/:id/status", (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body || {};
  if (!VALID_STATUS.has(status)) return res.status(400).json({ error: "Invalid task status." });
  const info = db.prepare("UPDATE tasks SET status=?, updated_at=datetime('now') WHERE id=?").run(status, id);
  if (!info.changes) return res.status(404).json({ error: "Task not found." });
  res.json({ task: db.prepare(taskSelect + " WHERE id = ?").get(id) });
});

app.delete("/api/tasks/:id", (req, res) => {
  const info = db.prepare("DELETE FROM tasks WHERE id = ?").run(Number(req.params.id));
  if (!info.changes) return res.status(404).json({ error: "Task not found." });
  res.json({ message: "Task deleted successfully." });
});

app.get("/api/stats", (req, res) => {
  const total = db.prepare("SELECT COUNT(*) AS n FROM tasks").get().n;
  const completed = db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE status='completed'").get().n;
  const active = db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE status='active'").get().n;
  const todo = db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE status='todo'").get().n;
  const overdue = db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE status!='completed' AND due IS NOT NULL AND due < date('now','localtime')").get().n;
  res.json({ total, completed, active, todo, overdue, completionPercent: total ? Math.round(completed / total * 100) : 0 });
});

app.use("/api", (req, res) => res.status(404).json({ error: "API endpoint not found." }));
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: "Unexpected server error." });
});

app.listen(PORT, () => {
  console.log(`TaskFlow is running at http://localhost:${PORT}`);
});
