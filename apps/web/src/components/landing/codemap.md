# apps/web/src/components/landing/

## Responsibility
Marketing page sections: nav, hero, DAW showcase, workflow, footer.

## Design
`HeroSoundstage` reads the live Zustand demo session. The other sections are presentational.

## Flow
`app/page.tsx` stacks these components. They do not load a saved project.

## Integration
Track colors come from the studio tokens, not a second palette.
