import { StudioWorkspace } from '@/components/studio/StudioWorkspace';

export default async function ProjectStudioPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  return (
    <div className="h-dvh w-full overflow-hidden">
      <StudioWorkspace initialProjectId={projectId} />
    </div>
  );
}
