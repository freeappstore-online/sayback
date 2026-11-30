import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconButton } from './IconButton';
import { MoreIcon } from './icons';

/** A "more" button that opens a small panel of icon buttons. Escape or a click outside closes it. */
export function OverflowMenu({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); root.current?.querySelector('button')?.focus(); } };
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('keydown', key); document.addEventListener('pointerdown', away);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('pointerdown', away); };
  }, [open]);
  return (
    <div ref={root} className={`overflow-menu${className ? ` ${className}` : ''}`}>
      <IconButton label={label} icon={<MoreIcon />} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="true" />
      {open && <div className="overflow-panel" role="group" aria-label={label} onClick={() => setOpen(false)}>{children}</div>}
    </div>
  );
}
