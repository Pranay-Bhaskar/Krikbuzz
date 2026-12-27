const RATE_LIMIT_WINDOW_MS = 10_000;
const RATE_LIMIT_MAX_MESSAGES = 5;

const userTimestamps = new Map<string, number[]>();

export function checkChatRateLimit(userId: string, now = Date.now()): boolean {
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const existing = userTimestamps.get(userId) ?? [];
  const recent = existing.filter((ts) => ts > cutoff);
  if (recent.length >= RATE_LIMIT_MAX_MESSAGES) {
    userTimestamps.set(userId, recent);
    return false;
  }
  recent.push(now);
  userTimestamps.set(userId, recent);
  return true;
}

const PROFANITY_LIST = [
  'fuck',
  'fucking',
  'fucker',
  'shit',
  'bullshit',
  'bitch',
  'asshole',
  'bastard',
  'dick',
  'cunt',
  'whore',
  'slut',
  'motherfucker',
  'chutiya',
  'madarchod',
  'behenchod',
  'bhosdike',
  'gandu',
  'harami',
  'kamina',
  'retard',
  'faggot',
  'nigger',
  'kill yourself',
  'kys',
  'idiot',
  'stupid',
  'dumb',
  'moron',
  'loser',
  'fool',
  'shut up',
  'trash',
];

const PROFANITY_REGEX = new RegExp(
  `\\b(${PROFANITY_LIST.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`,
  'i'
);

export function containsProfanity(text: string): boolean {
  const normalized = text
    .toLowerCase()
    .replace(/[@4]/g, 'a')
    .replace(/[3]/g, 'e')
    .replace(/[1!|]/g, 'i')
    .replace(/[0]/g, 'o')
    .replace(/[$5]/g, 's');
  return PROFANITY_REGEX.test(text) || PROFANITY_REGEX.test(normalized);
}