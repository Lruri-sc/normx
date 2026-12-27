import { useMemo } from 'react';
import qrcode from 'qrcode-generator';

import { L } from './lang';

function trace(value: string) {
  const code = qrcode(0, 'M');
  // Names in links may be Chinese; the library only takes bytes.
  code.addData(String.fromCharCode(...new TextEncoder().encode(value)));
  code.make();
  const n = code.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      let w = 0;
      while (x + w < n && code.isDark(y, x + w)) w += 1;
      if (w) d += `M${x} ${y}h${w}v1h-${w}z`;
      x += w;
    }
  }
  return { n, d };
}
const traced = (value: string) => {
  try {
    return trace(value);
  } catch {
    return null;
  }
};

export function Qr({ value }: { value: string }) {
  const code = useMemo(() => traced(value), [value]);
  if (!code) {
    return <p className="note">{L('内容过长，无法生成二维码', 'Too long for a QR code')}</p>;
  }
  return (
    <div className="qr">
      <svg
        viewBox={`0 0 ${code.n} ${code.n}`}
        role="img"
        aria-label={L('二维码', 'QR code')}
        shapeRendering="crispEdges"
      >
        <path d={code.d} />
      </svg>
    </div>
  );
}

export function qrPng(value: string, side = 1024): string {
  const code = traced(value);
  if (!code) return '';
  const canvas = document.createElement('canvas');
  const cell = Math.floor(side / (code.n + 8));
  canvas.width = cell * (code.n + 8);
  canvas.height = canvas.width;
  const g = canvas.getContext('2d');
  if (!g) return '';
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.setTransform(cell, 0, 0, cell, cell * 4, cell * 4);
  g.fillStyle = '#1d1d1f';
  g.fill(new Path2D(code.d));
  return canvas.toDataURL('image/png');
}
