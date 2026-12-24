import type { LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cn } from '../lib/cn';
import { Tooltip } from './Tooltip';

const VARIANTS = {
  default: 'border border-line-strong bg-raised text-fg hover:bg-hover',
  primary: 'bg-accent-solid text-white hover:brightness-110',
  ghost: 'text-fg-muted hover:bg-hover hover:text-fg',
  danger: 'bg-danger-soft text-danger hover:brightness-110',
} as const;

const SIZES = {
  sm: 'h-6 gap-1 px-2 text-xs',
  md: 'h-7 gap-1.5 px-2.5',
  lg: 'h-8.5 gap-2 px-3.5',
} as const;

const BASE =
  'inline-flex shrink-0 items-center justify-center rounded-md font-medium whitespace-nowrap select-none disabled:pointer-events-none disabled:opacity-45';

interface ButtonProps extends ComponentProps<'button'> {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
  icon?: LucideIcon;
}

export function Button({
  variant = 'default',
  size = 'md',
  icon: Icon,
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      className={cn(BASE, VARIANTS[variant], SIZES[size], className)}
      {...props}
    >
      {Icon && <Icon size={size === 'sm' ? 13 : 15} aria-hidden />}
      {children}
    </button>
  );
}

const ICON_SIZES = { sm: 'size-6', md: 'size-7', lg: 'size-8.5' } as const;

interface IconButtonProps extends Omit<ComponentProps<'button'>, 'children'> {
  icon: LucideIcon;
  /** Shown as tooltip and read by screen readers. */
  label: string;
  shortcut?: string;
  active?: boolean;
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof ICON_SIZES;
}

export function IconButton({
  icon: Icon,
  label,
  shortcut,
  active,
  variant = 'ghost',
  size = 'md',
  className,
  ...props
}: IconButtonProps) {
  return (
    <Tooltip label={label} shortcut={shortcut}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        className={cn(
          BASE,
          VARIANTS[variant],
          ICON_SIZES[size],
          active && 'bg-accent-soft text-accent hover:bg-accent-soft hover:text-accent',
          className,
        )}
        {...props}
      >
        <Icon size={size === 'sm' ? 14 : 16} aria-hidden />
      </button>
    </Tooltip>
  );
}
