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
import { isRichText, sanitizeRichText, toEditableHtml } from '../../utils/richText';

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

type Command =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strikeThrough'
  | 'insertUnorderedList'
  | 'insertOrderedList'
  | 'removeFormat'
  | 'undo'
  | 'redo';

const TOOLBAR: Array<{
  command: Command;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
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

const INLINE_TAGS: Record<string, string> = {
  bold: 'b',
  italic: 'i',
  underline: 'u',
  strikeThrough: 's'
};

const MAX_HISTORY = 100;

/**
 * Small clinical rich-text editor built on the Selection and Range APIs.
 *
 * It deliberately avoids the deprecated document.execCommand API. Formatting
 * is applied to the selected text, lists are rebuilt as real list elements,
 * and paste is always inserted as plain text.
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
  const historyRef = useRef<string[]>([toEditableHtml(value || '')]);
  const historyIndexRef = useRef(0);
  const lastHistoryAtRef = useRef(0);
  const [isEmpty, setIsEmpty] = useState(!(value || '').trim());
  const [focused, setFocused] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const initializedRef = useRef(false);

  const minHeight = useMemo(() => `${Math.max(2, rows) * 1.6}rem`, [rows]);

  const updateHistoryButtons = () => {
    setCanUndo(historyIndexRef.current > 0);
    setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
  };

  const placeCaretAtEnd = (element: HTMLElement) => {
    const selection = window.getSelection();
    if (!selection) return;
    const range = document.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  };

  const getEditorRange = (): Range | null => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) return null;
    return range;
  };

  const selectElementContents = (element: Node) => {
    const selection = window.getSelection();
    if (!selection) return;
    const range = document.createRange();
    range.selectNodeContents(element);
    selection.removeAllRanges();
    selection.addRange(range);
  };

  const recordHistory = (html: string, force = false) => {
    const history = historyRef.current;
    const index = historyIndexRef.current;
    if (history[index] === html) return;

    const now = Date.now();
    if (!force && now - lastHistoryAtRef.current < 600) {
      // Coalesce continuous typing into one undo step and drop stale redo states.
      history.splice(index + 1);
      history[index] = html;
      updateHistoryButtons();
      return;
    }

    history.splice(index + 1);
    history.push(html);
    if (history.length > MAX_HISTORY) history.shift();
    historyIndexRef.current = history.length - 1;
    lastHistoryAtRef.current = now;
    updateHistoryButtons();
  };

  const cleanupEmptyInlineTags = () => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.querySelectorAll('b,strong,i,em,u,s,strike,span').forEach((element) => {
      if (!element.textContent?.trim() && !element.querySelector('br,img')) {
        element.remove();
      }
    });
  };

  const emit = (forceHistory = false) => {
    const editor = editorRef.current;
    if (!editor) return;
    const html = editor.innerHTML;
    lastEmittedRef.current = html;
    setIsEmpty(!editor.textContent?.trim());
    onChange(html);
    recordHistory(html, forceHistory);
  };

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const incoming = value || '';
    if (!initializedRef.current) {
      const html = toEditableHtml(incoming);
      editor.innerHTML = html;
      lastEmittedRef.current = incoming;
      historyRef.current = [html];
      historyIndexRef.current = 0;
      lastHistoryAtRef.current = 0;
      initializedRef.current = true;
      updateHistoryButtons();
      setIsEmpty(!editor.textContent?.trim());
      return;
    }
    if (incoming === lastEmittedRef.current) {
      setIsEmpty(!editor.textContent?.trim());
      return;
    }
    if (document.activeElement === editor) {
      // The user is typing; never replace the DOM under the caret.
      return;
    }
    const html = toEditableHtml(incoming);
    editor.innerHTML = html;
    lastEmittedRef.current = incoming;
    historyRef.current = [html];
    historyIndexRef.current = 0;
    lastHistoryAtRef.current = 0;
    updateHistoryButtons();
    setIsEmpty(!editor.textContent?.trim());
  }, [value]);

  const restoreHistory = (nextIndex: number) => {
    const editor = editorRef.current;
    const history = historyRef.current;
    if (!editor || nextIndex < 0 || nextIndex >= history.length) return;
    historyIndexRef.current = nextIndex;
    const html = history[nextIndex];
    editor.innerHTML = html;
    lastEmittedRef.current = html;
    setIsEmpty(!editor.textContent?.trim());
    onChange(html);
    updateHistoryButtons();
    placeCaretAtEnd(editor);
  };

  const wrapSelection = (tagName: string) => {
    const editor = editorRef.current;
    const range = getEditorRange();
    if (!editor || !range || range.collapsed) return;

    const container =
      range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? (range.commonAncestorContainer as Element)
        : range.commonAncestorContainer.parentElement;
    const existing = container?.closest(tagName) as HTMLElement | null;

    if (existing && editor.contains(existing)) {
      // Toggle formatting off by unwrapping the nearest matching element.
      const parent = existing.parentNode;
      if (!parent) return;
      const first = existing.firstChild;
      const last = existing.lastChild;
      while (existing.firstChild) parent.insertBefore(existing.firstChild, existing);
      parent.removeChild(existing);
      if (first && last) {
        const selection = window.getSelection();
        const nextRange = document.createRange();
        nextRange.setStartBefore(first);
        nextRange.setEndAfter(last);
        selection?.removeAllRanges();
        selection?.addRange(nextRange);
      } else {
        placeCaretAtEnd(editor);
      }
      cleanupEmptyInlineTags();
      emit(true);
      return;
    }

    const wrapper = document.createElement(tagName);
    try {
      range.surroundContents(wrapper);
    } catch {
      const fragment = range.extractContents();
      wrapper.appendChild(fragment);
      range.insertNode(wrapper);
    }
    selectElementContents(wrapper);
    cleanupEmptyInlineTags();
    emit(true);
  };

  const toggleList = (tagName: 'ul' | 'ol') => {
    const editor = editorRef.current;
    const range = getEditorRange();
    if (!editor || !range) return;

    const container =
      range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? (range.commonAncestorContainer as Element)
        : range.commonAncestorContainer.parentElement;
    const existing = container?.closest('ul,ol') as HTMLElement | null;

    if (existing && editor.contains(existing)) {
      if (existing.tagName.toLowerCase() === tagName) {
        // Toggle the list off, converting each list item back to a block line.
        const parent = existing.parentNode;
        if (!parent) return;
        const fragment = document.createDocumentFragment();
        let lastBlock: HTMLElement | null = null;
        Array.from(existing.children).forEach((item) => {
          const block = document.createElement('div');
          while (item.firstChild) block.appendChild(item.firstChild);
          if (!block.firstChild) block.appendChild(document.createElement('br'));
          fragment.appendChild(block);
          lastBlock = block;
        });
        parent.replaceChild(fragment, existing);
        if (lastBlock) placeCaretAtEnd(lastBlock);
        else placeCaretAtEnd(editor);
      } else {
        // Switch between bulleted and numbered lists without losing content.
        const replacement = document.createElement(tagName);
        while (existing.firstChild) replacement.appendChild(existing.firstChild);
        existing.parentNode?.replaceChild(replacement, existing);
        placeCaretAtEnd((replacement.lastElementChild as HTMLElement | null) || replacement);
      }
      cleanupEmptyInlineTags();
      emit(true);
      return;
    }

    if (range.collapsed) {
      const list = document.createElement(tagName);
      const item = document.createElement('li');
      item.appendChild(document.createElement('br'));
      list.appendChild(item);
      range.insertNode(list);
      placeCaretAtEnd(item);
      cleanupEmptyInlineTags();
      emit(true);
      return;
    }

    // Preserve inline formatting while splitting the selected content into
    // list items at block and line boundaries.
    const containerDiv = document.createElement('div');
    containerDiv.appendChild(range.extractContents());
    let html = containerDiv.innerHTML;
    html = html.replace(/<\/(div|p|li)>/gi, '<br>');
    html = html.replace(/<(div|p|li)[^>]*>/gi, '');
    const lines = html.split(/<br\s*\/?>/i);

    const list = document.createElement(tagName);
    lines.forEach((line) => {
      const item = document.createElement('li');
      const safe = sanitizeRichText(line);
      item.innerHTML = safe.trim() ? safe : '<br>';
      list.appendChild(item);
    });

    range.deleteContents();
    range.insertNode(list);
    placeCaretAtEnd((list.lastElementChild as HTMLElement | null) || list);
    cleanupEmptyInlineTags();
    emit(true);
  };

  const clearFormatting = () => {
    const editor = editorRef.current;
    const range = getEditorRange();
    if (!editor || !range || range.collapsed) return;

    const container = document.createElement('div');
    container.appendChild(range.extractContents());

    const parts: string[] = [];
    const collect = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        parts.push(node.textContent || '');
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const element = node as HTMLElement;
      if (element.tagName === 'BR') {
        parts.push('\n');
        return;
      }
      const isBlock = ['DIV', 'P', 'LI'].includes(element.tagName);
      if (isBlock && parts.length > 0 && !parts[parts.length - 1].endsWith('\n')) {
        parts.push('\n');
      }
      Array.from(element.childNodes).forEach(collect);
      if (isBlock) parts.push('\n');
    };
    Array.from(container.childNodes).forEach(collect);

    const text = parts
      .join('')
      .replace(/\r\n?/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/^\n+|\n+$/g, '');
    if (!text) return;

    const fragment = document.createDocumentFragment();
    text.split('\n').forEach((line, index) => {
      if (index > 0) fragment.appendChild(document.createElement('br'));
      if (line) fragment.appendChild(document.createTextNode(line));
    });
    range.insertNode(fragment);
    placeCaretAtEnd(editor);
    cleanupEmptyInlineTags();
    emit(true);
  };

  const run = (command: Command) => {
    if (disabled) return;
    switch (command) {
      case 'bold':
      case 'italic':
      case 'underline':
      case 'strikeThrough':
        wrapSelection(INLINE_TAGS[command]);
        break;
      case 'insertUnorderedList':
        toggleList('ul');
        break;
      case 'insertOrderedList':
        toggleList('ol');
        break;
      case 'removeFormat':
        clearFormatting();
        break;
      case 'undo':
        if (historyIndexRef.current > 0) restoreHistory(historyIndexRef.current - 1);
        break;
      case 'redo':
        if (historyIndexRef.current < historyRef.current.length - 1) {
          restoreHistory(historyIndexRef.current + 1);
        }
        break;
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    event.preventDefault();
    const editor = editorRef.current;
    if (!editor) return;
    const text = event.clipboardData.getData('text/plain');
    if (!text) return;

    let range = getEditorRange();
    if (!range) {
      editor.focus();
      placeCaretAtEnd(editor);
      range = getEditorRange();
    }
    if (!range) return;

    range.deleteContents();
    const fragment = document.createDocumentFragment();
    text.replace(/\r\n?/g, '\n').split('\n').forEach((line, index) => {
      if (index > 0) fragment.appendChild(document.createElement('br'));
      if (line) fragment.appendChild(document.createTextNode(line));
    });
    const lastNode = fragment.lastChild;
    range.insertNode(fragment);
    if (lastNode) {
      const selection = window.getSelection();
      const nextRange = document.createRange();
      nextRange.setStartAfter(lastNode);
      nextRange.collapse(true);
      selection?.removeAllRanges();
      selection?.addRange(nextRange);
    }
    emit(true);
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
        historyRef.current = [plain];
        historyIndexRef.current = 0;
        updateHistoryButtons();
      }
      return;
    }
    const safe = sanitizeRichText(raw);
    if (safe !== raw) {
      editor.innerHTML = safe;
      emit(true);
    }
  };

  const dark = theme === 'dark';
  const shellClass = dark ? 'border-slate-700 bg-[#05080C]' : 'border-slate-200 bg-white';
  const toolbarClass = dark ? 'border-slate-800 bg-[#0B0F12]' : 'border-slate-200 bg-slate-50';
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
        {TOOLBAR.map(({ command, label, icon: Icon }) => {
          const actionDisabled =
            disabled ||
            (command === 'undo' && !canUndo) ||
            (command === 'redo' && !canRedo);
          return (
            <button
              key={command}
              type="button"
              disabled={actionDisabled}
              title={label}
              aria-label={label}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => run(command)}
              className={`rounded p-1.5 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${buttonClass}`}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          );
        })}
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
          onInput={() => emit(false)}
          onPaste={handlePaste}
          onFocus={() => setFocused(true)}
          onBlur={handleBlur}
          style={{ minHeight }}
          className={`w-full overflow-y-auto whitespace-pre-wrap break-words p-2.5 text-[12px] leading-relaxed outline-none [&_b]:font-bold [&_strong]:font-bold [&_i]:italic [&_em]:italic [&_u]:underline [&_s]:line-through [&_strike]:line-through [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-0.5 ${editorClass}`}
        />
      </div>
      {focused && (
        <div
          className={`border-t px-2 py-1 text-[9px] ${
            dark ? 'border-slate-800 text-slate-500' : 'border-slate-100 text-slate-400'
          }`}
        >
          Select text, then use the formatting controls. Pasted text is inserted as plain text.
        </div>
      )}
    </div>
  );
};
