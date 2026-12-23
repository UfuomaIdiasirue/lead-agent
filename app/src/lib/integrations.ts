export interface SocialIntegration{id:string;name:string;enables:string;approval:string;secretNames:string[];search:string}
export const SOCIAL:SocialIntegration[]=[
{id:"linkedin",name:"LinkedIn",enables:"Post messages you approve to your profile",approval:"Profile is easy. Company Page needs LinkedIn approval",secretNames:["LINKEDIN_CLIENT_ID","LINKEDIN_CLIENT_SECRET"],search:"Limited"},
{id:"x",name:"X",enables:"Post approved drafts, read mentions/search where credits allow",approval:"Pay-per-use credits",secretNames:["X_CLIENT_ID","X_CLIENT_SECRET"],search:"Paid per use"},
{id:"facebook",name:"Facebook Page",enables:"Post messages you approve to a Page you manage",approval:"Meta review and business check",secretNames:["META_APP_ID","META_APP_SECRET"],search:"Your Page only"},
{id:"instagram",name:"Instagram",enables:"Publish posts you approve to a Business or Creator account",approval:"Meta review; professional account needed",secretNames:["META_APP_ID","META_APP_SECRET"],search:"Your account only"},
{id:"tiktok",name:"TikTok",enables:"Post videos you approve, or save as drafts",approval:"TikTok approval needed",secretNames:["TIKTOK_CLIENT_KEY","TIKTOK_CLIENT_SECRET"],search:"Not available"},
{id:"youtube",name:"YouTube",enables:"Upload videos you approve, read comments",approval:"Google sign-in and limits apply",secretNames:["GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET"],search:"Public video search"},
{id:"reddit",name:"Reddit",enables:"Post where allowed, search public posts",approval:"Reddit approval needed",secretNames:["REDDIT_CLIENT_ID","REDDIT_CLIENT_SECRET"],search:"Public search after approval"},
{id:"bluesky",name:"Bluesky",enables:"Post messages you approve; public search already works",approval:"No review — easiest first",secretNames:["BLUESKY_HANDLE","BLUESKY_APP_PASSWORD"],search:"Public search works now"},
{id:"mastodon",name:"Mastodon",enables:"Post messages you approve; hashtag search already works",approval:"No central review",secretNames:["MASTODON_INSTANCE","MASTODON_ACCESS_TOKEN"],search:"Hashtag search works now"},
];
export const SPACEMAIL={provider:"Spacemail (Spaceship)",smtpHost:"mail.spacemail.com",smtpPort:465,imapHost:"mail.spacemail.com",imapPort:993,pop3Port:995,security:"SSL",username:"Your full Spacemail address",secretNames:["SMTP_USER","SMTP_PASS"],limits:"Your Spacemail plan sets sending limits — stay well below them",notes:["IMAP/SMTP access is on by default; check it in Spacemail Manager (mailbox menu, IMAP/POP3/SMTP) or webmail Settings","Username is your full Spacemail address; password is that mailbox password","Never share your password in chat"],officialUrl:"https://www.spaceship.com/en-GB/knowledgebase/connect-spacemail-to-email-client/"};
export function canConnect(secretsPresent:boolean){return secretsPresent}
export function dailyCapValid(cap:number){return Number.isInteger(cap)&&cap>0&&cap<=200}
