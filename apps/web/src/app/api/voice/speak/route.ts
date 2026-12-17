import { z } from 'zod';
import { synthesizeSpeechWav } from '@velodeck/ai-services';

const SpeakRequestSchema = z.object({
  text: z.string().min(1).max(1000),
  voiceId: z.string().optional(),
});

export async function POST(req: Request) {
  const parsed = SpeakRequestSchema.safeParse(await req.json());
  if (!parsed.success) {
    return Response.json({ error: 'Invalid speak payload' }, { status: 400 });
  }

  try {
    const wavBuffer = await synthesizeSpeechWav({
      transcript: parsed.data.text,
      voiceId: parsed.data.voiceId,
    });

    return new Response(wavBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'audio/wav',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return Response.json(
      { error: (error as Error).message || 'Speech synthesis failed' },
      { status: 500 },
    );
  }
}
