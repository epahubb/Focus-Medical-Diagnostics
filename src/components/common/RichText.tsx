import React from 'react';
import { hasNarrativeContent, isRichText, sanitizeRichText } from '../../utils/richText';

interface RichTextProps {
  value?: string | null;
  className?: string;
  fallback?: string;
  /** Optional wrapper tag used when the parent layout requires a block element. */
  as?: 'div' | 'p' | 'span';
}

/**
 * Renders clinical narrative text safely.
 *
 * Plain-text reports (the vast majority of existing records) are shown exactly
 * as typed with newlines preserved. Values created with the reporting toolbar
 * are sanitised to the small supported formatting subset before rendering.
 */
export const RichText: React.FC<RichTextProps> = ({
  value,
  className = '',
  fallback = '',
  as = 'div'
}) => {
  const text = hasNarrativeContent(value) ? (value as string) : fallback;
  if (!hasNarrativeContent(text)) return null;

  if (isRichText(text)) {
    const safeHtml = sanitizeRichText(text);
    if (as === 'span') {
      return (
        <span
          className={className}
          dangerouslySetInnerHTML={{ __html: safeHtml }}
        />
      );
    }
    if (as === 'p') {
      return (
        <p
          className={className}
          dangerouslySetInnerHTML={{ __html: safeHtml }}
        />
      );
    }
    return (
      <div
        className={className}
        dangerouslySetInnerHTML={{ __html: safeHtml }}
      />
    );
  }

  const Tag = as;
  return <Tag className={`${className} whitespace-pre-wrap`}>{text}</Tag>;
};
