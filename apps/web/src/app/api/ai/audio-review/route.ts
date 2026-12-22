import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { generateText } from 'ai';
import {
  formatStyleEvidenceSummary,
  getScalePitchClasses,
  getStyleProfile,
  pitchClassName,
  pitchClassFromName,
  StudioAudioReviewContextSchema,
  StudioAudioReviewInputSchema,
  StudioAudioReviewResultSchema,
} from '@velodeck/shared';
import { auth } from '@/lib/auth';
import { getDb } from '@/db';
import { projects } from '@/db/schema';
import { getAudioReviewModels } from '@velodeck/ai-services';

export const runtime = 'nodejs';

const MAX_AUDIO_BYTES = 5_000_000;
const AudioMetricsSchema = StudioAudioReviewResultSchema.options[0].shape.metrics;

function failed(code: 'invalid_state' | 'review_unavailable', message: string, status: number) {
  return Response.json(
    StudioAudioReviewResultSchema.parse({ success: false, code, message }),
    { status },
  );
}

function getProviderStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const statusCode = 'statusCode' in error ? error.statusCode : undefined;
  return typeof statusCode === 'number' ? statusCode : undefined;
}

function isFallbackWorthy(error: unknown): boolean {
  const status = getProviderStatus(error);
  return status === 404 || status === 429 || (status !== undefined && status >= 500);
}

function providerFailureMessage(error: unknown): string {
  const status = getProviderStatus(error);
  if (status === 429) {
    return 'Gemini audio review is rate-limited right now. Please wait a little and try again.';
  }
  if (status === 401 || status === 403) {
    return 'Google rejected the audio-review credentials. Check GOOGLE_GENERATIVE_AI_API_KEY.';
  }
  if (status === 404) {
    return 'The configured Gemini audio-review model was not found. Check the model ID configuration.';
  }
  if (status !== undefined && status >= 500) {
    return 'Gemini audio review is temporarily busy. Please try again shortly.';
  }
  return 'Gemini audio review is unavailable. Please try again shortly.';
}

