import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'title' | 'children'> & {
  /** The accessible name and the tooltip. */
  label: string;
  icon: ReactNode;
  /** For toggles only; the label must then stay the same. */
  pressed?: boolean;
  primary?: boolean;
  /** A small count on the corner of the button. */
  badge?: number;
};

/** Every button in Sayback is an icon button: 44px target, accessible name, tooltip, visible focus ring. */
export function IconButton({ label, icon, pressed, primary, badge, className, ...rest }: Props) {
  return (
    <button type="button" {...rest} aria-label={label} title={label} aria-pressed={pressed}
      className={`icon-btn${primary ? ' primary' : ''}${className ? ` ${className}` : ''}`}>
      {icon}
      {badge ? <span className="icon-btn-badge" aria-hidden="true">{badge}</span> : null}
    </button>
  );
}
