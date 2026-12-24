import Link from 'next/link';
import type { DocsLinkProps } from '@velodeck/docs/reader';

export function renderDocLink({
  href,
  className,
  children,
  ...rest
}: DocsLinkProps) {
  if (href.startsWith('/')) {
    return (
      <Link href={href} className={className} aria-current={rest['aria-current']}>
        {children}
      </Link>
    );
  }

  const external = href.startsWith('http://') || href.startsWith('https://');
  return (
    <a
      href={href}
      className={className}
      aria-current={rest['aria-current']}
      {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
    >
      {children}
    </a>
  );
}
