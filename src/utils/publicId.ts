/** Client-side hint for a new six-digit public ID; the server validates uniqueness. */
export function generateSixDigitCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}
