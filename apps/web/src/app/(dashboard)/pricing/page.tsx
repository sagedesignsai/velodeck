import Link from 'next/link';
import { Check } from 'lucide-react';
import { Badge } from '@velodeck/ui/components/badge';
import { Button } from '@velodeck/ui/components/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@velodeck/ui/components/card';

const PLANS = [
  {
    name: 'Free ("Sketchpad")',
    price: '$0',
    period: 'forever',
    description: 'Unlimited sandbox playback, Quick-Edit Piano Roll, and 16-pad drumming.',
    features: [
      'Unlimited Studio Sandbox & WebAudio preview',
      'Quick-Edit Piano Roll & 16-Pad Drum Rack',
      '15 AI Co-Producer messages / month',
      '5 single-track .mid exports / month',
    ],
    cta: 'Start Jamming',
    href: '/sandbox',
    highlighted: false,
  },
  {
    name: 'Pro',
    price: '$14',
    period: '/month',
    description: 'Full AI Sound Designer, WebCodecs stem rendering, and unlimited DAW packs.',
    features: [
      '300 AI Co-Producer messages / month',
      'Unlimited .mid + full DAW .zip packs',
      'Custom AI SynthPatch design & macro tweaking',
      'Client-side 48kHz .wav & .opus stem export',
    ],
    cta: 'Upgrade to Pro',
    href: '/projects',
    highlighted: true,
  },
  {
    name: 'Studio / Tauri+',
    price: '$29',
    period: '/month',
    description: 'Built for desktop & mobile power users with native DAW folder sync.',
    features: [
      '1,000 AI Co-Producer messages / month',
      '360px always-on-top Tauri Companion HUD',
      'Direct FL Studio Scores folder injection',
      'OS drag-out stems & custom sample pad uploads',
    ],
    cta: 'Get Studio+',
    href: '/projects',
    highlighted: false,
  },
];

export default function PricingPage() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8">
      <div className="text-center">
        <Badge variant="outline" className="mb-3 border-[#22C55E]/40 text-[#22C55E]">
          Unlimited Creative Play
        </Badge>
        <h1 className="text-3xl font-bold tracking-tight">
          Plans &amp; Export Credits
        </h1>
        <p className="mt-2 text-sm text-studio-muted">
          Sketch, tap pads, and audition synths for free. Upgrade when you are ready for studio-grade stems and native DAW sync.
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        {PLANS.map((plan) => (
          <Card
            key={plan.name}
            className={
              plan.highlighted
                ? 'border-[#22C55E] bg-studio-card text-studio-fg'
                : 'border-studio-border bg-studio-card text-studio-fg'
            }
          >
            <CardHeader>
              <CardTitle className="text-lg">{plan.name}</CardTitle>
              <div className="mt-2 flex items-baseline gap-1">
                <span className="text-3xl font-bold">{plan.price}</span>
                <span className="text-xs text-studio-muted">{plan.period}</span>
              </div>
              <CardDescription className="text-xs text-studio-muted">
                {plan.description}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2.5">
              {plan.features.map((feat) => (
                <div key={feat} className="flex items-start gap-2 text-xs">
                  <Check className="mt-0.5 size-3.5 shrink-0 text-[#22C55E]" />
                  <span>{feat}</span>
                </div>
              ))}
            </CardContent>
            <CardFooter>
              <Button
                render={<Link href={plan.href} />}
                className={
                  plan.highlighted
                    ? 'w-full bg-[#22C55E] font-semibold text-black hover:bg-[#22C55E]/90'
                    : 'w-full border border-studio-border bg-studio-elevated text-studio-fg hover:bg-studio-bg'
                }
              >
                {plan.cta}
              </Button>
            </CardFooter>
          </Card>
        ))}
      </div>
    </div>
  );
}
