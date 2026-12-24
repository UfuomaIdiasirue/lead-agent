export type BusinessModel =
  | 'b2b' | 'b2c' | 'c2c' | 'b2b2c' | 'c2b' | 'd2c' | 'p2p' | 'b2g' | 'g2b'
  | 'marketplace' | 'saas' | 'mixed';

export const BUSINESS_MODELS: { value: BusinessModel; label: string }[] = [
  { value: 'b2b', label: 'B2B — sell to businesses' },
  { value: 'b2c', label: 'B2C — sell to consumers' },
  { value: 'saas', label: 'SaaS / software subscription' },
  { value: 'marketplace', label: 'Marketplace' },
  { value: 'd2c', label: 'D2C — direct to consumer' },
  { value: 'c2c', label: 'C2C — consumer to consumer' },
  { value: 'b2b2c', label: 'B2B2C' },
  { value: 'c2b', label: 'C2B' },
  { value: 'p2p', label: 'P2P — peer to peer' },
  { value: 'b2g', label: 'B2G — sell to government' },
  { value: 'g2b', label: 'G2B — government to business' },
  { value: 'mixed', label: 'Mixed / not sure yet' },
];

export type Role = 'owner' | 'admin' | 'member' | 'viewer';

export interface Profile {
  id: string;
  display_name: string | null;
  email: string | null;
  country: string | null;
  plan: string;
  created_at: string;
  updated_at: string;
}

