import { StudioWorkspace } from '@/components/studio/StudioWorkspace';

export default async function ProjectStudioPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  await params;
  return <StudioWorkspace />;
}
