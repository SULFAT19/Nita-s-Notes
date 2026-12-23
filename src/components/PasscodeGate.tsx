import { useEffect, useRef, useState } from 'react';
import { Delete, LockKeyhole } from 'lucide-react';
import { unlockApp } from '../lib/api';

interface PasscodeGateProps {
  onUnlocked: (token: string) => void;
}

const PASSCODE_LENGTH = 6;

const KEYPAD_KEYS = [
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  'clear',
  '0',
  'delete',
] as const;

export function PasscodeGate({ onUnlocked }: PasscodeGateProps) {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState('');
  const [isChecking, setIsChecking] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  async function submitCode(code: string) {
    if (submittingRef.current || code.length !== PASSCODE_LENGTH) return;
    submittingRef.current = true;
    setIsChecking(true);
    setError('');

    try {
      const result = await unlockApp(code);
      onUnlocked(result.token);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Incorrect passcode. Please try again.'
      );
      setShakeKey((k) => k + 1);
      setDigits('');
      inputRef.current?.focus();
    } finally {
      setIsChecking(false);
      submittingRef.current = false;
    }
  }

  function appendDigit(digit: string) {
    if (isChecking) return;
    setError('');
    setDigits((prev) => {
      if (prev.length >= PASSCODE_LENGTH) return prev;
      const next = prev + digit;
      if (next.length === PASSCODE_LENGTH) {
        void submitCode(next);
      }
      return next;
    });
  }

  function handleBackspace() {
    if (isChecking) return;
    setError('');
    setDigits((prev) => prev.slice(0, -1));
  }

  function handleClear() {
    if (isChecking) return;
    setError('');
    setDigits('');
    inputRef.current?.focus();
  }

  function handleHiddenInputChange(value: string) {
    if (isChecking) return;
    const numeric = value.replace(/\D/g, '').slice(0, PASSCODE_LENGTH);
    setError('');
    setDigits(numeric);
    if (numeric.length === PASSCODE_LENGTH) {
      void submitCode(numeric);
    }
  }

  return (
    <main
      className="min-h-screen w-full flex flex-col items-center justify-center px-6 py-12 bg-[#FAF9FC]"
      style={{
        backgroundImage:
          'radial-gradient(ellipse 68% 55% at 50% 0%, rgba(109, 40, 217, 0.08), transparent 70%)',
      }}
    >
      <div className="w-full max-w-[380px] flex flex-col items-center">
        <div className="w-12 h-12 rounded-full bg-[#F2ECFC] text-[#6D28D9] flex items-center justify-center mb-6">
          <LockKeyhole className="w-5 h-5" strokeWidth={1.75} />
        </div>

        <h1 className="font-display text-4xl font-medium tracking-tight text-[#1E1630] text-center">
          Nita&apos;s Notes
        </h1>
        <p className="mt-2.5 text-sm text-[#5B506E] text-center leading-relaxed max-w-[300px]">
          Enter your 6-digit passcode to open your private notes.
        </p>

        <div
          key={shakeKey}
          onClick={() => inputRef.current?.focus()}
          className={`relative mt-8 w-full flex items-center justify-center gap-2.5 sm:gap-3 cursor-text ${
            shakeKey > 0 && error ? 'animate-soft-shake' : ''
          }`}
          role="group"
          aria-label="Passcode entry"
        >
          <input
            ref={inputRef}
            type="password"
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-label="6-digit passcode"
            value={digits}
            disabled={isChecking}
            onChange={(e) => handleHiddenInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && digits.length === PASSCODE_LENGTH) {
                void submitCode(digits);
              }
            }}
            className="sr-only"
          />

          {Array.from({ length: PASSCODE_LENGTH }).map((_, index) => {
            const filled = index < digits.length;
            const active = index === digits.length && !isChecking;
            return (
              <div
                key={index}
                className={`w-11 h-13 sm:w-12 sm:h-14 rounded-xl border flex items-center justify-center transition-all duration-150 ${
                  error
                    ? 'border-[#DC2626] bg-[#FEF2F2]'
                    : active
                    ? 'border-[#6D28D9] bg-white ring-2 ring-[#6D28D9]/15'
                    : filled
                    ? 'border-[#C4B5FD] bg-white'
                    : 'border-[#E8E2F0] bg-white/80'
                }`}
              >
                <span
                  className={`w-2.5 h-2.5 rounded-full transition-all duration-150 ${
                    filled
                      ? 'bg-[#6D28D9] scale-100 opacity-100'
                      : 'bg-transparent scale-50 opacity-0'
                  }`}
                />
              </div>
            );
          })}
        </div>

        <div className="min-h-[28px] mt-4 flex items-center justify-center">
          {error ? (
            <p role="alert" className="text-xs font-medium text-[#B91C1C] text-center">
              {error}
            </p>
          ) : isChecking ? (
            <p className="text-xs font-medium text-[#6D28D9] text-center">
              Checking passcode…
            </p>
          ) : (
            <p className="text-xs text-[#847899] text-center">
              Private access required
            </p>
          )}
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2.5 w-full max-w-[276px]">
          {KEYPAD_KEYS.map((key) => {
            if (key === 'clear') {
              return (
                <button
                  key={key}
                  type="button"
                  onClick={handleClear}
                  disabled={isChecking || digits.length === 0}
                  className="h-14 rounded-xl text-xs font-medium text-[#5B506E] hover:bg-[#F2ECFC] hover:text-[#1E1630] active:scale-[0.97] disabled:opacity-40 disabled:hover:bg-transparent transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] cursor-pointer"
                >
                  Clear
                </button>
              );
            }
            if (key === 'delete') {
              return (
                <button
                  key={key}
                  type="button"
                  onClick={handleBackspace}
                  disabled={isChecking || digits.length === 0}
                  aria-label="Delete last digit"
                  className="h-14 rounded-xl flex items-center justify-center text-[#5B506E] hover:bg-[#F2ECFC] hover:text-[#1E1630] active:scale-[0.97] disabled:opacity-40 disabled:hover:bg-transparent transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] cursor-pointer"
                >
                  <Delete className="w-4 h-4" strokeWidth={1.75} />
                </button>
              );
            }
            return (
              <button
                key={key}
                type="button"
                onClick={() => appendDigit(key)}
                disabled={isChecking}
                className="h-14 rounded-xl border border-[#E8E2F0] bg-white text-lg font-medium text-[#1E1630] tabular-nums hover:border-[#C4B5FD] hover:bg-[#F7F3FC] active:scale-[0.97] disabled:opacity-50 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9] cursor-pointer"
              >
                {key}
              </button>
            );
          })}
        </div>
      </div>
    </main>
  );
}
