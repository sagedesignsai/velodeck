'use client';

export function StageFallback() {
  return (
    <div
      role="alert"
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 2,
        display: 'grid',
        placeItems: 'center',
        gap: 8,
        padding: 16,
        textAlign: 'center',
        fontSize: 12,
        lineHeight: 1.6,
        color: 'var(--studio-muted)',
        backgroundColor: 'var(--studio-bg)',
      }}
    >
      <p style={{ margin: 0 }}>
        WebGL is unavailable on this device.{' '}
        <a
          href="?stage=legacy"
          style={{
            color: 'var(--primary)',
            textDecoration: 'underline',
            textUnderlineOffset: 2,
          }}
        >
          Switch to the legacy stage
        </a>
        .
      </p>
    </div>
  );
}
