// ─────────────────────────────────────────────────────────────
// THINKTANK AI — Backend + AI Server
// ─────────────────────────────────────────────────────────────
require("dotenv").config();

const express = require("express");
const initSqlJs = require("sql.js");
const bcrypt = require("bcryptjs");
const { v4: uuidv4 } = require("uuid");
const path = require("path");
const fs = require("fs");

// Google Gemini AI (optional)
let genAI = null;
let geminiModel = null;
let geminiFallbackModel = null;
const SYSTEM_INSTRUCTION = {
  parts: [{ text: "You are ThinkTank AI, a friendly and knowledgeable study assistant for students. Your job is to: explain concepts clearly with examples, break down complex topics into simple steps, give practice questions when asked, make revision plans, and be encouraging and supportive. Keep responses concise but thorough. Use bullet points and numbered lists for clarity. Focus on the student's subject area." }],
};
try {
  if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "your_gemini_api_key_here") {
    const { GoogleGenerativeAI } = require("@google/generative-ai");
    genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    geminiModel = genAI.getGenerativeModel({ model: "gemini-2.0-flash", systemInstruction: SYSTEM_INSTRUCTION });
    geminiFallbackModel = genAI.getGenerativeModel({ model: "gemini-1.5-flash", systemInstruction: SYSTEM_INSTRUCTION });
    console.log("✓ Gemini AI connected (primary: 2.0-flash, fallback: 1.5-flash)");
  } else {
    console.log("⚠ No GEMINI_API_KEY — using rule-based AI fallback");
  }
} catch (err) {
  console.log("⚠ Gemini AI unavailable:", err.message);
}

const app = express();
const PORT = process.env.PORT || 3000;

// ─── Middleware ───────────────────────────────────────────────
app.use(express.json());
app.use(express.static(path.join(__dirname)));

// Simple token-based sessions stored in memory
const sessions = new Map();

function authMiddleware(req, res, next) {
  const token = req.headers["x-session-token"];
  if (!token || !sessions.has(token)) {
    return res.status(401).json({ error: "Not authenticated" });
  }
  req.session = sessions.get(token);
  next();
}

// ─── Database (sql.js) ──────────────────────────────────────
const DB_PATH = path.join(__dirname, "thinktank.db");
let db;

function saveDB() {
  try {
    const data = db.export();
    fs.writeFileSync(DB_PATH, Buffer.from(data));
  } catch (err) {
    console.error("DB save error:", err.message);
  }
}

// Auto-save every 30 seconds
setInterval(saveDB, 30000);

