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
      <Tabs defaultValue="piano-roll" className="flex h-full flex-col gap-0">
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-studio-border px-3">
          <TabsList className="h-8 bg-studio-bg">
            <TabsTrigger value="piano-roll" className="gap-1.5 px-3 text-xs">
              <Piano className="size-3.5" />
              Piano Roll
            </TabsTrigger>
            <TabsTrigger value="drum-pads" className="gap-1.5 px-3 text-xs">
              <Grid className="size-3.5" />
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
