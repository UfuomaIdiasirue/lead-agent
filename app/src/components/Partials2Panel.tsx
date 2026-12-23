import { useState } from 'react';
import { Button, Card, Field } from './ui';
import { cleanInline } from '../lib/markdown';
import {
  icsCalendar, parseFeed, feedUrlFor, sitemapDiff, ctrOpportunities, kAnonymityCheck,
  mcpPingPayload, parseMcpTools, alertWebhookPayload, isSafeWebhookUrl, mentionSpike,
  portalRoutes, exportManifest, deletionVerifyChecklist,
} from '../lib/partials2';

function download(name: string, text: string, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  URL.revokeObjectURL(a.href);
}
export default function Partials2Panel() {
  const [topic, setTopic] = useState('');
  const [feed, setFeed] = useState(''); const [feedOut, setFeedOut] = useState<string[]>([]);
  const [before, setBefore] = useState(''); const [after, setAfter] = useState(''); const [diffOut, setDiffOut] = useState('');
  const [seoCsv, setSeoCsv] = useState(''); const [seoOut, setSeoOut] = useState<string[]>([]);
  const [groups, setGroups] = useState('support:12, hr:3'); const [kOut, setKOut] = useState('');
  const [mcpUrl, setMcpUrl] = useState(''); const [mcpOut, setMcpOut] = useState('');
  const [webhook, setWebhook] = useState(''); const [hookOut, setHookOut] = useState('');
  const [spike, setSpike] = useState(''); const [spikeOut, setSpikeOut] = useState('');
  const [deadline, setDeadline] = useState(''); const [title, setTitle] = useState('');

  async function readFeed() {
    try {
      const res = await fetch(feedUrlFor(feed));
      const items = parseFeed(await res.text());
      setFeedOut(items.length ? items.map(i => `${i.title} — ${i.url} (${i.date})`) : ['No feed items read. Paste the feed XML below instead, or check the URL.']);
    } catch { setFeedOut(['Could not fetch that feed directly (site may block browser reads). Paste its XML text and press Read pasted feed.']); }
  }
  function readSeo() {
    const lines = seoCsv.trim().split('\n'); if (lines.length < 2) { setSeoOut(['Paste CSV with header: query,clicks,impressions,position']); return; }
    const head = lines[0].split(',').map(h => h.trim().toLowerCase());
    const rows = lines.slice(1).map(l => { const c = l.split(','); const r: Record<string,string> = {}; head.forEach((h,i)=>r[h]=(c[i]??'').trim()); return r; });
    setSeoOut(ctrOpportunities(rows).map(o => `${o.query}: position ${o.position}, CTR ${o.ctr}% vs typical ${o.expectedCtr}% — ${o.note}`));
  }
  async function testMcp() {
    if (!isSafeWebhookUrl(mcpUrl)) { setMcpOut('Enter your MCP server https URL first.'); return; }
    try {
      const res = await fetch(mcpUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: mcpPingPayload() });
      setMcpOut(parseMcpTools(await res.text()).note);
    } catch { setMcpOut('Could not reach that server from the browser (offline, CORS, or auth). Local connector still works.'); }
  }
  async function sendWebhook() {
    if (!isSafeWebhookUrl(webhook)) { setHookOut('Enter your own https webhook URL.'); return; }
    try {
      const res = await fetch(webhook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: alertWebhookPayload('Lead Agent test alert', 'Monitoring/rival alerts can post here.', new Date().toISOString()) });
      setHookOut(res.ok ? 'Test alert sent to your webhook.' : `Webhook answered ${res.status}. Check its settings.`);
    } catch { setHookOut('Webhook not reachable from browser.'); }
  }
  const manifest = exportManifest([{ name: 'leads.csv', bytes: 0 }, { name: 'activity.csv', bytes: 0 }]);

  return (
    <Card>
      <h2 className="font-semibold">More tools for the remaining partials</h2>
      <p className="mt-1 text-sm text-mist-300">Free/public tools only, no keys. Honest status stays partial where an account or your own server is still needed.</p>

      <div className="mt-5 space-y-6">
        <section>
          <h3 className="font-medium">Opportunity portals — official search routes</h3>
          <div className="mt-2"><Field label="Topic"><input value={topic} onChange={e=>setTopic(e.target.value)} placeholder="e.g. climate startup grant" /></Field></div>
          <ul className="mt-2 space-y-1 text-sm">{portalRoutes(topic).map(r => (
            <li key={r.name}><a className="font-semibold text-teal-glow hover:underline" href={r.url} target="_blank" rel="noreferrer">{r.name}</a> — {r.note}</li>))}
          </ul>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Deadline title"><input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Grant deadline" /></Field>
            <Field label="Deadline date"><input type="date" value={deadline} onChange={e=>setDeadline(e.target.value)} /></Field>
          </div>
          <Button className="mt-2" variant="ghost" onClick={() => deadline && download('lead-agent-deadline.ics', icsCalendar([{title: title||'Deadline', dateISO: deadline}], new Date().toISOString()), 'text/calendar')}>Download calendar reminder (.ics)</Button>
        </section>

        <section>
          <h3 className="font-medium">Feed reader — YouTube, Indie Hackers, blogs</h3>
          <div className="mt-2"><Field label="Feed URL or YouTube channel URL/ID"><input value={feed} onChange={e=>setFeed(e.target.value)} placeholder="https://www.youtube.com/channel/UC…" /></Field></div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="ghost" onClick={readFeed}>Read feed</Button>
            <Button variant="ghost" onClick={() => setFeedOut(parseFeed(feed).map(i => `${i.title} — ${i.url}`))}>Read pasted feed</Button>
          </div>
          <ul className="mt-2 space-y-1 text-sm">{feedOut.map((l,i)=><li key={i}>{cleanInline(l)}</li>)}</ul>
        </section>

        <section>
          <h3 className="font-medium">Rival sitemap change check</h3>
          <div className="mt-2 grid gap-3 md:grid-cols-2">
            <Field label="Old sitemap XML"><textarea rows={3} value={before} onChange={e=>setBefore(e.target.value)} /></Field>
            <Field label="New sitemap XML"><textarea rows={3} value={after} onChange={e=>setAfter(e.target.value)} /></Field>
          </div>
          <Button className="mt-2" variant="ghost" onClick={() => { const d = sitemapDiff(before, after); setDiffOut(`${d.note} New: ${d.added.slice(0,5).join(', ') || 'none'}`); }}>Compare sitemaps</Button>
          {diffOut ? <p className="mt-2 text-sm">{cleanInline(diffOut)}</p> : null}
          <div className="mt-3"><Field label="Mentions: this week, then prior weeks (comma list)"><input value={spike} onChange={e=>setSpike(e.target.value)} placeholder="30, 10, 12, 9" /></Field></div>
          <Button className="mt-2" variant="ghost" onClick={() => { const n = spike.split(',').map(x=>parseFloat(x)||0); setSpikeOut(mentionSpike(n[0]??0, n.slice(1)).note); }}>Check mention spike</Button>
          {spikeOut ? <p className="mt-2 text-sm">{cleanInline(spikeOut)}</p> : null}
        </section>

        <section>
          <h3 className="font-medium">SEO CTR opportunities (paste Search Console CSV)</h3>
          <div className="mt-2"><Field label="CSV: query,clicks,impressions,position"><textarea rows={4} value={seoCsv} onChange={e=>setSeoCsv(e.target.value)} /></Field></div>
          <Button className="mt-2" variant="ghost" onClick={readSeo}>Find CTR opportunities</Button>
          <ul className="mt-2 space-y-1 text-sm">{seoOut.map((l,i)=><li key={i}>{cleanInline(l)}</li>)}</ul>
        </section>

        <section>
          <h3 className="font-medium">Alerts to your own webhook</h3>
          <div className="mt-2"><Field label="Your https webhook URL"><input value={webhook} onChange={e=>setWebhook(e.target.value)} placeholder="https://…" /></Field></div>
          <Button className="mt-2" variant="ghost" onClick={sendWebhook}>Send test alert</Button>
          {hookOut ? <p className="mt-2 text-sm">{cleanInline(hookOut)}</p> : null}
        </section>

        <section>
          <h3 className="font-medium">Anonymised learning safety check</h3>
          <div className="mt-2"><Field label="Groups as label:count"><input value={groups} onChange={e=>setGroups(e.target.value)} /></Field></div>
          <Button className="mt-2" variant="ghost" onClick={() => setKOut(kAnonymityCheck(groups.split(',').map(g => { const [label,count]=g.split(':'); return {label:(label||'').trim(), count:parseFloat(count)||0}; })).note)}>Check group sizes</Button>
          {kOut ? <p className="mt-2 text-sm">{cleanInline(kOut)}</p> : null}
        </section>

        <section>
          <h3 className="font-medium">MCP server tester</h3>
          <div className="mt-2"><Field label="Your MCP server https URL"><input value={mcpUrl} onChange={e=>setMcpUrl(e.target.value)} placeholder="https://your-server/mcp" /></Field></div>
          <Button className="mt-2" variant="ghost" onClick={testMcp}>Test tools/list</Button>
          {mcpOut ? <p className="mt-2 text-sm">{cleanInline(mcpOut)}</p> : null}
        </section>

        <section>
          <h3 className="font-medium">Delete data — verification</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{deletionVerifyChecklist().map(s=><li key={s}>{s}</li>)}</ul>
          <p className="mt-2 text-sm text-mist-400">Export manifest checksum example: {manifest.checksum}. Full account deletion still needs support confirmation.</p>
        </section>
      </div>
    </Card>
  );
}
