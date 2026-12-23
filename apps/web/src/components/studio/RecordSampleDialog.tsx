'use client';

import { useEffect, useRef, useState } from 'react';
import { IconMicrophone, IconPlayerStop } from '@tabler/icons-react';
import { registerSampleBuffer } from '@velodeck/audio-engine';
import type { SampleAsset, SoundEngineId } from '@velodeck/shared';
import { Button } from '@velodeck/ui/components/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@velodeck/ui/components/dialog';
import { Input } from '@velodeck/ui/components/input';
import { getAuthHeaders } from '@/lib/auth-client';
import { encodeAudioBufferToWav } from '@/lib/audio-recording';
import { samplerPresetFromAsset, type SoundCatalogPreset } from './sound-catalog';

const MAX_RECORDING_SECONDS = 30;
const MAX_SAMPLE_BYTES = 8 * 1024 * 1024;

interface RecordSampleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploaded: (preset: SoundCatalogPreset, asset: SampleAsset) => void;
  engineId?: SoundEngineId;
}

type RecorderStatus = 'idle' | 'recording' | 'processing';

export function RecordSampleDialog({
  open,
  onOpenChange,
  onUploaded,
  engineId = 'piano_keys',
}: RecordSampleDialogProps) {
  const [status, setStatus] = useState<RecorderStatus>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [name, setName] = useState('My recording');
  const [author, setAuthor] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);

  function stopStream() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  function reset() {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null;
      recorder.stop();
    }
    recorderRef.current = null;
    chunksRef.current = [];
    stopStream();
    setStatus('idle');
    setElapsedSec(0);
    setName('My recording');
    setAuthor('');
    setError(null);
  }

  useEffect(() => {
    if (!open) reset();
    return () => {
      stopStream();
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        recorder.onstop = null;
        recorder.stop();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (status !== 'recording') return;
    const timer = window.setInterval(() => {
      const elapsed = (performance.now() - startedAtRef.current) / 1000;
      setElapsedSec(elapsed);
      if (elapsed >= MAX_RECORDING_SECONDS) {
        const recorder = recorderRef.current;
        if (recorder && recorder.state !== 'inactive') {
          setStatus('processing');
          recorder.stop();
        }
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [status]);

  async function finalizeRecording(blob: Blob) {
    try {
      const responseBuffer = await blob.arrayBuffer();
      const context = new AudioContext();
      let decoded: AudioBuffer;
      try {
        decoded = await context.decodeAudioData(responseBuffer);
      } finally {
        await context.close().catch(() => undefined);
      }
      if (decoded.duration <= 0) {
        throw new Error('The recording was empty.');
      }
      if (decoded.duration > 120) {
        throw new Error('Recording is longer than the 120 second sample limit.');
      }

      const wavBlob = encodeAudioBufferToWav(decoded);
      if (wavBlob.size > MAX_SAMPLE_BYTES) {
        throw new Error('The recorded sample is larger than 8 MB.');
      }
      const safeName =
        name.trim().replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 60) ||
        'recording';
      const file = new File([wavBlob], `${safeName}.wav`, {
        type: 'audio/wav',
      });
      const form = new FormData();
      form.set('file', file);
      form.set('name', (name.trim() || 'My recording').slice(0, 64));
      form.set('author', author.trim());
      form.set('license', 'original');
      form.set('durationSec', String(decoded.duration));
      form.set('sampleRate', String(decoded.sampleRate));

      const uploadResponse = await fetch('/api/samples', {
        method: 'POST',
        headers: { ...getAuthHeaders() },
        body: form,
      });
      const data = (await uploadResponse.json().catch(() => ({}))) as {
        sample?: SampleAsset;
        error?: string;
      };
      if (!uploadResponse.ok || !data.sample) {
        setError(
          uploadResponse.status === 401
            ? 'Sign in to save recorded samples.'
            : data.error ?? 'The recording could not be saved.',
        );
        setStatus('idle');
        return;
      }

      registerSampleBuffer(data.sample.id, decoded);
      const preset = samplerPresetFromAsset(data.sample, engineId);
      reset();
      onOpenChange(false);
      onUploaded(preset, data.sample);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'The recording could not be processed.',
      );
      setStatus('idle');
    }
  }

  async function startRecording() {
    setError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setError('Live audio recording is not supported in this browser.');
      return;
    }
    if (!author.trim()) {
      setError('Add an author or creator name before recording.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      startedAtRef.current = performance.now();
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stopStream();
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        void finalizeRecording(blob);
      };
      recorder.start();
      setElapsedSec(0);
      setStatus('recording');
    } catch {
      stopStream();
      setError('Microphone access was denied or no input device is available.');
    }
  }

  function stopRecording() {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === 'inactive') return;
    setStatus('processing');
    recorder.stop();
  }

  const fieldClass =
    'h-8 w-full border border-studio-border bg-studio-bg px-2 text-xs text-studio-fg placeholder:text-studio-muted';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-0 border-studio-border bg-studio-card text-studio-fg shadow-2xl sm:max-w-md sm:border">
        <DialogHeader className="border-studio-border">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold tracking-tight">
            <IconMicrophone className="size-4 text-primary" aria-hidden="true" />
            Record a sample
          </DialogTitle>
          <DialogDescription className="text-xs text-studio-muted">
            Capture up to {MAX_RECORDING_SECONDS} seconds from your microphone or line input.
            The recording is saved as a personal sample and can be loaded onto this track.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-[11px] text-studio-muted">
            Name
            <Input
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
              className={fieldClass}
              maxLength={64}
              disabled={status !== 'idle'}
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-studio-muted">
            Author / creator
            <Input
              value={author}
              onChange={(event) => setAuthor(event.currentTarget.value)}
              className={fieldClass}
              maxLength={120}
              placeholder="Your name"
              disabled={status !== 'idle'}
            />
          </label>

          <div className="flex items-center justify-between gap-3 border border-studio-border bg-studio-bg px-3 py-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-studio-muted">
                {status === 'recording'
                  ? 'Recording'
                  : status === 'processing'
                    ? 'Processing'
                    : 'Input ready'}
              </p>
              <p className="font-mono text-sm tabular-nums text-studio-fg">
                {elapsedSec.toFixed(1)}s / {MAX_RECORDING_SECONDS}s
              </p>
            </div>
            {status === 'recording' ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={stopRecording}
                className="gap-1.5"
              >
                <IconPlayerStop className="size-3.5" aria-hidden="true" />
                Stop
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={status === 'processing'}
                onClick={() => void startRecording()}
                className="gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90"
              >
                <IconMicrophone className="size-3.5" aria-hidden="true" />
                {status === 'processing' ? 'Processing...' : 'Record'}
              </Button>
            )}
          </div>

          {error && (
            <p role="alert" className="text-[11px] text-destructive">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-studio-border pt-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={status === 'processing'}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
