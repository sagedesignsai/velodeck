import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BUILT_IN_SAMPLES } from '@velodeck/shared';

const PUBLIC_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../public',
);

const ALLOWED_LICENSES = new Set([
  'CC0-1.0',
  'CC-BY-3.0',
  'CC-BY-4.0',
  'original',
]);

describe('built-in sample assets', () => {
  it('ships every cataloged sample with a resolvable public file', () => {
    for (const { asset } of BUILT_IN_SAMPLES) {
      const audioUrl = asset.audioUrl;
      expect(audioUrl?.startsWith('/'), asset.id).toBe(true);
      const filePath = path.resolve(PUBLIC_ROOT, (audioUrl ?? '').slice(1));
      expect(fs.existsSync(filePath), `${asset.id} -> ${audioUrl}`).toBe(true);
      expect(fs.statSync(filePath).size, asset.id).toBeGreaterThan(0);
    }
  });

  it('keeps sample attribution and MIME metadata valid', () => {
    const extensionMime: Record<string, string> = {
      '.mp3': 'audio/mpeg',
      '.wav': 'audio/wav',
      '.ogg': 'audio/ogg',
      '.flac': 'audio/flac',
    };

    for (const { asset } of BUILT_IN_SAMPLES) {
      expect(ALLOWED_LICENSES.has(asset.attribution.license), asset.id).toBe(true);
      expect(asset.attribution.author.trim().length, asset.id).toBeGreaterThan(0);
      const extension = path.extname(asset.fileName).toLowerCase();
      expect(extensionMime[extension], `${asset.id} extension`).toBe(asset.mimeType);
      expect(asset.durationSec, asset.id).toBeGreaterThan(0);
      expect(asset.durationSec, asset.id).toBeLessThanOrEqual(120);
    }
  });

  it('keeps the built-in sample payload bounded', () => {
    const packsDir = path.join(PUBLIC_ROOT, 'samples', 'packs');
    const totalBytes = fs
      .readdirSync(packsDir)
      .filter((name) => /\.(mp3|wav|ogg|flac)$/i.test(name))
      .reduce((sum, name) => sum + fs.statSync(path.join(packsDir, name)).size, 0);

    expect(totalBytes).toBeLessThan(12 * 1024 * 1024);
  });
});
