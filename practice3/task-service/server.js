const express = require('express');
const { Pool } = require('pg');
const Redis = require('ioredis');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 4001;
const CACHE_KEY = 'tasks:all';

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || 'taskflow',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres'
});

const redis = new Redis({
  host: process.env.REDIS_HOST || 'localhost',
  port: Number(process.env.REDIS_PORT || 6379),
  password: process.env.REDIS_PASSWORD || undefined,
  maxRetriesPerRequest: 3
});

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS tasks (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      done BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    await redis.ping();
    res.json({ status: 'ok', service: 'task-service', pod: process.env.HOSTNAME });
  } catch (err) {
    res.status(503).json({ status: 'unhealthy', error: err.message });
  }
});

app.get('/api/tasks', async (req, res) => {
  const cached = await redis.get(CACHE_KEY);
  if (cached) {
    return res.json({ source: 'redis-cache', pod: process.env.HOSTNAME, tasks: JSON.parse(cached) });
  }
  const { rows } = await pool.query('SELECT id, title, done FROM tasks ORDER BY id DESC');
  await redis.set(CACHE_KEY, JSON.stringify(rows), 'EX', 30);
  res.json({ source: 'postgresql', pod: process.env.HOSTNAME, tasks: rows });
});

app.post('/api/tasks', async (req, res) => {
  const { title } = req.body;
  if (!title) return res.status(400).json({ error: 'title is required' });
  const { rows } = await pool.query('INSERT INTO tasks (title) VALUES ($1) RETURNING id, title, done', [title]);
  await redis.del(CACHE_KEY);
  res.status(201).json(rows[0]);
});

app.patch('/api/tasks/:id', async (req, res) => {
  const { done } = req.body;
  const { rows } = await pool.query('UPDATE tasks SET done = $1 WHERE id = $2 RETURNING id, title, done', [Boolean(done), req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'not found' });
  await redis.del(CACHE_KEY);
  res.json(rows[0]);
});

app.delete('/api/tasks/:id', async (req, res) => {
  await pool.query('DELETE FROM tasks WHERE id = $1', [req.params.id]);
  await redis.del(CACHE_KEY);
  res.status(204).send();
});

initDb()
  .then(() => app.listen(PORT, () => console.log(`task-service running on port ${PORT}`)))
  .catch((err) => {
    console.error('Failed to init DB:', err.message);
    process.exit(1);
  });