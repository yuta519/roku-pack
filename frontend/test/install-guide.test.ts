import { shouldShowInstallGuide } from '@/features/install-guide';

const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Version/27.0 Safari/604.1';
const android = 'Mozilla/5.0 (Linux; Android 16) Chrome/140.0 Mobile Safari/537.36';

test('shows for iPhone Safari before install', () => {
  expect(shouldShowInstallGuide({ userAgent: iphone, standalone: false, dismissed: false })).toBe(true);
});

test('hidden once installed, dismissed, or not iOS', () => {
  expect(shouldShowInstallGuide({ userAgent: iphone, standalone: true, dismissed: false })).toBe(false);
  expect(shouldShowInstallGuide({ userAgent: iphone, standalone: false, dismissed: true })).toBe(false);
  expect(shouldShowInstallGuide({ userAgent: android, standalone: false, dismissed: false })).toBe(false);
});
