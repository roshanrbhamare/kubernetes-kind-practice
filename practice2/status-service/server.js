const express = require('express');
const path = require('path');
const app = express();

const PORT = process.env.PORT || 3002;

app.get(['/', '/status'], (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/api/status', (req, res) => {
  res.json({
    service: 'status-service',
    status: 'ok',
    uptimeSeconds: Math.floor(process.uptime()),
    pod: process.env.HOSTNAME
  });
});

app.listen(PORT, () => console.log(`status-service running on port ${PORT}`));