import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MALAYALAM_CONSONANTS,
  MALAYALAM_QUICK_PHRASES,
  MALAYALAM_SIGNS,
  MALAYALAM_VOWELS,
  transliterateManglishText,
  transliterateManglishWord
} from '../utils/malayalamTransliterate';
import { Keyboard, Languages, Sparkles } from 'lucide-react';

export type TypingLanguage = 'en' | 'ml';

const STORAGE_LANG_KEY = 'gandg_task_notes_lang_v1';

interface MalayalamTextareaProps {
  id?: string;
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
  rows?: number;
  placeholderEn?: string;
  placeholderMl?: string;
  autoFocus?: boolean;
  className?: string;
}

const WORD_BOUNDARY_CHARS = new Set([' ', '\n', '\t', ',', '.', '!', '?', ';', ':', '(', ')', '/', '-']);

function getInitialLanguage(): TypingLanguage {
  try {
    const saved = localStorage.getItem(STORAGE_LANG_KEY);
    if (saved === 'ml' || saved === 'en') return saved;
  } catch {
    // ignore storage access issues
  }
  return 'en';
}

export const MalayalamTextarea: React.FC<MalayalamTextareaProps> = ({
  id,
  label,
  value,
  onChange,
  rows = 2,
  placeholderEn = '',
  placeholderMl = 'മലയാളത്തിൽ ടൈപ്പ് ചെയ്യുക (ഉദാ: nale maram vettanam)...',
  autoFocus = false,
  className = ''
}) => {
  const [lang, setLang] = useState<TypingLanguage>(getInitialLanguage);
  const [showKeypad, setShowKeypad] = useState<boolean>(false);
  const [cursorPos, setCursorPos] = useState<number>(value.length);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LANG_KEY, lang);
    } catch {
      // ignore storage errors
    }
  }, [lang]);

  const setTextareaSelection = (pos: number) => {
    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(pos, pos);
      setCursorPos(pos);
    });
  };

  // Detect the Roman word immediately preceding the cursor for live preview / conversion
  const activeToken = useMemo(() => {
    if (lang !== 'ml') return null;
    const safePos = Math.min(cursorPos, value.length);
    const before = value.slice(0, safePos);
    const match = /([A-Za-z]+)$/.exec(before);
    if (!match) return null;
    const roman = match[1];
    const start = safePos - roman.length;
    const malayalam = transliterateManglishWord(roman);
    if (!malayalam || malayalam === roman) return null;
    return { roman, malayalam, start, end: safePos };
  }, [lang, value, cursorPos]);

  const hasAnyRomanWords = useMemo(() => /[A-Za-z]{2,}/.test(value), [value]);

  const convertActiveWordAt = (text: string, pos: number): { nextText: string; nextPos: number } | null => {
    const safePos = Math.min(pos, text.length);
    const before = text.slice(0, safePos);
    const match = /([A-Za-z]+)$/.exec(before);
    if (!match) return null;
    const roman = match[1];
    const converted = transliterateManglishWord(roman);
    if (!converted || converted === roman) return null;
    const start = safePos - roman.length;
    const nextText = text.slice(0, start) + converted + text.slice(safePos);
    const nextPos = start + converted.length;
    return { nextText, nextPos };
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (lang !== 'ml') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (WORD_BOUNDARY_CHARS.has(e.key) || e.key === 'Enter') {
      const el = e.currentTarget;
      const selStart = el.selectionStart ?? value.length;
      const selEnd = el.selectionEnd ?? selStart;
      if (selStart !== selEnd) return;

      const converted = convertActiveWordAt(value, selStart);
      if (converted) {
        e.preventDefault();
        const separator = e.key === 'Enter' ? '\n' : e.key;
        const finalValue =
          converted.nextText.slice(0, converted.nextPos) +
          separator +
          converted.nextText.slice(converted.nextPos);
        const finalPos = converted.nextPos + separator.length;
        onChange(finalValue);
        setTextareaSelection(finalPos);
      }
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextVal = e.target.value;
    const nextPos = e.target.selectionStart ?? nextVal.length;
    onChange(nextVal);
    setCursorPos(nextPos);
  };

  const handleBlur = () => {
    if (lang !== 'ml') return;
    const el = textareaRef.current;
    const pos = el?.selectionStart ?? value.length;
    const converted = convertActiveWordAt(value, pos);
    if (converted) {
      onChange(converted.nextText);
      setCursorPos(converted.nextPos);
    }
  };

  const handleInsertAtCursor = (snippet: string, addTrailingSpace: boolean = false) => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? start;
    const needsSpace =
      addTrailingSpace && start > 0 && !/\s/.test(value[start - 1]) ? ' ' : '';
    const insertStr = needsSpace + snippet + (addTrailingSpace ? ' ' : '');
    const nextVal = value.slice(0, start) + insertStr + value.slice(end);
    const nextPos = start + insertStr.length;
    onChange(nextVal);
    setTextareaSelection(nextPos);
  };

  const handleApplyActivePreview = () => {
    if (!activeToken) return;
    const nextVal =
      value.slice(0, activeToken.start) + activeToken.malayalam + value.slice(activeToken.end);
    const nextPos = activeToken.start + activeToken.malayalam.length;
    onChange(nextVal);
    setTextareaSelection(nextPos);
  };

  const handleConvertAllText = () => {
    const converted = transliterateManglishText(value);
    onChange(converted);
    setTextareaSelection(converted.length);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="block text-xs font-semibold text-slate-700">
          {label}
        </label>

        <div className="flex items-center gap-1.5">
          <div
            className="inline-flex items-center p-0.5 bg-slate-100 rounded-md border border-slate-200"
            role="group"
            aria-label={`${label} typing language`}
          >
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => {
                setLang('en');
                setShowKeypad(false);
              }}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors ${
                lang === 'en'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => setLang('ml')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold transition-colors ${
                lang === 'ml'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Languages className="w-3 h-3" />
              <span>മലയാളം</span>
            </button>
          </div>

          {lang === 'ml' && (
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => setShowKeypad(prev => !prev)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold transition-colors ${
                showKeypad
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
              title="Toggle Malayalam on-screen keypad"
            >
              <Keyboard className="w-3 h-3" />
              <span>Keypad</span>
            </button>
          )}
        </div>
      </div>

      <textarea
        ref={textareaRef}
        id={id}
        rows={rows}
        autoFocus={autoFocus}
        lang={lang === 'ml' ? 'ml' : 'en'}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        onClick={e => setCursorPos(e.currentTarget.selectionStart ?? value.length)}
        onKeyUp={e => setCursorPos(e.currentTarget.selectionStart ?? value.length)}
        placeholder={lang === 'ml' ? placeholderMl : placeholderEn}
        className={`w-full px-3 py-2 text-xs bg-white border rounded-lg focus:outline-none ${
          className || 'border-slate-200 focus:border-blue-500'
        } ${lang === 'ml' ? 'leading-relaxed' : ''}`}
      />

      {lang === 'ml' && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
            {activeToken ? (
              <div className="flex items-center gap-2">
                <span>
                  &quot;{activeToken.roman}&quot; →{' '}
                  <strong className="text-blue-700 text-xs">{activeToken.malayalam}</strong>
                </span>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={handleApplyActivePreview}
                  className="px-1.5 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                >
                  Apply
                </button>
              </div>
            ) : (
              <span>
                Type in Manglish &amp; press Space (e.g. <em>nale maram vettanam</em> → നാളെ മരം വെട്ടണം)
              </span>
            )}

            {hasAnyRomanWords && (
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={handleConvertAllText}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-blue-200 bg-white hover:bg-blue-50 text-blue-700 font-semibold whitespace-nowrap"
              >
                <Sparkles className="w-3 h-3" />
                <span>Convert Text to മലയാളം</span>
              </button>
            )}
          </div>

          {showKeypad && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-2 text-xs">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                  Quick Task Phrases
                </div>
                <div className="flex flex-wrap gap-1">
                  {MALAYALAM_QUICK_PHRASES.map(item => (
                    <button
                      key={item.text}
                      type="button"
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => handleInsertAtCursor(item.text, true)}
                      className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-300 text-slate-800 text-[11px] font-medium"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                  Vowels &amp; Signs (സ്വരങ്ങളും ചിഹ്നങ്ങളും)
                </div>
                <div className="flex flex-wrap gap-1">
                  {[...MALAYALAM_VOWELS, ...MALAYALAM_SIGNS].map(ch => (
                    <button
                      key={ch}
                      type="button"
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => handleInsertAtCursor(ch, false)}
                      className="min-w-[26px] h-7 px-1.5 rounded border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-300 text-slate-900 font-medium"
                    >
                      {ch}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                  Consonants &amp; Chillu (വ്യഞ്ജനങ്ങൾ)
                </div>
                <div className="flex flex-wrap gap-1">
                  {MALAYALAM_CONSONANTS.map(ch => (
                    <button
                      key={ch}
                      type="button"
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => handleInsertAtCursor(ch, false)}
                      className="min-w-[26px] h-7 px-1.5 rounded border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-300 text-slate-900 font-medium"
                    >
                      {ch}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
