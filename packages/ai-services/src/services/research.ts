import Exa from 'exa-js';
import { tavily } from '@tavily/core';
import FirecrawlApp from '@mendable/firecrawl-js';
import { tool } from 'ai';
import { z } from 'zod';

function researchFailure(toolName: string, error: unknown) {
  console.warn(`Research tool ${toolName} failed.`, {
    errorName: error instanceof Error ? error.name : 'UnknownError',
  });
  return {
    success: false,
    error: {
      code: 'research_unavailable',
      message:
        'This research service is unavailable or not configured. Try another research tool or continue without research.',
      retryable: true,
    },
  };
}

interface CuratedMusicReference {
  title: string;
  url: string;
  text: string;
  curated: true;
}

const SOUTH_AFRICAN_REFERENCES: Array<{
  keywords: readonly string[];
  reference: CuratedMusicReference;
}> = [
  {
    keywords: ['amapiano', 'log drum', 'kabza', 'piano house', 'south african house'],
    reference: {
      title: 'Amapiano production traits (VeloDeck curated overview)',
      url: 'https://en.wikipedia.org/wiki/Amapiano',
      text: 'South African hybrid rooted in kwaito, deep house, gqom, jazz and soul. High-level traits: patient four-on-the-floor pulse, syncopated shaker and rim pocket, deep log-drum bass bouncing between root/fifth/octave with rests, open Rhodes or piano seventh/ninth voicings, sparse plucked lead motifs, and long section builds. Translate these general traits into an original arrangement; do not copy a named artist\'s song, bassline, melody or hook.',
      curated: true,
    },
  },
  {
    keywords: ['maskandi', 'isginci', 'zulu guitar', 'concertina'],
    reference: {
      title: 'Maskandi production traits (VeloDeck curated overview)',
      url: 'https://en.wikipedia.org/wiki/Maskandi',
      text: 'Zulu folk and migrant-worker music tradition led by fingerpicked acoustic guitar, concertina, bass and hand percussion, with distinctive tunings and responsive phrasing. High-level traits only: guitar-led picking patterns, interlocking concertina lines, conversational phrasing and flexible tempo. Maskandi needs dedicated plucked-string/reed instruments and cultural review; do not substitute a synth-pop loop or imitate a specific recording.',
      curated: true,
    },
  },
  {
    keywords: ['gqom', 'durban club', 'broken beat', 'three step'],
    reference: {
      title: 'Gqom production traits (VeloDeck curated overview)',
      url: 'https://en.wikipedia.org/wiki/Gqom',
      text: 'Durban electronic club genre with a minimal, raw, bass-heavy feel. High-level traits: broken or three-step kick grid rather than four-on-the-floor, tom rolls, rim/clap accents, dark minor stabs or sparse hooks, deep sub bass, and a hypnotic spacious arrangement. Keep it original; do not copy a specific track or producer\'s signature pattern.',
      curated: true,
    },
  },
  {
    keywords: ['kwaito', 'soweto', 'south african house'],
    reference: {
      title: 'Kwaito production traits (VeloDeck curated overview)',
      url: 'https://en.wikipedia.org/wiki/Kwaito',
      text: 'Soweto-born South African genre with a slower-than-house groove, deep bass, shuffled percussion, short looping chord stabs and memorable repeated hooks. High-level traits: steady kick with relaxed swing, rounded sub/bass movement, concise chord loops and uncluttered vocal-space arrangements. Do not recreate a specific song or hook.',
      curated: true,
    },
  },
  {
    keywords: ['south african pop', 'sa afropop', 'afropop', 'tyla', 'sun-el', 'afro-soul'],
    reference: {
      title: 'South African Afropop production traits (VeloDeck curated overview)',
      url: 'https://en.wikipedia.org/wiki/Music_of_South_Africa',
      text: 'Contemporary South African pop draws on local house, amapiano, gospel, jazz and global pop while retaining warm keys, percussive pockets and memorable melodic hooks. High-level traits: bright plucked or marimba-like lead phrases, warm extended keys, rounded syncopated bass and light percussion. Treat "Afrobeats" as a broad West African umbrella, not a synonym for South African pop, and never imitate a specific artist\'s record.',
      curated: true,
    },
  },
  {
    keywords: ['south african gospel', 'gospel', 'worship', 'sunday'],
    reference: {
      title: 'South African gospel and worship traits (VeloDeck curated overview)',
      url: 'https://en.wikipedia.org/wiki/Music_of_South_Africa',
      text: 'South African gospel and worship music spans choral, organ-led and contemporary band arrangements. Instrumental high-level traits: warm organ/keys bed, extended chords, supportive bass, live-feel drums and call-and-response phrasing with clear rests. VeloDeck generates instrumental parts only, not vocals or lyrics, and does not imitate a specific song or recording.',
      curated: true,
    },
  },
];

export function getCuratedSouthAfricanReferences(
  query: string,
): CuratedMusicReference[] {
  const normalized = query.toLowerCase();
  return SOUTH_AFRICAN_REFERENCES.filter(({ keywords }) =>
    keywords.some((keyword) => normalized.includes(keyword)),
  ).map(({ reference }) => reference);
}

