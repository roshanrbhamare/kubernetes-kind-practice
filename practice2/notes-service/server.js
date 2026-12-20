const express = require('express');
const path = require('path');
const Redis = require('ioredis');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3001;
const REDIS_HOST = process.env.REDIS_HOST || 'localhost';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

const redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT, maxRetriesPerRequest: 3 });

redis.on('connect', () => console.log(`notes-service connected to Redis at ${REDIS_HOST}:${REDIS_PORT}`));
redis.on('error', (err) => console.error('Redis error:', err.message));

app.get(['/', '/notes'], (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/api/notes', async (req, res) => {
  const notes = await redis.lrange('devpulse:notes', 0, -1);
  res.json({ service: 'notes-service', pod: process.env.HOSTNAME, notes });
});

app.post('/api/notes', async (req, res) => {
  const { text } = req.body;
  if (!text) return res.status(400).json({ error: 'text is required' });
  await redis.rpush('devpulse:notes', text);
  res.status(201).json({ status: 'saved', text, pod: process.env.HOSTNAME });
});

app.listen(PORT, () => console.log(`notes-service running on port ${PORT}`));