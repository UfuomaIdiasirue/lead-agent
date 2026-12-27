"use strict";
/* Lead Agent interactive demo.
   Runs entirely in the browser. No network calls.
   All results are SAMPLE / synthetic data, labelled as such in the UI. */

var MODES = {
  customers: {
    label: "customers",
    sources: ["Public web search", "Company websites", "Job boards", "Public communities & classifieds", "GitHub / Hacker News / Stack Exchange"],
    queryTemplates: [
      '"{q}" looking for provider',
      '"{q}" request for proposals',
      '{q} hiring OR programme OR initiative',
      '"{q}" recommendations wanted'
    ],
    samples: [
      { name: "Sample Organisation A", cls: "Active buyer", score: 92,
        evidence: "We are looking for a provider related to {q} this quarter; budget approved, decision this month.",
        source: "Public post (sample)", date: "2 days ago (sample)",
        why: "Explicit request + recency + stated budget signal." },
      { name: "Sample Organisation B", cls: "High-intent buyer", score: 84,
        evidence: "Comparing providers for {q}; asking peers who they use and what it costs.",
        source: "Public forum thread (sample)", date: "5 days ago (sample)",
        why: "Comparison behaviour indicates active evaluation." },
      { name: "Sample Organisation C", cls: "Decision-maker", score: 78,
        evidence: "New programme lead announced; public strategy mentions {q} as a priority area.",
        source: "Organisation website (sample)", date: "1 week ago (sample)",
        why: "Named owner + documented priority; intent inferred, not explicit." },
      { name: "Sample Community D", cls: "Conversation", score: 71,
        evidence: "Members discussing problems that {q} would solve; several asking for recommendations.",
        source: "Public community (sample)", date: "3 days ago (sample)",
        why: "Problem relevance high; buying intent mixed." },
      { name: "Sample Organisation E", cls: "Potential buyer", score: 63,
        evidence: "Hiring for a role connected to {q}; no public request for a provider yet.",
        source: "Job board listing (sample)", date: "2 weeks ago (sample)",
        why: "Activity signal only, labelled potential, not confirmed demand." }
    ]
  },
  grants: {
    label: "grants",
    sources: ["Official funder pages", "Grants.gov / EU Funding & Tenders", "FundsforNGOs / Devex", "VC4A & ecosystem listings", "Public announcements"],
    queryTemplates: [
      '{q} grant call for proposals deadline',
      '{q} funding programme eligibility',
      '{q} innovation fund applications open',
      '{q} recurring grant programme'
    ],
    samples: [
      { name: "Sample Foundation Grant", cls: "Confirmed open call", score: 90,
        evidence: "Applications open for work on {q}; published amount, eligible countries and deadline on the official page.",
        source: "Funder website (sample)", date: "Checked today (sample)",
        why: "Official source + deadline + eligibility match." },
      { name: "Sample Government Programme", cls: "Confirmed open call", score: 83,
        evidence: "Call documents list {q} as a funded theme with selection criteria attached.",
        source: "Official portal (sample)", date: "1 week ago (sample)",
        why: "Strong theme fit; paperwork heavier." },
      { name: "Sample Recurring Fund", cls: "Recurring, inferred window", score: 72,
        evidence: "Funded {q} projects in the last three cycles; next window inferred from history, not yet announced.",
        source: "Past awards list (sample)", date: "Historical pattern (sample)",
        why: "Labelled inferred, never presented as a confirmed call." },
      { name: "Sample Accelerator Grant", cls: "Upcoming call", score: 68,
        evidence: "Programme page announces a future cohort relevant to {q}; dates not yet published.",
        source: "Programme page (sample)", date: "Announced (sample)",
        why: "Officially announced future call; reminder set." }
    ]
  },
  investors: {
    label: "investors",
    sources: ["Investor portfolio pages", "VC4A / OpenVC / Wellfound", "Funding announcements", "Public interviews & theses"],
    queryTemplates: [
      'investors funding {q} startups',
      '{q} angel investor portfolio',
      'impact fund {q} Africa',
      '{q} venture capital thesis'
    ],
    samples: [
      { name: "Sample Impact Fund", cls: "Investor match", score: 88,
        evidence: "Published thesis covers {q}; two recent portfolio companies in adjacent space.",
        source: "Fund website (sample)", date: "Recent activity (sample)",
        why: "Thesis + stage + geography all match public evidence." },
      { name: "Sample Angel Investor", cls: "Investor match", score: 80,
        evidence: "Publicly states interest in {q} and lists relevant early-stage investments.",
        source: "Public profile (sample)", date: "Updated recently (sample)",
        why: "Stated interest; ticket size not published, not guessed." },
      { name: "Sample Corporate VC", cls: "Potential match", score: 69,
        evidence: "Parent company runs programmes connected to {q}; investment arm activity inferred.",
        source: "Company pages (sample)", date: "1 month ago (sample)",
        why: "Inference labelled; needs verification before outreach." },
      { name: "Sample Venture Studio", cls: "Partner-investor", score: 64,
        evidence: "Builds companies in areas including {q}; cohort applications described publicly.",
        source: "Studio website (sample)", date: "Current cohort (sample)",
        why: "Fit depends on founder-stage appetite." }
    ]
  },
  partners: {
    label: "partners",
    sources: ["Public web search", "Directories & associations", "Public communities", "Event & programme pages"],
    queryTemplates: [
      '{q} partnership programme',
      'organisations working on {q} collaborate',
      '{q} distributor OR reseller OR affiliate',
      '{q} community partners'
    ],
    samples: [
      { name: "Sample Association", cls: "Referral partner", score: 86,
        evidence: "Runs a member programme around {q} and publicly invites delivery partners.",
        source: "Association website (sample)", date: "Current (sample)",
        why: "Explicit partner invitation + audience overlap." },
      { name: "Sample Platform", cls: "Channel partner", score: 79,
        evidence: "Marketplace category adjacent to {q}; partner listing process documented.",
        source: "Platform docs (sample)", date: "Current (sample)",
        why: "Distribution fit; commercial terms to verify." },
      { name: "Sample Consultancy", cls: "Delivery partner", score: 73,
        evidence: "Advises clients on {q} and publicly seeks specialist collaborators.",
        source: "Company website (sample)", date: "2 weeks ago (sample)",
        why: "Complementary offer, no direct competition shown." },
      { name: "Sample Community Network", cls: "Community partner", score: 66,
        evidence: "Hosts regular sessions on {q}; sponsorship and speaker routes listed.",
        source: "Community page (sample)", date: "Monthly (sample)",
        why: "Reach and trust; conversion path indirect." }
    ]
  }
};

