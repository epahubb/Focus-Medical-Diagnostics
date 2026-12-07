import React, { useMemo } from 'react';
import QRCode from 'qrcode';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  className?: string;
  errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 72,
  className = '',
  errorCorrectionLevel = 'M'
}) => {
  const qrPathData = useMemo(() => {
    const safeVal = (value || 'FOCUS MEDICAL').trim() || 'FOCUS MEDICAL';
    try {
      const qr = QRCode.create(safeVal, { errorCorrectionLevel });
      const count = qr.modules.size;
      const data = qr.modules.data;
      const quiet = 4;
      const total = count + quiet * 2;
      const commands: string[] = [];

      for (let r = 0; r < count; r += 1) {
        let runStart = -1;
        for (let c = 0; c <= count; c += 1) {
          const isDark = c < count ? Boolean(data[r * count + c]) : false;
          if (isDark && runStart === -1) {
            runStart = c;
          } else if (!isDark && runStart !== -1) {
            const w = c - runStart;
            commands.push(`M${runStart + quiet},${r + quiet}h${w}v1h-${w}z`);
            runStart = -1;
          }
        }
      }

      return {
        viewBoxSize: total,
        path: commands.join('')
      };
    } catch {
      return null;
    }
  }, [value, errorCorrectionLevel]);

  if (!qrPathData) {
    return null;
  }

  return (
    <div
      className={`inline-flex flex-col items-center bg-white p-1 rounded border border-slate-200 ${className}`}
      title={`Scannable QR: ${value}`}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${qrPathData.viewBoxSize} ${qrPathData.viewBoxSize}`}
        shapeRendering="crispEdges"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={`QR Code for ${value}`}
      >
        <rect width={qrPathData.viewBoxSize} height={qrPathData.viewBoxSize} fill="#ffffff" />
        <path d={qrPathData.path} fill="#0f172a" />
      </svg>
    </div>
  );
};
