/** Social media calendar builder: from the business profile, generate a
 *  day-by-day posting plan the user approves and posts themselves.
 *  Nothing auto-posts. Observance dates are curated 2026-2027 and labelled
 *  verify-before-posting; movable feasts are approximate where noted. */

export type SocialGoal = 'growth' | 'users' | 'sales' | 'trust';
export type PostType = 'tip' | 'quote' | 'story' | 'article' | 'video' | 'question' | 'proof' | 'offer' | 'behind_scenes' | 'observance';

export interface Observance { date: string; name: string; region: string; tieIn: string }

/** Curated: UN days, Nigeria, US, UK, China/Lunar, Jewish, global. */
export const OBSERVANCES: Observance[] = [
  // 2026 remainder + 2027 (fixed-date UN/global)
  ['2026-12-25','Christmas Day','Global','Warm greeting, gratitude, gentle year-end offer'],
  ['2026-12-26','Boxing Day','UK / Nigeria','Thank-you post for customers and team'],
  ['2027-01-01','New Year’s Day','Global','Fresh-start goal post; invite people to set one target'],
  ['2027-01-04','World Braille Day (UN)','UN','Accessibility tip for your product or content'],
  ['2027-01-24','International Day of Education (UN)','UN','Teach one useful thing free'],
  ['2027-01-27','Holocaust Remembrance Day (UN)','UN','Respectful remembrance only — no selling'],
  ['2027-02-04','World Cancer Day','Global','Supportive, factual post; no medical claims'],
  ['2027-02-11','Women and Girls in Science Day (UN)','UN','Spotlight a woman in your field or team'],
  ['2027-02-14','Valentine’s Day','Global','Appreciation post for users, partners or team'],
  ['2027-02-17','Chinese New Year (Lunar)','China / Asia','New-year greeting for Asian audiences; prosperity theme'],
  ['2027-02-20','World Day of Social Justice (UN)','UN','Fair-work or access angle, honestly stated'],
  ['2027-03-08','International Women’s Day','Global','Celebrate women customers, founders or team'],
  ['2027-03-20','International Day of Happiness (UN)','UN','Wellbeing / happy-team angle'],
  ['2027-03-21','World Poetry Day (UN)','UN','Short quote or poem-style post'],
  ['2027-03-22','World Water Day (UN)','UN','Sustainability note if genuinely relevant'],
  ['2027-04-02','World Autism Awareness Day (UN)','UN','Inclusive workplace / product accessibility'],
  ['2027-04-07','World Health Day (UN)','UN','Health and wellbeing tip, no medical claims'],
  ['2027-04-22','Earth Day','Global','One real green practice you follow'],
  ['2027-04-23','World Book Day (UN)','UN','Recommend a book your audience will love'],
  ['2027-04-28','World Day for Safety and Health at Work (UN)','UN','Workplace wellbeing and safety angle'],
  ['2027-05-01','Workers’ Day','Nigeria / Global','Celebrate workers and teams'],
  ['2027-05-03','World Press Freedom Day (UN)','UN','Trust and honest-information angle'],
  ['2027-05-15','International Day of Families (UN)','UN','Family-friendly work angle'],
  ['2027-05-17','World Telecommunication Day (UN)','UN','Digital access / remote work angle'],
  ['2027-05-27','Children’s Day','Nigeria','Celebrate children and families; keep it warm'],
  ['2027-05-29','Democracy Day','Nigeria','Civic, hopeful post — no party politics'],
  ['2027-06-05','World Environment Day (UN)','UN','Environment practice or pledge you can keep'],
  ['2027-06-12','World Day Against Child Labour (UN)','UN','Ethical business stance, respectfully'],
  ['2027-06-19','Juneteenth','US','Respectful US-audience post on freedom and fairness'],
  ['2027-06-20','World Refugee Day (UN)','UN','Welcome and inclusion angle'],
  ['2027-06-21','International Day of Yoga (UN)','UN','Mind-body break tip for busy teams'],
  ['2027-06-27','Micro-, Small and Medium-sized Enterprises Day (UN)','UN','Celebrate small businesses — your customers'],
  ['2027-07-04','Independence Day','US','Greeting for US audience; summer offer if fitting'],
  ['2027-07-15','World Youth Skills Day (UN)','UN','Skills tip for young people'],
  ['2027-07-18','Nelson Mandela International Day (UN)','UN','Service / giving-back post'],
  ['2027-08-12','International Youth Day (UN)','UN','Youth audience spotlight or opportunity'],
  ['2027-08-19','World Humanitarian Day (UN)','UN','Thank helpers and community partners'],
  ['2027-09-08','International Literacy Day (UN)','UN','Reading / learning tip'],
  ['2027-09-21','International Day of Peace (UN)','UN','Calm, hopeful message'],
  ['2027-09-27','World Tourism Day (UN)','UN','Place or travel angle if relevant'],
  ['2027-10-01','Independence Day','Nigeria','Proud Nigerian business post'],
  ['2027-10-01','National Day','China','Greeting for Chinese audience/partners'],
  ['2027-10-05','World Teachers’ Day (UN)','UN','Thank teachers and mentors'],
  ['2027-10-10','World Mental Health Day','Global','Burnout and wellbeing — core angle, supportive tone'],
  ['2027-10-11','International Day of the Girl (UN)','UN','Girls’ education and opportunity'],
  ['2027-10-16','World Food Day (UN)','UN','Food security note if relevant'],
  ['2027-10-24','United Nations Day','UN','Global community / partnership angle'],
  ['2027-10-31','Halloween','US / UK','Light, fun post if it fits your brand'],
  ['2027-11-11','Remembrance Day / Veterans Day','UK / US','Respectful remembrance — no selling'],
  ['2027-11-19','International Men’s Day','Global','Men’s health and wellbeing angle'],
  ['2027-11-20','World Children’s Day (UN)','UN','Children and families angle'],
  ['2027-11-25','International Day to End Violence Against Women (UN)','UN','Supportive stance, share resources'],
  ['2027-11-26','Thanksgiving','US','Gratitude post for US audience'],
  ['2027-12-01','World AIDS Day (UN)','UN','Supportive, factual post'],
  ['2027-12-03','International Day of Persons with Disabilities (UN)','UN','Accessibility commitment'],
  ['2027-12-10','Human Rights Day (UN)','UN','Fairness and dignity at work'],
  ['2027-12-25','Christmas Day','Global','Warm greeting and gratitude'],
  ['2027-12-26','Boxing Day','UK / Nigeria','Thank-you post'],
  // Movable feasts 2027 (approximate — verify locally before posting)
  ['2027-03-10','Ramadan begins (approx.)','Muslim communities','Respectful greeting; lighter posting rhythm'],
  ['2027-04-09','Eid al-Fitr (approx.)','Muslim communities','Eid greeting'],
  ['2027-04-02','Good Friday','Christian communities','Quiet, respectful post'],
  ['2027-04-04','Easter Sunday','Christian communities','Hope and renewal greeting'],
  ['2027-04-22','Passover begins (approx.)','Jewish communities','Respectful greeting for Jewish audience'],
  ['2027-06-16','Eid al-Adha (approx.)','Muslim communities','Eid greeting'],
  ['2027-09-11','Rosh Hashanah (approx.)','Jewish communities','New-year greeting for Jewish audience'],
  ['2027-09-20','Yom Kippur (approx.)','Jewish communities','Respectful, quiet — no selling'],
  ['2027-10-20','Diwali (approx.)','India / Asia','Festival-of-lights greeting'],
  ['2027-12-05','Hanukkah begins (approx.)','Jewish communities','Warm greeting'],
].map(([date, name, region, tieIn]) => ({ date, name, region, tieIn }));

