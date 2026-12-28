import { AnimatePresence, motion, useDragControls } from 'motion/react';
import { useEffect, useState, type ReactNode } from 'react';
import { Glass } from '../glass/Glass';

interface Props {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  left?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  /** Changes the key so content swaps animate */
  id?: string;
  /** Keeps a steady height while the content changes */
  tall?: boolean;
  /** Grows out of the dock's + button and shrinks back into it */
  fromAdd?: boolean;
}

// the + button's centre, seen from the sheet
const AT_ADD = { transformOrigin: 'calc(100% - 44px) calc(100% - var(--safe-bottom) - 40px)' };
const spring = { type: 'spring' as const, damping: 36, stiffness: 380, mass: 0.9 };

export function Sheet({ open, onClose, title, left, right, children, id, tall, fromAdd }: Props) {
  const drag = useDragControls();
  // decided when it opens, so that it leaves the way it came
  const [grows, setGrows] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setGrows(!!fromAdd);
  }
  const away = grows ? { scale: 0.14, opacity: 0, y: 0 } : { y: '105%' };

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    // iOS keeps the layout viewport when the keyboard opens and pans it instead.
    // Pin the sheet to the visible part so its header never slides off screen.
    const vv = window.visualViewport;
    const root = document.documentElement.style;
    const fit = () => {
      if (!vv) return;
      root.setProperty('--vv-h', `${vv.height}px`);
      root.setProperty('--vv-top', `${vv.offsetTop}px`);
    };
    fit();
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
      vv?.removeEventListener('resize', fit);
      vv?.removeEventListener('scroll', fit);
      root.removeProperty('--vv-h');
      root.removeProperty('--vv-top');
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div key={'scrim' + id} className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} onClick={onClose} />
      )}
      {open && (
        <div className="sheet-wrap" key={'sheet' + id}>
          <Glass
            role="dialog"
            aria-modal="true"
            tone="dense"
            layer="float"
            radius={44}
            style={grows ? AT_ADD : undefined}
            className={`sheet ${tall ? 'sheet-tall' : ''}`}
            initial={away}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={away}
            transition={grows ? { ...spring, damping: 30, opacity: { duration: 0.09 } } : spring}
            drag="y"
            dragListener={false}
            dragControls={drag}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.8 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 110 || info.velocity.y > 650) onClose();
            }}
          >
            <div className="sheet-grab" onPointerDown={(e) => drag.start(e)} />
            {(title || left || right) && (
              <div className="sheet-head" onPointerDown={(e) => (e.target as HTMLElement).closest('button,input') || drag.start(e)}>
                <div style={{ width: 88, display: 'flex' }}>{left}</div>
                <div className="sheet-title">{title}</div>
                <div style={{ width: 88, display: 'flex', justifyContent: 'flex-end' }}>{right}</div>
              </div>
            )}
            <div className="sheet-body">{children}</div>
          </Glass>
        </div>
      )}
    </AnimatePresence>
  );
}
