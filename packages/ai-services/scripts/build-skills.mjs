import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKILLS_ROOT = join(PACKAGE_ROOT, 'src', 'skills');
const OUTPUT_FILE = join(PACKAGE_ROOT, 'src', 'generated', 'skills.ts');

const MAX_SKILL_BODY_BYTES = 24_000;
const MAX_SKILL_BODY_LINES = 500;
const MAX_REFERENCE_BYTES = 24_000;
const MAX_REFERENCES_PER_SKILL = 8;
const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SUPPORTED_FRONTMATTER_KEYS = new Set([
  'name',
  'description',
  'license',
  'compatibility',
  'allowed-tools',
]);

function fail(message) {
  throw new Error(`[skills] ${message}`);
}

function parseScalar(raw, key) {
  const value = raw.trim();
  if (!value) return '';
  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      return JSON.parse(value);
    } catch {
      fail(`${key} has an invalid double-quoted value.`);
    }
  }
  if (value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  return value;
}

function parseSkillFile(source, fileName) {
  const normalized = source.replace(/\r\n?/g, '\n');
  if (!normalized.startsWith('---\n')) {
    fail(`${fileName} must start with YAML frontmatter.`);
  }
  const end = normalized.indexOf('\n---\n', 4);
  if (end === -1) {
    fail(`${fileName} is missing the closing frontmatter delimiter.`);
  }
  const header = normalized.slice(4, end);
  const body = normalized.slice(end + 5).trim();
  const fields = {};
  for (const line of header.split('\n')) {
    if (!line.trim()) continue;
    if (line.startsWith(' ') || line.startsWith('\t')) {
      fail(`${fileName} uses unsupported nested frontmatter: ${line.trim()}`);
    }
    const separator = line.indexOf(':');
    if (separator === -1) {
      fail(`${fileName} has an invalid frontmatter line: ${line}`);
    }
    const key = line.slice(0, separator).trim();
    if (!SUPPORTED_FRONTMATTER_KEYS.has(key)) {
      fail(`${fileName} uses unsupported frontmatter key "${key}".`);
    }
    if (key in fields) {
      fail(`${fileName} repeats frontmatter key "${key}".`);
    }
    fields[key] = parseScalar(line.slice(separator + 1), key);
  }
  return { fields, body };
}

function firstHeading(markdown, fallback) {
  const match = markdown.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : fallback;
}

async function readReferences(skillDir, skillName) {
  const referencesDir = join(skillDir, 'references');
  let entries;
  try {
    entries = await readdir(referencesDir, { withFileTypes: true });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }

  const files = entries
    .filter((entry) => !entry.name.startsWith('.'))
    .sort((left, right) => left.name.localeCompare(right.name));
  if (files.length > MAX_REFERENCES_PER_SKILL) {
    fail(`${skillName} has more than ${MAX_REFERENCES_PER_SKILL} references.`);
  }

  const references = [];
  for (const entry of files) {
    if (!entry.isFile()) {
      fail(`${skillName}/references must be one level deep; found "${entry.name}".`);
    }
    if (extname(entry.name).toLowerCase() !== '.md') {
      fail(`${skillName}/references/${entry.name} must be a Markdown file.`);
    }
    const id = entry.name.slice(0, -3);
    if (!NAME_PATTERN.test(id)) {
      fail(`${skillName}/references/${entry.name} must use a lowercase-hyphen id.`);
    }
    const content = (await readFile(join(referencesDir, entry.name), 'utf8'))
      .replace(/\r\n?/g, '\n')
      .trim();
    if (!content) {
      fail(`${skillName}/references/${entry.name} is empty.`);
    }
    const bytes = Buffer.byteLength(content, 'utf8');
    if (bytes > MAX_REFERENCE_BYTES) {
      fail(`${skillName}/references/${entry.name} exceeds ${MAX_REFERENCE_BYTES} bytes.`);
    }
    references.push({
      id,
      title: firstHeading(content, id),
      content,
    });
  }
  return references;
}

async function buildManifest() {
  let entries;
  try {
    entries = await readdir(SKILLS_ROOT, { withFileTypes: true });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      fail(`Skill directory ${SKILLS_ROOT} does not exist.`);
    }
    throw error;
  }

  const skillDirs = entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .sort((left, right) => left.name.localeCompare(right.name));
  if (skillDirs.length === 0) {
    fail('No skills were found.');
  }

  const skills = [];
  const seenNames = new Set();
  for (const entry of skillDirs) {
    const directoryName = entry.name;
    const skillDir = join(SKILLS_ROOT, directoryName);
    const skillFile = join(skillDir, 'SKILL.md');
    let source;
    try {
      source = await readFile(skillFile, 'utf8');
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
        fail(`${directoryName} is missing SKILL.md.`);
      }
      throw error;
    }

    const { fields, body } = parseSkillFile(source, `${directoryName}/SKILL.md`);
    const name = fields.name;
    if (!name || !NAME_PATTERN.test(name) || name.length > 64) {
      fail(`${directoryName} has an invalid skill name; use <=64 lowercase letters, digits or hyphens.`);
    }
    if (name !== directoryName) {
      fail(`${directoryName}/SKILL.md name "${name}" must match its directory name.`);
    }
    if (seenNames.has(name)) {
      fail(`Duplicate skill name "${name}".`);
    }
    const description = fields.description;
    if (!description) {
      fail(`${directoryName} is missing a description.`);
    }
    if (description.length > 1024) {
      fail(`${directoryName} description exceeds 1024 characters.`);
    }
    if (!body) {
      fail(`${directoryName} has an empty body.`);
    }
    const bodyLines = body.split('\n').length;
    if (bodyLines > MAX_SKILL_BODY_LINES) {
      fail(`${directoryName} body exceeds ${MAX_SKILL_BODY_LINES} lines.`);
    }
    const bodyBytes = Buffer.byteLength(body, 'utf8');
    if (bodyBytes > MAX_SKILL_BODY_BYTES) {
      fail(`${directoryName} body exceeds ${MAX_SKILL_BODY_BYTES} bytes.`);
    }

    const references = await readReferences(skillDir, name);
    const totalBytes =
      bodyBytes + references.reduce((sum, reference) => sum + Buffer.byteLength(reference.content, 'utf8'), 0);
    if (totalBytes > MAX_SKILL_BODY_BYTES * 2) {
      fail(`${directoryName} and its references exceed the total size cap.`);
    }

    const metadata = {};
    for (const key of ['license', 'compatibility', 'allowed-tools']) {
      if (fields[key]) metadata[key] = fields[key];
    }
    seenNames.add(name);
    skills.push({
      name,
      description,
      body,
      references,
      ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
    });
  }
  return skills;
}

const manifest = await buildManifest();
const output = `/* Generated by scripts/build-skills.mjs. Do not edit. */
export interface GeneratedSkillReference {
  id: string;
  title: string;
  content: string;
}

export interface GeneratedSkillRecord {
  name: string;
  description: string;
  body: string;
  references: GeneratedSkillReference[];
  metadata?: Record<string, string>;
}

export const GENERATED_SKILLS: GeneratedSkillRecord[] = ${JSON.stringify(manifest, null, 2)};
`;

await mkdir(dirname(OUTPUT_FILE), { recursive: true });
await writeFile(OUTPUT_FILE, output, 'utf8');
console.log(`[skills] Built ${manifest.length} skills -> ${OUTPUT_FILE}`);
