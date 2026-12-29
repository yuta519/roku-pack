// iOS keeps Safari and the home-screen app in separate storage, so signing in
// in Safari first means signing in again in the installed app. Guide iPhone
// visitors to install before they sign in.
export function shouldShowInstallGuide(input: { userAgent: string; standalone: boolean; dismissed: boolean }): boolean {
  if (input.standalone || input.dismissed) return false;
  return /iPhone|iPad|iPod/i.test(input.userAgent);
}

export const INSTALL_GUIDE_DISMISSED_KEY = 'roku-pack-install-guide-dismissed';

export function installGuideState(): { show: boolean; dismiss(): void } {
  const nav = globalThis.navigator as (Navigator & { standalone?: boolean }) | undefined;
  const standalone =
    nav?.standalone === true ||
    (typeof globalThis.matchMedia === 'function' && globalThis.matchMedia('(display-mode: standalone)').matches);
  let dismissed = false;
  try {
    dismissed = globalThis.localStorage?.getItem(INSTALL_GUIDE_DISMISSED_KEY) === '1';
  } catch {
    // Storage blocked; show the guide.
  }
  return {
    show: shouldShowInstallGuide({ userAgent: nav?.userAgent ?? '', standalone, dismissed }),
    dismiss() {
      try {
        globalThis.localStorage?.setItem(INSTALL_GUIDE_DISMISSED_KEY, '1');
      } catch {
        // Nothing to persist to.
      }
    },
  };
}