async function initDB() {
  const SQL = await initSqlJs();
  
  // Load existing DB or create new
  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id         TEXT PRIMARY KEY,
      email      TEXT UNIQUE NOT NULL,
      password   TEXT NOT NULL,
      role       TEXT NOT NULL DEFAULT 'student',
      created_at INTEGER NOT NULL
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS tasks (
      id         TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL,
      text       TEXT NOT NULL,
      done       INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS stats (
      user_id        TEXT PRIMARY KEY,
      minutes_week   INTEGER NOT NULL DEFAULT 0,
      streak         INTEGER NOT NULL DEFAULT 0,
      last_study_day TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    TEXT NOT NULL,
      role       TEXT NOT NULL,
      text       TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS mentor_requests (
      id            TEXT PRIMARY KEY,
      mentor_name   TEXT NOT NULL,
      subject       TEXT,
      from_email    TEXT,
      message       TEXT,
      handled       INTEGER NOT NULL DEFAULT 0,
      response      TEXT,
      response_at   INTEGER,
      created_at    INTEGER NOT NULL
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS activity (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    TEXT NOT NULL,
      text       TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  saveDB();
  console.log("✓ SQLite database ready");
}

// ─── DB Helpers ──────────────────────────────────────────────
function dbGet(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return row;
  }
  stmt.free();
  return null;
}

function dbAll(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

function dbRun(sql, params = []) {
  db.run(sql, params);
}

// ─── Helpers ─────────────────────────────────────────────────
function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function pushActivity(userId, text) {
  dbRun("INSERT INTO activity (user_id, text, created_at) VALUES (?, ?, ?)", [userId, text, Date.now()]);
  const countRow = dbGet("SELECT COUNT(*) as c FROM activity WHERE user_id = ?", [userId]);
  if (countRow && countRow.c > 50) {
    dbRun(`DELETE FROM activity WHERE user_id = ? AND id NOT IN (SELECT id FROM activity WHERE user_id = ? ORDER BY created_at DESC LIMIT 50)`, [userId, userId]);
  }
  saveDB();
}

function ruleBasedAI(msg) {
  const m = msg.toLowerCase();
  if (m.includes("diode")) return "A diode allows current to flow in one direction only. It's like a one-way valve for electricity. Common types include rectifier diodes, LEDs, and Zener diodes. The key concept is the p-n junction — when forward biased (positive to p-side), current flows; when reverse biased, it blocks.";
  if (m.includes("ohm")) return "Ohm's Law states V = IR, where V is voltage (volts), I is current (amps), and R is resistance (ohms). Example: If a 9V battery pushes current through a 3Ω resistor, the current is I = V/R = 9/3 = 3A.";
  if (m.includes("newton")) return "Newton's three laws of motion: 1) An object at rest stays at rest (inertia). 2) Force = mass × acceleration (F=ma). 3) Every action has an equal and opposite reaction. These form the foundation of classical mechanics.";
  if (m.includes("photosynthesis")) return "Photosynthesis is how plants convert light energy into chemical energy. The equation: 6CO₂ + 6H₂O + light → C₆H₁₂O₆ + 6O₂. It has two stages: the light reactions (in thylakoids) and the Calvin cycle (in stroma).";
  if (m.includes("calculus") || m.includes("derivative") || m.includes("integral")) return "Calculus has two main branches: differential (rates of change, derivatives) and integral (accumulation, area under curves). The Fundamental Theorem of Calculus connects them: differentiation and integration are inverse operations.";
  if (m.includes("algebra") || m.includes("equation")) return "Algebra is about finding unknown values using equations. Key concepts: variables, expressions, equations, and inequalities. Example: Solve 2x + 5 = 13 → 2x = 8 → x = 4.";
  if (m.includes("hello") || m.includes("hi ") || m === "hi") return "Hello! 👋 I'm your ThinkTank AI study assistant. Ask me about any subject — physics, math, chemistry, biology, or anything you're studying. I'll explain concepts, give examples, and help you practice!";
  if (m.includes("help")) return "I can help you with:\n• Explaining concepts (physics, math, chemistry, biology, CS)\n• Solving example problems step by step\n• Making quick revision plans\n• Giving practice questions\n\nJust ask a specific question like 'Explain Ohm's Law with an example' or 'Give me 5 practice questions on photosynthesis'.";
  return "I'm your study assistant! Tell me the subject and topic you're working on, and I'll explain concepts, walk through examples, and give you practice questions. Try asking something specific like 'Explain how diodes work' or 'Solve a quadratic equation step by step'.";
}

// ═══════════════════════════════════════════════════════════════
// AUTH ROUTES
// ═══════════════════════════════════════════════════════════════

app.post("/api/auth/signup", (req, res) => {
  const { email, password, role } = req.body;
  if (!email || !email.includes("@")) return res.status(400).json({ error: "Please enter a valid email." });
  if (!password || password.length < 4) return res.status(400).json({ error: "Password must be at least 4 characters." });

  const validRole = role === "mentor" ? "mentor" : "student";
  const existing = dbGet("SELECT id FROM users WHERE email = ?", [email.toLowerCase()]);
  if (existing) return res.status(409).json({ error: "An account with this email already exists." });

  const id = uuidv4();
  const hashed = bcrypt.hashSync(password, 10);
  dbRun("INSERT INTO users (id, email, password, role, created_at) VALUES (?, ?, ?, ?, ?)", [id, email.toLowerCase(), hashed, validRole, Date.now()]);

  if (validRole === "student") {
    dbRun("INSERT INTO stats (user_id, minutes_week, streak) VALUES (?, 0, 0)", [id]);
  }

  const token = uuidv4();
  sessions.set(token, { userId: id, email: email.toLowerCase(), role: validRole, createdAt: Date.now() });
  saveDB();

  res.json({ token, email: email.toLowerCase(), role: validRole });
});

app.post("/api/auth/login", (req, res) => {
  const { email, password, role } = req.body;
  if (!email || !email.includes("@")) return res.status(400).json({ error: "Please enter a valid email." });
  if (!password || password.length < 4) return res.status(400).json({ error: "Password must be at least 4 characters." });

  const selectedRole = role === "mentor" ? "mentor" : "student";
  const user = dbGet("SELECT * FROM users WHERE email = ?", [email.toLowerCase()]);
  if (!user) return res.status(404).json({ error: "No account found for this email. Please sign up." });
  if (!bcrypt.compareSync(password, user.password)) return res.status(401).json({ error: "Wrong password for this account." });
  if (user.role !== selectedRole) return res.status(403).json({ error: `This email is registered as a ${user.role}. Please choose ${user.role} login.` });

  const token = uuidv4();
  sessions.set(token, { userId: user.id, email: user.email, role: user.role, createdAt: Date.now() });

  res.json({ token, email: user.email, role: user.role });
});

app.get("/api/auth/session", authMiddleware, (req, res) => {
  res.json({ email: req.session.email, role: req.session.role });
});

app.post("/api/auth/logout", (req, res) => {
  const token = req.headers["x-session-token"];
  if (token) sessions.delete(token);
  res.json({ ok: true });
});

// ═══════════════════════════════════════════════════════════════
// TASK ROUTES
// ═══════════════════════════════════════════════════════════════

app.get("/api/tasks", authMiddleware, (req, res) => {
  const tasks = dbAll("SELECT id, text, done, created_at as createdAt FROM tasks WHERE user_id = ? ORDER BY created_at DESC", [req.session.userId]);
  res.json(tasks.map(t => ({ ...t, done: !!t.done })));
});

app.post("/api/tasks", authMiddleware, (req, res) => {
  const { text } = req.body;
  if (!text || !text.trim()) return res.status(400).json({ error: "Task text is required." });
  const id = uuidv4();
  dbRun("INSERT INTO tasks (id, user_id, text, done, created_at) VALUES (?, ?, ?, 0, ?)", [id, req.session.userId, text.trim(), Date.now()]);
  pushActivity(req.session.userId, `Added task: ${text.trim()}`);
  res.json({ id, text: text.trim(), done: false });
});

app.patch("/api/tasks/:id", authMiddleware, (req, res) => {
  const { done } = req.body;
  const task = dbGet("SELECT * FROM tasks WHERE id = ? AND user_id = ?", [req.params.id, req.session.userId]);
  if (!task) return res.status(404).json({ error: "Task not found." });

  const newDone = done ? 1 : 0;
  dbRun("UPDATE tasks SET done = ? WHERE id = ?", [newDone, req.params.id]);
  pushActivity(req.session.userId, newDone ? `Completed task: ${task.text}` : `Reopened task: ${task.text}`);
  res.json({ ok: true });
});

app.delete("/api/tasks", authMiddleware, (req, res) => {
  dbRun("DELETE FROM tasks WHERE user_id = ?", [req.session.userId]);
  pushActivity(req.session.userId, "Cleared task list");
  res.json({ ok: true });
});

// ═══════════════════════════════════════════════════════════════
// STATS ROUTES
// ═══════════════════════════════════════════════════════════════

app.get("/api/stats", authMiddleware, (req, res) => {
  let stats = dbGet("SELECT minutes_week, streak, last_study_day FROM stats WHERE user_id = ?", [req.session.userId]);
  if (!stats) {
    dbRun("INSERT INTO stats (user_id, minutes_week, streak) VALUES (?, 0, 0)", [req.session.userId]);
    stats = { minutes_week: 0, streak: 0, last_study_day: null };
  }
  const taskCountRow = dbGet("SELECT COUNT(*) as total FROM tasks WHERE user_id = ?", [req.session.userId]);
  const taskDoneRow = dbGet("SELECT COUNT(*) as done FROM tasks WHERE user_id = ? AND done = 1", [req.session.userId]);
  const recent = dbGet("SELECT text FROM activity WHERE user_id = ? ORDER BY created_at DESC LIMIT 1", [req.session.userId]);

  res.json({
    minutesWeek: stats.minutes_week,
    streak: stats.streak,
    tasksDone: taskDoneRow?.done || 0,
    tasksTotal: taskCountRow?.total || 0,
    recentActivity: recent?.text || "No activity yet.",
  });
});

app.post("/api/stats/log-minutes", authMiddleware, (req, res) => {
  const { minutes } = req.body;
  const n = Number(minutes);
  if (!Number.isFinite(n) || n <= 0) return res.status(400).json({ error: "Enter a valid number of minutes." });

  let stats = dbGet("SELECT * FROM stats WHERE user_id = ?", [req.session.userId]);
  if (!stats) {
    dbRun("INSERT INTO stats (user_id, minutes_week, streak) VALUES (?, 0, 0)", [req.session.userId]);
    stats = { minutes_week: 0, streak: 0, last_study_day: null };
  }

  const newMinutes = stats.minutes_week + Math.floor(n);
  const today = todayKey();
  let newStreak = stats.streak;
  if (stats.last_study_day !== today) {
    newStreak = stats.streak + 1;
  }

  dbRun("UPDATE stats SET minutes_week = ?, streak = ?, last_study_day = ? WHERE user_id = ?", [newMinutes, newStreak, today, req.session.userId]);
  pushActivity(req.session.userId, `Logged ${Math.floor(n)} study minutes`);

  res.json({ minutesWeek: newMinutes, streak: newStreak });
});

// ═══════════════════════════════════════════════════════════════
// CHAT ROUTES
// ═══════════════════════════════════════════════════════════════

app.get("/api/chat", authMiddleware, (req, res) => {
  const messages = dbAll("SELECT role, text, created_at as at FROM chat_messages WHERE user_id = ? ORDER BY created_at ASC LIMIT 200", [req.session.userId]);
  res.json(messages);
});

app.post("/api/chat", authMiddleware, (req, res) => {
  const { role, text } = req.body;
  if (!text) return res.status(400).json({ error: "Message text required." });
  dbRun("INSERT INTO chat_messages (user_id, role, text, created_at) VALUES (?, ?, ?, ?)", [req.session.userId, role || "user", text, Date.now()]);
  saveDB();
  res.json({ ok: true });
});

app.delete("/api/chat", authMiddleware, (req, res) => {
  dbRun("DELETE FROM chat_messages WHERE user_id = ?", [req.session.userId]);
  pushActivity(req.session.userId, "Cleared chat history");
  res.json({ ok: true });
});

// ═══════════════════════════════════════════════════════════════
// AI ROUTE
// ═══════════════════════════════════════════════════════════════

app.post("/api/ai/chat", authMiddleware, async (req, res) => {
  const { message } = req.body;
  if (!message) return res.status(400).json({ error: "Message required." });

  try {
    let reply;
    if (geminiModel) {
      // Try primary model, then fallback model, then rule-based
      try {
        const result = await geminiModel.generateContent(message);
        reply = result.response.text();
      } catch (primaryErr) {
        console.log("Primary model error, trying fallback:", primaryErr.message?.substring(0, 80));
        if (geminiFallbackModel) {
          try {
            // Wait before retrying (rate limit recovery)
            await new Promise(r => setTimeout(r, 2000));
            const result2 = await geminiFallbackModel.generateContent(message);
            reply = result2.response.text();
          } catch (fallbackErr) {
            console.log("Fallback model also failed:", fallbackErr.message?.substring(0, 80));
            reply = ruleBasedAI(message);
          }
        } else {
          reply = ruleBasedAI(message);
        }
      }
    } else {
      reply = ruleBasedAI(message);
    }

    dbRun("INSERT INTO chat_messages (user_id, role, text, created_at) VALUES (?, ?, ?, ?)", [req.session.userId, "user", message, Date.now()]);
    dbRun("INSERT INTO chat_messages (user_id, role, text, created_at) VALUES (?, ?, ?, ?)", [req.session.userId, "ai", reply, Date.now()]);
    pushActivity(req.session.userId, "Asked a question in Chat");

    res.json({ reply });
  } catch (err) {
    console.error("AI error:", err.message);
    const reply = ruleBasedAI(message);
    dbRun("INSERT INTO chat_messages (user_id, role, text, created_at) VALUES (?, ?, ?, ?)", [req.session.userId, "user", message, Date.now()]);
    dbRun("INSERT INTO chat_messages (user_id, role, text, created_at) VALUES (?, ?, ?, ?)", [req.session.userId, "ai", reply, Date.now()]);
    saveDB();
    res.json({ reply, fallback: true });
  }
});

// ═══════════════════════════════════════════════════════════════
// MENTOR ROUTES
// ═══════════════════════════════════════════════════════════════

app.get("/api/mentors/requests", authMiddleware, (req, res) => {
  const requests = dbAll("SELECT * FROM mentor_requests WHERE handled = 0 ORDER BY created_at DESC LIMIT 50");
  res.json(requests.map(r => ({
    id: r.id,
    mentorName: r.mentor_name,
    subject: r.subject,
    fromEmail: r.from_email,
    message: r.message,
    handled: !!r.handled,
    response: r.response,
    responseAt: r.response_at,
    at: r.created_at,
  })));
});

app.post("/api/mentors/requests", authMiddleware, (req, res) => {
  const { mentorName, subject, message } = req.body;
  if (!mentorName) return res.status(400).json({ error: "Mentor name required." });

  const id = uuidv4();
  dbRun("INSERT INTO mentor_requests (id, mentor_name, subject, from_email, message, created_at) VALUES (?, ?, ?, ?, ?, ?)", [id, mentorName, subject || "", req.session.email, message || "", Date.now()]);
  pushActivity(req.session.userId, `Requested mentor: ${mentorName} (${subject || "General"})`);

  res.json({ id });
});

app.patch("/api/mentors/requests/:id", authMiddleware, (req, res) => {
  const { responseText } = req.body;
  const request = dbGet("SELECT * FROM mentor_requests WHERE id = ?", [req.params.id]);
  if (!request) return res.status(404).json({ error: "Request not found." });

  dbRun("UPDATE mentor_requests SET handled = 1, response = ?, response_at = ? WHERE id = ?", [responseText || "", Date.now(), req.params.id]);
  pushActivity(req.session.userId, "Responded to mentor request");
  saveDB();

  res.json({ ok: true });
});

// ─── Catch-all: serve index.html ─────────────────────────────
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

// ─── Start ────────────────────────────────────────────────────
initDB().then(() => {
  app.listen(PORT, () => {
    console.log(`\n🚀 ThinkTank AI server running at http://localhost:${PORT}\n`);
  });
}).catch(err => {
  console.error("Failed to start:", err);
  process.exit(1);
});

// Save DB on exit
process.on("SIGINT", () => { saveDB(); process.exit(0); });
process.on("SIGTERM", () => { saveDB(); process.exit(0); });
