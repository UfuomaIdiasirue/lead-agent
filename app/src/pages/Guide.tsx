import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '../components/ui';
import StartWithWebsite from '../components/StartWithWebsite';
import { EXAMPLE_SEARCHES, FIND_CHOICES, GUIDE_FEATURES, START_STEPS } from '../lib/guide';
import { cleanInline } from '../lib/markdown';
import { plural } from '../lib/format';

/** Plain sentence-case text: AI/SaaS/HR casing, never "(s)". */
const plainText = (v: string | null | undefined): string => cleanInline(String(v ?? ''))
  .replace(/\b[be]stieconnect\b/gi, 'BestieConnect')
  .replace(/\bAi\b/g, 'AI').replace(/\bSaa s\b/g, 'SaaS').replace(/\bHr\b/g, 'HR')
  .replace(/(\d+)\s+(\w+)\(s\)/g, (_m, n: string, w: string) => plural(Number(n), w))
  .replace(/\bcloses in 0 days\b/gi, 'closes today');

const WANT_CHOICES = [
  { label: 'I want customers', help: 'Find people who may buy, then approve a message.', to: '/searches' },
  { label: 'I want funding', help: 'Grants, investors, credits and scholarships.', to: '/grants' },
  { label: 'I want a job', help: 'Build a tailored resume for each job, then apply.', to: '/jobs' },
  { label: 'I want my website to bring people', help: 'Check your site and do the top fixes.', to: '/analyser' },
  { label: 'I want to sell better', help: 'Pitch deck, short pitches, quotes and payment links.', to: '/sell' },
  { label: 'I do not know where to start', help: 'Ask in plain words and get one next step.', to: '/copilot' },
];

