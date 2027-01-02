jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

let mockTab: 'people' | 'groups' | 'sessions' = 'groups';
let mockPastExpanded = false;
let mockStateCallIdx = 0;

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    useState: (initial: unknown) => {
      const idx = mockStateCallIdx++;
      if (idx === 0) return [mockTab, jest.fn()];
      if (idx === 4) return [mockPastExpanded, jest.fn()];
      return [initial, jest.fn()];
    },
  };
});

jest.mock('@/ui/i18n', () => ({
  useI18n: () => ({
    language: 'en-US',
    locale: 'en',
    t: (key: string, params?: Record<string, string | number>) => {
      const map: Record<string, string> = {
        activityFriends: 'Friends',
        close: 'Close',
        delete: 'Delete',
        friendsTabPeople: 'People',
        friendsTabGroups: 'Groups',
        friendsTabSessions: 'Sessions',
        friendsYourGroups: 'Your groups ({count})',
        friendsNoGroups: 'No groups yet.',
        friendsNextSessionPreview: 'Next: {title} · {date} {time}',
        friendsNoUpcomingSession: 'No upcoming sessions',
        friendsUpcomingSessions: 'Upcoming sessions ({count})',
        friendsPastSessions: 'Past / Done ({count})',
        friendsNoUpcomingSessions: 'No upcoming sessions yet.',
        friendsStatusUpcoming: 'Upcoming',
        friendsStatusPast: 'Past',
        clubsRsvpGoing: 'Going',
        clubsRsvpMaybe: 'Maybe',
        clubsRsvpDeclined: 'Not going',
        friendsRsvpNone: 'No RSVP',
        friendsRsvpPending: 'No response',
        friendsSelectGroupLabel: 'Group',
        friendsScheduleForGroup: 'Schedule',
        friendsRsvpSummaryRow: '{label} ({count}): {names}',
        friendsScheduleSessionTitle: 'Schedule session',
        friendsSessionTitlePlaceholder: 'Session title',
        clubsEventDatePlaceholder: 'Date',
        clubsEventTimePlaceholder: 'Time',
        clubsEventLocationPlaceholder: 'Location',
        friendsScheduleButton: 'Schedule',
        friendsCreateGroupTitle: 'Create group',
        friendsMutualRequiredHint: 'Follow each other',
        selectFriendsPlaceholder: 'Select friends',
      };
      let text = map[key] ?? key;
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          text = text.replace(`{${k}}`, String(v));
        }
      }
      return text;
    },
  }),
}));

jest.mock('@/ui/theme', () => {
  const actual = jest.requireActual('@/ui/theme');
  return {
    ...actual,
    useTheme: () => actual.lightTheme,
  };
});

jest.mock('@/ui/styles', () => ({
  useStyles: () => new Proxy({}, { get: (_target, prop) => prop }),
}));

jest.mock('@/ui/Avatar', () => ({
  Avatar: 'Avatar',
}));

jest.mock('@/ui/Segmented', () => ({
  Segmented: 'Segmented',
}));

jest.mock('react-native', () => ({
  Modal: 'Modal',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  Text: 'Text',
  TextInput: 'TextInput',
  View: 'View',
}));

import type { CommunityState } from '@/domain/community';
import { CommunityModal } from '@/ui/CommunityModal';

function collectText(node: unknown, out: string[] = []): string[] {
  if (typeof node === 'string' || typeof node === 'number') {
    out.push(String(node));
    return out;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectText(item, out);
    return out;
  }
  if (node && typeof node === 'object' && 'props' in node) {
    const props = (node as { props?: { children?: unknown } }).props;
    collectText(props?.children, out);
  }
  return out;
}

function collectNodesByType(node: unknown, targetType: string, out: unknown[] = []): unknown[] {
  if (Array.isArray(node)) {
    for (const item of node) collectNodesByType(item, targetType, out);
    return out;
  }
  if (node && typeof node === 'object') {
    const el = node as { type?: unknown; props?: { children?: unknown } };
    if (el.type === targetType) out.push(node);
    if (el.props?.children !== undefined) collectNodesByType(el.props.children, targetType, out);
  }
  return out;
}

