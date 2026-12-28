import { CalendarBlank, ChartPieSlice, House, Plus } from '@phosphor-icons/react';
import { useSpring, useTransform } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { mountStage, wake } from '../glass/engine';
import { Glass } from '../glass/Glass';
import { LensBar, type LensOption } from '../glass/LensBar';

export type Tab = 'overview' | 'calendar' | 'insights';

const tab = (id: Tab, label: string, Icon: typeof House): LensOption<Tab> => ({
  id,
  label,
  view: (on) => (
    <>
      <Icon size={24} weight={on ? 'fill' : 'regular'} />
      <span>{label}</span>
    </>
  ),
});
const TABS = [tab('overview', 'Overview', House), tab('calendar', 'Calendar', CalendarBlank), tab('insights', 'Insights', ChartPieSlice)];

/** Tab bar and add button. `adding`: the button has turned into the Add sheet. */
export function Dock({ tab, onTab, onAdd, adding }: { tab: Tab; onTab: (t: Tab) => void; onAdd: () => void; adding: boolean }) {
  const [held, setHeld] = useState(false);
  const dock = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => mountStage(dock.current!), []);
  const shown = useSpring(1, { stiffness: 500, damping: 40 });
  useEffect(() => {
    shown.set(adding ? 0 : 1);
    wake();
  }, [adding, shown]);
  const pull = useSpring(0, { stiffness: 420, damping: 17 });
  const x = useTransform(pull, (p) => p * 0.6);
  const scaleX = useTransform(pull, (p) => 1 + Math.abs(p) / 420);
  const scaleY = useTransform(pull, (p) => 1 - Math.abs(p) / 260);

  return (
    <div ref={dock} className="dock">
      <Glass
        as="nav"
        radius="pill"
        layer="float"
        stage
        className="tabbar"
        aria-label="Sections"
        style={{ x, scaleX, scaleY }}
        animate={{ scale: held ? 1.03 : 1 }}
        transition={{ type: 'spring', stiffness: 460, damping: 18 }}
      >
        <LensBar options={TABS} value={tab} onChange={onTab} cell="tab" growX={30} growY={24} zoom={0.2} pull={pull} onHold={setHeld} />
      </Glass>
      <Glass
        as="button"
        radius="pill"
        tone="clear"
        layer="float"
        stage
        fade={shown}
        press
        className="fab"
        aria-label="Add"
        onClick={onAdd}
        animate={{ scale: adding ? 1.5 : 1 }}
      >
        <Plus size={26} weight="regular" />
      </Glass>
    </div>
  );
}
