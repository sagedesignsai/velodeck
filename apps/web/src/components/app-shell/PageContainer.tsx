import { cn } from '@velodeck/ui/lib/utils';

type PageWidth = 'wide' | 'default' | 'reading' | 'full';

const WIDTH_CLASSES: Record<Exclude<PageWidth, 'full'>, string> = {
  wide: 'max-w-[1480px]',
  default: 'max-w-[1120px]',
  reading: 'max-w-3xl',
};

const PADDING_CLASSES = 'px-5 py-6 sm:px-7 sm:py-7 lg:px-9 lg:py-8';

/**
 * Shared content frame for shell pages.
 *
 * - `wide` (1480px): project/library grids and data-dense views
 * - `default` (1120px): overview, pricing, card grids
 * - `reading` (768px): settings and single-column forms
 * - `full`: edge-to-edge, fills the scroll area (embedded studio/sandbox)
 */
export function PageContainer({
  width = 'default',
  className,
  children,
}: {
  width?: PageWidth;
  className?: string;
  children: React.ReactNode;
}) {
  if (width === 'full') {
    return (
      <div
        data-slot="page-container"
        className={cn('flex h-full min-h-0 w-full flex-col', className)}
      >
        {children}
      </div>
    );
  }

  return (
    <div
      data-slot="page-container"
      className={cn(
        'mx-auto w-full',
        PADDING_CLASSES,
        WIDTH_CLASSES[width],
        className,
      )}
    >
      {children}
    </div>
  );
}
