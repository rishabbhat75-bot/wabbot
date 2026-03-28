/**
 * WhatsApp Text Formatter
 * Converts markdown/AI output to WhatsApp-native formatting
 * WhatsApp supports: *bold*, _italic_, ~strikethrough~, ```code```, > blockquote
 */

export function formatForWhatsApp(text) {
  if (!text) return '';

  let result = text;

  // ── Code blocks (preserve first, process last) ──────────────────────────────
  const codeBlocks = [];
  result = result.replace(/```(\w+)?\n?([\s\S]*?)```/g, (_, lang, code) => {
    const placeholder = `\x00CODE${codeBlocks.length}\x00`;
    codeBlocks.push('```\n' + code.trim() + '\n```');
    return placeholder;
  });

  // Inline code
  const inlineCodes = [];
  result = result.replace(/`([^`\n]+)`/g, (_, code) => {
    const placeholder = `\x00INLINE${inlineCodes.length}\x00`;
    inlineCodes.push('`' + code + '`');
    return placeholder;
  });

  // ── Headers → Bold + Emoji decorators ──────────────────────────────────────
  result = result.replace(/^#{1}\s+(.+)$/gm, '*━━ $1 ━━*');
  result = result.replace(/^#{2}\s+(.+)$/gm, '*▌ $1*');
  result = result.replace(/^#{3}\s+(.+)$/gm, '*› $1*');
  result = result.replace(/^#{4,}\s+(.+)$/gm, '*• $1*');

  // ── Bold and Italic ─────────────────────────────────────────────────────────
  result = result.replace(/\*\*\*(.+?)\*\*\*/g, '*_$1_*');
  result = result.replace(/\*\*(.+?)\*\*/g, '*$1*');
  result = result.replace(/___(.+?)___/g, '*_$1_*');
  result = result.replace(/__(.+?)__/g, '*$1*');
  result = result.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '_$1_'); // single * → italic
  result = result.replace(/(?<!_)_(?!_)(.+?)(?<!_)_(?!_)/g, '_$1_');

  // ── Strikethrough ───────────────────────────────────────────────────────────
  result = result.replace(/~~(.+?)~~/g, '~$1~');

  // ── Horizontal rules ────────────────────────────────────────────────────────
  result = result.replace(/^[-*_]{3,}$/gm, '─────────────────');

  // ── Blockquotes ─────────────────────────────────────────────────────────────
  result = result.replace(/^>\s+(.+)$/gm, '> $1');

  // ── Unordered lists → WhatsApp bullet style ─────────────────────────────────
  result = result.replace(/^[ \t]*[-*+]\s+(.+)$/gm, '  • $1');

  // ── Ordered lists ──────────────────────────────────────────────────────────
  result = result.replace(/^[ \t]*(\d+)\.\s+(.+)$/gm, '  $1. $2');

  // ── Tables → Simple text table ─────────────────────────────────────────────
  result = result.replace(/\|(.+)\|/g, (match) => {
    const cells = match.split('|').filter(c => c.trim() !== '');
    return cells.map(c => c.trim()).join(' │ ');
  });
  result = result.replace(/^[-| :]+$/gm, ''); // Remove separator rows

  // ── Links ──────────────────────────────────────────────────────────────────
  result = result.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)');

  // ── Math-style symbols ─────────────────────────────────────────────────────
  result = result
    .replace(/\$\$([^$]+)\$\$/g, '『$1』')  // display math
    .replace(/\$([^$\n]+)\$/g, '「$1」');    // inline math

  // ── Restore code blocks ────────────────────────────────────────────────────
  result = result.replace(/\x00CODE(\d+)\x00/g, (_, i) => codeBlocks[parseInt(i)]);
  result = result.replace(/\x00INLINE(\d+)\x00/g, (_, i) => inlineCodes[parseInt(i)]);

  // ── Clean up excess blank lines ────────────────────────────────────────────
  result = result.replace(/\n{3,}/g, '\n\n');

  return result.trim();
}

/**
 * Build streaming message with a nice "typing" indicator
 */
export function buildStreamingText(accumulated, isDone = false) {
  const body = formatForWhatsApp(accumulated);
  if (isDone) return body;
  return body + '\n\n_✍️ typing..._';
}

/**
 * Split long text into chunks (WhatsApp max ~65536 chars, but 4000 is safer for editing)
 */
export function splitMessage(text, maxLen = 3800) {
  if (text.length <= maxLen) return [text];

  const chunks = [];
  let remaining = text;
  while (remaining.length > 0) {
    if (remaining.length <= maxLen) {
      chunks.push(remaining);
      break;
    }
    // Try to cut at a paragraph boundary
    let cutAt = remaining.lastIndexOf('\n\n', maxLen);
    if (cutAt < maxLen * 0.5) cutAt = remaining.lastIndexOf('\n', maxLen);
    if (cutAt < maxLen * 0.5) cutAt = maxLen;
    chunks.push(remaining.slice(0, cutAt));
    remaining = remaining.slice(cutAt).trimStart();
  }
  return chunks;
}
