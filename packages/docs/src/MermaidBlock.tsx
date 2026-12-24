'use client';

import { useEffect, useId, useState } from 'react';

type MermaidApi = {
  initialize: (config: Record<string, unknown>) => void;
  render: (id: string, source: string) => Promise<{ svg: string }>;
};

let mermaidPromise: Promise<MermaidApi> | null = null;

function loadMermaid(): Promise<MermaidApi> {
  mermaidPromise ??= import('mermaid').then((mod) => mod.default as MermaidApi);
  return mermaidPromise;
}

function studioTheme() {
  const dark =
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('dark');
  return {
    startOnLoad: false,
    securityLevel: 'strict',
    fontFamily: 'IBM Plex Sans, sans-serif',
    theme: dark ? 'dark' : 'neutral',
    themeVariables: dark
      ? {
          darkMode: true,
          background: 'transparent',
          primaryColor: '#1b2420',
          primaryTextColor: '#e7f2ec',
          primaryBorderColor: '#10b981',
          secondaryColor: '#243044',
          secondaryTextColor: '#e7f2ec',
          tertiaryColor: '#2a241c',
          tertiaryTextColor: '#f4efe4',
          lineColor: '#8fb9a8',
          textColor: '#e7f2ec',
          actorBkg: '#1b2420',
          actorBorder: '#10b981',
          actorTextColor: '#e7f2ec',
          signalColor: '#e7f2ec',
          signalTextColor: '#e7f2ec',
          noteBkgColor: '#2a241c',
          noteTextColor: '#f4efe4',
          noteBorderColor: '#f59e0b',
        }
      : {
          background: 'transparent',
          primaryColor: '#e7f6ef',
          primaryTextColor: '#14211c',
          primaryBorderColor: '#0f9f6e',
          lineColor: '#3d6b5a',
          textColor: '#14211c',
        },
  };
}

export function MermaidBlock({ code }: { code: string }) {
  const reactId = useId().replace(/:/g, '');
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const renderId = `vd-doc-${reactId}-${Math.random().toString(36).slice(2, 8)}`;

    loadMermaid()
      .then(async (mermaid) => {
        mermaid.initialize(studioTheme());
        const rendered = await mermaid.render(renderId, code);
        if (!cancelled) {
          setSvg(rendered.svg);
          setError(null);
        }
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setSvg(null);
        setError(reason instanceof Error ? reason.message : 'The diagram could not be drawn.');
      });

    return () => {
      cancelled = true;
    };
  }, [code, reactId]);

  if (error) {
    return (
      <figure className="vd-docs-diagram is-error">
        <p>This diagram could not be drawn.</p>
        <pre>
          <code>{code}</code>
        </pre>
      </figure>
    );
  }

  if (!svg) {
    return (
      <figure className="vd-docs-diagram is-pending" aria-busy="true">
        <p>Drawing diagram…</p>
      </figure>
    );
  }

  return (
    <figure className="vd-docs-diagram">
      <div dangerouslySetInnerHTML={{ __html: svg }} />
    </figure>
  );
}
