// Verified ISO/IEC 18004 QR Code — Version 2-L (25×25, mask 3, byte mode)
// Decodes to: https://xmas26.g00se.qzz.io
export const QR_URL = 'https://xmas26.g00se.qzz.io';

export const QR_ROWS = [
  '1111111010101010001111111',
  '1000001001111010001000001',
  '1011101011100100101011101',
  '1011101011101111101011101',
  '1011101010011001001011101',
  '1000001000110000001000001',
  '1111111010101010101111111',
  '0000000000101001100000000',
  '1111001010110010110011101',
  '1111100100101000100100010',
  '0011101011111000001010000',
  '1101000011111111010111100',
  '1011011101111100011110111',
  '0011010100001111011110001',
  '0110111000101010100010110',
  '1010100100001000111110001',
  '0011011001100100111111111',
  '0000000011011111100010101',
  '1111111000001000101010111',
  '1000001000001000100010001',
  '1011101000110010111111001',
  '1011101010011111111011111',
  '1011101010110110001010110',
  '1000001011110101000010100',
  '1111111010010111010111111'
];

export function createQRSvg(color = '#3a352f') {
  const n = QR_ROWS.length;
  const rects = [];
  for (let r = 0; r < n; r++) {
    const row = QR_ROWS[r];
    for (let c = 0; c < n; c++) {
      if (row[c] === '1') {
        rects.push(`<rect x="${c}" y="${r}" width="1" height="1"/>`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="QR Code"><g fill="${color}">${rects.join('')}</g></svg>`;
}

export function drawQRCanvas(ctx, x, y, size, color = '#3a352f') {
  const n = QR_ROWS.length;
  const cell = size / n;
  ctx.save();
  ctx.fillStyle = color;
  for (let r = 0; r < n; r++) {
    const row = QR_ROWS[r];
    const y0 = Math.round(y + r * cell);
    const y1 = Math.round(y + (r + 1) * cell);
    const h = Math.max(1, y1 - y0);
    for (let c = 0; c < n; c++) {
      if (row[c] === '1') {
        const x0 = Math.round(x + c * cell);
        const x1 = Math.round(x + (c + 1) * cell);
        ctx.fillRect(x0, y0, Math.max(1, x1 - x0), h);
      }
    }
  }
  ctx.restore();
}
