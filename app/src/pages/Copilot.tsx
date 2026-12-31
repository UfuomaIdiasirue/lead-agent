import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import { copilotReply, FEATURE_IDEAS, type CopilotAction, type CopilotReply } from '../lib/copilot';
import { cleanInline } from '../lib/markdown';
import { displayName, plural } from '../lib/format';

/** Plain display: BestieConnect casing, AI/SaaS/HR, never "(s)". */
const plainText = (v: string | null | undefined): string => cleanInline(String(v ?? ''))
  .replace(/\b[be]stieconnect\b/gi, 'BestieConnect')
  .replace(/\bAi\b/g, 'AI').replace(/\bSaa s\b/g, 'SaaS').replace(/\bHr\b/g, 'HR')
  .replace(/(\d+)\s+(\w+)\(s\)/g, (_m, n: string, w: string) => plural(Number(n), w))
  .replace(/\bcloses in 0 days\b/gi, 'closes today');

interface Msg { role: 'you' | 'ai'; text: string; reply?: CopilotReply }

const PROMPTS = [
  'Find customers for my business',
  'Find grants closing soon',
  'Check my website',
  'Draft a message to a lead',
  'What should I do next in my sales pipeline?',
  'Help me set a money target',
  'Explain why a lead got its score',
  'What features should Lead Agent add next?',
];
const FIND_CUSTOMERS_HREF = '/searches?goal=Customers%20who%20may%20buy%20now&mode=customers&autorun=1';

