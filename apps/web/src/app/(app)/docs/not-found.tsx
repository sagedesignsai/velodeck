import { DocsReader } from '@velodeck/docs/reader';
import { PageContainer } from '@/components/app-shell/PageContainer';
import { getDevelopmentDocs } from '@/lib/dev-docs';
import { renderDocLink } from './doc-link';

export default function DocsNotFound() {
  return (
    <PageContainer width="full">
      <DocsReader
        catalog={getDevelopmentDocs()}
        activeSlug="missing"
        renderLink={renderDocLink}
      />
    </PageContainer>
  );
}