export function observancesBetween(startISO: string, endISO: string): Observance[] {
  return OBSERVANCES.filter((o) => o.date >= startISO && o.date <= endISO)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export interface CalendarPost {
  id: string; date: string; platform: string; type: PostType;
  idea: string; caption: string; pictureBrief: string; hashtags: string[];
  observance?: string; status: 'draft' | 'approved' | 'posted';
}
export interface CalendarOptions {
  goal: SocialGoal; months: 1 | 2 | 6; postsPerWeek: number;
  platforms: string[]; startISO: string;
  businessName: string; description?: string; keywords: string[];
  audience?: string; pains?: string; website?: string;
}

const TYPE_CYCLE: PostType[] = ['tip', 'quote', 'question', 'story', 'video', 'article', 'proof', 'behind_scenes', 'tip', 'offer'];
const GOAL_CTA: Record<SocialGoal, string> = {
  growth: 'Follow us for more like this every week.',
  users: 'Try it free — link in bio.',
  sales: 'See plans and start today — link in bio.',
  trust: 'Tell us what you think in the comments.',
};

function iso(d: Date): string { return d.toISOString().slice(0, 10); }
function tag(s: string): string {
  // Keep the business name's own casing: BestieConnect, not Bestieconnect.
  const t = s.replace(/[^a-zA-Z0-9 ]/g, '').trim().split(/\s+/).map((w) => w[0]?.toUpperCase() + w.slice(1)).join('');
  return t ? `#${t}` : '';
}

export function generateCalendar(o: CalendarOptions): CalendarPost[] {
  const start = new Date(`${o.startISO}T00:00:00Z`);
  const end = new Date(start); end.setUTCMonth(end.getUTCMonth() + o.months);
  const name0 = o.businessName.trim();
  // No keywords: talk about what the business actually does (its own
  // description), never generic "your work".
  const fromDescription = (o.description ?? '').trim().replace(/\.$/, '');
  const fallbackTopic = fromDescription
    ? (fromDescription.length <= 70 ? fromDescription : fromDescription.split(/\s+/).slice(0, 6).join(' '))
    : (name0 || 'what you offer');
  // Keyword guard: short plain phrases only — never keyword-stuffed
  // lists, links, placeholders or another product's name in a post.
  const usableTopic = (k: string) => {
    const t = k.trim().replace(/\.+$/, '');
    return t && t.length <= 40 && t.split(/\s+/).length <= 4
      && !/https?:|www\.|\[|\]|lead[- ]agent|example\.com/i.test(t) ? t : '';
  };
  const topics = [...new Set(o.keywords.map(usableTopic).filter(Boolean))].slice(0, 8);
  if (!topics.length) topics.push(usableTopic(fallbackTopic) || 'a fairer workload');
  const plainPhrase = (v: string | undefined, fallback: string) => {
    let out = (v ?? '').trim().replace(/\s+/g, ' ');
    if ((out.match(/,/g) ?? []).length >= 2) out = out.split(',')[0].trim();
    out = out.replace(/\[[^\]]*\]/g, '').replace(/\.+$/, '').trim();
    return out && out.length <= 70 && !/lead[- ]agent/i.test(out) ? out : fallback;
  };
  const audience = plainPhrase(o.audience, 'busy teams');
  const pain = plainPhrase(o.pains, 'too much work and not enough rest');
  const name = (o.businessName.trim() || 'Your business').replace(/bestieconnect/gi, 'BestieConnect');
  const platforms = o.platforms.length ? o.platforms : ['LinkedIn'];
  const perWeek = Math.min(14, Math.max(1, o.postsPerWeek));
  // Spread posts across the week: choose weekday offsets evenly.
  const offsets = Array.from({ length: Math.min(7, perWeek) }, (_, i) => Math.floor((i * 7) / Math.min(7, perWeek)));
  const extraPerDay = perWeek > 7 ? 2 : 1;
  const posts: CalendarPost[] = [];
  let n = 0;
  for (let d = new Date(start); d < end; d.setUTCDate(d.getUTCDate() + 1)) {
    const dow = (d.getUTCDay() + 6) % 7; // Mon=0
    if (!offsets.includes(dow)) continue;
    for (let k = 0; k < extraPerDay && posts.length < 400; k++) {
      const date = iso(d);
      const topic = topics[n % topics.length];
      const type = TYPE_CYCLE[n % TYPE_CYCLE.length];
      const platform = platforms[n % platforms.length];
      const obs = OBSERVANCES.find((x) => x.date === date);
      const obsLabel = obs && obs.name.endsWith(`(${obs.region})`) ? obs.name : obs ? `${obs.name} (${obs.region})` : '';
      const idea = obs
        ? `${obsLabel}: ${obs.tieIn}. Connect it honestly to ${topic}.`
        : {
            tip: `One practical ${topic} tip for ${audience}.`,
            quote: `Short quote about ${topic}, in your own words.`,
            question: `Ask ${audience}: what is hardest about ${topic}?`,
            story: `A true short story: how ${name} helped with ${topic}. Only use a real story.`,
            video: `60-second video: show one ${topic} win on screen.`,
            article: `Short article: ${topic} mistakes ${audience} make, and fixes.`,
            proof: `Share one true result or kind word about ${name}. Never invent numbers.`,
            behind_scenes: `Behind the scenes at ${name}: how you work on ${topic}.`,
            offer: `Clear offer post for ${audience} who struggle with ${pain}.`,
            observance: `Observance tie-in about ${topic}.`,
          }[type];
      const caption = obs
        ? `${obs.name} today. ${obs.tieIn}. At ${name}, we care about ${topic} because ${audience} deserve better than ${pain}. ${GOAL_CTA[o.goal]}`
        : type === 'quote'
          ? `“Small steps every day beat one big push.” — our reminder on ${topic} at ${name}. ${GOAL_CTA[o.goal]}`
          : type === 'question'
            ? `${audience[0].toUpperCase() + audience.slice(1)}, honest question: what is your biggest headache with ${topic}? We read every reply. ${GOAL_CTA[o.goal]}`
            : `${idea} ${name} helps ${audience} with ${topic} — without ${pain}. ${GOAL_CTA[o.goal]}${o.website ? ` ${o.website}` : ''}`;
      const pictureBrief = type === 'video'
        ? `Vertical video (9:16), face to camera or screen recording, big captions, ${name} colours, first 3 seconds hook: “${topic} made simple”.`
        : type === 'quote'
          ? `Square image (1:1), calm background in ${name} colours, quote in large readable text, logo bottom corner.`
          : `Clean image (4:5 for feeds), one clear subject about ${topic}, short headline text (max 6 words), ${name} logo small in corner. No stock-photo clichés.`;
      const hashtags = [tag(topic), tag(name), o.goal === 'sales' ? '#SmallBusiness' : '#Productivity', '#RemoteWork'].filter(Boolean);
      posts.push({
        id: `${date}-${n}`, date, platform, type: obs ? 'observance' : type,
        idea, caption, pictureBrief, hashtags,
        observance: obs ? (obs.name.endsWith(`(${obs.region})`) ? obs.name : `${obs.name} — ${obs.region}`) : undefined, status: 'draft',
      });
      n++;
    }
  }
  return posts;
}

/** A draft/approved post whose date has passed. Posted posts are history, not old drafts. */
export function isPastDated(post: Pick<CalendarPost, 'date' | 'status'>, todayISO: string): boolean {
  return post.status !== 'posted' && post.date < todayISO;
}
export function pastDatedLabel(post: Pick<CalendarPost, 'date' | 'status'>, todayISO: string): string {
  return isPastDated(post, todayISO) ? 'Old — this date has passed' : '';
}

export function calendarCsv(posts: CalendarPost[]): string {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const rows = [['Date', 'Platform', 'Type', 'Idea', 'Caption', 'Picture brief', 'Hashtags', 'Observance', 'Status'].join(',')];
  for (const p of posts) rows.push([p.date, p.platform, p.type, esc(p.idea), esc(p.caption), esc(p.pictureBrief), esc(p.hashtags.join(' ')), esc(p.observance ?? ''), p.status].join(','));
  return rows.join('\n');
}
