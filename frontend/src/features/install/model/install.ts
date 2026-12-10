import { create } from 'zustand';

export interface InstallChoice {
  outcome: 'accepted' | 'dismissed';
  platform: string;
}

export interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<InstallChoice>;
}

export interface InstallState {
  promptEvent: InstallPromptEvent | null;
  installed: boolean;
}

const APP_MODES = ['standalone', 'minimal-ui', 'window-controls-overlay'];

export function runningAsApp(view: Window = window): boolean {
  const standalone = (view.navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone || typeof view.matchMedia !== 'function') return standalone;
  return APP_MODES.some((mode) => view.matchMedia(`(display-mode: ${mode})`).matches);
}

export const useInstallState = create<InstallState>()(() => ({
  promptEvent: null,
  installed: runningAsApp(),
}));

// The browser fires this once, often before React renders, so listen early.
export function listenForInstall(view: Window = window): () => void {
  const onPrompt = (event: Event) => {
    event.preventDefault();
    useInstallState.setState({ promptEvent: event as InstallPromptEvent });
  };
  const onInstalled = () => {
    useInstallState.setState({ promptEvent: null, installed: true });
  };
  view.addEventListener('beforeinstallprompt', onPrompt);
  view.addEventListener('appinstalled', onInstalled);
  return () => {
    view.removeEventListener('beforeinstallprompt', onPrompt);
    view.removeEventListener('appinstalled', onInstalled);
  };
}

export async function promptInstall(): Promise<InstallChoice['outcome'] | null> {
  const event = useInstallState.getState().promptEvent;
  if (!event) return null;
  useInstallState.setState({ promptEvent: null });
  await event.prompt();
  const choice = await event.userChoice;
  return choice.outcome;
}
