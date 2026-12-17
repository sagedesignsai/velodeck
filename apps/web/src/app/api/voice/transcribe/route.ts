import { transcribeAudioBuffer } from '@velodeck/ai-services';

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get('audio');
    if (!(file instanceof File)) {
      return Response.json({ error: 'Missing audio file' }, { status: 400 });
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const transcript = await transcribeAudioBuffer(bytes, file.type || 'audio/webm');
    return Response.json({ transcript });
  } catch (error) {
    return Response.json(
      { error: (error as Error).message || 'Transcription failed' },
      { status: 500 },
    );
  }
}
