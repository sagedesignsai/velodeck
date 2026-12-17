import { LandingNav } from '@/components/landing/LandingNav';
import { HeroSoundstage } from '@/components/landing/HeroSoundstage';
import { DawTranslationShowcase } from '@/components/landing/DawTranslationShowcase';
import { WorkflowPipeline } from '@/components/landing/WorkflowPipeline';
import { LandingFooter } from '@/components/landing/LandingFooter';

export default function HomePage() {
  return (
    <div className="min-h-screen bg-studio-bg text-studio-fg">
      <LandingNav />
      <main>
        <HeroSoundstage />
        <DawTranslationShowcase />
        <WorkflowPipeline />
      </main>
      <LandingFooter />
    </div>
  );
}
