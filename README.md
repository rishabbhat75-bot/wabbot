# 🤖 WhatsApp AI Bot

> WhatsApp bot powered by **Gemini 2.5** with streaming word-by-word responses, API key rotation, and automatic model selection.

---

## ✨ Features

- **`.ask <prompt>`** — Only responds to your command, only from your number
- **Word-by-word streaming** — Edits the same message live as AI generates
- **Auto model selection** — Uses Gemini 2.5 Flash for simple tasks, auto-upgrades to Gemini 2.5 Pro for code, math, essays
- **API key rotation** — Rotates through multiple Gemini API keys when quota is hit
- **WhatsApp formatting** — Bold, italic, code blocks, lists all render natively
- **Baileys QR login** — Scan QR, no Meta Business Account needed
- **Railway ready** — One-click deploy with persistent session storage

---

## 🚀 Quick Start (Local)

### 1. Clone & Install
```bash
git clone <your-repo>
cd whatsapp-ai-bot
npm install
```

### 2. Configure
```bash
cp .env.example .env
```

Edit `.env`:
```env
GEMINI_API_KEYS=key1,key2,key3   # comma-separated keys
OWNER_NUMBER=911234567890         # your number with country code, no +
COMMAND_PREFIX=.ask               # change if you want
```

### 3. Run
```bash
npm start
```

Scan the QR code that appears in terminal with WhatsApp → Linked Devices → Link a Device.

---

## ☁️ Deploy to Railway

### Method 1: GitHub (Recommended)

1. Push this project to a GitHub repo
2. Go to [railway.app](https://railway.app) → New Project → Deploy from GitHub
3. Select your repo
4. Add environment variables in Railway dashboard:
   - `GEMINI_API_KEYS` = your comma-separated keys
   - `OWNER_NUMBER` = your phone number
5. Railway auto-builds and deploys
6. **First run**: Check Railway logs for the QR code, scan it once

> ⚠️ Railway provides persistent volumes — your session is saved between redeploys via the `/app/session` volume mount.

### Method 2: Railway CLI
```bash
npm install -g @railway/cli
railway login
railway init
railway up
railway variables set GEMINI_API_KEYS=key1,key2
railway variables set OWNER_NUMBER=911234567890
```

### Viewing QR Code on Railway
After first deploy, go to: **Railway Dashboard → Your Service → Logs**
The QR code will appear there. Scan it once — session is then saved forever.

---

## 💬 Usage

Send in any WhatsApp chat (personal or group):

```
.ask What is quantum entanglement?
.ask Write a Python script to scrape a website
.ask Solve: ∫(x² + 3x) dx
.ask Translate this to Hindi: The quick brown fox
```

The bot replies to your message and edits it word-by-word as Gemini responds.

---

## 🧠 Model Selection Logic

| Task Type | Model Used |
|-----------|-----------|
| General questions, summaries | Gemini 2.5 Flash ⚡ |
| Code, algorithms, debugging | Gemini 2.5 Pro 🧠 |
| Math, proofs, equations | Gemini 2.5 Pro 🧠 |
| Long essays, research | Gemini 2.5 Pro 🧠 |
| System design, architecture | Gemini 2.5 Pro 🧠 |

---

## 🔑 Getting Gemini API Keys

1. Go to [aistudio.google.com](https://aistudio.google.com)
2. Click "Get API Key" → Create API Key
3. Repeat for as many keys as you want (use different Google accounts)
4. Add all keys comma-separated in `GEMINI_API_KEYS`

---

## 🛠️ Project Structure

```
whatsapp-ai-bot/
├── src/
│   ├── index.js       # Entry point + HTTP health server
│   ├── bot.js         # Baileys WhatsApp client + message handler
│   ├── gemini.js      # Gemini API manager with key rotation + model selection
│   └── formatter.js   # Markdown → WhatsApp formatting converter
├── .env.example       # Environment variable template
├── Dockerfile         # Container for Railway
├── railway.toml       # Railway config with volume mount
└── package.json
```

---

## ⚠️ Notes

- The bot **only responds to your number** (set via `OWNER_NUMBER`)
- WhatsApp message editing has rate limits — the bot throttles edits to ~1 per second
- If Gemini quota is hit on all keys simultaneously, the bot will retry after a cooldown
- Session files are stored in `./session/` — back these up to avoid re-scanning QR
