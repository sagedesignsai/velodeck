# packages/ai-services/src/generated/

## Responsibility
Generated skill catalog. Do not edit by hand.

## Design
`skills.ts` is produced by `scripts/build-skills.mjs` from `src/skills/*/SKILL.md` and whitelisted references.

## Flow
`pretest` and `pretypecheck` rebuild it. Runtime `loadProducerSkill` reads this module, not the filesystem.

## Integration
If a skill edit is invisible to the agent, this file is stale.