describe('CommunityModal upcoming/past sessions and group previews', () => {
  const now = new Date(2026, 11, 31, 12, 0, 0, 0);
  const state: CommunityState = {
    followingIds: ['Ryo', 'Taiki'],
    followerIds: ['Ryo', 'Taiki'],
    groups: [
      { id: 'g1', name: 'TEST', memberIds: ['Ryo', 'Taiki'], createdAt: '2026-12-01T00:00:00.000Z' },
      { id: 'g2', name: 'Solo Crew', memberIds: ['Ryo'], createdAt: '2026-12-02T00:00:00.000Z' },
    ],
    sessions: [
      {
        id: 's-past',
        groupId: 'g1',
        title: 'Past Leg Day',
        date: '2026-12-28',
        time: '19:00',
        location: 'Gym A',
        rsvps: { You: 'maybe' },
        createdAt: '2026-12-20T00:00:00.000Z',
      },
      {
        id: 's-next',
        groupId: 'g1',
        title: 'New Year Push',
        date: '2027-01-02',
        time: '09:00',
        location: 'Gym B',
        rsvps: { You: 'going' },
        createdAt: '2026-12-22T00:00:00.000Z',
      },
    ],
  };

  beforeEach(() => {
    mockStateCallIdx = 0;
    mockTab = 'groups';
    mockPastExpanded = false;
  });

  test('shows next upcoming session preview on group cards', () => {
    const tree = CommunityModal({
      visible: true,
      memberHandles: ['Ryo', 'Taiki'],
      viewerHandle: 'You',
      state,
      now,
      onChange: jest.fn(),
      onClose: jest.fn(),
    });
    const text = collectText(tree).join(' ');
    expect(text).toContain('TEST');
    expect(text).toContain('Next: New Year Push · 2027-01-02 09:00');
    expect(text).toContain('Solo Crew');
    expect(text).toContain('No upcoming sessions');
    expect(text).toContain('Schedule');
  });

  test('splits upcoming and past sessions with collapsed past section by default', () => {
    mockTab = 'sessions';
    mockPastExpanded = false;
    const tree = CommunityModal({
      visible: true,
      memberHandles: ['Ryo', 'Taiki'],
      viewerHandle: 'You',
      state,
      now,
      onChange: jest.fn(),
      onClose: jest.fn(),
    });
    const text = collectText(tree).join(' ');
    expect(text).toContain('Upcoming sessions (1)');
    expect(text).toContain('New Year Push');
    expect(text).toContain('Going (1): You');
    expect(text).toContain('No response (2): Ryo, Taiki');
    expect(text).toContain('Group');
    expect(text).toContain('TEST');
    expect(text).toContain('Upcoming');
    expect(text).toContain('Past / Done (1)');
    expect(text).not.toContain('Past Leg Day');
  });

  test('renders read-only RSVP status with no active RSVP buttons for expanded past sessions', () => {
    mockTab = 'sessions';
    mockPastExpanded = true;
    const tree = CommunityModal({
      visible: true,
      memberHandles: ['Ryo', 'Taiki'],
      viewerHandle: 'You',
      state,
      now,
      onChange: jest.fn(),
      onClose: jest.fn(),
    });
    const text = collectText(tree).join(' ');
    expect(text).toContain('Past Leg Day');
    expect(text).toContain('Past');
    expect(text).toContain('Maybe');

    // Only the 3 upcoming RSVP chips should be Pressables with Going / Maybe / Not going labels
    const pressables = collectNodesByType(tree, 'Pressable');
    const rsvpButtons = pressables.filter((p) => {
      const label = collectText(p).join('').trim();
      return label === 'Going' || label === 'Maybe' || label === 'Not going';
    });
    expect(rsvpButtons).toHaveLength(3);
  });

  test('does not duplicate a viewer whose display name changed when viewerId and rsvpsByUserId match', () => {
    mockTab = 'sessions';
    mockPastExpanded = false;
    const renamedState: CommunityState = {
      followingIds: ['Ryo', 'Taiki'],
      followerIds: ['Ryo', 'Taiki'],
      groups: [
        {
          id: 'g1',
          name: 'タイキ師匠',
          memberIds: ['Ryo', 'Taiki'],
          memberUserIds: ['u-ryo', 'u-taiki'],
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      sessions: [
        {
          id: 's1',
          groupId: 'g1',
          title: 'New Year Session',
          date: '2027-01-04',
          time: '19:00',
          location: 'Planet Fitness College',
          rsvps: { Yuta: 'going' },
          rsvpsByUserId: { 'u-yuta': 'going' },
          createdAt: '2027-01-01T00:00:00.000Z',
        },
      ],
    };
    const tree = CommunityModal({
      visible: true,
      memberHandles: ['Ryo', 'Taiki'],
      viewerHandle: 'Yuta Kawamura',
      viewerId: 'u-yuta',
      state: renamedState,
      now,
      onChange: jest.fn(),
      onClose: jest.fn(),
    });
    const text = collectText(tree).join(' ');
    expect(text).toContain('Going (1): Yuta');
    expect(text).toContain('No response (2): Ryo, Taiki');
    expect(text).not.toContain('Yuta Kawamura');

    const goingBtn = collectNodesByType(tree, 'Pressable').find((p) => collectText(p).join('').trim() === 'Going') as
      | { props?: { style?: unknown[] } }
      | undefined;
    expect(goingBtn?.props?.style).toContain('chipSelected');
  });
});
