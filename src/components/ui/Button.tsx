import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger-outline';
export type ButtonSize = 'default' | 'compact';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-primary hover:bg-primary-hover active:bg-primary-hover text-on-primary border-primary',
  secondary:
    'bg-surface hover:bg-surface-container active:bg-surface-container text-on-surface border-outline',
  'danger-outline':
    'bg-surface hover:bg-surface-container active:bg-surface-container text-on-surface border-primary',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  default: 'min-h-[56px] px-gutter-lg py-gutter-md',
  compact: 'min-h-[44px] px-gutter-md py-gutter-sm',
};

export function Button({
  variant = 'primary',
  size = 'default',
  className = '',
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`w-full rounded border font-label text-label-lg uppercase flex items-center justify-center gap-gutter-sm transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 disabled:pointer-events-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
