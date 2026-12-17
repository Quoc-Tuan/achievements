/** NFC -> bỏ dấu -> lowercase -> gộp khoảng trắng (dùng để so khớp tên). */
export function normalizeText(s: string): string {
  return s
    .normalize('NFC')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
