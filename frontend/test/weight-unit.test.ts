import { KG_PER_LB, toDisplayWeight, toKg } from '@/domain/weight-unit';

test('converts kg to display unit (rounded to 1 decimal for lb)', () => {
  expect(toDisplayWeight(60, 'kg')).toBe(60);
  expect(toDisplayWeight(0, 'lb')).toBe(0);
  expect(toDisplayWeight(61.2, 'lb')).toBe(134.9);
  expect(toDisplayWeight(100, 'lb')).toBe(220.5);
  expect(toDisplayWeight(Number.NaN, 'lb')).toBe(0);
});

test('converts input weight to kg (1 lb = 0.45359237 kg, rounded to 1 decimal)', () => {
  expect(KG_PER_LB).toBe(0.45359237);
  expect(toKg(60, 'kg')).toBe(60);
  expect(toKg(0, 'lb')).toBe(0);
  expect(toKg(135, 'lb')).toBe(61.2);
  expect(toKg(225, 'lb')).toBe(102.1);
  expect(toKg(Number.POSITIVE_INFINITY, 'lb')).toBe(0);
});
