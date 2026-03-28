import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  makeInMemoryStore,
  jidNormalizedUser,
  proto,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import NodeCache from 'node-cache';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import { GeminiManager } from './gemini.js';
import { buildStreamingText, formatForWhatsApp } from './formatter.js';

const logger = pino({
  level: process.env.LOG_LEVEL || 'silent', // suppress Baileys noise
});

const msgRetryCounterCache = new NodeCache();

export class WhatsAppBot {
  constructor({ geminiKeys, ownerNumber, commandPrefix = '.ask', sessionDir = './session' }) {
    this.gemini = new GeminiManager(geminiKeys);
    this.ownerNumber = this.normalizePhone(ownerNumber);
    this.commandPrefix = commandPrefix.toLowerCase();
    this.sessionDir = sessionDir;
    this.sock = null;
    this.store = makeInMemoryStore({ logger });

    // Throttle: prevent editing too fast (WhatsApp rate limits edits)
    this.editInterval = 800; // ms between edits
    this.activeRequests = new Map(); // jid → abort controller
  }

  normalizePhone(phone) {
    return phone.replace(/[^0-9]/g, '');
  }

  isOwner(jid) {
    const number = jid.replace(/[^0-9]/g, '').replace(/@.*$/, '');
    return number === this.ownerNumber;
  }

  isCommand(text) {
    return text?.trim().toLowerCase().startsWith(this.commandPrefix);
  }

  extractPrompt(text) {
    return text.trim().slice(this.commandPrefix.length).trim();
  }

  async start() {
    const { state, saveCreds } = await useMultiFileAuthState(this.sessionDir);
    const { version } = await fetchLatestBaileysVersion();

    console.log(`\n🤖 WhatsApp AI Bot Starting...`);
    console.log(`📱 Owner: ${this.ownerNumber}`);
    console.log(`🔑 Command: ${this.commandPrefix}`);
    console.log(`🤖 Gemini keys: ${this.gemini.keys.length}`);
    console.log(`─────────────────────────────────\n`);

    this.sock = makeWASocket({
      version,
      logger,
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger),
      },
      msgRetryCounterCache,
      generateHighQualityLinkPreview: false,
      syncFullHistory: false,
    });

    this.store.bind(this.sock.ev);

    this.sock.ev.on('creds.update', saveCreds);
    this.sock.ev.on('connection.update', this.handleConnectionUpdate.bind(this));
    this.sock.ev.on('messages.upsert', this.handleMessages.bind(this));
  }

  handleConnectionUpdate({ connection, lastDisconnect, qr }) {
    if (qr) {
      console.log('\n📱 Scan this QR code with WhatsApp:\n');
      qrcode.generate(qr, { small: true });
      console.log('\n');
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const reason = lastDisconnect?.error?.output?.payload?.message;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;

      console.log(`[Connection] Closed. Reason: ${reason || statusCode}`);
      if (shouldReconnect) {
        console.log('[Connection] Reconnecting in 5s...');
        setTimeout(() => this.start(), 5000);
      } else {
        console.log('[Connection] Logged out. Delete session folder and restart.');
        process.exit(1);
      }
    } else if (connection === 'open') {
      console.log('✅ Connected to WhatsApp!\n');
    }
  }

  async handleMessages({ messages, type }) {
    if (type !== 'notify') return;

    for (const msg of messages) {
      if (!msg.message || msg.key.fromMe) continue;

      // Only from owner
      const senderJid = msg.key.remoteJid;
      const senderNumber = msg.key.participant || senderJid;
      if (!this.isOwner(senderNumber) && !this.isOwner(senderJid)) continue;

      const text =
        msg.message?.conversation ||
        msg.message?.extendedTextMessage?.text ||
        msg.message?.imageMessage?.caption ||
        '';

      if (!this.isCommand(text)) continue;

      const prompt = this.extractPrompt(text);
      if (!prompt) {
        await this.sendReply(senderJid, msg.key, '❓ Please provide a prompt after `.ask`');
        return;
      }

      await this.processAskCommand(senderJid, msg, prompt);
    }
  }

  async processAskCommand(jid, originalMsg, prompt) {
    // Cancel any existing request for this chat
    if (this.activeRequests.has(jid)) {
      this.activeRequests.get(jid).abort = true;
    }
    const controller = { abort: false };
    this.activeRequests.set(jid, controller);

    let sentMsgKey = null;
    let accumulated = '';
    let lastEditTime = 0;
    let modelInfo = '';

    try {
      // Send initial "thinking" message
      const sentMsg = await this.sock.sendMessage(jid, {
        text: '🤔 _Thinking..._',
      }, { quoted: originalMsg });
      sentMsgKey = sentMsg?.key;

      const { stream, modelInfo: info } = await this.gemini.generateStream(prompt);
      modelInfo = info;

      // Stream chunks
      for await (const chunk of stream) {
        if (controller.abort) break;

        const chunkText = chunk.text();
        if (!chunkText) continue;
        accumulated += chunkText;

        const now = Date.now();
        if (now - lastEditTime >= this.editInterval) {
          lastEditTime = now;
          const displayText = buildStreamingText(accumulated, false);
          await this.editMessage(jid, sentMsgKey, displayText).catch(() => {});
        }
      }

      if (!controller.abort) {
        // Final message — clean, formatted, no "typing" indicator
        const finalText = formatForWhatsApp(accumulated);
        const footer = `\n\n─────────────────\n_${modelInfo}_`;
        await this.editMessage(jid, sentMsgKey, finalText + footer);
        console.log(`[Bot] Answered prompt (${accumulated.length} chars) for ${jid}`);
      }
    } catch (err) {
      console.error('[Bot] Error:', err.message);
      const errText = `❌ *Error:* ${err.message}\n\n_Try again or check your Gemini API keys._`;
      if (sentMsgKey) {
        await this.editMessage(jid, sentMsgKey, errText).catch(() => {});
      } else {
        await this.sendReply(jid, originalMsg.key, errText).catch(() => {});
      }
    } finally {
      this.activeRequests.delete(jid);
    }
  }

  async editMessage(jid, key, newText) {
    if (!key || !newText) return;
    try {
      await this.sock.sendMessage(jid, {
        edit: key,
        text: newText,
      });
    } catch (err) {
      // If editing fails (old message, etc.), silently fail
      if (!err.message?.includes('not-authorized')) {
        console.warn('[Edit] Failed:', err.message);
      }
    }
  }

  async sendReply(jid, quotedKey, text) {
    await this.sock.sendMessage(jid, { text }, { quoted: { key: quotedKey } });
  }
}
