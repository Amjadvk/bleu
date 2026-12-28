import { GearSix } from '@phosphor-icons/react';
import { MotionConfig } from 'motion/react';
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Dock, type Tab } from './components/Dock';
import type { AddKind } from './components/KindSeg';
import { tintFor } from './components/Items';
import { Sheet } from './components/Sheet';
import { Toaster } from './components/Toaster';
import { mountPage, showPage } from './glass/engine';
import { Glass, Wallpaper } from './glass/Glass';
import { monthName } from './lib/date';
import { runHook } from './lib/hook';
import { dateOf as dateOfIndex, isActive, monthlyCost } from './lib/schedule';
import { actions, useStore } from './lib/store';
import { toast } from './lib/toast';
import { Calendar } from './screens/Calendar';
import { DebtDetail } from './screens/DebtDetail';
import { DebtEditor } from './screens/DebtEditor';
import { Detail } from './screens/Detail';
import { Editor } from './screens/Editor';
import { Insights } from './screens/Insights';
import { Overview } from './screens/Overview';
import { Settings } from './screens/Settings';

type SheetState =
  | { type: 'add'; kind: AddKind }
  | { type: 'detail'; id: string }
  | { type: 'edit'; id: string }
  | { type: 'debt'; id: string }
  | { type: 'editDebt'; id: string }
  | { type: 'settings' }
  | null;

const TABS: Tab[] = ['overview', 'calendar', 'insights'];
const tabFromHash = (): Tab => {
  const h = location.hash.replace('#/', '').split('?')[0] as Tab;
  return TABS.includes(h) ? h : 'overview';
};

const FALLBACK = ['#2f5bff', '#c2410c', '#0f766e'];

const TITLES: Record<Tab, string> = { overview: 'Overview', calendar: 'Calendar', insights: 'Insights' };

