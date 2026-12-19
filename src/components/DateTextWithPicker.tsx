import React, { useEffect, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';
import { formatDateVN, getTodayISODate, parseVNDateInputToISO } from '../utils/formatters';

interface DateTextWithPickerProps {
  value: string;
  onChange: (nextVal: string) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  disabled?: boolean;
  ariaLabel?: string;
  allowDoubleClickToday?: boolean;
  onDoubleClickToday?: (iso: string) => void;
}

function toDisplayVN(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return formatDateVN(trimmed);
  }
  return trimmed;
}

function toPickerISO(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  return parseVNDateInputToISO(trimmed) || '';
}

export const DateTextWithPicker: React.FC<DateTextWithPickerProps> = ({
  value,
  onChange,
  placeholder = 'dd/mm/yyyy',
  className = '',
  inputClassName = 'h-9 text-xs rounded-xl',
  disabled = false,
  ariaLabel,
  allowDoubleClickToday = false,
  onDoubleClickToday,
}) => {
  const [text, setText] = useState<string>(() => toDisplayVN(value));
  const [focused, setFocused] = useState(false);
  const pickerRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!focused) {
      setText(toDisplayVN(value));
    }
  }, [value, focused]);

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let raw = e.target.value;
    // Auto-insert slashes when typing consecutive digits (ddmmyyyy -> dd/mm/yyyy)
    const digitsOnly = raw.replace(/\D/g, '');
    if (/^\d{1,8}$/.test(raw) && raw.length > text.length) {
      if (digitsOnly.length === 8) {
        raw = `${digitsOnly.slice(0, 2)}/${digitsOnly.slice(2, 4)}/${digitsOnly.slice(4, 8)}`;
      }
    }

    setText(raw);
    const trimmed = raw.trim();
    if (!trimmed) {
      onChange('');
      return;
    }
    const iso = parseVNDateInputToISO(trimmed);
    if (iso) {
      onChange(iso);
    }
  };

  const handleBlur = () => {
    setFocused(false);
    const trimmed = text.trim();
    if (!trimmed) {
      setText('');
      onChange('');
      return;
    }
    const iso = parseVNDateInputToISO(trimmed);
    if (iso) {
      setText(formatDateVN(iso));
      onChange(iso);
    } else {
      // Keep raw input if partially formatted so user text isn't silently erased
      onChange(trimmed);
    }
  };

  const handleOpenCalendar = () => {
    if (disabled) return;
    const el = pickerRef.current as (HTMLInputElement & { showPicker?: () => void }) | null;
    if (!el) return;
    try {
      if (typeof el.showPicker === 'function') {
        el.showPicker();
      } else {
        el.focus();
        el.click();
      }
    } catch {
      el.focus();
      el.click();
    }
  };

  const isoValue = toPickerISO(text || value);

  return (
    <div className={`relative flex items-center ${className}`}>
      <input
        type="text"
        value={text}
        disabled={disabled}
        maxLength={10}
        aria-label={ariaLabel}
        placeholder={placeholder}
        title={allowDoubleClickToday ? 'Nháy đúp chuột để điền ngày hôm nay' : undefined}
        onFocus={() => setFocused(true)}
        onChange={handleTextChange}
        onDoubleClick={(e) => {
          if (disabled || !allowDoubleClickToday) return;
          e.preventDefault();
          const today = getTodayISODate();
          setText(formatDateVN(today));
          onChange(today);
          onDoubleClickToday?.(today);
        }}
        onBlur={handleBlur}
        className={`w-full pl-3 pr-9 border border-slate-300 bg-white tabular-nums ${inputClassName}`}
      />
      <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center">
        <input
          ref={pickerRef}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          disabled={disabled}
          value={isoValue}
          onChange={(e) => {
            const nextIso = e.target.value;
            if (nextIso) {
              setText(formatDateVN(nextIso));
              onChange(nextIso);
            }
          }}
          className="absolute right-0 bottom-0 w-7 h-7 opacity-0 pointer-events-none"
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          onClick={handleOpenCalendar}
          title="Mở lịch chọn nhanh"
          aria-label="Mở lịch chọn nhanh"
          className="relative z-10 w-7 h-7 rounded-md text-slate-500 hover:text-[#005aab] hover:bg-blue-50 inline-flex items-center justify-center transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Calendar className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

export const CCCD_ISSUE_PLACE_SUGGESTIONS = [
  'Cục CSQLHC về TTXH',
  'Bộ Công an',
  'Cục Cảnh sát ĐKQL cư trú và DLQG về dân cư',
] as const;
