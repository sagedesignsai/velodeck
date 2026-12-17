'use client';

import { Grid, Piano } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@velodeck/ui/components/tabs';
import { PianoRollCanvas } from './PianoRollCanvas';
import { DrumPadRack } from './DrumPadRack';

interface BottomEditorDrawerProps {
  onAskAiEditBars: (trackId: string, barStart: number, barEnd: number) => void;
}

export function BottomEditorDrawer({ onAskAiEditBars }: BottomEditorDrawerProps) {
  return (
    <section className="flex h-full flex-col border-t border-studio-border bg-studio-card">
      <Tabs defaultValue="piano-roll" className="flex h-full flex-col">
        <div className="flex h-8 shrink-0 items-center justify-between border-b border-studio-border px-2.5">
          <TabsList className="h-6 bg-studio-bg p-0.5">
            <TabsTrigger value="piano-roll" className="h-5 gap-1 px-2.5 text-[11px]">
              <Piano className="size-3" />
              Piano Roll
            </TabsTrigger>
            <TabsTrigger value="drum-pads" className="h-5 gap-1 px-2.5 text-[11px]">
              <Grid className="size-3" />
              16-Pad Drum Rack
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="piano-roll" className="mt-0 flex-1 overflow-hidden">
          <PianoRollCanvas onAskAiEditBars={onAskAiEditBars} />
        </TabsContent>
        <TabsContent value="drum-pads" className="mt-0 flex-1 overflow-hidden">
          <DrumPadRack />
        </TabsContent>
      </Tabs>
    </section>
  );
}
