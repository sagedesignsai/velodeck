import type { Metadata } from 'next';
import { DocsReader } from '@velodeck/docs/reader';
import { PageContainer } from '@/components/app-shell/PageContainer';
import { getDevelopmentDocs } from '@/lib/dev-docs';
import { renderDocLink } from './doc-link';

export const metadata: Metadata = {
  title: 'Handbook — VeloDeck',
  description: 'How the VeloDeck application works.',
};

export default function DocsIndexPage() {
  const catalog = getDevelopmentDocs();
  return (
    <PageContainer width="full">
      <DocsReader catalog={catalog} activeSlug="index" renderLink={renderDocLink} />
    </PageContainer>
  );
}
