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
        'Find genre, sound-design, and arrangement references. Returns success=false when the provider cannot be used.',
      inputSchema: z.object({
        query: searchQuerySchema,
        numResults: z.number().int().min(1).max(10).optional().default(5),
      }),
      execute: async ({ query, numResults }) => {
        try {
          const res = await searchExa(query, numResults);
          return { success: true, results: res.results };
        } catch (error) {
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