export async function POST(req: Request) {
  const requestId = randomUUID();
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return failed('invalid_state', 'Sign in before sending a project preview for AI review.', 401);
  }
  const contentLength = Number(req.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_AUDIO_BYTES + 64_000) {
    return failed('invalid_state', 'The audio preview exceeds the 5 MB limit.', 413);
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return failed('invalid_state', 'The audio review request was not valid form data.', 400);
  }
  const input = StudioAudioReviewInputSchema.safeParse({
    startBar: Number(form.get('startBar')),
    bars: Number(form.get('bars')),
  });
  let contextValue: unknown;
  try {
    contextValue = JSON.parse(String(form.get('context')));
  } catch {
    contextValue = null;
  }
  const context = StudioAudioReviewContextSchema.safeParse(contextValue);
  const projectId = form.get('projectId');
  const audio = form.get('audio');
  let metricsValue: unknown;
  try {
    metricsValue = JSON.parse(String(form.get('metrics')));
  } catch {
    metricsValue = null;
  }
  const metrics = AudioMetricsSchema.safeParse(metricsValue);
  if (
    !input.success ||
    !context.success ||
    typeof projectId !== 'string' ||
    !/^[0-9a-f-]{36}$/i.test(projectId) ||
    !(audio instanceof File) ||
    audio.type !== 'audio/wav' ||
    audio.size < 44 ||
    audio.size > MAX_AUDIO_BYTES ||
    !metrics.success
  ) {
    return failed('invalid_state', 'The audio preview must be a bounded WAV from the active project.', 400);
  }
  const wavHeader = new Uint8Array(await audio.slice(0, 12).arrayBuffer());
  if (
    String.fromCharCode(...wavHeader.slice(0, 4)) !== 'RIFF' ||
    String.fromCharCode(...wavHeader.slice(8, 12)) !== 'WAVE'
  ) {
    return failed('invalid_state', 'The audio preview is not a valid WAV file.', 400);
  }

  const db = getDb();
  const [ownedProject] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, session.user.id)));
  if (!ownedProject) {
    return failed('invalid_state', 'This project could not be found for the signed-in user.', 404);
  }
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return failed(
      'review_unavailable',
      'Gemini audio review is not configured. Set GOOGLE_GENERATIVE_AI_API_KEY to use Google AI Studio.',
      503,
    );
  }

  try {
    const audioBytes = new Uint8Array(await audio.arrayBuffer());
    const scalePitchClasses = getScalePitchClasses(
      pitchClassFromName(context.data.musicalKey),
      context.data.scale,
    );
    const inScaleNoteCount = context.data.pitchClassCounts.reduce(
      (total, pitchClass) =>
        total +
        (scalePitchClasses.has(pitchClass.pitchClass) ? pitchClass.count : 0),
      0,
    );
    const inScalePercent =
      context.data.pitchedNoteCount > 0
        ? Number(
            ((inScaleNoteCount / context.data.pitchedNoteCount) * 100).toFixed(1),
          )
        : 0;
    const pitchClassSummary = context.data.pitchClassCounts
      .filter(({ count }) => count > 0)
      .map(
        ({ pitchClass, count }) =>
          `${pitchClassName(pitchClass)}:${count}`,
      )
      .join(', ') || 'no pitched MIDI notes';
    const styleEvidence = context.data.styleEvidence;
    const styleProfile = styleEvidence
      ? getStyleProfile(styleEvidence.profileId)
      : undefined;
    const styleGuidance = styleEvidence
      ? [
          `The active production style profile is ${styleEvidence.label} (${styleEvidence.profileId} v${styleEvidence.profileVersion}).`,
          `Exact arrangement evidence from the MIDI: ${formatStyleEvidenceSummary(styleEvidence)}; ${styleEvidence.inScalePercent}% of pitched notes fit the current scale.`,
          styleProfile
            ? `Listen for these high-level production traits: ${styleProfile.reviewFocus.join(' ')}`
            : '',
          'Assess how well the excerpt realizes these traits audibly. Do not assign an authenticity score and do not claim a trait that is not supported by the audio or exact note evidence.',
        ]
          .filter(Boolean)
          .join(' ')
      : '';
    const messages = [
      {
        role: 'user' as const,
        content: [
          {
            type: 'text' as const,
            text: [
              'Listen to this short rendered VeloDeck Studio mix preview as a music producer.',
              `It covers bars ${input.data.startBar}–${input.data.startBar + input.data.bars - 1}.`,
              `The live Studio settings are ${context.data.bpm} BPM, ${context.data.musicalKey} ${context.data.scale}.`,
              `Across audible non-drum MIDI tracks, exact pitch-class counts are ${pitchClassSummary}; ${inScaleNoteCount} of ${context.data.pitchedNoteCount} note events (${inScalePercent}%) fit the current scale.`,
              `Measured peak: ${metrics.data.peakDb} dBFS; RMS: ${metrics.data.rmsDb} dBFS; samples at or near clipping: ${metrics.data.clippedPercent}%.`,
              ...(styleGuidance ? [styleGuidance] : []),
              'Give a concise, evidence-based critique of groove, kick/bass relationship, tonal balance, space, and section energy audible in this excerpt.',
              'You may suggest a BPM change only when the audible groove clearly feels rushed or sluggish relative to the current BPM; give the current BPM, a small suggested BPM change, and an audible reason. Do not suggest tempo changes as generic polish.',
              'You may suggest a key or scale change only when the exact MIDI pitch-class counts show a meaningful mismatch with the current scale and a musically coherent alternative is supported by those counts. Name the current and proposed settings and cite the pitch evidence. If the evidence is weak, do not recommend a key or scale change.',
              'The MIDI profile is note-event evidence, not proof of tonal center. Never infer a precise key from audio alone. Do not suggest changing a setting the user explicitly asked to keep fixed.',
              'Name at most two highest-impact changes across tempo, key/scale, notes, synth patches, track effects, or mixer controls. Do not claim to hear details that are not clear, do not infer a specific instrument from MIDI role labels, and do not call the mix professional merely because it is coherent.',
            ].join(' '),
          },
          {
            type: 'file' as const,
            mediaType: 'audio/wav',
            filename: 'studio-preview.wav',
            data: audioBytes,
          },
        ],
      },
    ];
    const models = getAudioReviewModels();
    let result: Awaited<ReturnType<typeof generateText>> | undefined;
    let providerError: unknown;
    for (let index = 0; index < models.length; index++) {
      try {
        result = await generateText({
          model: models[index]!,
          maxOutputTokens: 450,
          messages,
        });
        providerError = undefined;
        break;
      } catch (error) {
        providerError = error;
        if (index === models.length - 1 || !isFallbackWorthy(error)) throw error;
        console.warn('Primary Studio audio review model failed; trying fallback.', {
          requestId,
          statusCode: getProviderStatus(error),
        });
      }
    }
    if (providerError || !result) throw providerError ?? new Error('No audio review model configured.');
    const review = result.text.trim().slice(0, 2_500);
    if (!review) {
      return failed('review_unavailable', 'The audio model did not return a review.', 502);
    }
    return Response.json(
      StudioAudioReviewResultSchema.parse({
        success: true,
        startBar: input.data.startBar,
        bars: input.data.bars,
        review,
        settings: {
          bpm: context.data.bpm,
          musicalKey: context.data.musicalKey,
          scale: context.data.scale,
        },
        pitchProfile: {
          pitchClassCounts: context.data.pitchClassCounts,
          pitchedNoteCount: context.data.pitchedNoteCount,
          inScaleNoteCount,
          inScalePercent,
        },
        ...(styleEvidence ? { styleEvidence } : {}),
        metrics: metrics.data,
      }),
    );
  } catch (error) {
    console.error('Studio audio review failed.', {
      requestId,
      errorName: error instanceof Error ? error.name : 'UnknownError',
      statusCode: getProviderStatus(error),
    });
    return failed('review_unavailable', providerFailureMessage(error), 503);
  }
}