export default function App() {
  const items = useStore((s) => s.items);
  const debts = useStore((s) => s.debts);
  const currency = useStore((s) => s.settings.currency);
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const [sheet, setSheet] = useState<SheetState>(null);
  const page = useRef<HTMLElement>(null);
  // The dock answers at once; building the new screen may take a few frames and mustn't hold it up.
  const screen = useDeferredValue(tab);
  const was = useRef(screen);
  useLayoutEffect(() => {
    showPage(screen);
    // together with the new screen, or the old one would jump to its top first
    if (was.current !== screen) window.scrollTo({ top: 0 });
    was.current = screen;
  }, [screen]);

  // The glass above the page bends a picture of it.
  useEffect(() => (page.current ? mountPage(page.current) : undefined), []);

  // Shortcuts entry point + back/forward between tabs
  useEffect(() => {
    const handle = () => {
      const res = runHook(location.hash);
      if (res) {
        toast({
          text: res.text,
          tone: res.ok ? 'ok' : 'warn',
          action: res.ok && res.id ? { label: 'Undo', run: () => actions.undoPayment(res.id!) } : undefined,
        }, 7000);
        history.replaceState(null, '', '#/overview');
        setTab('overview');
        return;
      }
      setTab(tabFromHash());
    };
    handle();
    window.addEventListener('hashchange', handle);
    return () => window.removeEventListener('hashchange', handle);
  }, []);

  const goTab = (t: Tab) => {
    if (t === tab) return window.scrollTo({ top: 0, behavior: 'smooth' });
    history.replaceState(null, '', `#/${t}`);
    setTab(t);
  };

  const open = useCallback((id: string) => setSheet({ type: 'detail', id }), []);
  const add = useCallback((kind: AddKind = 'sub') => setSheet({ type: 'add', kind }), []);
  const openDebt = useCallback((id: string) => setSheet({ type: 'debt', id }), []);
  const close = useCallback(() => setSheet(null), []);
  const pay = useCallback((id: string) => {
    const it = items.find((x) => x.id === id);
    const p = actions.markPaid(id);
    if (p && it) toast({ text: `${it.name} · ${monthName(dateOfIndex(it, p.index))} paid`, action: { label: 'Undo', run: () => actions.undoPayment(id) } }, 6000);
  }, [items]);

  // The background glows in the colours of the biggest active subscriptions.
  const glow = useMemo(() => {
    const top = items
      .filter(isActive)
      .sort((a, b) => monthlyCost(b) - monthlyCost(a))
      .map((i) => tintFor(i))
      .filter((c, i, a) => a.indexOf(c) === i)
      .slice(0, 3);
    return [...top, ...FALLBACK].slice(0, 3);
  }, [items]);

  const current = sheet && (sheet.type === 'detail' || sheet.type === 'edit') ? items.find((x) => x.id === sheet.id) : undefined;
  const currentDebt = sheet && (sheet.type === 'debt' || sheet.type === 'editDebt') ? debts.find((x) => x.id === sheet.id) : undefined;

  return (
    <MotionConfig reducedMotion="user">
      <Wallpaper colors={glow} />

      <div className="top-fade" aria-hidden />
      <main ref={page} className="app">
        <header className="topbar">
          <h1 key={screen} className="title page-in">
            {TITLES[screen]}
          </h1>
          <Glass as="button" radius="pill" tone="clear" press className="icon-btn" aria-label="Settings" onClick={() => setSheet({ type: 'settings' })}>
            <GearSix size={20} />
          </Glass>
        </header>

        <div key={screen} className="page-in">
          {screen === 'overview' && <Overview items={items} debts={debts} currency={currency} onOpen={open} onOpenDebt={openDebt} onAdd={add} onPay={pay} onRestore={() => setSheet({ type: 'settings' })} />}
          {screen === 'calendar' && <Calendar items={items} currency={currency} onOpen={open} />}
          {screen === 'insights' && <Insights items={items} currency={currency} onOpen={open} />}
        </div>
      </main>

      <Dock tab={tab} onTab={goTab} onAdd={() => add('sub')} adding={sheet?.type === 'add'} />

      <Sheet open={sheet?.type === 'add' || sheet?.type === 'edit' || (sheet?.type === 'editDebt' && !!currentDebt)} onClose={close} id="editor" tall fromAdd={sheet?.type === 'add'}>
        {sheet?.type === 'add' && sheet.kind === 'debt' && (
          <DebtEditor key="add-debt" currency={currency} onDone={close} onKind={(k) => setSheet({ type: 'add', kind: k })} />
        )}
        {sheet?.type === 'add' && sheet.kind !== 'debt' && (
          <Editor key="add" startKind={sheet.kind} currency={currency} onDone={close} onDebt={() => setSheet({ type: 'add', kind: 'debt' })} />
        )}
        {sheet?.type === 'editDebt' && currentDebt && (
          <DebtEditor key={'edit' + currentDebt.id} editing={currentDebt} currency={currency} onDone={() => setSheet({ type: 'debt', id: currentDebt.id })} />
        )}
        {sheet?.type === 'edit' && current && (
          <Editor key={'edit' + current.id} editing={current} currency={currency} onDone={() => setSheet({ type: 'detail', id: current.id })} />
        )}
      </Sheet>
      <Sheet open={sheet?.type === 'detail' && !!current} onClose={close} id="detail">
        {sheet?.type === 'detail' && current && (
          <Detail item={current} currency={currency} onClose={close} onEdit={() => setSheet({ type: 'edit', id: current.id })} onPay={pay} />
        )}
      </Sheet>
      <Sheet open={sheet?.type === 'debt' && !!currentDebt} onClose={close} id="debt">
        {sheet?.type === 'debt' && currentDebt && (
          <DebtDetail debt={currentDebt} currency={currency} onClose={close} onEdit={() => setSheet({ type: 'editDebt', id: currentDebt.id })} />
        )}
      </Sheet>
      <Sheet open={sheet?.type === 'settings'} onClose={close} id="settings">
        <Settings onClose={close} />
      </Sheet>

      <Toaster />
    </MotionConfig>
  );
}
