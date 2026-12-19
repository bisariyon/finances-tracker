import { ImageResponse } from 'next/og';

export const size = { width: 512, height: 512 };
export const contentType = 'image/png';

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#ffffff',
          borderRadius: '112px',
          border: '10px solid #e5e7eb',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: 220,
              height: 220,
              borderRadius: '9999px',
              background: '#00b386',
              marginRight: -58,
            }}
          />
          <div
            style={{
              width: 196,
              height: 196,
              borderRadius: '9999px',
              background: 'rgba(83, 103, 255, 0.92)',
            }}
          />
        </div>
      </div>
    ),
    { ...size }
  );
}
