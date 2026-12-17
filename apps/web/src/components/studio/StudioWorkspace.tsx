'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/use-auth';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@velodeck/ui/components/dialog';
import { Button } from '@velodeck/ui/components/button';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@velodeck/ui/components/resizable';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@velodeck/ui/components/sheet';
import { useStudioStore } from '@/stores/use-studio-store';
import { StudioHeader } from './StudioHeader';
import { TrackMixerRail } from './TrackMixerRail';
import { PlaylistCanvas } from './PlaylistCanvas';
import { RightStudioRack } from './RightStudioRack';
import { BottomEditorDrawer } from './BottomEditorDrawer';
import { TransportBar } from './TransportBar';
import { AiCoProducerPanel } from './AiCoProducerPanel';

export function StudioWorkspace() {
  const { isAuthenticated } = useAuth();
  const isGuest = !isAuthenticated;

  const [editorOpen, setEditorOpen] = useState(true);
  const [aiOpen, setAiOpen] = useState(false);
  const [mobileRackOpen, setMobileRackOpen] = useState(false);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [contextChip, setContextChip] = useState<string | null>(null);

  const togglePlay = useStudioStore((s) => s.togglePlay);
  const selectTrack = useStudioStore((s) => s.selectTrack);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setAiOpen((v) => !v);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePlay]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-studio-bg text-studio-fg">
      <StudioHeader
        isGuest={isGuest}
        onOpenAuthModal={() => setAuthDialogOpen(true)}
        onToggleAi={() => setAiOpen((v) => !v)}
      />

      <div className="flex flex-1 overflow-hidden">
        <div className="flex flex-1 flex-col overflow-hidden">
          {editorOpen ? (
            <ResizablePanelGroup orientation="vertical" className="flex-1">
              <ResizablePanel defaultSize={55} minSize={30}>
                <div className="flex h-full overflow-hidden">
                  <TrackMixerRail />
                  <PlaylistCanvas />
                </div>
              </ResizablePanel>
              <ResizableHandle className="h-1 bg-studio-border hover:bg-[#EC4899]/60" />
              <ResizablePanel defaultSize={45} minSize={25}>
                <BottomEditorDrawer
                  onAskAiEditBars={(trackId, barStart, barEnd) => {
                    selectTrack(trackId);
                    setContextChip(`Bars ${barStart}-${barEnd}`);
                    setAiOpen(true);
                  }}
                />
              </ResizablePanel>
            </ResizablePanelGroup>
          ) : (
            <div className="flex flex-1 overflow-hidden">
              <TrackMixerRail />
              <PlaylistCanvas />
            </div>
          )}
        </div>

        <div className="hidden lg:flex">
          <RightStudioRack
            isGuest={isGuest}
            onAskAiAboutSound={(trackName) => {
              setContextChip(`Sound: ${trackName}`);
              setAiOpen(true);
            }}
            onRequestExportUpgrade={() => setAuthDialogOpen(true)}
          />
        </div>
      </div>

      <TransportBar
        editorOpen={editorOpen}
        onToggleEditor={() => setEditorOpen((v) => !v)}
        aiOpen={aiOpen}
        onToggleAi={() => setAiOpen((v) => !v)}
        onToggleMobileRack={() => setMobileRackOpen((v) => !v)}
      />

      <div className="lg:hidden">
        <Sheet open={mobileRackOpen} onOpenChange={setMobileRackOpen}>
          <SheetContent side="right" className="w-[320px] border-studio-border bg-studio-card p-0">
            <SheetHeader className="sr-only">
              <SheetTitle>Studio Rack &amp; DAW Guide</SheetTitle>
            </SheetHeader>
            <RightStudioRack
              isGuest={isGuest}
              onAskAiAboutSound={(trackName) => {
                setMobileRackOpen(false);
                setContextChip(`Sound: ${trackName}`);
                setAiOpen(true);
              }}
              onRequestExportUpgrade={() => {
                setMobileRackOpen(false);
                setAuthDialogOpen(true);
              }}
            />
          </SheetContent>
        </Sheet>
      </div>

      <AiCoProducerPanel
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        contextChip={contextChip}
        onClearContextChip={() => setContextChip(null)}
        onRequireAuth={() => setAuthDialogOpen(true)}
        isGuest={isGuest}
      />

      <Dialog open={authDialogOpen} onOpenChange={setAuthDialogOpen}>
        <DialogContent className="border-studio-border bg-studio-card text-studio-fg">
          <DialogHeader>
            <DialogTitle>Save &amp; Export Your VeloDeck Session</DialogTitle>
            <DialogDescription className="text-studio-muted">
              Sign in with BetterAuth to save your sandbox beat to Neon Postgres,
              unlock 15 monthly AI prompts, and export DAW-ready `.mid` &amp; `.wav` stems.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setAuthDialogOpen(false)}>
              Keep Jamming
            </Button>
            <Button
              render={<Link href="/sign-in?redirect=/sandbox" />}
              className="bg-[#22C55E] font-semibold text-black hover:bg-[#22C55E]/90"
            >
              Continue to Sign In
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
