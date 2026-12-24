import { StyleSheet } from 'react-native';

import { useTheme, type Theme } from '@/ui/theme';

function makeStyles(t: Theme) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.background },
    scroll: { flex: 1, backgroundColor: t.background },
    scrollContent: { flexGrow: 1, padding: 16, paddingTop: 4, gap: 12 },
    scrollContentIdle: { justifyContent: 'center' },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 16, gap: 12 },
    modeContent: { gap: 12 },
    hidden: { display: 'none' },

    // Above the screen's content, so the account menu opens over it.
    header: { zIndex: 10 },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
    title: { fontSize: 28, fontWeight: '800', color: t.text },
    headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },

    segmented: { flexDirection: 'row', backgroundColor: t.segmentBackground, borderRadius: 12, padding: 4 },
    segment: { flex: 1, paddingVertical: 10, borderRadius: 9, alignItems: 'center' },
    segmentSelected: { backgroundColor: t.accent },
    segmentText: { fontSize: 16, fontWeight: '600', color: t.text },
    segmentTextSelected: { color: t.onAccent },
    pill: { flexDirection: 'row', backgroundColor: t.segmentBackground, borderRadius: 999, padding: 2 },
    pillSegment: { minHeight: 44, minWidth: 44, paddingHorizontal: 12, borderRadius: 999, justifyContent: 'center', alignItems: 'center' },
    pillText: { fontSize: 13, fontWeight: '600', color: t.text },

    micArea: { alignItems: 'center', gap: 8, paddingVertical: 8 },
    micRing: { padding: 12, borderRadius: 999, backgroundColor: t.accentSoft },
    micButton: { width: 180, height: 180, borderRadius: 90, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center', gap: 6 },
    micButtonListening: { backgroundColor: t.recording },
    micIcon: { fontSize: 44 },
    micText: { color: t.onAccent, fontSize: 18, fontWeight: '700', textAlign: 'center', paddingHorizontal: 12 },
    micTextListening: { color: t.onRecording },
    micHint: { color: t.muted, fontSize: 13, textAlign: 'center' },

    lineCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: t.surface, borderWidth: 1, borderColor: t.inputBorder, borderRadius: 12, paddingLeft: 12 },
    lineInput: { flex: 1, fontSize: 17, color: t.text, paddingVertical: 10 },
    removeButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    removeText: { fontSize: 18, color: t.muted },
    textLink: { color: t.accent, fontSize: 16, fontWeight: '600' },
    textLinkButton: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },

    button: { backgroundColor: t.accent, borderRadius: 14, paddingVertical: 16, paddingHorizontal: 20, alignItems: 'center' },
    buttonText: { color: t.onAccent, fontSize: 18, fontWeight: '700' },
    buttonDisabled: { opacity: 0.4 },
    softButton: { backgroundColor: t.accentSoft, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, alignItems: 'center' },
    softButtonText: { color: t.accent, fontSize: 16, fontWeight: '600', textAlign: 'center' },
    primarySmallButton: { backgroundColor: t.accent, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, alignItems: 'center' },
    primarySmallButtonText: { color: t.onAccent, fontSize: 16, fontWeight: '600', textAlign: 'center' },
    dangerButton: { backgroundColor: t.danger, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, alignItems: 'center' },
    dangerButtonText: { color: t.onAccent, fontSize: 16, fontWeight: '600', textAlign: 'center' },

    card: { backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 16, padding: 12, gap: 8 },
    exerciseRow: { flexDirection: 'row', alignItems: 'center' },
    exerciseName: { flex: 1, fontSize: 18, fontWeight: '700', color: t.text, paddingVertical: 4 },
    lastTime: { fontSize: 13, color: t.muted },
    lastTimeRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    lastTimeText: { flex: 1 },
    // At least 44×44 to tap.
    useButton: { minWidth: 44, minHeight: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
    lastTimeSets: { color: t.accent, fontWeight: '600' },
    useLink: { color: t.accent, fontWeight: '700' },
    setRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    setHeader: { fontSize: 11, fontWeight: '600', color: t.muted, letterSpacing: 0.5 },
    setNumber: { width: 28, fontSize: 16, color: t.text },
    lastCell: { flex: 1, fontSize: 14, color: t.ghost },
    numberInput: { width: 72, backgroundColor: t.field, borderWidth: 1, borderColor: t.inputBorder, borderRadius: 9, paddingVertical: 8, textAlign: 'center', fontSize: 17, fontWeight: '600', color: t.text },
    numberHeader: { width: 72, textAlign: 'center' },
    removeSlot: { width: 44 },

    textBox: { minHeight: 160, backgroundColor: t.surface, borderWidth: 1, borderColor: t.inputBorder, borderRadius: 12, padding: 12, fontSize: 18, color: t.text, textAlignVertical: 'top' },
    note: { fontSize: 14, color: t.muted },
    status: { fontSize: 14, color: t.muted, textAlign: 'center' },
    warning: { fontSize: 15, color: t.danger },

    dayTitle: { fontSize: 17, fontWeight: '800', color: t.text },
    stats: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline' },
    statsText: { fontSize: 13, color: t.muted },
    statsNumber: { fontSize: 15, fontWeight: '700', color: t.text },
    entry: { borderTopWidth: 1, borderStyle: 'dashed', borderColor: t.border, paddingTop: 8, gap: 2 },
    entryText: { fontSize: 16, color: t.text },
    waitingText: { fontSize: 13, color: t.accent },

    headerButton: { minHeight: 44, minWidth: 44, paddingHorizontal: 8, justifyContent: 'center' },
    headerButtonText: { color: t.accent, fontSize: 15, fontWeight: '700' },
    feedHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    feedHeaderMain: { flex: 1 },
    unitNote: { fontSize: 12, color: t.muted, alignSelf: 'flex-start' },
    avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
    avatarText: { color: t.onAvatar, fontSize: 18, fontWeight: '800' },
    author: { fontSize: 16, fontWeight: '700', color: t.text },
    feedTime: { fontSize: 13, color: t.muted },
    statsRow: { flexDirection: 'row', gap: 20 },
    statNumber: { fontSize: 20, fontWeight: '800', color: t.text },
    statLabel: { fontSize: 12, color: t.muted },
    setLine: { fontSize: 15, color: t.text },
    setLineExercise: { fontWeight: '700' },
    exerciseSection: { borderTopWidth: 1, borderTopColor: t.border, paddingTop: 10, gap: 4 },
    exerciseHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
    exerciseCount: { fontSize: 13, color: t.muted },
    cardSetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 2 },
    setRowLabel: { fontSize: 14, color: t.muted },
    setRowValue: { fontSize: 15, fontWeight: '600', color: t.text, fontVariant: ['tabular-nums'] },
    setToggleButton: { alignSelf: 'flex-start', paddingVertical: 4 },
    setToggleText: { fontSize: 14, fontWeight: '600', color: t.accent },
    voiceBox: { backgroundColor: t.field, borderRadius: 10, padding: 10 },
    voiceText: { fontSize: 15, fontStyle: 'italic', color: t.text },
    voiceLabel: { fontSize: 13, color: t.muted },
    startButton: { backgroundColor: t.accent, borderRadius: 20, paddingVertical: 36, alignItems: 'center', gap: 6 },
    startButtonText: { color: t.onAccent, fontSize: 26, fontWeight: '800' },
    startButtonHint: { color: t.onAccent, fontSize: 14 },
    inProgress: { fontSize: 15, fontWeight: '700', color: t.accent, textAlign: 'center' },
    itemRow: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderStyle: 'dashed', borderColor: t.border, paddingTop: 4 },
    itemText: { flex: 1, fontSize: 15, color: t.text },
    buttonRow: { flexDirection: 'row', gap: 8 },
    buttonInRow: { flex: 1 },

    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, backgroundColor: t.segmentBackground },
    chipSelected: { backgroundColor: t.accent },
    chipText: { fontSize: 15, fontWeight: '600', color: t.text },
    chipTextSelected: { color: t.onAccent },
    searchInput: { backgroundColor: t.field, borderWidth: 1, borderColor: t.inputBorder, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, fontSize: 16, color: t.text },
    dropdownTrigger: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 44,
      backgroundColor: t.field,
      borderWidth: 1,
      borderColor: t.inputBorder,
      borderRadius: 10,
      paddingVertical: 10,
      paddingHorizontal: 12,
    },
    dropdownTriggerText: { fontSize: 16, color: t.placeholder, flex: 1 },
    dropdownChevron: { fontSize: 14, color: t.muted, marginLeft: 8 },
    dropdownMenu: { backgroundColor: t.field, borderWidth: 1, borderColor: t.inputBorder, borderRadius: 10, padding: 8, gap: 8 },
    dropdownList: { maxHeight: 220 },
    pickRow: { minHeight: 44, justifyContent: 'center', paddingVertical: 6, paddingHorizontal: 4, borderTopWidth: 1, borderColor: t.border },
    pickText: { fontSize: 16, color: t.text },
    categoryLabel: { fontSize: 12, fontWeight: '600', color: t.muted, letterSpacing: 0.5 },

    calendarHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    calendarTitle: { fontSize: 17, fontWeight: '800', color: t.text },
    calendarNav: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    calendarNavText: { fontSize: 26, fontWeight: '700', color: t.accent },
    calendarRow: { flexDirection: 'row' },
    calendarWeekday: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '600', color: t.muted, paddingVertical: 4 },
    calendarCell: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    calendarDay: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
    calendarDayActive: { backgroundColor: t.accent },
    calendarDayToday: { borderWidth: 1, borderColor: t.accent },
    calendarDaySelected: { borderWidth: 2, borderColor: t.text },
    calendarDayText: { fontSize: 15, color: t.muted },
    calendarDayTextActive: { color: t.onAccent, fontWeight: '700' },

    avatarImage: { backgroundColor: t.segmentBackground },
    backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
    modalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: t.scrim },
    modalCard: { width: '100%', maxWidth: 360, padding: 16, gap: 12 },
    menu: { position: 'absolute', minWidth: 220, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, borderRadius: 12, padding: 12, gap: 4 },
    menuName: { fontSize: 16, fontWeight: '700', color: t.text },
    menuEmail: { fontSize: 13, color: t.muted, marginBottom: 4 },
    menuButton: { minHeight: 44, justifyContent: 'center' },
    menuButtonText: { fontSize: 16, fontWeight: '600', color: t.accent },
    actionButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    categoryBadge: { width: 40, height: 40, borderRadius: 10, backgroundColor: t.onAvatar, borderWidth: 1, borderColor: t.border, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    categoryIcon: { width: 34, height: 34 },
    exerciseTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  });
}

export type Styles = ReturnType<typeof makeStyles>;

const stylesByTheme = new Map<Theme, Styles>();

// Styles for the current light/dark theme.
export function useStyles(): Styles {
  const theme = useTheme();
  let styles = stylesByTheme.get(theme);
  if (!styles) {
    styles = makeStyles(theme);
    stylesByTheme.set(theme, styles);
  }
  return styles;
}