export interface Workspace {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  business_model: BusinessModel;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface WorkspaceMember {
  id: string;
  workspace_id: string;
  user_id: string;
  role: Role;
  invited_by: string | null;
  joined_at: string;
  profiles?: Pick<Profile, 'display_name' | 'email'> | null;
}

export interface Icp {
  who_uses?: string;
  who_pays?: string;
  who_decides?: string;
  pains?: string;
  geographies?: string;
  notes?: string;
  /** Growth targets/campaigns JSON (lib/growth.ts) — no migration needed. */
  growth?: unknown;
  /** Revenue engine JSON (lib/revenue.ts) — no migration needed. */
  revenue?: unknown;
  /** BestieConnect link JSON (lib/bestieconnect.ts) — no migration needed. */
  bestieconnect?: unknown;
  /** Cross-device sync JSON (lib/syncStore.ts) — no migration needed. */
  sync?: unknown;
}

export interface Business {
  id: string;
  workspace_id: string;
  name: string;
  website_url: string | null;
  description: string | null;
  icp: Icp;
  keywords: string[];
  competitors: string[];
  created_at: string;
  updated_at: string;
}

export type LeadStage =
  | 'new' | 'sent' | 'replied' | 'interested' | 'customer' | 'not_interested';

export const LEAD_STAGES: { value: LeadStage; label: string }[] = [
  { value: 'new', label: 'New' },
  { value: 'sent', label: 'Sent' },
  { value: 'replied', label: 'Replied' },
  { value: 'interested', label: 'Interested' },
  { value: 'customer', label: 'Customer' },
  { value: 'not_interested', label: 'Not interested' },
];

export interface Lead {
  id: string;
  workspace_id: string;
  business_id: string | null;
  kind: 'organisation' | 'person' | 'opportunity';
  name: string;
  website_url: string | null;
  domain: string | null;
  country: string | null;
  industry: string | null;
  classification: string | null;
  stage: LeadStage;
  score: number | null;
  score_breakdown: Record<string, unknown>;
  dedup_key: string | null;
  metadata: Record<string, unknown>;
  source_keys: string[];
  first_seen_at: string;
  last_seen_at: string;
  created_at: string;
  updated_at: string;
}

export type SearchMode =
  | 'customers' | 'users' | 'sellers' | 'partners' | 'conversations'
  | 'emerging' | 'grants' | 'universities' | 'communities'
  | 'grant_givers' | 'bids_tenders' | 'campus_customers' | 'competitor_reviews'
  | 'scholarships' | 'partnerships' | 'data_market' | 'student_research'
  | 'university_boards' | 'embassy_grants' | 'investors' | 'jobs' | 'podcasts' | 'creators' | 'local' | 'events' | 'trending' | 'credits' | 'freelance' | 'signals' | 'ngos' | 'ngo_grants' | 'ngo_donors' | 'ngo_volunteers' | 'ngo_partnerships';

/** DB searches.mode check constraint predates audience modes; map to a
 *  stored value, keep the real mode in plan.mode. Works without SQL. */
export const DB_MODE: Record<SearchMode, string> = {
  customers: 'customers', users: 'users', sellers: 'sellers',
  partners: 'partners', conversations: 'conversations',
  emerging: 'emerging', grants: 'grants',
  universities: 'partners', communities: 'users',
  grant_givers: 'grants', bids_tenders: 'grants',
  campus_customers: 'customers',
  competitor_reviews: 'conversations',
  scholarships: 'grants', partnerships: 'partners', data_market: 'sellers',
  student_research: 'users', university_boards: 'users', embassy_grants: 'grants', investors: 'partners', jobs: 'users', podcasts: 'partners', creators: 'partners', local: 'customers', events: 'partners', trending: 'conversations', credits: 'grants', freelance: 'users', signals: 'customers', ngos: 'partners', ngo_grants: 'grants', ngo_donors: 'partners', ngo_volunteers: 'users', ngo_partnerships: 'partners',
};

export const SEARCH_MODES: { value: SearchMode; label: string }[] = [
  { value: 'customers', label: 'Customers / buyers' },
  { value: 'users', label: 'Users' },
  { value: 'sellers', label: 'Sellers / suppliers' },
  { value: 'partners', label: 'Partners' },
  { value: 'conversations', label: 'Conversations asking for help' },
  { value: 'emerging', label: 'Emerging signals' },
  { value: 'grants', label: 'Grants / opportunities' },
  { value: 'universities', label: 'Universities & schools' },
  { value: 'communities', label: 'Communities' },
  { value: 'grant_givers', label: 'Grant-givers (incl. universities/schools)' },
  { value: 'bids_tenders', label: 'Bids / tenders' },
  { value: 'campus_customers', label: 'Campus customers / users' },
  { value: 'competitor_reviews', label: 'Competitor reviews — unhappy users' },
  { value: 'scholarships', label: 'Scholarships / fellowships' },
  { value: 'partnerships', label: 'Partnerships — partner / distributor / reseller' },
  { value: 'data_market', label: 'Sell data / buy data (legal datasets only)' },
  { value: 'student_research', label: 'Students needing research / survey help (ethical)' },
  { value: 'university_boards', label: 'University ad boards / notices' },
  { value: 'embassy_grants', label: 'Embassy funding / grants' },
  { value: 'investors', label: 'Investors / accelerators' },
  { value: 'jobs', label: 'Job Finder — fresh jobs for you (apply links)' },
  { value: 'podcasts', label: 'Podcast guest finder' },
  { value: 'creators', label: 'Influencer / creator finder' },
  { value: 'local', label: 'Local business finder' },
  { value: 'events', label: 'Webinar / event finder' },
  { value: 'trending', label: 'Trending topics / videos / sounds' },
  { value: 'credits', label: 'Free credits finder' },
  { value: 'freelance', label: 'Freelance platforms — Upwork, Fiverr, Contra, Toptal, Freelancer (fresh public listings)' },
  { value: 'ngos', label: 'NGOs and charities — find organisations' },
  { value: 'ngo_grants', label: 'NGO grants — open funding calls' },
  { value: 'ngo_donors', label: 'NGO donors and funders' },
  { value: 'ngo_volunteers', label: 'NGO volunteers — people ready to help' },
  { value: 'ngo_partnerships', label: 'NGO partnerships — companies and agencies' },
  { value: 'signals', label: 'Buying signals — hiring, funding, new website, bad reviews' },
];

export interface Search {
  id: string;
  workspace_id: string;
  business_id: string | null;
  goal_text: string;
  mode: SearchMode;
  plan: Record<string, unknown>;
  status: 'draft' | 'queued' | 'running' | 'done' | 'failed';
  is_saved: boolean;
  schedule: 'daily' | 'weekly' | null;
  last_run_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Evidence {
  id: string;
  workspace_id: string;
  lead_id: string;
  search_run_id: string | null;
  source_key: string;
  url: string;
  quote: string;
  signal_type: string | null;
  published_at: string | null;
  retrieved_at: string;
}
