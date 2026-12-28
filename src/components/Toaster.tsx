import { CheckCircle, WarningCircle } from '@phosphor-icons/react';
import { AnimatePresence } from 'motion/react';
import { Glass } from '../glass/Glass';
import { dismiss, useToast } from '../lib/toast';

export function Toaster() {
  const t = useToast();
  return (
    <div className="toast-wrap" aria-live="polite">
      <AnimatePresence mode="popLayout">
        {t && (
          <Glass
            key={t.id}
            radius="pill"
            tone="dense"
            layer="float"
            className="toast"
            initial={{ y: -30, opacity: 0, scaleX: 0.5, scaleY: 0.7 }}
            animate={{ y: 0, opacity: 1, scaleX: 1, scaleY: 1 }}
            exit={{ y: -20, opacity: 0, scaleX: 0.7, scaleY: 0.8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 22 }}
          >
            {t.tone === 'warn' ? <WarningCircle size={20} className="ember" weight="fill" /> : <CheckCircle size={20} className="mint" weight="fill" />}
            <span className={t.action ? '' : 'only-text'}>{t.text}</span>
            {t.action && (
              <button
                onClick={() => {
                  t.action!.run();
                  dismiss();
                }}
              >
                {t.action.label}
              </button>
            )}
          </Glass>
        )}
      </AnimatePresence>
    </div>
  );
}
