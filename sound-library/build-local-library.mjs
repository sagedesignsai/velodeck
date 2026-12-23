#!/usr/bin/env node
/**
 * Build the local-only sound library from the downloaded production packs.
 *
 * This intentionally writes ignored files under sound-library/local and never
 * touches the runtime registry or R2. All generated entries are marked as
 * local-test-only with redistribution disabled.
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');

function parseArgs(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith('--')) continue;
    const [key, inlineValue] = arg.slice(2).split('=', 2);
    if (inlineValue !== undefined) {
      options[key] = inlineValue;
      continue;
    }
    const next = argv[index + 1];
    if (next && !next.startsWith('--')) {
      options[key] = next;
      index += 1;
    } else {
      options[key] = true;
    }
  }
  return options;
}

const options = parseArgs(process.argv.slice(2));
const SOURCE_ROOT = path.resolve(
  typeof options['source-root'] === 'string'
    ? options['source-root']
    : '/data/Sounds/Production',
);
const OUTPUT_ROOT = path.resolve(
  typeof options.output === 'string' ? options.output : path.join(SCRIPT_DIR, 'local'),
);
const AUDIO_ROOT = path.join(OUTPUT_ROOT, 'audio');
const MIDI_ROOT = path.join(OUTPUT_ROOT, 'midi');

const PACKS = {
  'av-hiphop-2023': {
    name: 'AngelicVibes Free HipHop Sample Pack 2023',
    sourceDir: 'AV_Free_HipHop_Sample_Pack_2023/AV_Free_HipHop_Sample_Pack_2023',
    sourceArchive: 'AV_Free_HipHop_Sample_Pack_2023.zip',
    licenseStatus: 'blocked-redistribution',
    licenseNote:
      'Pack license permits use in music compositions, but prohibits raw redistribution, server/database upload, and use in products/plugins.',
  },
  'angelicvibes-old-skool': {
    name: 'AngelicVibes Old Skool Sample Pack',
    sourceDir:
      'Free-Old-Skool-Sample-Pack-AngelicVibes/Old-Skool-Sample-Pack-AngelicVibes',
    sourceArchive: 'Free-Old-Skool-Sample-Pack-AngelicVibes.zip',
    licenseStatus: 'unverified',
    licenseNote:
      'No license terms were included in the archive. Treat as unverified for redistribution.',
  },
  'cymatics-zeus-percussion': {
    name: 'Cymatics Infinity Beta Pack 2 — Zeus Percussion (Preview)',
    sourceDir:
      'CymaticsInfinityBetaPack2-V1-i5t/Cymatics - Infinity Beta Pack 2.0/BONUS 2 - Zeus Percussion Collection (Preview)',
    sourceArchive: 'CymaticsInfinityBetaPack2-V1-i5t.zip',
    licenseStatus: 'unverified',
    licenseNote:
      'No license file was included in the preview archive and content is labeled Preview. Treat as unverified for redistribution.',
  },
  'cymatics-infinity-midi': {
    name: 'Cymatics Infinity Beta Pack 2 — MIDI (Preview)',
    sourceDir:
      'CymaticsInfinityBetaPack2-V1-i5t/Cymatics - Infinity Beta Pack 2.0/Infinity MIDI Collection (Preview)',
    sourceArchive: 'CymaticsInfinityBetaPack2-V1-i5t.zip',
    licenseStatus: 'unverified',
    licenseNote:
      'No license file was included in the preview archive and content is labeled Preview. Treat as unverified for redistribution.',
  },
  'rambo011-randoms': {
    name: 'RAMBO011 RANDOMS',
    sourceDir: '[RMB] RAMBO011 RANDOMS',
    sourceArchive: '[RMB]_RAMBO011_RANDOMS.zip',
    licenseStatus: 'unverified',
    licenseNote:
      'Peer-provided with no license file. Commercial acappellas, vocals, and producer tags are excluded. Treat as unverified for redistribution.',
  },
  'mp-amapiano-chords': {
    name: 'Musician Paradise Amapiano Free Chord Presets (MIDI)',
    sourceDir: 'MP_Amapiano_Free_Chord_Presets/MP_Amapiano_Free_MIDI',
    sourceArchive: 'MP_Amapiano_Free_Chord_Presets.zip',
    licenseStatus: 'unverified',
    licenseNote:
      'No license file was included in the archive. MIDI files are included for local testing only.',
  },
};

const AV_ONESHOT_CATEGORIES = {
  'Hi Hats : Percs': 'hi-hats-perc',
  Kicks: 'kick',
  Snares: 'snare',
};

const ANGELIC_ONESHOT_CATEGORIES = {
  Hats: 'hats',
  Kicks: 'kicks',
  Perc: 'perc',
  Snares_Rims_Claps: 'snares-rims-claps',
};

const RAMBO_DIRECTORIES = {
  '[RMB] 808': { category: '808', engineId: 'drums_percussion' },
  '[RMB] BASS': { category: 'bass', engineId: 'synth' },
  '[RMB] FX': { category: 'fx', engineId: 'drums_percussion' },
  '[RMB] KICK': { category: 'kick', engineId: 'drums_percussion' },
  '[RMB] LOGDRUM': { category: 'logdrum', engineId: 'drums_percussion', nested: true },
  '[RMB] PADS': { category: 'pads', engineId: 'synth' },
  '[RMB] SHAKERS': { category: 'shakers', engineId: 'drums_percussion' },
};

const AUDIO_EXTENSIONS = new Set(['.wav', '.mp3', '.ogg', '.flac']);
const PITCH_CLASSES = {
  C: 0,
  'C#': 1,
  DB: 1,
  D: 2,
  'D#': 3,
  EB: 3,
  E: 4,
  F: 5,
  'F#': 6,
  GB: 6,
  G: 7,
  'G#': 8,
  AB: 8,
  A: 9,
  'A#': 10,
  BB: 10,
  B: 11,
};

function toPosix(value) {
  return value.split(path.sep).join('/');
}

function relativeToRepo(filePath) {
  const relative = path.relative(REPO_ROOT, filePath);
  return toPosix(relative.startsWith('..') ? filePath : relative);
}

function slugify(value, maxLength = 72) {
  const slug = value
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!slug) return 'sound';
  return slug.slice(0, maxLength).replace(/-+$/g, '') || 'sound';
}

function displayName(fileName) {
  const base = path.basename(fileName, path.extname(fileName));
  return (
    base
      .replace(/\[RMB\]\s*/gi, '')
      .replace(/[_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || base
  );
}

