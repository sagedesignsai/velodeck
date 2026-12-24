import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DocsReader } from '@velodeck/docs/reader';
import { PageContainer } from '@/components/app-shell/PageContainer';
import { getDevelopmentDocs } from '@/lib/dev-docs';
import { renderDocLink } from '../doc-link';

type DocsChapterParams = {
  params: Promise<{ slug: string }>;
};

export function generateStaticParams() {
  return getDevelopmentDocs()
    .pages.filter((page) => page.slug !== 'index')
    .map((page) => ({ slug: page.slug }));
}

export async function generateMetadata({ params }: DocsChapterParams): Promise<Metadata> {
  const { slug } = await params;
  const page = getDevelopmentDocs().pages.find((item) => item.slug === slug);
  if (!page) return { title: 'Handbook — VeloDeck' };
  return {
    title: `${page.title} — VeloDeck`,
    description: page.description,
  };
}

export default async function DocsChapterPage({ params }: DocsChapterParams) {
  const { slug } = await params;
  const catalog = getDevelopmentDocs();
  if (!catalog.pages.some((page) => page.slug === slug)) notFound();

  return (
    <PageContainer width="full">
      <DocsReader catalog={catalog} activeSlug={slug} renderLink={renderDocLink} />
    </PageContainer>
  );
}
