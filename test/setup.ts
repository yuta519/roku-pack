// jest-expo's native mock of expo-crypto returns undefined; use Node's UUID in tests.
jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
