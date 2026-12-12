import { QUICK_TAP_MS, whatLettingGoMeans } from '../src/log/mic-hold';

test('a press shorter than about 300 ms is a quick tap; longer is a release', () => {
  expect(QUICK_TAP_MS).toBe(300);
  expect(whatLettingGoMeans(120)).toBe('quickTap');
  expect(whatLettingGoMeans(299)).toBe('quickTap');
  expect(whatLettingGoMeans(300)).toBe('release');
  expect(whatLettingGoMeans(4000)).toBe('release');
});
