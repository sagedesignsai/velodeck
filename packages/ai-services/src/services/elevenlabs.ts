import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js';
import { tool } from 'ai';
import { z } from 'zod';

let client: ElevenLabsClient | null = null;

function getElevenLabsClient(): ElevenLabsClient {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    throw new Error('ELEVENLABS_API_KEY is not configured');
  }
  if (!client) {
    client = new ElevenLabsClient({ apiKey });
  }
  return client;
}

export async function generateSoundEffectBuffer(options: {
  text: string;
  durationSeconds?: number;
  promptInfluence?: number;
  loop?: boolean;
}): Promise<Uint8Array> {
  const eleven = getElevenLabsClient();
  const stream = await eleven.textToSoundEffects.convert({
    text: options.text,
    durationSeconds: options.durationSeconds,
    promptInfluence: options.promptInfluence ?? 0.5,
    loop: options.loop ?? false,
  });

  const reader = (stream as unknown as ReadableStream<Uint8Array>).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
    }
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export function createAudioFxTools(options?: {
  onPersistSfx?: (
    fileName: string,
    bytes: Uint8Array,
    contentType: string,
  ) => Promise<{ url?: string; key: string }>;
}) {
  return {
    generate_sfx_riser: tool({
      description:
        'Generate a custom sound effect, riser, impact, or percussion one-shot from text via ElevenLabs.',
      inputSchema: z.object({
        prompt: z.string().max(450).describe('Sound effect description'),
        durationSeconds: z.number().min(0.5).max(15).optional().default(3),
        loop: z.boolean().optional().default(false),
      }),
      execute: async ({ prompt, durationSeconds, loop }) => {
        const bytes = await generateSoundEffectBuffer({
          text: prompt,
          durationSeconds,
          loop,
        });
        const safeName = `sfx_${Date.now()}.mp3`;

        if (options?.onPersistSfx) {
          const saved = await options.onPersistSfx(safeName, bytes, 'audio/mpeg');
          return {
            success: true,
            fileName: safeName,
            byteLength: bytes.byteLength,
            ...saved,
          };
        }

        return {
          success: true,
          fileName: safeName,
          byteLength: bytes.byteLength,
          audioBase64: Buffer.from(bytes).toString('base64'),
        };
      },
    }),
  };
}
