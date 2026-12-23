import { parseInlineMarkdown, parseMarkdownBlocks } from '../lib/markdown';

/**
 * Renders source text (evidence quotes, drafts, notes) with markdown
 * cleaned up: **bold** becomes bold, * bullets become a list, # headings
 * become styled headings. Raw symbols never reach the user.
 */
export default function RichText({ text, className }: { text: string; className?: string }) {
  const blocks = parseMarkdownBlocks(text ?? '');
  if (blocks.length === 0) return null;
  const inline = (t: string) => parseInlineMarkdown(t).map((p, i) =>
    p.bold ? <strong key={i} className="font-semibold text-mist-100">{p.text}</strong>
      : p.italic ? <em key={i}>{p.text}</em>
        : p.code ? <code key={i} className="rounded bg-navy-700 px-1 text-[0.92em]">{p.text}</code>
          : <span key={i}>{p.text}</span>);
  return (
    <div className={className}>
      {blocks.map((b, i) => {
        if (b.type === 'heading') {
          return <p key={i} className="mt-1 font-semibold text-mist-100">{inline(b.text)}</p>;
        }
        if (b.type === 'list') {
          return (
            <ul key={i} className="list-disc space-y-0.5 pl-5">
              {b.items.map((item, j) => <li key={j}>{inline(item)}</li>)}
            </ul>
          );
        }
        return <p key={i}>{inline(b.text)}</p>;
      })}
    </div>
  );
}
