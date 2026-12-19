'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeBoxProps {
  value: string;
  size?: number;
  label?: string;
  darkColor?: string;
}

export default function QrCodeBox({
  value,
  size = 112,
  label,
  darkColor = '#221A17',
}: QrCodeBoxProps) {
  const [svgMarkup, setSvgMarkup] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toString(value, {
      type: 'svg',
      width: size,
      margin: 1,
      color: {
        dark: darkColor,
        light: '#FFFFFF',
      },
    })
      .then((svg) => {
        if (active) setSvgMarkup(svg);
      })
      .catch(() => {
        if (active) setSvgMarkup('');
      });
    return () => {
      active = false;
    };
  }, [value, size, darkColor]);

  return (
    <div className="inline-flex flex-col items-center gap-1.5 rounded-xl border border-stone-200 bg-white p-2.5 shadow-sm">
      {svgMarkup ? (
        <div
          style={{ width: size, height: size }}
          className="overflow-hidden rounded"
          dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
      ) : (
        <div
          style={{ width: size, height: size }}
          className="animate-pulse rounded bg-stone-100"
        />
      )}
      {label && (
        <span className="font-mono text-[11px] font-semibold tracking-wider text-lac-ink">
          {label}
        </span>
      )}
    </div>
  );
}
