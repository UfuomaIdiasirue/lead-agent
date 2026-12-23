/**
 * Clean display of markdown that arrives inside source content (GitHub
 * issues, Dev.to, Lemmy, job posts, evidence quotes). Users should never
 * see raw **, #, * or backticks. Meaning is preserved: bold stays bold
 * (via RichText), bullets become list items, headings become headings.
 * stripMarkdown is the plain-text version for titles, exports and drafts.
 */

export type MdBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'paragraph'; text: string };

/** Inline markdown -> plain text (keeps the words, drops the symbols). */
const ENTITIES: Record<string,string> = { amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' ', mdash:'—', ndash:'–', hellip:'…', rsquo:'’', lsquo:'‘', rdquo:'”', ldquo:'“' };
export function stripHtml(text: string): string {
  return (text ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi,' ')
    .replace(/<style[\s\S]*?<\/style>/gi,' ')
    .replace(/<br\s*\/?>/gi,'\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi,'\n')
    .replace(/<[^>]+>/g,' ')
    .replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n)))
    .replace(/&([a-z]+);/gi,(m,k)=>ENTITIES[k.toLowerCase()] ?? m);
}

export function stripInlineMarkdown(text: string): string {
  return stripHtml(text ?? '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')          // images -> alt text
    .replace(/\[([^\]]+)\]\((?:[^)]*)\)/g, '$1')       // links -> link text
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1')          // reference links
    .replace(/(\*\*|__)(.+?)\1/g, '$2')                 // bold
    .replace(/(\*|_)([^*_]+?)\1/g, '$2')                // italic
    .replace(/~~(.+?)~~/g, '$1')                        // strikethrough
    .replace(/`{1,3}([^`]*)`{1,3}/g, '$1')              // code
    .replace(/\\([\\`*_{}[\]()#+\-.!])/g, '$1')        // escapes
    .replace(/(^|\s)#{1,6}\s*/g, '$1')                // heading marks / hashtags keep the word
    .replace(/\s\*\s/g, ' · ')                        // stray bullet asterisks mid-line
    .replace(/[*`~]/g, '')                              // any remaining raw symbols
    .replace(/\b_{2,}\b/g, ' ')
    .replace(/\s{2,}/g, ' ');
}

/** Whole-text markdown -> clean plain text, bullets as • lines. */
export function stripMarkdown(text: string): string {
  if (!text) return '';
  const lines = stripHtml(text).replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let inFence = false;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^\s*```/.test(line)) { inFence = !inFence; continue; }
    if (inFence) { out.push(line.trim()); continue; }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) continue;      // hr
    if (/^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(line) && line.includes('-')) continue; // table divider
    const heading = line.match(/^\s{0,3}#{1,6}\s*(.+)$/);
    if (heading) { out.push(stripInlineMarkdown(heading[1].trim())); continue; }
    const bullet = line.match(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/);
    if (bullet) { out.push(`• ${stripInlineMarkdown(bullet[1].trim())}`); continue; }
    const quote = line.replace(/^\s*>\s?/, '');
    out.push(stripInlineMarkdown(quote.replace(/\|/g, ' ').trim()));
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** One-line clean version for titles/names/badges. */
export function cleanInline(text: string): string {
  return stripMarkdown(text ?? '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Parse into blocks for RichText rendering (inline marks kept for styling). */
export function parseMarkdownBlocks(text: string): MdBlock[] {
  if (!text?.trim()) return [];
  const blocks: MdBlock[] = [];
  let list: string[] = [];
  let para: string[] = [];
  let inFence = false;
  const flushList = () => { if (list.length) { blocks.push({ type: 'list', items: list }); list = []; } };
  const flushPara = () => {
    const t = para.join(' ').trim();
    if (t) blocks.push({ type: 'paragraph', text: t });
    para = [];
  };
  for (const raw of stripHtml(text).replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    if (/^\s*```/.test(line)) { inFence = !inFence; continue; }
    if (!inFence && /^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { flushList(); flushPara(); continue; }
    const heading = !inFence && line.match(/^\s{0,3}(#{1,6})\s*(.+)$/);
    if (heading) {
      flushList(); flushPara();
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2].trim() });
      continue;
    }
    const bullet = !inFence && line.match(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/);
    if (bullet) { flushPara(); list.push(bullet[1].trim()); continue; }
    if (!line.trim()) { flushList(); flushPara(); continue; }
    flushList();
    para.push(line.replace(/^\s*>\s?/, '').trim());
  }
  flushList(); flushPara();
  return blocks;
}

export interface InlinePart { text: string; bold?: boolean; italic?: boolean; code?: boolean }

/** Split inline markdown into styled parts (bold/italic/code), rest plain. */
export function parseInlineMarkdown(text: string): InlinePart[] {
  const parts: InlinePart[] = [];
  const re = /(\*\*|__)(.+?)\1|(\*|_)([^*_]+?)\3|`([^`]+)`|\[([^\]]+)\]\((?:[^)]*)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push({ text: stripInlineMarkdown(text.slice(last, m.index)) });
    if (m[2] !== undefined) parts.push({ text: stripInlineMarkdown(m[2]), bold: true });
    else if (m[4] !== undefined) parts.push({ text: stripInlineMarkdown(m[4]), italic: true });
    else if (m[5] !== undefined) parts.push({ text: m[5], code: true });
    else if (m[6] !== undefined) parts.push({ text: stripInlineMarkdown(m[6]) });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: stripInlineMarkdown(text.slice(last)) });
  return parts.filter((p) => p.text.length > 0);
}