export default function GuidePage() {
  const [query, setQuery] = useState('');
  const features = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return GUIDE_FEATURES;
    return GUIDE_FEATURES.filter((f) =>
      `${f.name} ${f.plain} ${f.useWhen} ${f.firstStep}`.toLowerCase().includes(q));
  }, [query]);

  return <div className="space-y-6">
    <header>
      <h1>How Lead Agent works</h1>
      <p className="mt-2 max-w-3xl text-mist-300">Lead Agent helps you find people who may buy, apply, fund or hire — then helps you contact them and follow up. It never sends or applies by itself. You approve first.</p>
    </header>
      <StartWithWebsite />
    <Card>
      <h2 className="text-xl font-bold">What do you want to do?</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {WANT_CHOICES.map(c => <Link key={c.label} to={c.to} className="rounded-2xl border border-navy-700 p-4 hover:border-teal-glow">
          <p className="font-bold">{plainText(c.label)}</p><p className="mt-1 text-sm text-mist-300">{plainText(c.help)}</p>
          <p className="mt-2 text-sm font-semibold text-teal-glow">Start here →</p>
        </Link>)}
      </div>
    </Card>
    <Card>
      <h2 className="text-xl font-bold">Start here — 6 simple steps</h2>
      <ol className="mt-4 grid gap-3 md:grid-cols-2">
        {START_STEPS.map(s => <li key={s.title} className="rounded-2xl border border-navy-700 p-4">
          <p className="font-bold">{plainText(s.title)}</p><p className="mt-1 text-sm text-mist-300">{plainText(s.body)}</p>
          <Link className="mt-3 inline-flex min-h-11 items-center font-semibold text-teal-glow hover:underline" to={s.to}>{plainText(s.action)} →</Link>
        </li>)}
      </ol>
    </Card>
    <Card>
      <h2 className="text-xl font-bold">What do you want to find?</h2>
      <p className="mt-1 text-sm text-mist-300">Tap one. Lead Agent runs the search and puts results in the right group.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {FIND_CHOICES.map(c => <Link key={c.mode} to={`/searches?goal=${encodeURIComponent(c.label)}&mode=${c.mode}&autorun=1`} className="rounded-2xl border border-navy-700 p-4 hover:border-teal-glow">
          <p className="font-bold">{plainText(c.label)}</p><p className="mt-1 text-sm text-mist-300">{plainText(c.help)}</p>
          <p className="mt-2 text-sm font-semibold text-teal-glow">Results go to: {c.group} →</p>
        </Link>)}
      </div>
    </Card>
    <Card>
      <h2 className="text-xl font-bold">Example searches you can tap</h2>
      <p className="mt-1 text-sm text-mist-300">Plain examples, including companies posting about burnout and people doing research. Tap one and Lead Agent runs it.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {EXAMPLE_SEARCHES.map(c => <Link key={c.label} to={`/searches?goal=${encodeURIComponent(c.phrase)}&mode=${c.mode}&autorun=1`} className="rounded-2xl border border-navy-700 p-4 hover:border-teal-glow">
          <p className="font-bold">{plainText(c.label)}</p><p className="mt-1 text-sm text-mist-300">Search: “{plainText(c.phrase)}”</p><p className="mt-1 text-sm text-mist-300">{plainText(c.help)}</p>
          <p className="mt-2 text-sm font-semibold text-teal-glow">Run this example · Results: {c.group} →</p>
        </Link>)}
      </div>
    </Card>
    <section>
      <h2 className="text-xl font-bold">Every feature, in plain words ({GUIDE_FEATURES.length})</h2>
      <div className="mt-3">
        <label className="sr-only" htmlFor="guide-search">Search features</label>
        <input id="guide-search" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Search features, e.g. grants, website, invoice..." className="max-w-md" />
      </div>
      {features.length === 0 ? (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-mist-300">No feature matches “{query}”. Try a simpler word, like “money”, “job” or “website”.</p>
          <button type="button" className="min-h-11 font-semibold text-teal-glow hover:underline" onClick={() => setQuery('')}>
            Show every feature again
          </button>
        </div>
      ) : (
        <>
          {query.trim() ? <p className="mt-2 text-sm text-mist-400" aria-live="polite">{`Showing ${features.length} of ${GUIDE_FEATURES.length} features.`}</p> : null}
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {features.map(f => <Card key={f.to}>
              <h3 className="font-bold">{plainText(f.name)}</h3>
              <p className="mt-1 text-sm text-mist-200">{plainText(f.plain)}</p>
              <p className="mt-2 text-sm text-mist-300"><strong>Use it:</strong> {plainText(f.useWhen)}</p>
              <p className="text-sm text-mist-300"><strong>First step:</strong> {plainText(f.firstStep)}</p>
              <Link className="mt-2 inline-flex min-h-11 items-center font-semibold text-teal-glow hover:underline" to={f.to}>Open {plainText(f.name)} →</Link>
            </Card>)}
          </div>
        </>
      )}
    </section>
    <Card><h2 className="font-bold">Sales words in plain English</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-mist-300">
<li><strong>Lead</strong> = a person or company that may buy. Example: HR manager posting about burnout.</li>
<li><strong>Sales pipeline</strong> = follow each lead until they buy or say no.</li>
<li><strong>Pitch deck</strong> = short sales presentation. Example: 7 slides explaining your offer.</li>
<li><strong>Quote</strong> = price you send before payment.</li>
<li><strong>Referral / partner link</strong> = someone shares your link and earns a % from sales.</li>
<li><strong>Campaign</strong> = one selling push. Example: message 20 Lagos schools this week.</li>
<li><strong>Conversion</strong> = lead became a customer. <strong>Revenue</strong> = money earned.</li>
</ul></Card>
    <Card>
      <h2 className="font-bold">Simple rules</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-mist-300">
        <li>Nothing sends, posts or applies without your approval.</li>
        <li>Emails are only used when they were published publicly or given by you.</li>
        <li>Grants and jobs always link to the official page. Check eligibility there.</li>
        <li>No feature guarantees sales, funding, jobs or rankings.</li>
        <li>Delete a workspace: tap the red Delete a workspace button under the workspace menu, or open Settings — it is the first section. Duplicates are first with their counts. Tap Delete workspace, then Yes, delete. Undo or Restore brings it back.</li>
      </ul>
    </Card>
  </div>;
}
