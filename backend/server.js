const express = require('express');
const cors = require('cors');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = process.env.PORT || 4000;
const DB_PATH = path.join(__dirname, 'tasks.db');
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-key-change-in-production';

app.use(cors());
app.use(express.json());

const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('SQLite connection error:', err.message);
  } else {
    console.log('Connected to SQLite database at:', DB_PATH);
  }
});

function runQuery(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function getOne(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function getAll(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

async function ensureColumn(table, column, definition) {
  const cols = await getAll(`PRAGMA table_info(${table})`);
  const exists = cols.some((c) => c.name === column);
  if (!exists) {
    await runQuery(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

async function initDB() {
  await runQuery(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL
    )
  `);

  await runQuery(`
    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL,
      text TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      priority TEXT NOT NULL DEFAULT 'Medium',
      due_date TEXT
    )
  `);

  await ensureColumn('tasks', 'priority', "TEXT NOT NULL DEFAULT 'Medium'");
  await ensureColumn('tasks', 'due_date', 'TEXT');
}

initDB().catch((err) => console.error('Init DB error:', err));

const VALID_PRIORITIES = ['Low', 'Medium', 'High'];

function normalizePriority(val, fallback = 'Medium') {
  if (typeof val === 'string') {
    const match = VALID_PRIORITIES.find((p) => p.toLowerCase() === val.trim().toLowerCase());
    if (match) return match;
  }
  return fallback;
}

function normalizeDueDate(val) {
  if (typeof val === 'string' && val.trim() !== '') {
    return val.trim();
  }
  return null;
}

function formatTask(row) {
  return {
    id: row.id,
    username: row.username,
    text: row.text,
    completed: Boolean(row.completed),
    priority: normalizePriority(row.priority, 'Medium'),
    dueDate: row.due_date || '',
  };
}

function createToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'] || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  if (!token) {
    return res.status(401).json({ error: 'Authentication token is missing.' });
  }

  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token.' });
    }
    req.user = decoded;
    next();
  });
}

app.get('/', (req, res) => {
  res.json({ status: 'ok', message: 'Task Manager Backend (SQLite + bcryptjs + JWT) is running!' });
});

app.post('/api/register', async (req, res) => {
  try {
    const { username, password } = req.body;
    const cleanUser = (username || '').trim();

    if (!cleanUser || !(password || '').trim()) {
      return res.status(400).json({ error: 'Please enter both username and password.' });
    }

    const existing = await getOne(
      'SELECT id FROM users WHERE LOWER(username) = LOWER(?)',
      [cleanUser]
    );
    if (existing) {
      return res.status(409).json({ error: 'This username is already taken.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = await runQuery(
      'INSERT INTO users (username, password_hash) VALUES (?, ?)',
      [cleanUser, passwordHash]
    );

    const createdUser = { id: result.lastID, username: cleanUser };
    const token = createToken(createdUser);

    res.status(201).json({ id: createdUser.id, username: createdUser.username, token });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error during registration.' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const cleanUser = (username || '').trim();

    if (!cleanUser || !password) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const user = await getOne(
      'SELECT id, username, password_hash FROM users WHERE LOWER(username) = LOWER(?)',
      [cleanUser]
    );

    if (!user) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const token = createToken({ id: user.id, username: user.username });
    res.json({ id: user.id, username: user.username, token });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error during login.' });
  }
});

app.get('/api/tasks', authenticateToken, async (req, res) => {
  try {
    const rows = await getAll(
      'SELECT id, username, text, completed, priority, due_date FROM tasks WHERE LOWER(username) = LOWER(?) ORDER BY id ASC',
      [req.user.username]
    );

    res.json(rows.map(formatTask));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load tasks.' });
  }
});

app.post('/api/tasks', authenticateToken, async (req, res) => {
  try {
    const { text, priority, dueDate } = req.body;
    if (!(text || '').trim()) {
      return res.status(400).json({ error: 'Task text is required.' });
    }

    const cleanUser = req.user.username;
    const cleanText = text.trim();
    const cleanPriority = normalizePriority(priority, 'Medium');
    const cleanDueDate = normalizeDueDate(dueDate);

    const result = await runQuery(
      'INSERT INTO tasks (username, text, completed, priority, due_date) VALUES (?, ?, 0, ?, ?)',
      [cleanUser, cleanText, cleanPriority, cleanDueDate]
    );

    const created = await getOne(
      'SELECT id, username, text, completed, priority, due_date FROM tasks WHERE id = ?',
      [result.lastID]
    );

    res.status(201).json(formatTask(created));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create task.' });
  }
});

app.put('/api/tasks/:id', authenticateToken, async (req, res) => {
  try {
    const taskId = Number(req.params.id);
    const { text, completed, priority, dueDate } = req.body;

    const existing = await getOne(
      'SELECT id, username, text, completed, priority, due_date FROM tasks WHERE id = ?',
      [taskId]
    );
    if (!existing) {
      return res.status(404).json({ error: 'Task not found.' });
    }

    if (existing.username.toLowerCase() !== req.user.username.toLowerCase()) {
      return res.status(403).json({ error: 'You are not allowed to modify this task.' });
    }

    const nextText =
      typeof text === 'string' && text.trim() !== '' ? text.trim() : existing.text;
    const nextCompleted =
      typeof completed === 'boolean' ? (completed ? 1 : 0) : existing.completed;
    const nextPriority =
      priority !== undefined
        ? normalizePriority(priority, normalizePriority(existing.priority, 'Medium'))
        : normalizePriority(existing.priority, 'Medium');
    const nextDueDate =
      dueDate !== undefined ? normalizeDueDate(dueDate) : existing.due_date;

    await runQuery(
      'UPDATE tasks SET text = ?, completed = ?, priority = ?, due_date = ? WHERE id = ?',
      [nextText, nextCompleted, nextPriority, nextDueDate, taskId]
    );

    const updated = await getOne(
      'SELECT id, username, text, completed, priority, due_date FROM tasks WHERE id = ?',
      [taskId]
    );

    res.json(formatTask(updated));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update task.' });
  }
});

app.delete('/api/tasks/:id', authenticateToken, async (req, res) => {
  try {
    const taskId = Number(req.params.id);
    const existing = await getOne('SELECT id, username FROM tasks WHERE id = ?', [taskId]);

    if (!existing) {
      return res.status(404).json({ error: 'Task not found.' });
    }

    if (existing.username.toLowerCase() !== req.user.username.toLowerCase()) {
      return res.status(403).json({ error: 'You are not allowed to delete this task.' });
    }

    await runQuery('DELETE FROM tasks WHERE id = ?', [taskId]);
    res.json({ deletedId: taskId });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete task.' });
  }
});

app.delete('/api/tasks/completed', authenticateToken, async (req, res) => {
  try {
    await runQuery(
      'DELETE FROM tasks WHERE LOWER(username) = LOWER(?) AND completed = 1',
      [req.user.username]
    );

    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to clear completed tasks.' });
  }
});

app.listen(PORT, () => {
  console.log(`Backend server running at http://localhost:${PORT}`);
});
