import { ImageResponse } from 'next/og';

export const runtime = 'edge';
export const alt = 'VANI AI — Intelligent Workspace';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background:
            'radial-gradient(ellipse 70% 60% at 50% 42%, rgba(94,77,245,0.42) 0%, rgba(12,12,15,1) 68%), #0c0c0f',
          color: '#f5f5f7',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          position: 'relative',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 112,
            height: 112,
            borderRadius: 30,
            background: 'linear-gradient(135deg, #7d6fff 0%, #5e4df5 55%, #4637c2 100%)',
            boxShadow: '0 24px 80px rgba(94, 77, 245, 0.55)',
            marginBottom: 34,
            fontSize: 56,
            fontWeight: 700,
            color: '#ffffff',
            letterSpacing: '-0.04em',
          }}
        >
          V
        </div>

        <div
          style={{
            fontSize: 72,
            fontWeight: 700,
            letterSpacing: '-0.035em',
            lineHeight: 1.05,
            color: '#f5f5f7',
          }}
        >
          VANI AI
        </div>

        <div
          style={{
            marginTop: 18,
            fontSize: 28,
            fontWeight: 400,
            color: '#b4b4bd',
            letterSpacing: '-0.015em',
          }}
        >
          Your intelligent workspace for chat, code, images &amp; voice
        </div>
      </div>
    ),
    { ...size }
  );
}
