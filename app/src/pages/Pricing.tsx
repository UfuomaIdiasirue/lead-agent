import { useState } from 'react';
import { cleanInline } from '../lib/markdown';
import { Card, Field } from '../components/ui';

export default function PricingPage() {
  const [email, setEmail] = useState('');
  const [goal, setGoal] = useState('');
  const [price, setPrice] = useState('');
  const body = encodeURIComponent(`Lead Agent early access\nEmail: ${email}\nWhat I would search for first: ${goal}\nPrice that would work for me (optional): ${price}`);
  return (
    <div className="space-y-6">
      <header>
        <h1>Pricing</h1>
        <p className="mt-1 max-w-2xl text-sm text-mist-300">
Free in early access. No price set yet, nothing charged today.
        </p>
      </header>
      <div className="grid gap-4 md:grid-cols-3">
        {[
          ['Early access', 'Free while testing', 'Core discovery, leads board, Grant and Opportunity Radar, analyser and growth targets.'],
          ['Pro', 'Price not set yet', 'Planned: server web search, scheduled runs and email alerts once setup is complete.'],
          ['Agency', 'Price not set yet', 'Planned: multiple workspaces and team roles for client work.'],
        ].map(([name, priceText, detail]) => (
          <Card key={cleanInline(name)}>
            <h2 className="font-semibold">{cleanInline(name)}</h2>
            <p className="mt-2 text-xl font-bold text-teal-glow">{priceText}</p>
            <p className="mt-2 text-sm text-mist-300">{cleanInline(detail)}</p>
          </Card>
        ))}
      </div>
      <Card>
        <h2 className="font-semibold">Join the waitlist</h2>
        <p className="mt-1 text-sm text-mist-300">This opens your email app with a draft you can edit. Nothing is sent until you press send there.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Field label="Your email"><input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></Field>
          <Field label="What would you search for first?"><input value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Customers, grants, partners…" /></Field>
          <Field label="Price that would work (optional, you set it)"><input value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Leave blank if unsure" /></Field>
        </div>
        <a href={`mailto:ufuoma@bestieconnect.com?subject=${encodeURIComponent('Lead Agent early access')}&body=${body}`}
          className="mt-4 inline-block rounded-lg bg-teal-500 px-4 py-2 text-sm font-semibold text-navy-950 hover:bg-teal-glow">
          Draft waitlist email
        </a>
        <p className="mt-3 text-xs text-mist-400">Prefer GitHub? <a className="text-teal-glow hover:underline" href="https://github.com/UfuomaIdiasirue/lead-agent/issues" target="_blank" rel="noreferrer">Request early access on GitHub</a>.</p>
      </Card>
    </div>
  );
}
