import { describe, expect, it } from 'vitest';
import {
  getSkillCatalogPrompt,
  listProducerSkills,
  loadProducerSkill,
  readProducerSkillReference,
} from './skills';

describe('Agent Skills runtime', () => {
  it('exposes only name and description in the startup catalog', () => {
    const skills = listProducerSkills();
    expect(skills.map((skill) => skill.name)).toEqual(
      expect.arrayContaining(['beat-production', 'sound-design', 'memory']),
    );
    expect(Object.keys(skills[0]!).sort()).toEqual(['description', 'name']);
    const catalog = getSkillCatalogPrompt();
    expect(catalog).toContain('call load_skill');
    expect(catalog).toContain('beat-production');
    expect(catalog).not.toContain('## Start from the request');
  });

  it('loads full skill content and lists references without embedding their bodies', () => {
    const result = loadProducerSkill('beat-production');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.skill.name).toBe('beat-production');
    expect(result.skill.body).toContain('Give every part a job');
    expect(result.skill.references).toEqual([
      { id: 'arrangement', title: 'Arrangement reference' },
    ]);
    expect(JSON.stringify(result.skill.references)).not.toContain('frequency ranges');
  });

  it('reads a whitelisted reference by id', () => {
    const result = readProducerSkillReference('beat-production', 'arrangement');
    expect(result).toEqual({
      ok: true,
      skill: 'beat-production',
      reference: {
        id: 'arrangement',
        title: 'Arrangement reference',
        content: expect.stringContaining('Energy without clutter'),
      },
    });
  });

  it('returns structured errors for unknown skills and references', () => {
    expect(loadProducerSkill('not-a-skill')).toMatchObject({
      ok: false,
      code: 'skill_not_found',
      availableSkills: expect.arrayContaining(['research']),
    });
    expect(readProducerSkillReference('not-a-skill', 'missing')).toMatchObject({
      ok: false,
      code: 'skill_not_found',
    });
    expect(readProducerSkillReference('research', 'arrangement')).toMatchObject({
      ok: false,
      code: 'reference_not_found',
      availableReferences: [],
    });
    expect(readProducerSkillReference('beat-production', '../SKILL')).toMatchObject({
      ok: false,
      code: 'reference_not_found',
    });
  });
});
