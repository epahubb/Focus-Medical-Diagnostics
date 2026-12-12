/**
 * Shared helpers for clinical narrative fields that may contain a small,
 * safe subset of inline HTML produced by the reporting editors.
 *
 * Reports created before rich text was introduced are plain text and must keep
 * rendering exactly as they were entered, so every helper treats non-HTML
 * content as literal text (newlines included).
 */

const ALLOWED_TAGS = new Set([
  'B',
  'STRONG',
  'I',
  'EM',
  'U',
  'S',
  'STRIKE',
  'BR',
  'P',
  'DIV',
  'UL',
  'OL',
  'LI',
  'SPAN'
]);

const BLOCKED_CONTENT = /<\s*(script|style|iframe|object|embed|link|meta|form|input|textarea)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
const BLOCKED_SELF_CLOSING = /<\s*(script|style|iframe|object|embed|link|meta|form|input|textarea)[^>]*\/?\s*>/gi;
const TAG_PATTERN = /<\/?([a-z][a-z0-9]*)\b[^>]*>/gi;

/** True when the value contains tags the report renderer understands. */
export function isRichText(value?: string | null): boolean {
  if (!value) return false;
  return /<\/?(?:b|strong|i|em|u|s|strike|br|p|div|ul|ol|li|span)\b[^>]*>/i.test(value);
}

/**
 * Strip everything that is not part of the supported clinical formatting
 * subset. Attributes are removed entirely, which also removes event handlers
 * and inline styles.
 */
export function sanitizeRichText(value?: string | null): string {
  if (!value) return '';
  const withoutDangerousBlocks = value
    .replace(BLOCKED_CONTENT, '')
    .replace(BLOCKED_SELF_CLOSING, '');

  return withoutDangerousBlocks.replace(TAG_PATTERN, (match, tagName: string) => {
    const upper = tagName.toUpperCase();
    if (!ALLOWED_TAGS.has(upper)) return '';
    const closing = /^<\//.test(match);
    const tag = upper.toLowerCase();
    if (upper === 'BR') return '<br>';
    return closing ? `</${tag}>` : `<${tag}>`;
  });
}

/** Escape plain text and keep line breaks visible inside a rich-text field. */
export function plainTextToRichText(value?: string | null): string {
  return (value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r\n?/g, '\n')
    .replace(/\n/g, '<br>');
}

/** Best-effort plain text for compact previews, CSV cells and tooltips. */
export function richTextToPlainText(value?: string | null): string {
  const text = value || '';
  if (!isRichText(text)) return text;
  return sanitizeRichText(text)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** True when the field contains visible text (empty tags do not count). */
export function hasNarrativeContent(value?: string | null): boolean {
  const text = value || '';
  return (isRichText(text) ? richTextToPlainText(text) : text).trim().length > 0;
}

/** Append a plain text block without corrupting an existing rich-text value. */
export function appendTextToRichText(value: string, block: string): string {
  const existing = (value || '').trim();
  const addition = (block || '').trim();
  if (!addition) return existing;
  if (!existing) return isRichText(addition) ? addition : addition;
  if (isRichText(existing)) {
    return `${existing}<br><br>${plainTextToRichText(addition)}`;
  }
  return `${existing}\n\n${addition}`;
}

/** Value for contentEditable, preserving plain-text newlines. */
export function toEditableHtml(value?: string | null): string {
  const text = value || '';
  return isRichText(text) ? sanitizeRichText(text) : plainTextToRichText(text);
}

/**
 * Older DICOM drafts stored the indication and technique inside the findings
 * field using this exact marker structure. Split that legacy payload back into
 * separate sections so simply opening and re-saving the report repairs it.
 */
export function splitLegacyCombinedFindings(
  findings: string | undefined,
  clinicalHistory?: string,
  technique?: string
): { clinicalHistory: string; technique: string; findings: string } {
  const value = findings || '';
  if (!/^\s*CLINICAL INDICATION\s*\n/i.test(value)) {
    return {
      clinicalHistory: clinicalHistory || '',
      technique: technique || '',
      findings: value
    };
  }

  const indicationMatch = value.match(
    /^\s*CLINICAL INDICATION\s*\n([\s\S]*?)(?=\n\s*\n(?:TECHNIQUE|FINDINGS)\s*\n|$)/i
  );
  const techniqueMatch = value.match(
    /(?:^|\n\s*\n)TECHNIQUE\s*\n([\s\S]*?)(?=\n\s*\nFINDINGS\s*\n|$)/i
  );
  const findingsMatch = value.match(/(?:^|\n\s*\n)FINDINGS\s*\n([\s\S]*)$/i);

  const parsedIndication = indicationMatch?.[1]?.trim() || '';
  const parsedTechnique = techniqueMatch?.[1]?.trim() || '';
  const parsedFindings = findingsMatch?.[1]?.trim() || value;

  return {
    clinicalHistory: parsedIndication || clinicalHistory || '',
    technique: parsedTechnique || technique || '',
    findings: parsedFindings
  };
}
