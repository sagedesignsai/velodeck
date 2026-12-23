import { tool } from 'ai';
import { z } from 'zod';
import { getAlibabaProviderStatus } from '../alibaba/config';
import { synthesizeWithAlibaba } from '../alibaba/http';
import { synthesizeSpeechWav } from './cartesia';

export function createSpeechTools(options?: {
  onPersistAudio?: (
    fileName: string,
    bytes: Uint8Array,
    contentType: string,
    usage?: { audioCharacters?: number; inputTokens?: number; outputTokens?: number },
  ) => Promise<{ url?: string; key: string }>;
}) {
  return {
    speak_text: tool({
    description:
      'Speak a short production tip or DAW instruction aloud. Uses configured Alibaba Qwen TTS when available, otherwise Cartesia.',
      inputSchema: z.object({
        text: z.string().min(1).max(1000),
      }),
      execute: async ({ text }) => {
        const useAlibaba = getAlibabaProviderStatus().configured;
        const alibabaAudio = useAlibaba
          ? await synthesizeWithAlibaba({ text, format: 'wav' })
          : null;
        const audio = alibabaAudio
          ? alibabaAudio.bytes
          : new Uint8Array(await synthesizeSpeechWav({ transcript: text }));
        const contentType = alibabaAudio?.contentType ?? 'audio/wav';
        const extension = alibabaAudio?.format ?? 'wav';
        const fileName = `voice_${Date.now()}.${extension}`;
        if (options?.onPersistAudio) {
          const saved = await options.onPersistAudio(
            fileName,
            audio,
            contentType,
            {
              audioCharacters: alibabaAudio?.characters ?? text.length,
              inputTokens: alibabaAudio?.usage.inputTokens,
              outputTokens: alibabaAudio?.usage.outputTokens,
            },
          );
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
