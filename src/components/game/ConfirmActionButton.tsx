import { useEffect, useRef, useState } from 'react';
import { haptics } from '@/lib/haptics';

interface ConfirmActionButtonProps {
  label: string;
  confirmLabel: string;
  disabled?: boolean;
  className?: string;
  onConfirm: () => void | Promise<void>;
}

const CONFIRM_TIMEOUT_MS = 3500;

export function ConfirmActionButton({
  label,
  confirmLabel,
  disabled = false,
  className = '',
  onConfirm,
}: ConfirmActionButtonProps) {
  const [armed, setArmed] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (disabled && armed) {
      setArmed(false);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    }
  }, [armed, disabled]);

  const handleClick = () => {
    if (disabled) {
      return;
    }

    if (!armed) {
      setArmed(true);
      haptics.arm();
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setArmed(false);
      }, CONFIRM_TIMEOUT_MS);
      return;
    }

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setArmed(false);
    haptics.confirm();
    void onConfirm();
  };

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={handleClick}
      className={`min-h-[56px] w-full rounded border px-gutter-sm py-gutter-xs flex items-center justify-center text-center transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 disabled:pointer-events-none ${
        armed
          ? 'bg-primary hover:bg-primary-hover border-primary text-on-primary'
          : className
      }`}
    >
      <span className="font-label text-label-lg uppercase">
        {armed ? confirmLabel : label}
      </span>
    </button>
  );
}
