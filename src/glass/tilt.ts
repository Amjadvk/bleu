// Turns the light on the glass with the phone, like iOS. Off by default: iOS
// asks for permission, and only from a tap.
import { turnLight } from './engine';

const KEY = 'bleu:tilt';
type Asks = { requestPermission?: () => Promise<PermissionState> };

export const tiltAvailable = typeof window !== 'undefined' && 'DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches;

export const tiltWanted = () => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
};

let on = false;
const follow = (e: DeviceOrientationEvent) => {
  if (e.gamma == null || e.beta == null) return;
  const side = Math.max(-45, Math.min(45, e.gamma)) / 45;
  const lean = Math.max(-45, Math.min(45, e.beta - 45)) / 45;
  turnLight(side * 1.3 + lean * 0.35);
};

/** Call from a tap. Resolves to whether tilt is on. */
export async function setTilt(want: boolean): Promise<boolean> {
  if (want && !on) {
    const ask = (DeviceOrientationEvent as unknown as Asks).requestPermission;
    try {
      if (ask && (await ask.call(DeviceOrientationEvent)) !== 'granted') want = false;
    } catch {
      want = false;
    }
    if (want) window.addEventListener('deviceorientation', follow, { passive: true });
  } else if (!want && on) {
    window.removeEventListener('deviceorientation', follow);
    turnLight(0);
  }
  on = want;
  try {
    localStorage.setItem(KEY, want ? '1' : '0');
  } catch {
    /* private mode */
  }
  return want;
}

// Permission has to be picked up again after a launch, on the first tap.
if (tiltAvailable && tiltWanted()) window.addEventListener('click', () => void setTilt(true), { once: true });
