'use client';

import { useState } from 'react';
import { IconUpload } from '@tabler/icons-react';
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
import { samplerPresetFromAsset, type SoundCatalogPreset } from './sound-catalog';

const LICENSE_OPTIONS: Array<{ value: string; label: string; url?: string }> = [
  { value: 'CC0-1.0', label: 'CC0 (public domain)', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  { value: 'CC-BY-4.0', label: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
  { value: 'CC-BY-3.0', label: 'CC BY 3.0', url: 'https://creativecommons.org/licenses/by/3.0/' },
  { value: 'original', label: 'Original / my own recording' },
];

interface SampleUploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploaded: (preset: SoundCatalogPreset, asset: SampleAsset) => void;
  engineId?: SoundEngineId;
}

async function decodeFile(file: File): Promise<AudioBuffer> {
  const context = new AudioContext();
  try {
    return await context.decodeAudioData(await file.arrayBuffer());
  } finally {
    void context.close().catch(() => undefined);
  }
}

export function SampleUploadDialog({
  open,
  onOpenChange,
  onUploaded,
  engineId = 'piano_keys',
}: SampleUploadDialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [author, setAuthor] = useState('');
  const [license, setLicense] = useState('CC0-1.0');
  const [sourceUrl, setSourceUrl] = useState('');
  const [creditText, setCreditText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function reset() {
    setFile(null);
    setName('');
    setAuthor('');
    setLicense('CC0-1.0');
    setSourceUrl('');
    setCreditText('');
    setError(null);
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && !submitting) reset();
    onOpenChange(nextOpen);
  }

  function handleFileChange(selected: File | null) {
    setFile(selected);
    setError(null);
    if (selected && !name.trim()) {
      setName(
        selected.name
          .replace(/\.[^.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .trim()
          .slice(0, 64),
      );
    }
  }

  async function handleSubmit() {
    if (!file) {
      setError('Choose an audio file first.');
      return;
    }
    if (!author.trim()) {
      setError('Add the author or creator of the sample.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      let buffer: AudioBuffer;
      try {
        buffer = await decodeFile(file);
      } catch {
        setError('This file could not be decoded. Use a WAV, MP3, OGG or FLAC file.');
        return;
      }

      const form = new FormData();
      form.set('file', file);
      form.set('name', name.trim() || file.name.replace(/\.[^.]+$/, ''));
      form.set('author', author.trim());
      form.set('license', license);
      form.set('durationSec', String(buffer.duration));
      form.set('sampleRate', String(buffer.sampleRate));
      if (sourceUrl.trim()) form.set('sourceUrl', sourceUrl.trim());
      if (creditText.trim()) form.set('creditText', creditText.trim());

      const response = await fetch('/api/samples', {
        method: 'POST',
        headers: { ...getAuthHeaders() },
        body: form,
      });
      const data = (await response.json().catch(() => ({}))) as {
        sample?: SampleAsset;
        error?: string;
      };
      if (!response.ok || !data.sample) {
        setError(
          response.status === 401
            ? 'Sign in to upload your own sample.'
            : data.error ?? 'The sample could not be uploaded.',
        );
        return;
      }

      registerSampleBuffer(data.sample.id, buffer);
      const preset = samplerPresetFromAsset(data.sample, engineId);
      reset();
      onOpenChange(false);
      onUploaded(preset, data.sample);
    } catch {
      setError('Upload failed before reaching the server.');
    } finally {
      setSubmitting(false);
    }
  }

  const fieldClass =
    'h-8 w-full border border-studio-border bg-studio-bg px-2 text-xs text-studio-fg placeholder:text-studio-muted';

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="border-0 border-studio-border bg-studio-card text-studio-fg shadow-2xl sm:max-w-md sm:border">
        <DialogHeader className="border-studio-border">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold tracking-tight">
            <IconUpload className="size-4 text-primary" aria-hidden="true" />
            Upload a sample
          </DialogTitle>
          <DialogDescription className="text-xs text-studio-muted">
            Use a recording you own or one with a clear license. The credit you enter
            stays with the sample.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-[11px] text-studio-muted">
            Audio file
            <input
              type="file"
              accept="audio/wav,audio/mpeg,audio/ogg,audio/flac,audio/*"
              onChange={(event) => handleFileChange(event.currentTarget.files?.[0] ?? null)}
              className="text-xs text-studio-fg file:mr-2 file:border file:border-studio-border file:bg-studio-elevated file:px-2 file:py-1 file:text-[11px] file:text-studio-fg"
            />
          </label>

          <label className="flex flex-col gap-1 text-[11px] text-studio-muted">
            Name
            <Input
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
              className={fieldClass}
              maxLength={64}
              placeholder="Warm kick"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-[11px] text-studio-muted">
              Author / creator
              <Input
                value={author}
                onChange={(event) => setAuthor(event.currentTarget.value)}
                className={fieldClass}
                maxLength={120}
                placeholder="Your name"
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-studio-muted">
              License
              <select
                value={license}
                onChange={(event) => setLicense(event.currentTarget.value)}
                className={fieldClass}
              >
                {LICENSE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1 text-[11px] text-studio-muted">
            Source URL (optional)
            <Input
              value={sourceUrl}
              onChange={(event) => setSourceUrl(event.currentTarget.value)}
              className={fieldClass}
              placeholder="https://..."
            />
          </label>

          <label className="flex flex-col gap-1 text-[11px] text-studio-muted">
            Credit text (optional)
            <Input
              value={creditText}
              onChange={(event) => setCreditText(event.currentTarget.value)}
              className={fieldClass}
              placeholder="How the sample should be credited"
            />
          </label>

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
              disabled={submitting}
              onClick={() => handleOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={submitting || !file}
              onClick={() => void handleSubmit()}
              className="gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90"
            >
              <IconUpload className="size-3.5" aria-hidden="true" />
              {submitting ? 'Uploading...' : 'Upload sample'}
            </Button>
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