export default function CopilotPage() {
  const { current, businesses } = useWorkspace();
  const navigate = useNavigate();
  const key = `copilot:${current?.id ?? 'none'}`;
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [askError, setAskError] = useState<string | null>(null);
  const answerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    // Workspace switch: clear the old chat before loading this one's.
    setMsgs([]);
    setInput('');
    setNote(null);
    setWorking(null);
    setOpening(null);
    setAskError(null);
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? '[]') as Msg[];
      setMsgs(Array.isArray(saved) ? saved : []);
    } catch {
      setMsgs([]);
      setNote('Your saved chat could not be read, so this chat starts empty. Nothing else was affected.');
    }
    return () => { if (timerRef.current) window.clearTimeout(timerRef.current); };
  }, [key]);

  // The answer must be seen: scroll it into view whenever it appears.
  useEffect(() => {
    if (working || msgs.length) {
      answerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [working, msgs.length]);

  function save(next: Msg[]) {
    try {
      localStorage.setItem(key, JSON.stringify(next.slice(-50)));
    } catch {
      setNote('This browser would not save the chat (private mode?). It will be gone after reload.');
    }
  }

  function ask(q: string) {
    const question = q.trim();
    if (!question) {
      setAskError('Type a question first, or tap one of the questions above.');
      inputRef.current?.focus();
      return;
    }
    if (working) return;
    setAskError(null);
    setNote(null);
    // Show progress immediately, right under the buttons, before answering.
    setWorking(question);
    timerRef.current = window.setTimeout(() => {
      try {
        const reply = copilotReply(question, displayName(current?.name) || 'your business');
        setMsgs((prev) => {
          const next = [...prev, { role: 'you' as const, text: question }, { role: 'ai' as const, text: reply.text, reply }];
          save(next);
          return next;
        });
      } catch {
        setNote('Sorry, that question could not be answered. Try tapping Find customers or Check my website above.');
      } finally {
        setWorking(null);
        setInput('');
      }
    }, 450);
  }

  const website = businesses.find((b) => b.website_url)?.website_url ?? '';
  function actionHref(action: CopilotAction): string {
    // Check-website lands with the saved website already filled in.
    if (action.href === '/analyser' && website) {
      return `/analyser?url=${encodeURIComponent(website)}`;
    }
    return action.href;
  }
  function openAction(action: CopilotAction) {
    setOpening(action.label);
    navigate(actionHref(action));
  }

  function clearChat() {
    setMsgs([]);
    try {
      localStorage.removeItem(key);
      setNote('Chat cleared for this workspace.');
    } catch {
      setNote('Chat cleared on screen, but this browser would not delete the saved copy.');
    }
  }

  async function copyAnswer(text: string) {
    if (!navigator.clipboard?.writeText) {
      setNote('Copy is not available in this browser. Select the answer text and copy by hand.');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setNote('Answer copied.');
    } catch {
      setNote('Copy failed — your browser blocked it. Select the answer text and copy by hand.');
    }
  }

  const latest = [...msgs].reverse().find((m) => m.role === 'ai');

  return (
    <div className="space-y-6">
      <div>
        <h1>Ask Lead Agent AI</h1>
        <p className="mt-1 text-sm text-mist-300">
          Tap a button and something happens straight away: a search starts, your website check opens,
          or an answer appears below. Nothing is sent, posted or applied for without your approval.
        </p>
      </div>

      <Card>
        <h2 className="font-semibold">Do it now</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <button type="button" disabled={!!opening}
            className="min-h-14 rounded-2xl bg-teal-500 px-4 py-3 text-left font-bold text-navy-950 hover:bg-teal-glow disabled:opacity-60"
            onClick={() => openAction({ label: 'Find customers now', href: FIND_CUSTOMERS_HREF, needsApproval: false })}>
            Find customers now
            <span className="block text-sm font-semibold">Search starts straight away. Results land in Leads.</span>
          </button>
          <button type="button" disabled={!!opening}
            className="min-h-14 rounded-2xl border border-teal-500 px-4 py-3 text-left font-bold text-teal-glow hover:bg-teal-950 disabled:opacity-60"
            onClick={() => openAction({ label: 'Check my website', href: '/analyser', needsApproval: false })}>
            Check my website
            <span className="block text-sm font-semibold text-mist-300">
              {website ? `Opens with ${website} filled in. Then press Check my website.` : 'Opens Website check. Paste your website address there.'}
            </span>
          </button>
        </div>
        {opening ? (
          <p className="mt-3 text-sm font-semibold text-teal-glow" role="status" aria-live="polite">
            Opening: {opening}...
          </p>
        ) : null}

        <p className="mt-5 text-sm font-semibold">Or tap a question:</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {PROMPTS.map((p) => (
            <button key={p} type="button" disabled={!!working}
              className="min-h-11 rounded-full border border-slate-600 px-3 py-1 text-sm disabled:opacity-50"
              onClick={() => ask(p)}>
              {working === p ? 'Working...' : p}
            </button>
          ))}
        </div>

        <div ref={answerRef} aria-live="polite">
          {working ? (
            <p className="mt-4 rounded-2xl border border-teal-800 bg-teal-950/40 p-4 text-sm font-semibold text-teal-100" role="status">
              Working on: “{working}” — answer coming right here...
            </p>
          ) : latest ? (
            <div className="mt-4 rounded-2xl border border-teal-800 bg-navy-900 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-teal-glow">Answer</p>
              <p className="mt-1 text-sm text-mist-100">{plainText(latest.text)}</p>
              {latest.reply?.actions.length ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {latest.reply.actions.map((a) => (
                    <button key={a.href + a.label} type="button" disabled={!!opening}
                      className="min-h-12 rounded-xl bg-teal-500 px-4 py-2 font-bold text-navy-950 hover:bg-teal-glow disabled:opacity-60"
                      onClick={() => openAction(a)}>
                      {opening === a.label ? 'Opening...' : `${plainText(a.label)}${a.needsApproval ? ' (you approve first)' : ''} →`}
                    </button>
                  ))}
                </div>
              ) : null}
              <button type="button" className="mt-2 min-h-9 text-sm text-slate-300 underline"
                onClick={() => void copyAnswer(plainText(latest.text))}>
                Copy this answer
              </button>
            </div>
          ) : (
            <p className="mt-4 text-sm text-mist-400">No questions yet. Tap a button above and the result appears here.</p>
          )}
        </div>

        {note ? <p className="mt-3 rounded-lg border border-amber-800 bg-amber-950/40 px-3 py-2 text-sm text-amber-100" aria-live="polite">{note}</p> : null}

        <form className="mt-4 flex gap-2" noValidate onSubmit={(e) => { e.preventDefault(); ask(input); }}>
          <label className="sr-only" htmlFor="copilot-input">Ask Lead Agent AI</label>
          <input id="copilot-input" ref={inputRef} className="min-w-0 flex-1 rounded-lg bg-navy-900 p-3" value={input}
            aria-invalid={!!askError} aria-describedby={askError ? 'copilot-ask-error' : undefined}
            onChange={(e) => { setInput(e.target.value); if (askError) setAskError(null); }}
            placeholder="e.g. find HR managers asking for wellbeing tools" />
          <Button type="submit" disabled={!!working}>{working ? 'Working...' : 'Ask'}</Button>
        </form>
        {askError ? <p id="copilot-ask-error" className="mt-2 text-sm font-semibold text-amber-200" role="alert">{askError}</p> : null}
        <p className="mt-2 text-xs text-mist-400">
          Chat is saved only in this browser, for this workspace{current ? <> ({displayName(current.name)})</> : null}, last 50 messages.
        </p>
        {msgs.length > 0 ? (
          <button type="button" className="mt-1 min-h-11 text-sm text-slate-400 underline" onClick={clearChat}>Clear this chat</button>
        ) : null}
      </Card>

      {msgs.length > 2 ? (
        <Card>
          <h2 className="font-semibold">Earlier in this chat</h2>
          <div className="mt-3 space-y-3">
            {msgs.slice(0, -2).map((m, i) => (
              <div key={i} className={m.role === 'you' ? 'text-right' : 'text-left'}>
                <div className="inline-block max-w-[90%] rounded-2xl bg-navy-800 p-3 text-left text-sm">
                  <b>{m.role === 'you' ? 'You' : 'Lead Agent AI'}:</b> {plainText(m.text)}
                  {m.reply?.actions.map((a) => (
                    <button key={a.href + a.label} type="button" disabled={!!opening}
                      className="mt-2 block min-h-11 rounded-lg bg-teal-800 px-3 py-1.5 font-semibold text-white disabled:opacity-60"
                      onClick={() => openAction(a)}>
                      {plainText(a.label)}{a.needsApproval ? ' (you approve first)' : ''} →
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <Card>
        <h2 className="text-lg font-semibold">Ideas Lead Agent could add next</h2>
        <p className="mt-1 text-sm text-mist-300">Ranked by how much they help you get customers. "Needs setup" means it is not live yet.</p>
        <ol className="mt-3 space-y-2">
          {FEATURE_IDEAS.map((f) => (
            <li key={f.rank} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1"><b>{`${f.rank}. ${plainText(f.name)}`}</b> — {plainText(f.value)} <span className="text-teal-300">[{plainText(f.status)}]</span></span>
              <button type="button" disabled={!!working}
                className="min-h-11 rounded-full border border-slate-600 px-3 py-1 text-sm disabled:opacity-50"
                onClick={() => ask(`What features should we add? Tell me about: ${f.name}`)}>
                Ask about this
              </button>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}
