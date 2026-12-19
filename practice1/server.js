const express = require('express');
const Redis = require('ioredis');
const crypto = require('crypto');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const REDIS_HOST = process.env.REDIS_HOST || 'localhost';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: 3
});

redis.on('connect', () => console.log(`Connected to Redis at ${REDIS_HOST}:${REDIS_PORT}`));
redis.on('error', (err) => console.error('Redis connection error:', err.message));

// Health check endpoint (K8s probes use this)
app.get('/health', async (req, res) => {
  try {
    await redis.ping();
    res.status(200).json({ status: 'healthy', redis: 'connected', pod: process.env.HOSTNAME });
  } catch (err) {
    res.status(503).json({ status: 'unhealthy', redis: 'disconnected' });
  }
});

// Create short URL
app.post('/shorten', async (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'URL is required' });

  const code = crypto.randomBytes(3).toString('hex');
  await redis.hset(`link:${code}`, { url, clicks: 0 });
  res.status(201).json({ code, shortUrl: `/${code}`, originalUrl: url });
});

// Redirect and increment click counter
app.get('/:code', async (req, res) => {
  const data = await redis.hgetall(`link:${req.params.code}`);
  if (!data || !data.url) return res.status(404).json({ error: 'Short URL not found' });

  await redis.hincrby(`link:${req.params.code}`, 'clicks', 1);
  res.redirect(data.url);
});

// View analytics
app.get('/stats/:code', async (req, res) => {
  const data = await redis.hgetall(`link:${req.params.code}`);
  if (!data || !data.url) return res.status(404).json({ error: 'Short URL not found' });

  res.json({ code: req.params.code, url: data.url, clicks: parseInt(data.clicks, 10) });
});

app.listen(PORT, () => console.log(`LinkPulse API running on port ${PORT}`));
