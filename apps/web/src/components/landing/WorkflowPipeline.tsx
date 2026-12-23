'use client';

import { useRef } from 'react';
import Link from 'next/link';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { ArrowRight } from 'lucide-react';
import { buttonVariants } from '@velodeck/ui/components/button';

gsap.registerPlugin(ScrollTrigger, useGSAP);

const STAGES = [
  {
    step: '01',
    title: 'Prompt or tap the groove',
    detail:
      'Describe a mood to the AI Co-Producer or tap a rough 2-bar rhythm on the 16-pad MPC rack.',
    borderClass: 'border-track-drums',
    textClass: 'text-track-drums',
  },
  {
    step: '02',
    title: 'Edit notes & sculpt WebAudio macros',
    detail:
      'Tweak Scale-Locked Piano Roll notes and turn Cutoff, Punch, Decay, Drive, and Space in real time.',
    borderClass: 'border-track-melody',
    textClass: 'text-track-melody',
  },
  {
    step: '03',
    title: 'Save, export, and share',
    detail:
      'Save your session, render MIDI or WAV stems, and request a DAW handoff guide only when you need one.',
    borderClass: 'border-primary',
    textClass: 'text-primary',
  },
];

export function WorkflowPipeline() {
  const ref = useRef<HTMLElement | null>(null);

  useGSAP(
    () => {
      gsap.from('.pipeline-item', {
        y: 20,
        opacity: 0,
        duration: 0.6,
        stagger: 0.12,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: ref.current,
          start: 'top 80%',
          once: true,
        },
      });
    },
    { scope: ref },
  );

  return (
    <section ref={ref} className="bg-studio-bg py-20">
      <div className="mx-auto max-w-6xl px-6">
        <div className="grid gap-10 lg:grid-cols-3">
          {STAGES.map((stage) => (
            <div
              key={stage.step}
              className={`pipeline-item flex flex-col justify-between border-t-2 pt-5 ${stage.borderClass}`}
            >
              <div>
                <span
                  className={`font-mono text-xs font-semibold ${stage.textClass}`}
                >
                  {stage.step}
                </span>
                <h3 className="mt-2 font-display text-lg font-semibold text-studio-fg">
                  {stage.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-studio-muted">
                  {stage.detail}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-14 flex flex-col items-start justify-between gap-6 rounded-md border border-studio-border bg-studio-card p-8 sm:flex-row sm:items-center">
          <div>
            <h3 className="font-display text-2xl font-bold text-studio-fg">
              Ready to make your first track?
            </h3>
            <p className="mt-1 text-sm text-studio-muted">
              No account needed to audition synths, edit the Piano Roll, or tap the 16-pad rack.
            </p>
          </div>
          <Link
            href="/sandbox"
            className={buttonVariants({
              size: 'lg',
              className: 'h-11 gap-2 px-6 text-sm font-semibold',
            })}
          >
            Launch Sandbox
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}
