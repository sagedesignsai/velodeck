import { DeepgramClient } from '@deepgram/sdk';

let client: DeepgramClient | null = null;

function getDeepgramClient(): DeepgramClient {
  const apiKey = process.env.DEEPGRAM_API_KEY;
  if (!apiKey) {
    throw new Error('DEEPGRAM_API_KEY is not configured');
  }
  if (!client) {
    client = new DeepgramClient({ apiKey });
  }
  return client;
}

export async function transcribeAudioBuffer(
  audioBytes: Uint8Array | Buffer,
  _mimeType = 'audio/webm',
): Promise<string> {
  const deepgram = getDeepgramClient();
  const buf = Buffer.isBuffer(audioBytes) ? audioBytes : Buffer.from(audioBytes);

  const response = await deepgram.listen.v1.media.transcribeFile(buf, {
    model: 'nova-3',
    smart_format: true,
  });

  const transcript =
    (response as { results?: { channels?: { alternatives?: { transcript?: string }[] }[] } })
      ?.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? '';
  return transcript.trim();
}
