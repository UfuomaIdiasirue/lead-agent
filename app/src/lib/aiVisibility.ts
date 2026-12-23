// AI search visibility (GEO/AEO) action plan: plain, copy-paste help to be
// understood and cited by AI answers. No ranking guarantees, no fake proof.
import type { SiteReport } from './analyser';

export interface AiVisibilityPlan {
  titleSuggestions: string[]; metaSuggestions: string[];
  llmsTxt: string; faqSchema: string; jsonLd: string; robotsTxt: string;
  entityChecklist: string[]; contentBriefs: string[];
  comparisonOutline: string[]; profileChecklist: string[];
}
const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
const nameFrom = (r: SiteReport) => (r.title.split(/[|—–-]/)[0].trim() || host(r.url));
const trim = (s: string, n: number) => s.length <= n ? s : `${s.slice(0, n - 1).trim()}…`;

export function buildAiVisibilityPlan(r: SiteReport, competitors: string[] = []): AiVisibilityPlan {
  const name = nameFrom(r); const terms = r.keywords.slice(0, 4);
  const topic = terms.slice(0, 2).join(' ') || 'your product';
  const base = (() => { try { const u = new URL(r.url); return `${u.protocol}//${u.host}`; } catch { return r.url; } })();
  const titleSuggestions = [...new Set([
    trim(`${name} — ${topic} for the people who need it`, 65),
    trim(`${name}: ${r.metaDescription.split('.')[0] || topic}`, 65),
    trim(`What is ${name}? ${topic}, explained plainly`, 65),
  ])];
  const metaSuggestions = [...new Set([
    trim(`${name} helps with ${topic}. See what it does, who it is for, pricing and how to start.`, 170),
    trim(r.metaDescription || `${name} — ${topic}. Clear features, honest limits and a simple way to get started.`, 170),
  ])];
  const llmsTxt = `# ${name}\n\n> ${r.metaDescription || `[One plain sentence: what ${name} does and who it is for.]`}\n\n## Key pages\n- [Home](${base}/): what it is and who it helps\n- [Features](${base}/features): [list the main features]\n- [Pricing](${base}/pricing): [plans or how pricing works]\n- [About](${base}/about): who built it and why\n- [Contact](${base}/contact): how to reach a human\n\n## Facts to keep accurate\n- Category: ${topic}\n- Audience: [who exactly]\n- Limits: [what it does not do]\n`;
  const faqs = [
    [`What is ${name}?`, `[Answer in 2-3 plain sentences using the same words as your homepage.]`],
    [`Who is ${name} for?`, `[Name the exact audience and the problem they have.]`],
    [`How much does ${name} cost?`, `[Real pricing, or how to get a quote. Never invent a price.]`],
    [`How do I get started with ${name}?`, `[The first step, how long it takes, and what happens next.]`],
    [`How is ${name} different?`, `[Honest differences only — no claims you cannot prove.]`],
  ];
  const faqSchema = `<script type="application/ld+json">\n${JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }, null, 2)}\n</script>\n<!-- Only publish this when the same questions and answers are visible on the page. -->`;
  const jsonLd = `<script type="application/ld+json">\n${JSON.stringify({ '@context': 'https://schema.org', '@graph': [
    { '@type': 'Organization', name, url: base, description: r.metaDescription || `[What ${name} does]`, contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', url: `${base}/contact` } },
    { '@type': 'WebSite', name, url: base },
  ] }, null, 2)}\n</script>`;
  const robotsTxt = `User-agent: *\nAllow: /\n\n# AI answer crawlers — allow only if you want to appear in AI answers\nUser-agent: GPTBot\nAllow: /\nUser-agent: ClaudeBot\nAllow: /\nUser-agent: PerplexityBot\nAllow: /\nUser-agent: Google-Extended\nAllow: /\n\nSitemap: ${base}/sitemap.xml\n`;
  return {
    titleSuggestions, metaSuggestions, llmsTxt, faqSchema, jsonLd, robotsTxt,
    entityChecklist: [
      `Use one name everywhere: “${name}” on the site, profiles, GitHub and listings.`,
      'About page: who built it, where, why, and a real contact route.',
      'Contact page and footer: working email or form, response-time expectation.',
      'Same one-sentence description on homepage, llms.txt, and every profile.',
      'Link profiles to each other (site ↔ GitHub ↔ Product Hunt/DevHunt) so AI tools connect them.',
    ],
    contentBriefs: [
      `“What is ${topic}?” — plain definition, who needs it, dated examples with sources.`,
      `“${name} pricing, explained” — real numbers, what is included, what is not.`,
      `“How to choose ${topic}” — honest criteria, including when ${name} is not the fit.`,
      'Original data or lessons from real users (with permission) — the most citation-worthy content.',
      'Glossary page: define your category words the way buyers actually search them.',
    ],
    comparisonOutline: (competitors.length ? competitors : ['[competitor name]']).map((c) =>
      `${name} vs ${c}: who each is for, features side by side, pricing, honest limits of both, switching steps. Only publish claims you can source and date.`),
    profileChecklist: [
      'G2 / Capterra: claim the profile if eligible; invite real users to review — never buy or invent reviews.',
      'Product Hunt + DevHunt: launch listing with the same name, description and screenshots as the site.',
      'GitHub: description, topics, homepage link and a README that says what it is in the first lines.',
      'Directories/communities in your category: consistent name, description and link back to the site.',
      'Re-check this analyser after changes and track the score over time below.',
    ],
  };
}
