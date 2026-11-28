import QRCode from 'qrcode';

/**
 * Build a self-contained SVG QR code for printable report HTML. No network
 * service is involved, so verification pages do not depend on a third party.
 */
export function buildQrSvgMarkup(value: string, size = 72): string {
  const safe = (value || 'TEAPCARE').trim() || 'TEAPCARE';
  try {
    const qr = QRCode.create(safe, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const data = qr.modules.data;
    const quiet = 2;
    const total = count + quiet * 2;
    const commands: string[] = [];
    for (let r = 0; r < count; r += 1) {
      let runStart = -1;
      for (let c = 0; c <= count; c += 1) {
        const isDark = c < count ? Boolean(data[r * count + c]) : false;
        if (isDark && runStart === -1) {
          runStart = c;
        } else if (!isDark && runStart !== -1) {
          const width = c - runStart;
          commands.push(`M${runStart + quiet},${r + quiet}h${width}v1h-${width}z`);
          runStart = -1;
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="Scannable verification QR code"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${commands.join('')}" fill="#0f172a"/></svg>`;
  } catch {
    return '';
  }
}
