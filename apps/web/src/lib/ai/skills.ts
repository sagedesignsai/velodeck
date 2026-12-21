interface ProducerSkill {
  id: string;
  matches: RegExp;
  instructions: string;
}

const PRODUCER_SKILLS: ProducerSkill[] = [
  {
    id: 'composition',
    matches:
      /\b(arrang(?:e|ement)|compose|write|chord|progression|melody|bassline|drum pattern|groove|swing|verse|chorus|drop|build)\b/i,
    instructions:
      'Composition skill: keep parts complementary, choose a clear role and register for each stem, use the locked key and tempo, and explain the musical idea briefly. Generate only the parts the user asked for; use the MIDI generator and save the returned stems when they asked for an arrangement or playable part.',
  },
  {
    id: 'sound-design',
    matches:
      /\b(sound design|synth|patch|preset|timbre|texture|riser|impact|fx|effect|reverb|delay|compress|eq|mix|master)\b/i,
    instructions:
      'Sound design skill: describe a concrete, editable sound goal. Use patch tools for track synth changes, and generate audio only when the user explicitly requests an audio asset. Do not claim a mix or patch was applied unless a tool result confirms it.',
  },
  {
    id: 'daw-guidance',
    matches:
      /\b(fl studio|garageband|daw|plugin|stock|routing|export|install|where do i|how do i)\b/i,
    instructions:
      'DAW guidance skill: give steps for the active DAW, prefer built-in features, and distinguish verified facts from general advice. Search DAW references for version-sensitive or factual questions; summarize the result instead of pasting raw research.',
  },
  {
    id: 'research',
    matches:
      /\b(research|look up|find|reference|inspiration|compare|source|latest|current|manual|documentation)\b/i,
    instructions:
      'Research skill: use the smallest relevant search first, use a source scrape only for a specific useful URL, and tell the user when a provider is unavailable rather than presenting an empty result as evidence.',
  },
  {
    id: 'memory',
    matches:
      /\b(remember|my usual|preference|last time|previous|before|again|always|forget)\b/i,
    instructions:
      'Memory skill: search saved memory or previous conversations when relevant. Save only stable preferences or facts the user explicitly asks to remember; never save secrets or infer permission to persist a personal detail.',
  },
];

function extractText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (!Array.isArray(value)) return '';
  return value
    .map((part) => {
      if (!part || typeof part !== 'object') return '';
      const item = part as { type?: unknown; text?: unknown };
      return item.type === 'text' && typeof item.text === 'string' ? item.text : '';
    })
    .join(' ');
}

export function getProducerSkillInstructions(messages: unknown): string[] {
  if (!Array.isArray(messages)) return [];
  const latestUserMessage = [...messages]
    .reverse()
    .find((message) => message && typeof message === 'object' && (message as { role?: unknown }).role === 'user') as
    | { content?: unknown }
    | undefined;
  const text = extractText(latestUserMessage?.content);
  if (!text) return [];
  return PRODUCER_SKILLS
    .filter((skill) => skill.matches.test(text))
    .map((skill) => skill.instructions);
}