const searchQuerySchema = z.string().trim().min(2).max(500);
const publicHttpUrlSchema = z
  .string()
  .url()
  .max(2_048)
  .refine((value) => {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    if (url.username || url.password) return false;
    if (
      hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') ||
      hostname === '::1' ||
      hostname === '[::1]'
    ) {
      return false;
    }
    const ipv4 = hostname.split('.').map(Number);
    if (ipv4.length === 4 && ipv4.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)) {
      const [first, second] = ipv4;
      if (
        first === 0 ||
        first === 10 ||
        first === 127 ||
        (first === 169 && second === 254) ||
        (first === 172 && second! >= 16 && second <= 31) ||
        (first === 192 && second === 168)
      ) {
        return false;
      }
    }
    return true;
  }, 'URL must be a public HTTP(S) URL without credentials.');

export async function searchTavily(query: string, searchDepth: 'basic' | 'advanced' = 'basic') {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) throw new Error('TAVILY_API_KEY is not configured');
  const tvly = tavily({ apiKey });
  return tvly.search(query, { searchDepth, includeAnswer: true });
}

export async function searchExa(query: string, numResults = 5) {
  const apiKey = process.env.EXA_API_KEY;
  if (!apiKey) throw new Error('EXA_API_KEY is not configured');
  const exa = new Exa(apiKey);
  return exa.searchAndContents(query, {
    numResults,
    text: true,
  });
}

export async function scrapeFirecrawl(url: string) {
  const apiKey = process.env.FIRECRAWL_API_KEY;
  if (!apiKey) throw new Error('FIRECRAWL_API_KEY is not configured');
  const firecrawl = new FirecrawlApp({ apiKey });
  return firecrawl.scrape(url, { formats: ['markdown'] });
}

export async function searchSerper(query: string) {
  const apiKey = process.env.SERPER_API_KEY;
  if (!apiKey) throw new Error('SERPER_API_KEY is not configured');
  const res = await fetch('https://google.serper.dev/search', {
    method: 'POST',
    headers: {
      'X-API-KEY': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ q: query, num: 5 }),
  });
  if (!res.ok) {
    throw new Error(`Serper search failed: ${res.status}`);
  }
  return res.json();
}

export function createResearchTools() {
  return {
    search_daw_guides: tool({
      description:
        'Search for current, factual DAW guidance, stock plugin paths, or mixing tips. Returns success=false when the provider cannot be used.',
      inputSchema: z.object({
        query: searchQuerySchema,
        searchDepth: z.enum(['basic', 'advanced']).optional().default('basic'),
      }),
      execute: async ({ query, searchDepth }) => {
        try {
          const data = await searchTavily(query, searchDepth);
          return { success: true, data };
        } catch (error) {
          return researchFailure('search_daw_guides', error);
        }
      },
    }),

    discover_music_references: tool({
      description:
        'Find high-level genre, sound-design, and arrangement references. Includes curated South African genre traits for Amapiano, Maskandi, Gqom, Kwaito, SA Afropop, and gospel/worship, plus external research when configured. Use traits for an original brief only; never recreate a specific song, hook, or artist recording. Returns success=false when neither curated nor external research is available.',
      inputSchema: z.object({
        query: searchQuerySchema,
        numResults: z.number().int().min(1).max(10).optional().default(5),
      }),
      execute: async ({ query, numResults }) => {
        const curated = getCuratedSouthAfricanReferences(query).slice(
          0,
          Math.max(1, Math.min(3, numResults)),
        );
        try {
          const res = await searchExa(query, numResults);
          return {
            success: true,
            results: [...curated, ...res.results].slice(0, numResults),
            ...(curated.length > 0
              ? {
                  curatedCount: curated.length,
                  usageNote:
                    'Curated entries are high-level genre traits for original production, not song templates or artist endorsements.',
                }
              : {}),
          };
        } catch (error) {
          if (curated.length > 0) {
            return {
              success: true,
              results: curated,
              curatedCount: curated.length,
              curatedOnly: true,
              usageNote:
                'External search was unavailable. These are high-level genre traits for original production, not song templates or artist endorsements.',
            };
          }
          return researchFailure('discover_music_references', error);
        }
      },
    }),

    scrape_production_doc: tool({
      description:
        'Extract Markdown from a specific public DAW manual or tutorial URL. Do not use this tool for private or local URLs.',
      inputSchema: z.object({
        url: publicHttpUrlSchema,
      }),
      execute: async ({ url }) => {
        try {
          const res = await scrapeFirecrawl(url);
          return { success: true, markdown: (res as { markdown?: string }).markdown ?? '' };
        } catch (error) {
          return researchFailure('scrape_production_doc', error);
        }
      },
    }),

    serper_web_search: tool({
      description: 'Lightweight Google SERP search fallback via Serper.',
      inputSchema: z.object({
        query: searchQuerySchema,
      }),
      execute: async ({ query }) => {
        try {
          const data = await searchSerper(query);
          return { success: true, data };
        } catch (error) {
          return researchFailure('serper_web_search', error);
        }
      },
    }),
  };
}
