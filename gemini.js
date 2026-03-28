import { GoogleGenerativeAI } from '@google/generative-ai';

// Model hierarchy: fast → capable → most capable
const MODELS = {
  flash: 'gemini-2.5-flash-preview-05-20',
  pro: 'gemini-2.5-pro-preview-05-06',
  flash15: 'gemini-1.5-flash',
};

// Keywords/patterns that signal a harder task needing a stronger model
const PRO_TRIGGERS = [
  /\b(code|program|algorithm|debug|fix|refactor|implement|build|create.*app|develop)\b/i,
  /\b(math|calculus|equation|proof|theorem|integral|derivative|statistics|probability)\b/i,
  /\b(analyze|analyse|research|deep dive|comprehensive|detailed|thorough|explain.*complex)\b/i,
  /\b(write.*essay|write.*report|write.*paper|academic|thesis|dissertation)\b/i,
  /\b(compare.*vs|pros.*cons|trade.?off|architecture|design.*system)\b/i,
  /\b(translate.*\d+|summarize.*long|extract.*from)\b/i,
  /```[\s\S]{200,}/,  // long code blocks
];

function selectModel(prompt) {
  const isComplex = PRO_TRIGGERS.some(re => re.test(prompt));
  if (isComplex) {
    return { model: MODELS.pro, reason: '🧠 Using Gemini 2.5 Pro (complex task detected)' };
  }
  return { model: MODELS.flash, reason: '⚡ Using Gemini 2.5 Flash' };
}

class GeminiManager {
  constructor(apiKeys) {
    if (!apiKeys || apiKeys.length === 0) {
      throw new Error('No Gemini API keys provided');
    }
    this.keys = apiKeys;
    this.currentKeyIndex = 0;
    this.exhaustedKeys = new Set();
    this.clients = apiKeys.map(key => new GoogleGenerativeAI(key));
    console.log(`[Gemini] Loaded ${apiKeys.length} API key(s)`);
  }

  getCurrentClient() {
    return this.clients[this.currentKeyIndex];
  }

  rotateKey() {
    const prevIndex = this.currentKeyIndex;
    this.exhaustedKeys.add(this.currentKeyIndex);

    // Find next non-exhausted key
    for (let i = 0; i < this.keys.length; i++) {
      const nextIndex = (prevIndex + 1 + i) % this.keys.length;
      if (!this.exhaustedKeys.has(nextIndex)) {
        this.currentKeyIndex = nextIndex;
        console.log(`[Gemini] Rotated from key #${prevIndex + 1} to key #${nextIndex + 1}`);
        return true;
      }
    }

    // Reset all keys (maybe quota refreshed)
    console.log('[Gemini] All keys exhausted, resetting rotation...');
    this.exhaustedKeys.clear();
    this.currentKeyIndex = (prevIndex + 1) % this.keys.length;
    return false;
  }

  isQuotaError(error) {
    const msg = error?.message?.toLowerCase() || '';
    return (
      msg.includes('quota') ||
      msg.includes('rate limit') ||
      msg.includes('resource exhausted') ||
      msg.includes('too many requests') ||
      error?.status === 429 ||
      error?.code === 429
    );
  }

  async generateStream(prompt, onChunk, retries = 0) {
    const maxRetries = this.keys.length * 2;
    if (retries > maxRetries) {
      throw new Error('All Gemini API keys are exhausted. Please try again later.');
    }

    const { model: modelName, reason } = selectModel(prompt);

    try {
      const client = this.getCurrentClient();
      const model = client.getGenerativeModel({
        model: modelName,
        generationConfig: {
          temperature: 0.7,
          topP: 0.9,
          maxOutputTokens: 8192,
        },
      });

      const result = await model.generateContentStream(prompt);
      return { stream: result.stream, modelInfo: reason };
    } catch (error) {
      if (this.isQuotaError(error)) {
        console.warn(`[Gemini] Key #${this.currentKeyIndex + 1} quota hit, rotating...`);
        this.rotateKey();
        return this.generateStream(prompt, onChunk, retries + 1);
      }

      // If pro model fails, fallback to flash
      if (modelName === MODELS.pro) {
        console.warn(`[Gemini] Pro model failed, falling back to Flash: ${error.message}`);
        const client = this.getCurrentClient();
        const fallbackModel = client.getGenerativeModel({ model: MODELS.flash });
        const result = await fallbackModel.generateContentStream(prompt);
        return { stream: result.stream, modelInfo: '⚡ Using Gemini 2.5 Flash (fallback)' };
      }

      throw error;
    }
  }

  getStatus() {
    return {
      totalKeys: this.keys.length,
      activeKeyIndex: this.currentKeyIndex + 1,
      exhaustedCount: this.exhaustedKeys.size,
    };
  }
}

export { GeminiManager, selectModel, MODELS };
