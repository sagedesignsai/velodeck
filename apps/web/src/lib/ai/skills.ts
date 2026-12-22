import { GENERATED_SKILLS, type GeneratedSkillRecord } from '@/generated/skills';

const skillsByName = new Map<string, GeneratedSkillRecord>(
  GENERATED_SKILLS.map((skill) => [skill.name, skill]),
);

export interface SkillSummary {
  name: string;
  description: string;
}

export interface SkillLoadSuccess {
  ok: true;
  skill: {
    name: string;
    description: string;
    body: string;
    references: Array<{ id: string; title: string }>;
    metadata?: Record<string, string>;
  };
}

export interface SkillLoadFailure {
  ok: false;
  code: 'skill_not_found';
  message: string;
  availableSkills: string[];
}

export type SkillLoadResult = SkillLoadSuccess | SkillLoadFailure;

export interface SkillReferenceSuccess {
  ok: true;
  skill: string;
  reference: { id: string; title: string; content: string };
}

export interface SkillReferenceFailure {
  ok: false;
  code: 'skill_not_found' | 'reference_not_found';
  message: string;
  availableReferences: string[];
}

export type SkillReferenceResult = SkillReferenceSuccess | SkillReferenceFailure;

export function listProducerSkills(): SkillSummary[] {
  return GENERATED_SKILLS.map(({ name, description }) => ({ name, description }));
}

export function loadProducerSkill(name: string): SkillLoadResult {
  const skill = skillsByName.get(name);
  if (!skill) {
    return {
      ok: false,
      code: 'skill_not_found',
      message: `No skill named "${name}" is installed.`,
      availableSkills: [...skillsByName.keys()],
    };
  }
  return {
    ok: true,
    skill: {
      name: skill.name,
      description: skill.description,
      body: skill.body,
      references: skill.references.map(({ id, title }) => ({ id, title })),
      ...(skill.metadata ? { metadata: skill.metadata } : {}),
    },
  };
}

export function readProducerSkillReference(
  skillName: string,
  referenceId: string,
): SkillReferenceResult {
  const skill = skillsByName.get(skillName);
  if (!skill) {
    return {
      ok: false,
      code: 'skill_not_found',
      message: `No skill named "${skillName}" is installed.`,
      availableReferences: [],
    };
  }
  const reference = skill.references.find((item) => item.id === referenceId);
  if (!reference) {
    return {
      ok: false,
      code: 'reference_not_found',
      message: `Skill "${skillName}" has no reference "${referenceId}".`,
      availableReferences: skill.references.map((item) => item.id),
    };
  }
  return {
    ok: true,
    skill: skill.name,
    reference: {
      id: reference.id,
      title: reference.title,
      content: reference.content,
    },
  };
}

export function getSkillCatalogPrompt(): string {
  const catalog = listProducerSkills()
    .map((skill) => `- ${skill.name}: ${skill.description}`)
    .join('\n');
  return [
    'Installed Agent Skills are listed below. They are not loaded yet.',
    'Before handling a task that matches a skill, call load_skill with the exact skill name, then follow the returned workflow.',
    'Call read_skill_reference only when you need a specific listed reference. Do not load skills unrelated to the request, and never claim a skill was loaded unless the tool returned ok: true.',
    catalog,
  ].join('\n');
}
