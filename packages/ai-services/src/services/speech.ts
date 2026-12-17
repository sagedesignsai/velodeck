import { tool } from 'ai';
import { z } from 'zod';
import { synthesizeSpeechWav } from './cartesia';

export function createSpeechTools(options?: {
  onPersistAudio?: (
    fileName: string,
    bytes: Uint8Array,
    contentType: string,
  ) => Promise<{ url?: string; key: string }>;
}) {
  return {
    speak_text: tool({
      description: 'Speak a short production tip or DAW instruction aloud using Cartesia text-to-speech.',
      inputSchema: z.object({
        text: z.string().min(1).max(1000),
      }),
      execute: async ({ text }) => {
        const audio = new Uint8Array(await synthesizeSpeechWav({ transcript: text }));
        const fileName = `voice_${Date.now()}.wav`;
        if (options?.onPersistAudio) {
          const saved = await options.onPersistAudio(fileName, audio, 'audio/wav');
          return { success: true, fileName, byteLength: audio.byteLength, ...saved };
        }
        return {
          success: true,
          fileName,
          byteLength: audio.byteLength,
          audioBase64: Buffer.from(audio).toString('base64'),
        };
      },
    }),
  };
}
