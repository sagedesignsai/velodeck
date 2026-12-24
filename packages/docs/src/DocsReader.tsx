import type { ReactNode } from 'react';
import { MermaidBlock } from './MermaidBlock';
import { plainText } from './parse';
import type { DocBlock, DocCatalog, DocInline, DocsLinkProps } from './types';

export type { DocsLinkProps } from './types';

const TONES = ['melody', 'drums', 'bass', 'chords', 'fx'] as const;

export type RenderDocLink = (props: DocsLinkProps) => ReactNode;

function DefaultLink({ href, className, children, ...rest }: DocsLinkProps) {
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

function isAppHref(href: string): boolean {
  return href.startsWith('/') || href.startsWith('#') || href.startsWith('http://') || href.startsWith('https://');
}

export function DocsReader({
  catalog,
  activeSlug,
  renderLink = DefaultLink,
}: {
  catalog: DocCatalog;
  activeSlug: string;
  renderLink?: RenderDocLink;
}) {
  const page = catalog.pages.find((item) => item.slug === activeSlug);

  return (
    <div className="vd-docs">
      <div className="vd-docs-frame">
        <nav className="vd-docs-rail" aria-label="Handbook chapters">
          <p className="vd-docs-rail-title">Handbook</p>
          <ol>
            {catalog.pages.map((item, index) => {
              const active = item.slug === activeSlug;
              return (
                <li key={item.slug}>
                  {renderLink({
                    href: item.href,
                    className: active ? 'is-active' : undefined,
                    'aria-current': active ? 'page' : undefined,
                    children: (
                      <span data-tone={TONES[index % TONES.length]}>{item.navTitle}</span>
                    ),
                  })}
                </li>
              );
            })}
          </ol>
        </nav>

        <article className="vd-docs-article">
          {page ? (
            <Article blocks={page.blocks} renderLink={renderLink} />
          ) : (
            <MissingChapter
              href={catalog.pages.find((item) => item.slug === 'index')?.href ?? '/docs'}
              renderLink={renderLink}
            />
          )}
        </article>

        {page && page.headings.length > 0 ? (
          <nav className="vd-docs-outline" aria-label="On this page">
            <p className="vd-docs-rail-title">On this page</p>
            <ol>
              {page.headings.map((heading) => (
                <li key={heading.id} data-level={heading.level}>
                  <a href={`#${heading.id}`}>{heading.text}</a>
                </li>
              ))}
            </ol>
          </nav>
        ) : (
          <div className="vd-docs-outline" />
        )}
      </div>
    </div>
  );
}

function MissingChapter({
  href,
  renderLink,
}: {
  href: string;
  renderLink: RenderDocLink;
}) {
  return (
    <>
      <h1>That chapter is not in the handbook</h1>
      <p>
        The address does not match a page in this guide.{' '}
        {renderLink({ href, children: 'Back to the overview' })}
      </p>
    </>
  );
}

function Article({
  blocks,
  renderLink,
}: {
  blocks: DocBlock[];
  renderLink: RenderDocLink;
}) {
  return (
    <>
      {blocks.map((block, index) => (
        <Block key={index} block={block} renderLink={renderLink} />
      ))}
    </>
  );
}

function Block({
  block,
  renderLink,
}: {
  block: DocBlock;
  renderLink: RenderDocLink;
}) {
  switch (block.type) {
    case 'heading': {
      const Tag = `h${Math.min(Math.max(block.level, 1), 6)}` as 'h1';
      return (
        <Tag id={block.id}>
          <Inlines nodes={block.children} renderLink={renderLink} />
        </Tag>
      );
    }
    case 'paragraph':
      return (
        <p>
          <Inlines nodes={block.children} renderLink={renderLink} />
        </p>
      );
    case 'list': {
      const Tag = block.ordered ? 'ol' : 'ul';
      return (
        <Tag>
          {block.items.map((item, index) => (
            <li key={index}>
              {item.map((child, childIndex) => (
                <Block key={childIndex} block={child} renderLink={renderLink} />
              ))}
            </li>
          ))}
        </Tag>
      );
    }
    case 'table':
      return (
        <div className="vd-docs-table">
          <table>
            <thead>
              <tr>
                {block.header.map((cell, index) => (
                  <th key={index}>
                    <Inlines nodes={cell} renderLink={renderLink} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex}>
                      <Inlines nodes={cell} renderLink={renderLink} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'code':
      return (
        <pre>
          <code>{block.code}</code>
        </pre>
      );
    case 'mermaid':
      return <MermaidBlock code={block.code} />;
    case 'quote':
      return (
        <blockquote>
          <Article blocks={block.children} renderLink={renderLink} />
        </blockquote>
      );
    case 'hr':
      return <hr />;
    default:
      return null;
  }
}

function Inlines({
  nodes,
  renderLink,
}: {
  nodes: DocInline[];
  renderLink: RenderDocLink;
}) {
  return (
    <>
      {nodes.map((node, index) => {
        switch (node.type) {
          case 'text':
            return <span key={index}>{node.text}</span>;
          case 'strong':
            return (
              <strong key={index}>
                <Inlines nodes={node.children} renderLink={renderLink} />
              </strong>
            );
          case 'em':
            return (
              <em key={index}>
                <Inlines nodes={node.children} renderLink={renderLink} />
              </em>
            );
          case 'code':
            return <code key={index}>{node.text}</code>;
          case 'break':
            return <br key={index} />;
          case 'link':
            if (!isAppHref(node.href)) {
              return (
                <span key={index} className="vd-docs-file" title={node.href}>
                  {plainText(node.children)}
                </span>
              );
            }
            return (
              <span key={index}>
                {renderLink({
                  href: node.href,
                  children: <Inlines nodes={node.children} renderLink={renderLink} />,
                })}
              </span>
            );
          default:
            return null;
        }
      })}
    </>
  );
}
