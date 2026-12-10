import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { useAppUpdateStore } from '../stores/appUpdateStore';
import { useSocketStore } from '../stores/socketStore';

export function useAppUpdate() {
  const socket = useSocketStore((s) => s.socket);
  const initAppInfo = useAppUpdateStore((s) => s.initAppInfo);
  const checkForUpdate = useAppUpdateStore((s) => s.checkForUpdate);
  const onAppResume = useAppUpdateStore((s) => s.onAppResume);

  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android') return;

    let mounted = true;
    (async () => {
      await initAppInfo();
      if (mounted) {
        await checkForUpdate({ force: true, silent: true, openModalIfAvailable: true });
      }
    })();

    const stateHandle = CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        onAppResume().catch(() => {});
      }
    });

    const resumeHandle = CapApp.addListener('resume', () => {
      onAppResume().catch(() => {});
    });

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        onAppResume().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    const onTriggerCheck = () => {
      checkForUpdate({ force: true, silent: false, openModalIfAvailable: true }).catch(() => {});
    };
    window.addEventListener('app:check-update', onTriggerCheck);

    return () => {
      mounted = false;
      stateHandle.then((h) => h.remove()).catch(() => {});
      resumeHandle.then((h) => h.remove()).catch(() => {});
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('app:check-update', onTriggerCheck);
    };
  }, [initAppInfo, checkForUpdate, onAppResume]);

  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android' || !socket) return;

    const onUpdateAvailable = () => {
      checkForUpdate({ force: true, silent: true, openModalIfAvailable: true }).catch(() => {});
    };

    socket.on('app:update_available', onUpdateAvailable);
    return () => {
      socket.off('app:update_available', onUpdateAvailable);
    };
  }, [socket, checkForUpdate]);
}
