import React, { useMemo } from 'react';

interface BarcodeSvgProps {
  value: string;
  width?: number;
  height?: number;
  showText?: boolean;
  className?: string;
}

// ISO/IEC 15417 Code 128 encoding patterns (bar/space module widths for symbols 0..106)
const CODE128_PATTERNS: string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112'
];

function encodeCode128B(rawInput: string): { bars: Array<{ x: number; w: number }>; totalModules: number; cleanText: string } {
  const sanitized = (rawInput || 'FOCUS MEDICAL')
    .split('')
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code <= 126 ? ch : '-';
    })
    .join('')
    .trim() || 'FOCUS MEDICAL';

  // Code 128 Set B Start symbol = 104
  const symbols: number[] = [104];
  let checksum = 104;

  for (let i = 0; i < sanitized.length; i += 1) {
    const val = sanitized.charCodeAt(i) - 32;
    symbols.push(val);
    checksum += val * (i + 1);
  }
  symbols.push(checksum % 103); // Check character
  symbols.push(106); // Stop symbol

  const quietZoneModules = 10;
  let cursor = quietZoneModules;
  const bars: Array<{ x: number; w: number }> = [];

  for (const sym of symbols) {
    const pattern = CODE128_PATTERNS[sym] || CODE128_PATTERNS[0];
    for (let i = 0; i < pattern.length; i += 1) {
      const moduleWidth = Number(pattern[i]);
      if (i % 2 === 0) {
        bars.push({ x: cursor, w: moduleWidth });
      }
      cursor += moduleWidth;
    }
  }

  return {
    bars,
    totalModules: cursor + quietZoneModules,
    cleanText: sanitized
  };
}

export const BarcodeSvg: React.FC<BarcodeSvgProps> = ({
  value,
  width = 180,
  height = 50,
  showText = true,
  className = ''
}) => {
  const encoded = useMemo(() => encodeCode128B(value), [value]);
  const barHeight = Math.max(18, height - (showText ? 14 : 6));

  return (
    <div
      className={`inline-flex flex-col items-center bg-white p-1.5 rounded border border-slate-200 ${className}`}
      title={`Code-128 Barcode: ${encoded.cleanText}`}
    >
      <svg
        width={width}
        height={barHeight}
        viewBox={`0 0 ${encoded.totalModules} ${barHeight}`}
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
        className="w-full h-auto block"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={`Code 128 Barcode for ${encoded.cleanText}`}
      >
        <rect width={encoded.totalModules} height={barHeight} fill="#ffffff" />
        {encoded.bars.map((bar, idx) => (
          <rect key={idx} x={bar.x} y={0} width={bar.w} height={barHeight} fill="#0f172a" />
        ))}
      </svg>
      {showText && (
        <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-800 mt-1 select-all">
          {encoded.cleanText}
        </span>
      )}
    </div>
  );
};
