import {
  IconBook,
  IconCreditCard,
  IconFolders,
  IconMusic,
  type Icon,
} from '@tabler/icons-react';

export type AppNavItem = {
  href: string;
  label: string;
  icon: Icon;
};

export type AppNavSection = {
  id: string;
  label: string;
  items: AppNavItem[];
};

/**
 * Single source of truth for shell navigation and breadcrumbs.
 * Add new app pages here; the sidebar and topbar pick them up automatically.
 */
export const APP_NAV_SECTIONS: AppNavSection[] = [
  {
    id: 'workspace',
    label: 'Workspace',
    items: [
      { href: '/projects', label: 'Projects', icon: IconFolders },
      { href: '/sandbox', label: 'Sandbox', icon: IconMusic },
    ],
  },
  {
    id: 'account',
    label: 'Account',
    items: [
      { href: '/pricing', label: 'Plans & credits', icon: IconCreditCard },
      { href: '/docs', label: 'Handbook', icon: IconBook },
    ],
  },
];

export type AppBreadcrumb = {
  label: string;
  href?: string;
};

export function isNavItemActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function formatSegment(segment: string): string {
  let decoded = segment;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    // Keep the raw segment when it is not valid percent-encoding.
  }
  const cleaned = decoded.replace(/[-_]+/g, ' ').trim();
  return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : segment;
}

export function getBreadcrumbs(pathname: string): AppBreadcrumb[] {
  const normalized =
    pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

  let match: { section: AppNavSection; item: AppNavItem } | null = null;
  for (const section of APP_NAV_SECTIONS) {
    for (const item of section.items) {
      if (!isNavItemActive(normalized, item.href)) continue;
      if (!match || item.href.length > match.item.href.length) {
        match = { section, item };
      }
    }
  }

  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) return [];

  if (!match) {
    let href = '';
    return segments.map((segment, index) => {
      href = `${href}/${segment}`;
      return {
        label: formatSegment(segment),
        href: index === segments.length - 1 ? undefined : href,
      };
    });
  }

  const crumbs: AppBreadcrumb[] = [{ label: match.section.label }];
  const rest = normalized.slice(match.item.href.length).split('/').filter(Boolean);

  if (rest.length === 0) {
    crumbs.push({ label: match.item.label });
    return crumbs;
  }

  crumbs.push({ label: match.item.label, href: match.item.href });
  let href = match.item.href;
  rest.forEach((segment, index) => {
    href = `${href}/${segment}`;
    crumbs.push({
      label: formatSegment(segment),
      href: index === rest.length - 1 ? undefined : href,
    });
  });

  return crumbs;
}
