import { Link } from 'react-router-dom';
export function PrivacyPage() { return <div className="mx-auto max-w-3xl space-y-5 px-4 py-10">
<h1 className="text-3xl font-bold">Privacy Policy</h1><p className="text-sm text-mist-400">Last updated 31 December 2026</p>
<p>Lead Agent is run by Ufuoma Idiasirue in Nigeria. This page explains what is collected when you use the website or app, and the choices you have.</p>
<h2>What we collect</h2><ul className="list-disc space-y-1 pl-5"><li>Account details: name, email and hashed password held by the login provider.</li><li>What you add: business details, searches, leads, notes, drafts and resume details.</li><li>Email connection, if you set one up: mailbox address and encrypted mailbox password, used only for messages you approve.</li><li>Visit statistics counted in total, not tied to your account.</li></ul>
<h2>How we use it</h2><p>To run your account, carry out searches, save work, send only approved messages, keep the service secure and see which pages are used. We do not sell personal data or use it for advertising.</p>
<h2>Other people</h2><p>Search results come from public pages. If you save someone as a lead, you must use their details lawfully and respect do-not-contact requests.</p>
<h2>Processors</h2><p>Supabase stores accounts and data. Cloudflare hosts the app. GitHub hosts the public website. Search, page-reading and AI providers receive only the words or addresses needed for your request. BestieConnect receives leads or tasks only if you connect it.</p>
<h2>Retention and deletion</h2><p>Data is kept while your account is open. Deleted workspaces can be restored for 7 days, then are permanently removed. In Settings you can export your data, then delete your account. A small audit record that deletion happened may be kept without your lead or message content.</p>
<h2>Your rights</h2><p>You can ask to see, correct, export, restrict or delete personal data, or object to its use, under laws such as the Nigeria Data Protection Act 2023 and, where it applies, the GDPR.</p>
<h2>Contact</h2><p>Use the GitHub contact page linked from the public homepage. It is public, so do not include personal details there.</p>
<p><Link className="text-teal-glow underline" to="/terms">Terms</Link> · <Link className="text-teal-glow underline" to="/login">Log in</Link></p></div>; }
export function TermsPage() { return <div className="mx-auto max-w-3xl space-y-5 px-4 py-10">
<h1 className="text-3xl font-bold">Terms and Conditions</h1><p className="text-sm text-mist-400">Last updated 31 December 2026</p>
<p>These terms apply when you use Lead Agent, run by Ufuoma Idiasirue in Nigeria. By creating an account you agree to them.</p>
<h2>Your account</h2><p>You must be 18 or over, give correct details, keep your password private, and take responsibility for people you invite.</p>
<h2>Early access</h2><p>Features can change, break or be removed. Export anything important. Setup-needed features are labelled in the app.</p>
<h2>What you may not do</h2><ul className="list-disc space-y-1 pl-5"><li>Send spam or contact people who asked you not to.</li><li>Break privacy, marketing or other laws.</li><li>Harass, deceive, impersonate or discriminate.</li><li>Access other accounts, overload the service or bypass limits.</li><li>Upload harmful code or content you have no right to use.</li></ul>
<h2>Messages and applications</h2><p>Lead Agent prepares drafts. You approve and decide what to send or submit, and you are responsible for it.</p>
<h2>No guarantee</h2><p>Results can be wrong or out of date. Scores and predictions are estimates. We do not promise customers, funding, jobs, rankings or income. Nothing here is legal, financial or investment advice.</p>
<h2>Grants and credits</h2><p>Programmes are run by other organisations. Check amount, deadline and rules on the official page.</p>
<h2>Price</h2><p>Early access is free. Prices will be published before payment opens, and you will not be charged without agreeing first.</p>
<h2>Ending use</h2><p>You can stop at any time, export data, and delete your account in Settings. See <Link className="text-teal-glow underline" to="/privacy">Privacy</Link>.</p>
<h2>Law</h2><p>These terms follow Nigerian law, without removing consumer rights you have where you live.</p></div>; }
