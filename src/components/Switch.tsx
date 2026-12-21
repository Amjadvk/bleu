import { motion } from 'motion/react';

export function Switch({ id, on, onChange, disabled }: { id: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <button id={id} role="switch" aria-checked={on} className="switch" disabled={disabled} onClick={() => onChange(!on)}>
      <motion.span className="switch-knob" layout transition={{ type: 'spring', stiffness: 700, damping: 36 }} />
    </button>
  );
}
