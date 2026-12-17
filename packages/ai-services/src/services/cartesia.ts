import Cartesia from '@cartesia/cartesia-js';

let client: Cartesia | null = null;

function getCartesiaClient(): Cartesia {
  const apiKey = process.env.CARTESIA_API_KEY;
  if (!apiKey) {
    throw new Error('CARTESIA_API_KEY is not configured');
  }
  if (!client) {
    client = new Cartesia({ apiKey });
  }
  return client;
}

const DEFAULT_VOICE_ID = 'f786b574-daa5-4673-aa0c-cbe3e8534c02';

export async function synthesizeSpeechWav(options: {
  transcript: string;
  voiceId?: string;
  sampleRate?: 44100 | 48000 | 24000;
}): Promise<ArrayBuffer> {
  const cartesia = getCartesiaClient();
  const response = await cartesia.tts.generate({
    model_id: 'sonic-latest',
    transcript: options.transcript,
    voice: {
      mode: 'id',
      id: options.voiceId ?? DEFAULT_VOICE_ID,
    } as never,
    output_format: {
      container: 'wav',
      encoding: 'pcm_s16le',
      sample_rate: options.sampleRate ?? 44100,
    },
  });

  return response.arrayBuffer();
}
