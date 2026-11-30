import { computed, onMounted, onUnmounted, ref } from 'vue';

export type PwaInstallState =
  | { status: 'unavailable'; statusMessage: string }
  | { status: 'available'; method: 'web-install' | 'beforeinstallprompt'; statusMessage: string }
  | { status: 'installing'; method: 'web-install' | 'beforeinstallprompt'; statusMessage: string }
  | { status: 'installed'; statusMessage: string };

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface NavigatorWithInstall extends Navigator {
  install?: () => Promise<void>;
  standalone?: boolean;
}

function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const mediaStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = (window.navigator as NavigatorWithInstall).standalone === true;
  return mediaStandalone || iosStandalone;
}

function supportsWebInstallApi(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }
  return typeof (navigator as NavigatorWithInstall).install === 'function';
}

export function usePwaInstall() {
  // Keep SSR-identical initial state; hydrate real install availability in onMounted.
  const state = ref<PwaInstallState>({ status: 'unavailable', statusMessage: '' });
  let deferredPrompt: BeforeInstallPromptEvent | null = null;
  let standaloneMediaQuery: MediaQueryList | null = null;

  const canInstall = computed<boolean>(
    () => state.value.status === 'available' || state.value.status === 'installing',
  );
  const isInstalling = computed<boolean>(() => state.value.status === 'installing');
  const installStatusMessage = computed<string>(() => state.value.statusMessage);

  function onBeforeInstallPrompt(event: Event): void {
    event.preventDefault();
    if (isRunningStandalone() || state.value.status === 'installed') {
      return;
    }
    deferredPrompt = event as BeforeInstallPromptEvent;
    if (supportsWebInstallApi()) {
      return;
    }
    state.value = {
      status: 'available',
      method: 'beforeinstallprompt',
      statusMessage: '',
    };
  }

  function onAppInstalled(): void {
    deferredPrompt = null;
    state.value = {
      status: 'installed',
      statusMessage: 'ghcc was installed.',
    };
  }

  function onStandaloneMediaChange(event: MediaQueryListEvent): void {
    if (event.matches) {
      deferredPrompt = null;
      state.value = {
        status: 'installed',
        statusMessage: '',
      };
    }
  }

  async function installApp(): Promise<void> {
    if (state.value.status !== 'available') {
      return;
    }

    const method = state.value.method;
    state.value = {
      status: 'installing',
      method,
      statusMessage: '',
    };

    try {
      if (method === 'web-install') {
        const nav = navigator as NavigatorWithInstall;
        // Call directly inside the click handler to preserve transient user activation.
        await nav.install?.();
        state.value = {
          status: 'installed',
          statusMessage: 'ghcc was installed or opened.',
        };
        return;
      }

      if (deferredPrompt) {
        // Discard the single-use event before awaiting the user's choice.
        const promptEvent = deferredPrompt;
        deferredPrompt = null;
        await promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;
        if (outcome === 'accepted') {
          state.value = {
            status: 'installed',
            statusMessage: 'ghcc was installed.',
          };
        } else if (deferredPrompt) {
          state.value = {
            status: 'available',
            method: 'beforeinstallprompt',
            statusMessage: 'Installation canceled.',
          };
        } else {
          state.value = {
            status: 'unavailable',
            statusMessage: 'Installation canceled.',
          };
        }
        return;
      }

      state.value = {
        status: 'unavailable',
        statusMessage: '',
      };
    } catch (error) {
      const canRetry = method === 'web-install' || deferredPrompt !== null;
      if (error instanceof Error && error.name === 'AbortError') {
        state.value = canRetry
          ? {
              status: 'available',
              method,
              statusMessage: 'Installation was canceled or could not complete.',
            }
          : {
              status: 'unavailable',
              statusMessage: 'Installation was canceled or could not complete.',
            };
      } else {
        console.error(error);
        state.value = canRetry
          ? {
              status: 'available',
              method,
              statusMessage: 'Installation could not start.',
            }
          : {
              status: 'unavailable',
              statusMessage: 'Installation could not start.',
            };
      }
    }
  }

  onMounted(() => {
    if (isRunningStandalone()) {
      state.value = { status: 'installed', statusMessage: '' };
    } else if (supportsWebInstallApi()) {
      state.value = { status: 'available', method: 'web-install', statusMessage: '' };
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.addEventListener('appinstalled', onAppInstalled);
      if (typeof window.matchMedia === 'function') {
        standaloneMediaQuery = window.matchMedia('(display-mode: standalone)');
        standaloneMediaQuery.addEventListener('change', onStandaloneMediaChange);
      }
    }
  });

  onUnmounted(() => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    }
    if (standaloneMediaQuery) {
      standaloneMediaQuery.removeEventListener('change', onStandaloneMediaChange);
    }
  });

  return {
    installState: state,
    canInstall,
    isInstalling,
    installStatusMessage,
    installApp,
  };
}
