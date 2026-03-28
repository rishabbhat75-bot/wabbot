import 'dotenv/config';
import http from 'http';
import { WhatsAppBot } from './bot.js';

// ── Validate env ──────────────────────────────────────────────────────────────
const requiredEnv = ['GEMINI_API_KEYS', 'OWNER_NUMBER'];
for (const key of requiredEnv) {
  if (!process.env[key]) {
    console.error(`❌ Missing required environment variable: ${key}`);
    console.error('   Copy .env.example to .env and fill in the values.');
    process.exit(1);
  }
}

const geminiKeys = process.env.GEMINI_API_KEYS
  .split(',')
  .map(k => k.trim())
  .filter(Boolean);

if (geminiKeys.length === 0) {
  console.error('❌ No valid Gemini API keys found in GEMINI_API_KEYS');
  process.exit(1);
}

// ── Start bot ─────────────────────────────────────────────────────────────────
const bot = new WhatsAppBot({
  geminiKeys,
  ownerNumber: process.env.OWNER_NUMBER,
  commandPrefix: process.env.COMMAND_PREFIX || '.ask',
  sessionDir: process.env.SESSION_DIR || './session',
});

bot.start().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});

// ── HTTP health check server (Railway needs a port to be bound) ──────────────
const PORT = parseInt(process.env.PORT || '3000', 10);

const server = http.createServer((req, res) => {
  if (req.url === '/health' || req.url === '/') {
    const status = {
      status: 'running',
      bot: 'WhatsApp AI Bot',
      owner: process.env.OWNER_NUMBER?.slice(-4).padStart(process.env.OWNER_NUMBER.length, '*'),
      geminiKeys: geminiKeys.length,
      uptime: Math.floor(process.uptime()) + 's',
      timestamp: new Date().toISOString(),
    };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(status, null, 2));
  } else {
    res.writeHead(404);
    res.end('Not Found');
  }
});

server.listen(PORT, () => {
  console.log(`[Server] Health check running on port ${PORT}`);
});

// ── Graceful shutdown ─────────────────────────────────────────────────────────
process.on('SIGTERM', () => {
  console.log('\n[Shutdown] Received SIGTERM, shutting down gracefully...');
  server.close(() => process.exit(0));
});

process.on('SIGINT', () => {
  console.log('\n[Shutdown] Received SIGINT, shutting down gracefully...');
  server.close(() => process.exit(0));
});

process.on('uncaughtException', err => {
  console.error('[uncaughtException]', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
});
