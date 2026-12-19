import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react';

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  disabled?: boolean;
  error?: string;
  onComplete?: (code: string) => void;
}

export function OtpInput({
  value,
  onChange,
  length = 6,
  disabled = false,
  error,
  onComplete,
}: OtpInputProps) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, idx) => value[idx] ?? '');

  const commit = (nextDigits: string[], focusIndex?: number) => {
    const joined = nextDigits.join('').slice(0, length);
    onChange(joined);
    if (typeof focusIndex === 'number') {
      const clamped = Math.max(0, Math.min(length - 1, focusIndex));
      refs.current[clamped]?.focus();
    }
    if (joined.length === length && onComplete) {
      onComplete(joined);
    }
  };

  const handleChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = [...digits];
      next[index] = '';
      commit(next);
      return;
    }

    const next = [...digits];
    if (cleaned.length === 1) {
      next[index] = cleaned;
      commit(next, index + 1);
      return;
    }

    let cursor = index;
    for (const ch of cleaned) {
      if (cursor >= length) break;
      next[cursor] = ch;
      cursor += 1;
    }
    commit(next, Math.min(cursor, length - 1));
  };

  const handleKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const next = [...digits];
      if (next[index]) {
        next[index] = '';
        commit(next, index);
      } else if (index > 0) {
        next[index - 1] = '';
        commit(next, index - 1);
      }
      return;
    }
    if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      refs.current[index - 1]?.focus();
    }
    if (e.key === 'ArrowRight' && index < length - 1) {
      e.preventDefault();
      refs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
    if (!pasted) return;
    const next = Array.from({ length }, (_, i) => pasted[i] ?? '');
    commit(next, Math.min(pasted.length, length - 1));
  };

  return (
    <div>
      <div className="flex w-full max-w-[22rem] items-center justify-between gap-1.5 sm:gap-2.5">
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="text"
            inputMode="numeric"
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            maxLength={length}
            aria-label={`Chữ số mã xác minh thứ ${index + 1}`}
            disabled={disabled}
            value={digit}
            onChange={(e) => handleChange(index, e.target.value)}
            onKeyDown={(e) => handleKeyDown(index, e)}
            onPaste={handlePaste}
            aria-invalid={error ? true : undefined}
            className={`h-12 min-w-0 flex-1 max-w-12 sm:h-13 rounded-lg border bg-white text-center font-mono text-lg font-semibold text-[#0A2540] tabular-nums shadow-2xs transition focus:outline-none focus:ring-2 disabled:bg-[#F7FAFC] disabled:text-[#697386] ${
              error
                ? 'border-[#DF1B41] focus:border-[#DF1B41] focus:ring-[#DF1B41]/20'
                : 'border-[#E3E8EE] hover:border-[#CBD5E1] focus:border-[#635BFF] focus:ring-[#635BFF]/20'
            }`}
          />
        ))}
      </div>
      {error && <p className="mt-2 text-xs text-[#DF1B41]">{error}</p>}
    </div>
  );
}
