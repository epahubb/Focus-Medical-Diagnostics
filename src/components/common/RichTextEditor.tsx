import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  List,
  ListOrdered,
  RemoveFormatting,
  Undo2,
  Redo2
} from 'lucide-react';
import { isRichText, plainTextToRichText, sanitizeRichText, toEditableHtml } from '../../utils/richText';

interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  theme?: 'light' | 'dark';
}

type Command = 'bold' | 'italic' | 'underline' | 'strikeThrough' | 'insertUnorderedList' | 'insertOrderedList' | 'removeFormat' | 'undo' | 'redo';

const TOOLBAR: Array<{ command: Command; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { command: 'bold', label: 'Bold', icon: Bold },
  { command: 'italic', label: 'Italic', icon: Italic },
  { command: 'underline', label: 'Underline', icon: Underline },
  { command: 'strikeThrough', label: 'Strikethrough', icon: Strikethrough },
  { command: 'insertUnorderedList', label: 'Bulleted list', icon: List },
  { command: 'insertOrderedList', label: 'Numbered list', icon: ListOrdered },
  { command: 'removeFormat', label: 'Clear formatting', icon: RemoveFormatting },
  { command: 'undo', label: 'Undo', icon: Undo2 },
  { command: 'redo', label: 'Redo', icon: Redo2 }
];

/**
 * Small, dependency-free rich-text editor for clinical narratives.
 *
 * Only inline formatting is exposed (bold, italic, underline, strike-through,
 * lists and clear formatting). The value written to state is sanitised HTML
 * with a limited tag set, which is rendered through the shared <RichText />
 * component. Existing plain-text values remain plain text until edited.
 */
export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChange,
  placeholder = '',
  rows = 4,
  disabled = false,
  className = '',
  ariaLabel,
  theme = 'light'
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastEmittedRef = useRef<string>(value || '');
  const [isEmpty, setIsEmpty] = useState(!(value || '').trim());
  const [focused, setFocused] = useState(false);

  const minHeight = useMemo(() => `${Math.max(2, rows) * 1.6}rem`, [rows]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const incoming = value || '';
    if (incoming === lastEmittedRef.current) {
      setIsEmpty(!editor.textContent?.trim());
      return;
    }
    if (document.activeElement === editor) {
      // The user is typing; never replace the DOM under the caret.
      return;
    }
    editor.innerHTML = toEditableHtml(incoming);
    lastEmittedRef.current = incoming;
    setIsEmpty(!editor.textContent?.trim());
  }, [value]);

  const emit = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const html = editor.innerHTML;
    lastEmittedRef.current = html;
    setIsEmpty(!editor.textContent?.trim());
    onChange(html);
  };

  const run = (command: Command) => {
    if (disabled) return;
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    try {
      document.execCommand(command, false);
    } catch {
      // Ignore unsupported commands; the editor remains usable.
    }
    emit();
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    // Paste as plain text so Word/PDF artefacts never reach the clinical record.
    event.preventDefault();
    const text = event.clipboardData.getData('text/plain');
    document.execCommand('insertText', false, text);
    emit();
  };

  const handleBlur = () => {
    setFocused(false);
    const editor = editorRef.current;
    if (!editor) return;
    const raw = editor.innerHTML;
    if (!isRichText(raw)) {
      // Keep plain text plain so legacy rendering stays byte-for-byte intact.
      const plain = editor.innerText.replace(/\r\n?/g, '\n');
      if (plain !== lastEmittedRef.current) {
        lastEmittedRef.current = plain;
        onChange(plain);
      }
      return;
    }
    const safe = sanitizeRichText(raw);
    if (safe !== raw) {
      editor.innerHTML = safe;
      emit();
    }
  };

  const dark = theme === 'dark';
  const shellClass = dark
    ? 'border-slate-700 bg-[#05080C]'
    : 'border-slate-200 bg-white';
  const toolbarClass = dark
    ? 'border-slate-800 bg-[#0B0F12]'
    : 'border-slate-200 bg-slate-50';
  const buttonClass = dark
    ? 'text-slate-300 hover:bg-slate-700 hover:text-white'
    : 'text-slate-600 hover:bg-white hover:text-slate-900';
  const editorClass = dark
    ? 'text-slate-100 placeholder:text-slate-600'
    : 'text-slate-900 placeholder:text-slate-400';

  return (
    <div
      className={`w-full overflow-hidden rounded-lg border focus-within:ring-1 ${
        dark
          ? 'focus-within:border-teal-500 focus-within:ring-teal-500/40'
          : 'focus-within:border-[#2589FF] focus-within:ring-[#2589FF]/30'
      } ${shellClass} ${disabled ? 'opacity-60' : ''} ${className}`}
    >
      <div className={`flex flex-wrap items-center gap-0.5 border-b px-1.5 py-1 ${toolbarClass}`}>
        {TOOLBAR.map(({ command, label, icon: Icon }) => (
          <button
            key={command}
            type="button"
            disabled={disabled}
            title={label}
            aria-label={label}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => run(command)}
            className={`rounded p-1.5 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${buttonClass}`}
          >
            <Icon className="h-3.5 w-3.5" />
          </button>
        ))}
      </div>
      <div className="relative">
        {isEmpty && placeholder && (
          <span
            className={`pointer-events-none absolute left-2.5 top-2 select-none text-[12px] leading-relaxed ${editorClass}`}
          >
            {placeholder}
          </span>
        )}
        <div
          ref={editorRef}
          role="textbox"
          aria-multiline="true"
          aria-label={ariaLabel || placeholder || 'Report text'}
          contentEditable={!disabled}
          suppressContentEditableWarning
          spellCheck
          onInput={emit}
          onPaste={handlePaste}
          onFocus={() => setFocused(true)}
          onBlur={handleBlur}
          style={{ minHeight }}
          className={`w-full overflow-y-auto whitespace-pre-wrap break-words p-2.5 text-[12px] leading-relaxed outline-none [&_b]:font-bold [&_strong]:font-bold [&_i]:italic [&_em]:italic [&_u]:underline [&_s]:line-through [&_strike]:line-through [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-0.5 ${editorClass}`}
        />
      </div>
      {focused && (
        <div
          className={`border-t px-2 py-1 text-[9px] ${dark ? 'border-slate-800 text-slate-500' : 'border-slate-100 text-slate-400'}`}
        >
          Select text, then use the formatting controls. Pasted text is inserted as plain text.
        </div>
      )}
    </div>
  );
};
