import { useEffect, useState } from 'react';
import { cleanInline } from '../lib/markdown';
import { Card, Field } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { requireSupabase } from '../lib/supabase';

export default function PricingPage() {
  const { user } = useAuth();
  const { businesses, current } = useWorkspace();
  const biz = businesses[0];
  const [email, setEmail] = useState('');
  const [business, setBusiness] = useState('');
  const [website, setWebsite] = useState('');
  const [country, setCountry] = useState('');
  const [goal, setGoal] = useState('');
  const [price, setPrice] = useState('');

  // Prefill from the signed-in profile and workspace where available.
  // Only empty fields are filled, so typing is never overwritten.
  useEffect(() => {
    if (user?.email) setEmail((v) => v || user.email!);
    if (biz?.name || current?.name) setBusiness((v) => v || (biz?.name || current?.name || '').replace(/bestieconnect/gi, 'BestieConnect'));
    if (biz?.website_url) setWebsite((v) => v || biz.website_url!);
    if (biz?.icp?.geographies) setCountry((v) => v || biz.icp.geographies!.split(/[,;/]/)[0].trim());
  }, [user?.email, biz?.name, biz?.website_url, biz?.icp?.geographies, current?.name]);
  useEffect(() => {
    if (!user) return;
    let live = true;
    requireSupabase().from('profiles').select('country,email').eq('id', user.id).maybeSingle()
      .then(({ data }) => {
        if (!live || !data) return;
        if (data.country) setCountry(String(data.country));
        if (data.email) setEmail((v) => v || String(data.email));
      }, () => { /* prefill only: the form still works without it */ });
    return () => { live = false; };
  }, [user]);

  const body = encodeURIComponent(
    `Lead Agent early access\nEmail: ${email}\nBusiness: ${business}\nWebsite: ${website}\nCountry: ${country}\nWhat I would search for first: ${goal}\nPrice that would work for me (optional): ${price}`,
  );
  return (
    <div className="space-y-6">
      <header>
        <h1>Pricing</h1>
        <p className="mt-1 max-w-2xl text-sm text-mist-300">
          Free in early access. Nothing charged today. Owner billing setup is in Finish setup; prices stay blank until the owner sets them.
        </p>
      </header>
      <div className="grid gap-4 md:grid-cols-3">
        {[
          ['Early access', 'Free while testing', 'Search, leads, grants, investors, website check and growth targets.'],
          ['Pro', 'Price not set yet', 'Planned: wider web search, scheduled runs and email alerts.'],
          ['Agency', 'Price not set yet', 'Planned: team roles for client work.'],
        ].map(([name, priceText, detail]) => (
          <Card key={cleanInline(name)}>
            <h2 className="font-semibold">{cleanInline(name)}</h2>
            <p className="mt-2 text-xl font-bold text-teal-glow">{priceText}</p>
            <p className="mt-2 text-sm text-mist-300">{cleanInline(detail)}</p>
          </Card>
        ))}
      </div>
      <Card><h2 className="font-semibold">Billing setup</h2><p className="mt-1 text-sm text-mist-300">Plan limits and Flutterwave or Stripe checkout stay off until prices and payment keys are set by the owner.</p><a className="mt-2 inline-block text-sm font-semibold text-teal-glow underline" href="/setup-centre">Open billing setup</a></Card>
      <Card>
        <h2 className="font-semibold">Join the waitlist</h2>
        <p className="mt-1 text-sm text-mist-300">
          Filled in from your profile and workspace where we have it — check it, then
          this opens your email app with a draft. You press send.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Field label="Your email"><input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email" /></Field>
          <Field label="Business name"><input value={business} onChange={(e) => setBusiness(e.target.value)} placeholder="Your business" /></Field>
          <Field label="Website"><input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="Your website" inputMode="url" /></Field>
          <Field label="Country"><input value={country} onChange={(e) => setCountry(e.target.value)} placeholder="Your country" /></Field>
          <Field label="What would you search for first?"><input value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Customers, grants, partners…" /></Field>
          <Field label="Price that would work (optional)"><input value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Leave blank if unsure" /></Field>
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