function walkFiles(directory) {
  if (!fs.existsSync(directory)) return [];
  const out = [];
  const entries = fs
    .readdirSync(directory, { withFileTypes: true })
    .sort((left, right) => left.name.localeCompare(right.name));
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === '__MACOSX') continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(fullPath));
    } else if (entry.isFile()) {
      out.push(fullPath);
    }
  }
  return out;
}

function sha256(filePath) {
  return createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function probeAudio(filePath) {
  try {
    const output = execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        filePath,
      ],
      { encoding: 'utf8' },
    );
    const parsed = JSON.parse(output);
    const audioStream = (parsed.streams ?? []).find(
      (stream) => stream.codec_type === 'audio',
    );
    const duration = Number(parsed.format?.duration ?? audioStream?.duration ?? 0);
    const sampleRate = Number(audioStream?.sample_rate);
    const channels = Number(audioStream?.channels);
    return {
      durationSec: Number.isFinite(duration) ? Number(duration.toFixed(3)) : undefined,
      sampleRate: Number.isFinite(sampleRate) ? Math.round(sampleRate) : undefined,
      channels: Number.isFinite(channels) ? Math.round(channels) : undefined,
      codec: audioStream?.codec_name,
    };
  } catch {
    return {};
  }
}

function parseCymaticsFilename(filePath) {
  const baseName = path.basename(filePath, path.extname(filePath));
  let working = baseName.replace(/^Cymatics\s*-\s*/i, '').trim();
  let pitchClass;
  const pitchMatch = working.match(/\s*-\s*([A-G][#b]?)\s*$/i);
  if (pitchMatch) {
    pitchClass = pitchMatch[1].toUpperCase();
    working = working.slice(0, pitchMatch.index).trim();
  }
  const category = slugify(working.replace(/\s+\d+$/, ''), 48);
  return { category, pitchClass };
}

function rootNoteForPitchClass(pitchClass) {
  if (!pitchClass) return undefined;
  const semitone = PITCH_CLASSES[pitchClass.toUpperCase()];
  if (semitone === undefined) return undefined;
  // Source filenames only specify pitch class; use octave 4 as an inferred test root.
  return 60 + semitone;
}

const selections = [];

function addSelection({
  packId,
  sourcePath,
  engineId,
  category,
  subcategory,
  kind = 'audio',
  pitchClass,
}) {
  const pack = PACKS[packId];
  if (!pack) throw new Error(`Unknown pack: ${packId}`);
  if (!fs.existsSync(sourcePath)) {
    console.warn(`Skipping missing source: ${sourcePath}`);
    return;
  }
  const relativeSource = toPosix(path.relative(SOURCE_ROOT, sourcePath));
  const extension = path.extname(sourcePath).toLowerCase();
  if (kind === 'audio' && !AUDIO_EXTENSIONS.has(extension)) return;
  if (kind === 'midi' && extension !== '.mid') return;

  const slug = slugify(
    [subcategory, path.basename(sourcePath, path.extname(sourcePath))]
      .filter(Boolean)
      .join('-'),
  );
  const extensionToken = extension.replace(/^\./, '');
  const outputSubdir =
    kind === 'midi'
      ? path.join(MIDI_ROOT, packId)
      : subcategory
        ? path.join(AUDIO_ROOT, engineId, packId, category, subcategory)
        : path.join(AUDIO_ROOT, engineId, packId, category);
  const baseOutputName = kind === 'midi' ? `${slug}.mid` : `${slug}${extension}`;
  selections.push({
    packId,
    sourcePath,
    relativeSource,
    engineId,
    category,
    subcategory,
    kind,
    pitchClass,
    slug,
    extensionToken,
    outputSubdir,
    baseOutputName,
  });
}

function addPackDirectory({
  packId,
  directory,
  engineId,
  categories,
  defaultCategory,
  extensions,
  kind = 'audio',
}) {
  const root = path.join(SOURCE_ROOT, PACKS[packId].sourceDir, directory);
  if (!fs.existsSync(root)) {
    console.warn(`Skipping missing directory: ${root}`);
    return;
  }
  for (const fullPath of walkFiles(root)) {
    const extension = path.extname(fullPath).toLowerCase();
    if (kind === 'midi') {
      if (extension !== '.mid') continue;
    } else {
      if (!extensions.has(extension)) continue;
      if (path.basename(fullPath).startsWith('-This bonus pack')) continue;
    }
    const category = categories
      ? categories[path.basename(path.dirname(fullPath))] ??
        slugify(path.basename(path.dirname(fullPath)), 48)
      : defaultCategory ?? 'uncategorized';
    addSelection({
      packId,
      sourcePath: fullPath,
      engineId,
      category,
      kind,
    });
  }
}

function buildSelections() {
  // AngelicVibes Free HipHop 2023 — one-shots only.
  addPackDirectory({
    packId: 'av-hiphop-2023',
    directory: 'One Shots',
    engineId: 'drums_percussion',
    categories: AV_ONESHOT_CATEGORIES,
    extensions: new Set(['.wav']),
  });

  // AngelicVibes Old Skool — one-shots only.
  addPackDirectory({
    packId: 'angelicvibes-old-skool',
    directory: 'One Shots',
    engineId: 'drums_percussion',
    categories: ANGELIC_ONESHOT_CATEGORIES,
    extensions: new Set(['.wav']),
  });

  // Cymatics Zeus percussion preview — tuned and untuned one-shots.
  const zeusRoot = path.join(
    SOURCE_ROOT,
    PACKS['cymatics-zeus-percussion'].sourceDir,
  );
  if (fs.existsSync(zeusRoot)) {
    for (const fullPath of walkFiles(zeusRoot)) {
      if (path.extname(fullPath).toLowerCase() !== '.wav') continue;
      if (path.basename(fullPath).startsWith('-This bonus pack')) continue;
      const parsed = parseCymaticsFilename(fullPath);
      addSelection({
        packId: 'cymatics-zeus-percussion',
        sourcePath: fullPath,
        engineId: 'drums_percussion',
        category: parsed.category,
        pitchClass: parsed.pitchClass,
      });
    }
  }

  // RAMBO011 — exclude ACCAPPELLA, VOX, and producer tags.
  const ramboRoot = path.join(SOURCE_ROOT, PACKS['rambo011-randoms'].sourceDir);
  if (fs.existsSync(ramboRoot)) {
    for (const [dirName, config] of Object.entries(RAMBO_DIRECTORIES)) {
      const dirRoot = path.join(ramboRoot, dirName);
      if (!fs.existsSync(dirRoot)) {
        console.warn(`Skipping missing directory: ${dirRoot}`);
        continue;
      }
      for (const fullPath of walkFiles(dirRoot)) {
        const extension = path.extname(fullPath).toLowerCase();
        // Skip wma/aiff/dwp and other containers unsupported by the sampler.
        if (extension !== '.wav' && extension !== '.mp3') continue;
        const relativeInsideDir = path.relative(dirRoot, fullPath);
        const nestedDirs = path.dirname(relativeInsideDir);
        const subcategory =
          config.nested && nestedDirs && nestedDirs !== '.'
            ? slugify(nestedDirs.split(path.sep).join('-'), 32)
            : undefined;
        addSelection({
          packId: 'rambo011-randoms',
          sourcePath: fullPath,
          engineId: config.engineId,
          category: config.category,
          subcategory,
        });
      }
    }
  }

  // MIDI references for local chord/progression testing.
  addPackDirectory({
    packId: 'mp-amapiano-chords',
    directory: '',
    engineId: 'piano_keys',
    kind: 'midi',
    defaultCategory: 'chord-progression',
    extensions: new Set(['.mid']),
  });

  addPackDirectory({
    packId: 'cymatics-infinity-midi',
    directory: '',
    engineId: 'piano_keys',
    kind: 'midi',
    defaultCategory: 'progression',
    extensions: new Set(['.mid']),
  });
}

function reserveUniqueName(usedFiles, directory, baseName) {
  const key = path.join(directory, baseName);
  if (!usedFiles.has(key)) {
    usedFiles.add(key);
    return baseName;
  }
  const extension = path.extname(baseName);
  const stem = baseName.slice(0, -extension.length);
  for (let index = 2; index < 1000; index += 1) {
    const candidate = `${stem}-${index}${extension}`;
    const candidateKey = path.join(directory, candidate);
    if (!usedFiles.has(candidateKey)) {
      usedFiles.add(candidateKey);
      return candidate;
    }
  }
  throw new Error(`Unable to allocate unique file name for ${baseName}`);
}

function reserveUniqueId(usedIds, rawId) {
  let id = rawId.slice(0, 120);
  if (!usedIds.has(id)) {
    usedIds.add(id);
    return id;
  }
  for (let index = 2; index < 10000; index += 1) {
    const suffix = `-${index}`;
    const candidate = `${id.slice(0, 120 - suffix.length)}${suffix}`;
    if (!usedIds.has(candidate)) {
      usedIds.add(candidate);
      return candidate;
    }
  }
  throw new Error(`Unable to allocate unique asset ID for ${rawId}`);
}

function main() {
  if (!fs.existsSync(SOURCE_ROOT)) {
    throw new Error(`Source root does not exist: ${SOURCE_ROOT}`);
  }
  if (!fs.existsSync(path.join(SCRIPT_DIR, '..', 'pnpm-workspace.yaml'))) {
    throw new Error(`Unexpected repository root: ${REPO_ROOT}`);
  }

  buildSelections();
  if (selections.length === 0) {
    throw new Error('No source assets matched the selection rules.');
  }

  // Remove only generated content, never user-authored files outside local/.
  fs.rmSync(AUDIO_ROOT, { recursive: true, force: true });
  fs.rmSync(MIDI_ROOT, { recursive: true, force: true });
  fs.mkdirSync(AUDIO_ROOT, { recursive: true });
  fs.mkdirSync(MIDI_ROOT, { recursive: true });

  const usedFiles = new Set();
  const usedIds = new Set();
  const assets = [];
  const stats = {
    audio: 0,
    midi: 0,
    skippedUnsupported: 0,
    totalBytes: 0,
  };

  for (const selection of selections) {
    const outputName = reserveUniqueName(
      usedFiles,
      selection.outputSubdir,
      selection.baseOutputName,
    );
    const outputPath = path.join(selection.outputSubdir, outputName);
    fs.mkdirSync(selection.outputSubdir, { recursive: true });
    fs.copyFileSync(selection.sourcePath, outputPath);

    const rawId = `local-${slugify(
      [selection.packId, selection.category, selection.subcategory, selection.slug]
        .filter(Boolean)
        .join('-'),
      110,
    )}`;
    const id = reserveUniqueId(usedIds, rawId);
    const isMidi = selection.kind === 'midi';
    const probe = isMidi ? {} : probeAudio(outputPath);
    const bytes = fs.statSync(outputPath).size;
    const mimeType = isMidi
      ? 'audio/midi'
      : selection.extensionToken === 'mp3'
        ? 'audio/mpeg'
        : selection.extensionToken === 'wav'
          ? 'audio/wav'
          : selection.extensionToken === 'ogg'
            ? 'audio/ogg'
            : 'audio/flac';
    const pack = PACKS[selection.packId];
    const pitchClass = selection.pitchClass;
    const rootNote = rootNoteForPitchClass(pitchClass);

    assets.push({
      id,
      name: displayName(selection.sourcePath),
      kind: isMidi ? 'midi' : 'sample',
      engineId: selection.engineId,
      packId: selection.packId,
      category: selection.category,
      ...(selection.subcategory ? { subcategory: selection.subcategory } : {}),
      tags: [
        'local-test-only',
        selection.category,
        ...(selection.engineId === 'drums_percussion' ? ['percussion'] : ['sample-source']),
      ],
      file: relativeToRepo(outputPath),
      mimeType,
      format: selection.extensionToken,
      bytes,
      sha256: sha256(outputPath),
      ...(probe.durationSec !== undefined ? { durationSec: probe.durationSec } : {}),
      ...(probe.sampleRate !== undefined ? { sampleRate: probe.sampleRate } : {}),
      ...(probe.channels !== undefined ? { channels: probe.channels } : {}),
      ...(probe.codec ? { codec: probe.codec } : {}),
      ...(pitchClass ? { pitchClass } : {}),
      ...(rootNote !== undefined
        ? { rootNote, rootNoteConfidence: 'inferred-from-pitch-class' }
        : {}),
      sourceFile: selection.relativeSource,
      sourcePack: pack.name,
      sourceArchive: pack.sourceArchive,
      licenseStatus: pack.licenseStatus,
      licenseNote: pack.licenseNote,
      localOnly: true,
      redistributionAllowed: false,
      approvalStatus: 'not-approved',
    });
    if (isMidi) stats.midi += 1;
    else stats.audio += 1;
    stats.totalBytes += bytes;
  }

  const packs = Object.entries(PACKS)
    .filter(([packId]) => assets.some((asset) => asset.packId === packId))
    .map(([packId, pack]) => {
      const packAssets = assets.filter((asset) => asset.packId === packId);
      const categories = [...new Set(packAssets.map((asset) => asset.category))].sort();
      return {
        id: packId,
        name: pack.name,
        sourceDir: pack.sourceDir,
        sourceArchive: pack.sourceArchive,
        licenseStatus: pack.licenseStatus,
        licenseNote: pack.licenseNote,
        localOnly: true,
        redistributionAllowed: false,
        approvalStatus: 'not-approved',
        assetCount: packAssets.length,
        categories,
      };
    });

  const manifest = {
    schemaVersion: 1,
    mode: 'local-test-only',
    generatedAt: new Date().toISOString(),
    sourceRoot: SOURCE_ROOT,
    redistributionAllowed: false,
    notice:
      'Local testing only. Assets were copied from peer/shared packs without verified redistribution permission. Do not commit, ship, or upload to R2.',
    summary: {
      packCount: packs.length,
      assetCount: assets.length,
      audioCount: stats.audio,
      midiCount: stats.midi,
      totalBytes: stats.totalBytes,
      engines: countBy(assets, (asset) => asset.engineId),
    },
    packs,
    assets,
  };

  const registryEngines = {};
  for (const asset of assets) {
    const engine = (registryEngines[asset.engineId] ??= {
      assetCount: 0,
      packs: {},
    });
    engine.assetCount += 1;
    const pack = (engine.packs[asset.packId] ??= {
      assetCount: 0,
      categories: {},
    });
    pack.assetCount += 1;
    const category = (pack.categories[asset.category] ??= []);
    category.push(asset.id);
  }
  for (const engine of Object.values(registryEngines)) {
    for (const pack of Object.values(engine.packs)) {
      for (const ids of Object.values(pack.categories)) ids.sort();
    }
  }

  const registry = {
    schemaVersion: 1,
    mode: 'local-test-only',
    generatedAt: manifest.generatedAt,
    redistributionAllowed: false,
    notice: manifest.notice,
    summary: manifest.summary,
    engines: registryEngines,
    assets: assets.map((asset) => ({
      id: asset.id,
      name: asset.name,
      kind: asset.kind,
      engineId: asset.engineId,
      packId: asset.packId,
      category: asset.category,
      file: asset.file,
      ...(asset.durationSec !== undefined ? { durationSec: asset.durationSec } : {}),
      ...(asset.rootNote !== undefined ? { rootNote: asset.rootNote } : {}),
    })),
  };

  fs.writeFileSync(
    path.join(OUTPUT_ROOT, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  fs.writeFileSync(
    path.join(OUTPUT_ROOT, 'registry.json'),
    `${JSON.stringify(registry, null, 2)}\n`,
  );

  // Fail loudly if any generated file is missing or outside the local root.
  for (const asset of assets) {
    const resolved = path.resolve(REPO_ROOT, asset.file);
    if (!resolved.startsWith(OUTPUT_ROOT + path.sep)) {
      throw new Error(`Generated file escaped local output: ${asset.file}`);
    }
    if (!fs.existsSync(resolved)) {
      throw new Error(`Generated file missing: ${asset.file}`);
    }
  }

  console.log(
    `Built local sound library: ${assets.length} assets (${stats.audio} audio, ${stats.midi} MIDI) across ${packs.length} packs`,
  );
  console.log(`  output: ${relativeToRepo(OUTPUT_ROOT)}`);
  console.log(`  total size: ${(stats.totalBytes / (1024 * 1024)).toFixed(1)} MB`);
  for (const pack of packs) {
    console.log(`  - ${pack.id}: ${pack.assetCount} assets [${pack.licenseStatus}]`);
  }
  const engineSummary = Object.entries(manifest.summary.engines)
    .map(([engineId, count]) => `${engineId}=${count}`)
    .join(', ');
  console.log(`  engines: ${engineSummary}`);
}

function countBy(items, getKey) {
  const counts = {};
  for (const item of items) {
    const key = getKey(item);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

main();
