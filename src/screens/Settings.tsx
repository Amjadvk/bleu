import { ArrowCounterClockwise, BellRinging, Copy, DownloadSimple, Eye, EyeSlash, PencilSimple, Sparkle, Trash, UploadSimple, X } from '@phosphor-icons/react';
import { Switch } from '../components/Switch';
import { MIN_CODE, formatCode, markCopied, parseCode, restoreFromCode, setOwnCode, useBackup } from '../lib/backup';
import { disablePush, enablePush, testPush, usePushStatus } from '../lib/push';
import { glassSupported } from '../glass/engine';
import { setTilt, tiltAvailable, tiltWanted } from '../glass/tilt';
import { useRef, useState } from 'react';
import { CURRENCIES } from '../lib/model';
import { actions, exportJSON, getState, importJSON, useStore } from '../lib/store';
import { toast } from '../lib/toast';

export function Settings({ onClose }: { onClose: () => void }) {
  const currency = useStore((s) => s.settings.currency);
  const count = useStore((s) => s.items.length + s.debts.length);
  const file = useRef<HTMLInputElement>(null);
  const [wipe, setWipe] = useState(false);
  const push = usePushStatus();
  const [want, setWant] = useState(false);
  const [tilt, setTiltOn] = useState(tiltWanted);
  const ending = useStore((s) => s.items.filter((i) => i.kind === 'sub' && i.endsOn).length);
  const hookUrl = `${location.origin}${location.pathname}#/hook?sms=`;

  const download = () => {
    const blob = new Blob([exportJSON()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `bleu-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const restore = async (f: File) => {
    const before = getState();
    try {
      const n = importJSON(await f.text());
      toast({ text: `Restored ${n} items`, action: { label: 'Undo', run: () => actions.replace(before) } }, 6000);
    } catch {
      toast({ text: 'That file is not a Bleu backup', tone: 'warn' });
    }
  };

  return (
    <>
      <div className="sheet-head" style={{ padding: 0, margin: '-4px -6px 4px' }}>
        <button className="round-btn" aria-label="Close" onClick={onClose}>
          <X size={18} />
        </button>
        <div className="sheet-title">Settings</div>
        <div style={{ width: 40 }} />
      </div>

      <Backup />
      <WidgetFeed />

      <div className="form-label">Currency</div>
      <div className="group">
        <div className="field">
          <label htmlFor="s-cur">Show amounts in</label>
          <select id="s-cur" value={currency} onChange={(e) => actions.settings({ currency: e.target.value })}>
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="form-label">Reminders</div>
      <div className="group">
        {push === 'install' || push === 'unsupported' ? (
          <div className="field">
            <span className="field-label muted">{push === 'install' ? 'Add Bleu to your Home Screen to get reminders' : 'This browser can’t show reminders'}</span>
          </div>
        ) : (
          <>
            <div className="field">
              <label htmlFor="s-push">End dates</label>
              {push === 'blocked' ? (
                <span className="faint">Blocked</span>
              ) : (
                <Switch
                  id="s-push"
                  on={push === 'on' || (push === 'busy' && want)}
                  disabled={push === 'busy'}
                  onChange={async (on) => {
                    setWant(on);
                    if (!on) return disablePush().then(() => toast({ text: 'Reminders off' }));
                    const r = await enablePush();
                    toast({ text: r.text, tone: r.ok ? undefined : 'warn' });
                  }}
                />
              )}
            </div>
            {push === 'on' && (
              <button className="field" style={{ width: '100%' }} onClick={() => testPush().then((ok) => toast({ text: ok ? 'Test sent' : 'Couldn’t send a test', tone: ok ? undefined : 'warn' }))}>
                <span className="field-label" style={{ textAlign: 'left' }}>Send a test</span>
                <BellRinging size={18} className="muted" />
              </button>
            )}
          </>
        )}
      </div>
      {push === 'blocked' && <p className="hint">Allow notifications for Bleu in your phone’s Settings.</p>}
      {push === 'on' && <p className="hint num">{ending ? `9:00, three days before, the day before and on the last day · ${ending} tracked` : '9:00, three days before, the day before and on the last day'}</p>}

      {tiltAvailable && glassSupported && (
        <>
          <div className="form-label">Glass</div>
          <div className="group">
            <div className="field">
              <label htmlFor="s-tilt">Light follows tilt</label>
              <Switch
                id="s-tilt"
                on={tilt}
                onChange={async (on) => {
                  setTiltOn(on);
                  const got = await setTilt(on);
                  setTiltOn(got);
                  if (on && !got) toast({ text: 'Motion access wasn’t allowed', tone: 'warn' });
                }}
              />
            </div>
          </div>
        </>
      )}

      <div className="form-label">Data</div>
      <div className="group">
        <button className="field" style={{ width: '100%' }} onClick={download}>
          <span className="field-label" style={{ textAlign: 'left' }}>Export backup</span>
          <DownloadSimple size={18} className="muted" />
        </button>
        <button className="field" style={{ width: '100%' }} onClick={() => file.current?.click()}>
          <span className="field-label" style={{ textAlign: 'left' }}>Restore from backup</span>
          <UploadSimple size={18} className="muted" />
        </button>
        <button className="field" style={{ width: '100%' }} onClick={() => (actions.sample(), toast({ text: 'Sample data added' }))}>
          <span className="field-label" style={{ textAlign: 'left' }}>Add sample data</span>
          <Sparkle size={18} className="muted" />
        </button>
        {count > 0 && (
          <button
            className="field"
            style={{ width: '100%', color: 'var(--danger)' }}
            onClick={() => {
              if (!wipe) return setWipe(true);
              const before = getState();
              actions.clear();
              setWipe(false);
              toast({ text: 'Everything erased', action: { label: 'Undo', run: () => actions.replace(before) } }, 8000);
            }}
          >
            <span className="field-label" style={{ textAlign: 'left', color: 'inherit' }}>
              {wipe ? `Erase ${count} items?` : 'Erase everything'}
            </span>
            <Trash size={18} />
          </button>
        )}
      </div>
      <input
        ref={file}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) restore(f);
          e.target.value = '';
        }}
      />

      <div className="form-label">iOS Shortcuts</div>
      <div className="group">
        <div className="code">{hookUrl}<span className="faint">[SMS text]</span></div>
        <button
          className="field"
          style={{ width: '100%' }}
          onClick={() => navigator.clipboard?.writeText(hookUrl).then(() => toast({ text: 'Link copied' }))}
        >
          <span className="field-label" style={{ textAlign: 'left' }}>Copy link</span>
          <Copy size={18} className="muted" />
        </button>
      </div>
      <p className="hint">
        Works when Bleu is used in Safari. For the home-screen app, SMS sync arrives with the backend in the next phase.
      </p>

      <p className="settings-foot">
        Bleu · on this device, with an encrypted online backup
      </p>
    </>
  );
}

function Backup() {
  const b = useBackup();
  const count = useStore((s) => s.items.length);
  const [mode, setMode] = useState<'none' | 'own' | 'restore'>('none');
  const [show, setShow] = useState(false);
  const [a, setA] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!b) return null;

  const toggle = (m: 'own' | 'restore') => {
    setMode((cur) => (cur === m ? 'none' : m));
    setA('');
    setAgain('');
    setError('');
  };

  const copy = () =>
    navigator.clipboard
      ?.writeText(formatCode(b.code, b.custom))
      .then(() => (markCopied(), toast({ text: 'Code copied. Keep it in Notes or your password manager.' })))
      .catch(() => toast({ text: 'Couldn’t copy. Write the code down instead.', tone: 'warn' }));

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      setMode('none');
      setA('');
      setAgain('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveOwn = () =>
    run(async () => {
      await setOwnCode(a);
      setShow(false);
      toast({ text: 'Your code is set. Everything is saved under it.' });
    });

  const restore = () =>
    run(async () => {
      const r = await restoreFromCode(a);
      toast({ text: `Restored ${r.count} items`, action: { label: 'Undo', run: r.undo } }, 8000);
    });

  const ownReady = !!parseCode(a) && a.trim() === again.trim();
  const mismatch = again.length > 0 && a.trim() !== again.trim() && !a.trim().startsWith(again.trim());

  const state =
    b.status === 'offline'
      ? 'Offline · saves when you’re back online'
      : b.status === 'error'
        ? 'Couldn’t save just now · trying again'
        : b.status === 'saving' || b.pending
          ? 'Saving…'
          : b.savedAt
            ? `Saved ${ago(b.savedAt)}`
            : 'Saved';

  const input = (value: string, set: (v: string) => void, label: string, placeholder: string, onEnter?: () => void) => (
    <input
      aria-label={label}
      placeholder={placeholder}
      value={value}
      onChange={(e) => set(e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && onEnter?.()}
      autoCapitalize="none"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
    />
  );

  return (
    <>
      <div className="form-label">Backup</div>
      <div className="group">
        <div className="field">
          <span className="field-label">{b.custom ? 'Your code' : 'Recovery code'}</span>
          <span className={`num backup-state ${b.status === 'saved' && !b.pending ? '' : 'faint'}`}>{state}</span>
        </div>
        {b.custom ? (
          <button className="code backup-code backup-own" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide code' : 'Show code'}>
            <span>{show ? b.code : '•'.repeat(Math.min(b.code.length, 16))}</span>
            {show ? <EyeSlash size={18} className="muted" /> : <Eye size={18} className="muted" />}
          </button>
        ) : (
          <>
            <div className="code backup-code num">{formatCode(b.code)}</div>
            <button className="field" style={{ width: '100%' }} onClick={copy}>
              <span className="field-label" style={{ textAlign: 'left' }}>Copy code</span>
              <Copy size={18} className="muted" />
            </button>
          </>
        )}
        <button className="field" style={{ width: '100%' }} onClick={() => toggle('own')}>
          <span className="field-label" style={{ textAlign: 'left' }}>{b.custom ? 'Change code' : 'Use my own code'}</span>
          <PencilSimple size={18} className="muted" />
        </button>
        {mode === 'own' && (
          <>
            <div className="field backup-input">{input(a, setA, 'New code', `New code, at least ${MIN_CODE} characters`)}</div>
            <div className="field backup-input">
              {input(again, setAgain, 'Type the code again', 'Type it again', () => ownReady && !busy && saveOwn())}
              <button className="text-btn primary" disabled={!ownReady || busy} onClick={saveOwn}>
                {busy ? 'Saving…' : 'Save'}
              </button>
            </div>
          </>
        )}
        <button className="field" style={{ width: '100%' }} onClick={() => toggle('restore')}>
          <span className="field-label" style={{ textAlign: 'left' }}>Restore with a code</span>
          <ArrowCounterClockwise size={18} className="muted" />
        </button>
        {mode === 'restore' && (
          <div className="field backup-input">
            {input(a, setA, 'Code to restore', 'Your code', () => parseCode(a) && !busy && restore())}
            <button className="text-btn primary" disabled={!parseCode(a) || busy} onClick={restore}>
              {busy ? 'Restoring…' : 'Restore'}
            </button>
          </div>
        )}
      </div>
      {error ? (
        <p className="hint warn-text">{error}</p>
      ) : mode === 'own' ? (
        <p className={`hint ${mismatch ? 'warn-text' : ''}`}>
          {mismatch
            ? 'The two don’t match yet.'
            : 'Pick something you’ll remember but others can’t guess, not your phone number or name. Capitals, spaces and dashes don’t matter.'}
        </p>
      ) : mode === 'restore' ? (
        count > 0 && <p className="hint">This replaces the {count} items on this phone. You can undo it.</p>
      ) : (
        <p className={`hint ${b.copied ? '' : 'warn-text'}`}>
          {b.custom
            ? 'Every change is encrypted with your code on this phone and saved online. Enter it after reinstalling to get everything back.'
            : b.copied
              ? 'Every change is encrypted on this phone and saved online. Enter this code after reinstalling to get everything back.'
              : 'Save this code somewhere safe, or set your own. It’s the only way to get your data back if Bleu is removed.'}
        </p>
      )}
    </>
  );
}

const FEED_URL = `${location.origin}/api/widget`;

function WidgetFeed() {
  const b = useBackup();
  if (!b) return null;
  const copy = () =>
    navigator.clipboard
      ?.writeText(FEED_URL)
      .then(() => toast({ text: 'Feed link copied' }))
      .catch(() => toast({ text: 'Couldn’t copy the link.', tone: 'warn' }));
  const state =
    b.widget === 'live'
      ? b.widgetAt
        ? `Updated ${ago(b.widgetAt)}`
        : 'Live'
      : b.widget === 'taken'
        ? 'Another code owns it'
        : b.widget === 'error'
          ? 'Couldn’t update · trying again'
          : 'Off';
  return (
    <>
      <div className="form-label">Widget feed</div>
      <div className="group">
        <div className="field">
          <span className="field-label">Status</span>
          <span className={`num backup-state ${b.widget === 'live' ? '' : 'faint'}`}>{state}</span>
        </div>
        <button className="field" style={{ width: '100%' }} onClick={copy}>
          <span className="field-label widget-url" style={{ textAlign: 'left' }}>
            {FEED_URL.replace(/^https?:\/\//, '')}
          </span>
          <Copy size={18} className="muted" />
        </button>
      </div>
      <p className={`hint ${b.widget === 'taken' ? 'warn-text' : ''}`}>
        {b.widget === 'taken'
          ? 'The feed was first published with a different code. Restore that code here to update it.'
          : b.widget === 'off'
            ? 'Set your own code or copy your recovery code above to start publishing. '
            : ''}
        Anyone with this link can see the names, amounts and dates of your active subscriptions and EMIs, so widgets can show them. Your backup stays encrypted.
      </p>
    </>
  );
}

function ago(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  const d = new Date(t);
  return s < 86_400 ? `at ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : `on ${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
}