function esc(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}

function fill(template, q) {
  return template.split("{q}").join(q);
}

function runDemo(event) {
  event.preventDefault();
  var query = document.getElementById("demo-query").value.trim().replace(/\s+/g, " ").slice(0, 140);
  if (query.length < 3) return;
  var modeKey = document.getElementById("demo-mode").value;
  var mode = MODES[modeKey] || MODES.customers;
  var out = document.getElementById("demo-output");

  var queries = mode.queryTemplates.map(function (t) {
    return "<li><code>" + esc(fill(t, query)) + "</code></li>";
  }).join("");
  var sources = mode.sources.map(function (s) {
    return "<li>" + esc(s) + "</li>";
  }).join("");

  var cards = mode.samples.map(function (r) {
    return '<article class="result">' +
      '<p class="score-head"><span class="class-tag">' + esc(r.cls) + '</span>' +
      '<strong class="score">' + r.score + '</strong></p>' +
      "<h3>" + esc(r.name) + "</h3>" +
      "<blockquote>“" + esc(fill(r.evidence, query)) + "”</blockquote>" +
      '<p class="muted small">' + esc(r.source) + ", " + esc(r.date) + "</p>" +
      '<p class="small"><strong>Why this score:</strong> ' + esc(r.why) + "</p>" +
      "</article>";
  }).join("");

  out.innerHTML =
    '<div class="plan"><p><span class="sample-tag">Sample data, not real results</span></p>' +
    "<h3>Search plan for " + esc(mode.label) + ": “" + esc(query) + "”</h3>" +
    "<p><strong>Queries Lead Agent would run</strong></p><ul>" + queries + "</ul>" +
    "<p><strong>Sources it would check</strong></p><ul>" + sources + "</ul>" +
    '<p class="muted small">Live version: opens promising pages, deduplicates, scores evidence, ' +
    "and drafts outreach for your approval. Nothing is sent automatically.</p></div>" +
    '<div class="results">' + cards + "</div>";
}

document.getElementById("demo-form").addEventListener("submit", runDemo);
