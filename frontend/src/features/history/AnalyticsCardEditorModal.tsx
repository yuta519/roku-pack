import { useEffect, useMemo, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { type AnalyticsCardConfig, MAX_CARD_EXERCISES, MAX_CARD_TITLE_CHARS } from '@/domain/analytics-cards';
import { CATEGORIES, type Category } from '@/domain/categories';
import { exerciseDisplayName } from '@/domain/exercises';
import type { Exercise } from '@/infra/api-client';
import type { SpeechLanguage } from '@/infra/speech';
import { exerciseIcon } from '@/ui/exercise-icons';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

export function AnalyticsCardEditorModal(props: {
  visible: boolean;
  initialCard: AnalyticsCardConfig | null;
  catalog: Exercise[];
  language: SpeechLanguage;
  onClose: () => void;
  onSave: (card: { id?: string; title: string; exerciseIds: string[] }) => void;
  onDelete?: (cardId: string) => void;
}) {
  const { visible, initialCard, catalog, language, onClose, onSave, onDelete } = props;
  const styles = useStyles();
  const theme = useTheme();
  const { t, categoryLabel } = useI18n();

  const [title, setTitle] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!visible) return;
    setTitle(initialCard?.title ?? '');
    setSelectedIds(initialCard?.exerciseIds ?? []);
    setCategory('all');
    setSearch('');
  }, [visible, initialCard]);

  const filteredExercises = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog
      .filter((ex) => {
        if (category !== 'all' && ex.category !== category) return false;
        if (!q) return true;
        return ex.name.toLowerCase().includes(q) || (ex.name_ja?.toLowerCase().includes(q) ?? false);
      })
      .sort((a, b) => exerciseDisplayName(a, language).localeCompare(exerciseDisplayName(b, language)));
  }, [catalog, category, search, language]);

  function toggleExercise(id: string) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_CARD_EXERCISES) return prev;
      return [...prev, id];
    });
  }

  const canSave = title.trim().length > 0 && selectedIds.length > 0;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel={t('close')} style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, styles.analyticsModalCard]}>
          <View style={styles.calendarHeader}>
            <Text style={styles.menuName}>{initialCard ? t('editCard') : t('newAnalysisCard')}</Text>
            <Pressable accessibilityRole="button" style={styles.softButton} onPress={onClose}>
              <Text style={styles.softButtonText}>{t('close')}</Text>
            </Pressable>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={styles.notifSectionTitle}>{t('cardNameLabel')}</Text>
            <TextInput
              style={styles.searchInput}
              value={title}
              onChangeText={setTitle}
              maxLength={MAX_CARD_TITLE_CHARS}
              placeholder={t('cardNamePlaceholder')}
              placeholderTextColor={theme.placeholder}
            />
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recentChips}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: category === 'all' }}
              style={[styles.chip, category === 'all' && styles.chipSelected]}
              onPress={() => setCategory('all')}
            >
              <Text style={[styles.chipText, category === 'all' && styles.chipTextSelected]}>{t('allCategories')}</Text>
            </Pressable>
            {CATEGORIES.map((c) => (
              <Pressable
                key={c.id}
                accessibilityRole="button"
                accessibilityState={{ selected: category === c.id }}
                style={[styles.chip, category === c.id && styles.chipSelected]}
                onPress={() => setCategory(c.id)}
              >
                <Text style={[styles.chipText, category === c.id && styles.chipTextSelected]}>
                  {categoryLabel(c.id)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder={t('searchAllExercises')}
            placeholderTextColor={theme.placeholder}
          />

          <Text style={styles.notifSectionTitle}>
            {t('selectedExercisesCount', { count: selectedIds.length, max: MAX_CARD_EXERCISES })}
          </Text>

          <ScrollView style={styles.dropdownList} keyboardShouldPersistTaps="handled">
            {filteredExercises.length === 0 ? (
              <Text style={styles.note}>{t('noExercisesMatch')}</Text>
            ) : (
              filteredExercises.map((ex) => {
                const selected = selectedIds.includes(ex.id);
                const disabled = !selected && selectedIds.length >= MAX_CARD_EXERCISES;
                return (
                  <Pressable
                    key={ex.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: selected, disabled }}
                    disabled={disabled}
                    style={[styles.pickRow, disabled && styles.buttonDisabled]}
                    onPress={() => toggleExercise(ex.id)}
                  >
                    <View style={styles.pickRowContent}>
                      <View style={styles.exerciseTitleRow}>
                        <View style={styles.categoryBadge}>
                          <Image
                            source={exerciseIcon(ex.name, ex.category)}
                            style={styles.categoryIcon}
                            resizeMode="contain"
                            accessibilityElementsHidden
                            importantForAccessibility="no"
                          />
                        </View>
                        <Text style={selected ? [styles.pickText, styles.useLink] : styles.pickText}>
                          {exerciseDisplayName(ex, language)}
                        </Text>
                      </View>
                      {selected && <Text style={styles.useLink}>✓</Text>}
                    </View>
                  </Pressable>
                );
              })
            )}
          </ScrollView>

          <View style={styles.buttonRow}>
            {initialCard && onDelete && (
              <Pressable
                accessibilityRole="button"
                style={[styles.dangerButton, styles.buttonInRow]}
                onPress={() => onDelete(initialCard.id)}
              >
                <Text style={styles.dangerButtonText}>{t('delete')}</Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              disabled={!canSave}
              style={[styles.primarySmallButton, styles.buttonInRow, !canSave && styles.buttonDisabled]}
              onPress={() =>
                onSave({
                  id: initialCard?.id,
                  title: title.trim(),
                  exerciseIds: selectedIds,
                })
              }
            >
              <Text style={styles.primarySmallButtonText}>{t('save')}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
