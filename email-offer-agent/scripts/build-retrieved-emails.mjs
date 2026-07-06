// Assembles run/retrieved-emails.json from the mail MCP get_email results that
// were written to the chat-session resources directory. Applies the retrieval
// exclusion rules from prompts/retrieve-emails.md.
import fs from 'node:fs';
import path from 'node:path';

const SESSION_DIR = process.argv[2];
if (!SESSION_DIR) {
  console.error('Usage: node build-retrieved-emails.mjs <sessionResourcesDir>');
  process.exit(1);
}

const AGENT_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const RUN_DIR = path.join(AGENT_ROOT, 'run');
const OUT_FILE = path.join(RUN_DIR, 'retrieved-emails.json');
const LOG_FILE = path.join(RUN_DIR, 'retrieval-log.json');

// Order + membership come from the search_emails result (mailbox process-ads,
// newerThanDays=30, query "category:promotions", maxResults=50).
const ORDERED_IDS = ['6', '5', '4'];

const EXCLUDED_SENDERS = []; // DEFAULT_EXCLUDED_SENDERS is empty

// Load every content.json under the session dir and index email objects by id.
const byId = new Map();
for (const entry of fs.readdirSync(SESSION_DIR, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const contentPath = path.join(SESSION_DIR, entry.name, 'content.json');
  if (!fs.existsSync(contentPath)) continue;
  let obj;
  try {
    obj = JSON.parse(fs.readFileSync(contentPath, 'utf8'));
  } catch {
    continue;
  }
  // Keep only single email objects (not the search array or other results).
  if (obj && typeof obj === 'object' && !Array.isArray(obj) &&
      typeof obj.id === 'string' && 'bodyHtml' in obj && 'inlineImages' in obj) {
    byId.set(obj.id, obj);
  }
}

const hasHeader = (headers, name) => {
  if (!headers || typeof headers !== 'object') return false;
  const target = name.toLowerCase();
  return Object.keys(headers).some((k) => k.toLowerCase() === target);
};

const senderExcluded = (sender) =>
  EXCLUDED_SENDERS.some((s) => sender && sender.toLowerCase().includes(s.toLowerCase()));

const out = [];
const log = [];

for (const id of ORDERED_IDS) {
  const email = byId.get(id);
  if (!email) {
    log.push({ agent: 'email-retrieval-agent', source_email_id: id, status: 'error', reason: 'fetched content not found on disk' });
    continue;
  }

  const subject = email.subject || '';
  const sender = email.sender || '';

  if (senderExcluded(sender)) {
    log.push({ agent: 'email-retrieval-agent', source_email_id: id, status: 'skipped', reason: 'sender in DEFAULT_EXCLUDED_SENDERS' });
    continue;
  }
  if (/^\s*(re|fwd|fw)\s*:/i.test(subject)) {
    log.push({ agent: 'email-retrieval-agent', source_email_id: id, status: 'skipped', reason: 'subject starts with Re:/Fwd:' });
    continue;
  }
  if (hasHeader(email.headers, 'in-reply-to') || hasHeader(email.headers, 'references')) {
    log.push({ agent: 'email-retrieval-agent', source_email_id: id, status: 'skipped', reason: 'thread reply (In-Reply-To/References header present)' });
    continue;
  }

  out.push({
    id: email.id,
    threadId: email.threadId ?? '',
    sender,
    subject,
    received_date: email.received_date ?? '',
    bodyText: email.bodyText ?? '',
    bodyHtml: email.bodyHtml ?? '',
    inlineImages: Array.isArray(email.inlineImages) ? email.inlineImages : [],
  });
  log.push({ agent: 'email-retrieval-agent', source_email_id: id, status: 'retrieved', reason: `${sender} :: ${subject}`, confidence: 0.0 });
}

fs.mkdirSync(RUN_DIR, { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(out, null, 2), 'utf8');
fs.writeFileSync(LOG_FILE, JSON.stringify(log, null, 2), 'utf8');

for (const line of log) console.log(JSON.stringify(line));
console.log(`\nRetrieved ${out.length} email(s). Wrote ${OUT_FILE}`);
