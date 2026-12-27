import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Pressable, Share, Text, View } from 'react-native';

import {
  type AnalyticsCardConfig,
  DEFAULT_BIG3_CARD,
  MAX_CUSTOM_ANALYTICS_CARDS,
  resolveCardFeaturedLifts,
} from '@/domain/analytics-cards';
import { formatShortDate } from '@/domain/last-time';
import {
  computeStrengthDashboard,
  computeTrainingOverview,
  formatStrengthShareSummary,
  type StrengthTier,
} from '@/domain/strength-analytics';
import { toDisplayWeight, type WeightUnit } from '@/domain/weight-unit';
import { AnalyticsCardEditorModal } from '@/features/history/AnalyticsCardEditorModal';
import { loadCustomAnalyticsCards, saveCustomAnalyticsCards } from '@/infra/analytics-cards-storage';
import type { WorkoutCard as Card, Exercise } from '@/infra/api-client';
import { copyText } from '@/infra/clipboard';
import type { SpeechLanguage } from '@/infra/speech';
import { exerciseIcon } from '@/ui/exercise-icons';
import { type I18nKey, useI18n } from '@/ui/i18n';
import { Segmented } from '@/ui/Segmented';
import { useStyles } from '@/ui/styles';
import { useSessionChange } from '@/ui/use-session';

const TIER_KEYS: Record<StrengthTier, I18nKey> = {
  beginner: 'tierBeginner',
  novice: 'tierNovice',
  intermediate: 'tierIntermediate',
  advanced: 'tierAdvanced',
  elite: 'tierElite',
};

export function AnalyticsView(props: {
  cards: Card[];
  catalog: Exercise[];
  aliases: Record<string, string>;
  language: SpeechLanguage;
  weightUnit: WeightUnit;
  bodyWeightKg: number | null;
  onSelectExercise?: (exerciseId: string) => void;
}) {
  const { cards, catalog, aliases, language, weightUnit, bodyWeightKg, onSelectExercise } = props;
  const styles = useStyles();
  const { t, categoryLabel } = useI18n();

  const [customCards, setCustomCards] = useState<AnalyticsCardConfig[]>([]);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<AnalyticsCardConfig | null>(null);
  const [mode, setMode] = useState<'max' | 'est1rm'>('max');
  const [range, setRange] = useState<'30d' | 'all'>('30d');
  const [infoOpen, setInfoOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const reloadCustomCards = useCallback(() => {
    loadCustomAnalyticsCards().then(setCustomCards);
  }, []);

  useEffect(() => {
    reloadCustomCards();
  }, [reloadCustomCards]);

  useSessionChange(() => {
    setCustomCards([]);
    setSelectedCardId(null);
    setEditorOpen(false);
    setEditingCard(null);
    reloadCustomCards();
  });

  const allCards = useMemo(() => [DEFAULT_BIG3_CARD, ...customCards], [customCards]);

  const cardSummaries = useMemo(
    () =>
      allCards.map((cardConfig) => {
        const featuredLifts = resolveCardFeaturedLifts(cardConfig, catalog, cards, aliases);
        const summary = computeStrengthDashboard(cards, { aliases, bodyWeightKg, featuredLifts });
        return { cardConfig, summary };
      }),
    [allCards, catalog, cards, aliases, bodyWeightKg],
  );

  const activeEntry = useMemo(
    () => (selectedCardId ? (cardSummaries.find((c) => c.cardConfig.id === selectedCardId) ?? null) : null),
    [selectedCardId, cardSummaries],
  );

  const overview = useMemo(() => computeTrainingOverview(cards, { range }), [cards, range]);
  const hasBodyWeight = !!bodyWeightKg && bodyWeightKg > 0;

  async function handleSaveCard(input: { id?: string; title: string; exerciseIds: string[] }) {
    const next = input.id
      ? customCards.map((c) => (c.id === input.id ? { ...c, title: input.title, exerciseIds: input.exerciseIds } : c))
      : [...customCards, { id: randomUUID(), title: input.title, exerciseIds: input.exerciseIds }];
    const saved = await saveCustomAnalyticsCards(next);
    setCustomCards(saved);
    setEditorOpen(false);
    setEditingCard(null);
  }

  async function handleDeleteCard(cardId: string) {
    const next = customCards.filter((c) => c.id !== cardId);
    const saved = await saveCustomAnalyticsCards(next);
    setCustomCards(saved);
    if (selectedCardId === cardId) {
      setSelectedCardId(null);
      setInfoOpen(false);
    }
    setEditorOpen(false);
    setEditingCard(null);
  }

  async function handleShare(entry: {
    cardConfig: AnalyticsCardConfig;
    summary: ReturnType<typeof computeStrengthDashboard>;
  }) {
    const text = formatStrengthShareSummary(entry.summary, {
      unit: weightUnit,
      language,
      mode,
      cardTitle: entry.cardConfig.isBig3 ? 'BIG3' : entry.cardConfig.title,
      includeDots: !!entry.cardConfig.isBig3,
    });
    const didCopy = await copyText(text);
    if (didCopy) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      return;
    }
    try {
      await Share.share({ message: text });
    } catch {
      // User dismissed or share unavailable.
    }
  }

  if (activeEntry) {
    const { cardConfig, summary } = activeEntry;
    const isBig3 = !!cardConfig.isBig3;
    const activeTotalKg = mode === 'est1rm' ? summary.totalEst1rmKg : summary.totalMaxWeightKg;
    const activeTotalDisplay = toDisplayWeight(activeTotalKg, weightUnit).toLocaleString('en-US', {
      maximumFractionDigits: 1,
    });
    const growthValues = summary.growth.map((pt) => (mode === 'est1rm' ? pt.totalEst1rmKg : pt.totalMaxWeightKg));
    const maxGrowth = growthValues.length > 0 ? Math.max(...growthValues) : 0;
    const growthDeltaKg = growthValues.length >= 2 ? growthValues[growthValues.length - 1] - growthValues[0] : 0;
    const growthDeltaDisplay = Math.round(toDisplayWeight(growthDeltaKg, weightUnit));
    const useThreeUp = summary.lifts.length === 3;

    return (
      <View style={styles.modeContent}>
        <View style={styles.analyticsDetailTopBar}>
          <Pressable
            accessibilityRole="button"
            style={styles.softButton}
            onPress={() => {
              setSelectedCardId(null);
              setInfoOpen(false);
            }}
          >
            <Text style={styles.softButtonText}>{t('allCardsBack')}</Text>
          </Pressable>
          {!isBig3 && (
            <Pressable
              accessibilityRole="button"
              style={styles.softButton}
              onPress={() => {
                setEditingCard(cardConfig);
                setEditorOpen(true);
              }}
            >
              <Text style={styles.softButtonText}>{t('edit')}</Text>
            </Pressable>
          )}
        </View>

        <Segmented<'max' | 'est1rm'>
          variant="pill"
          options={[
            { value: 'max', label: t('analyticsMaxWeight') },
            { value: 'est1rm', label: t('analyticsEst1rm') },
          ]}
          value={mode}
          onChange={setMode}
        />

        <View style={styles.analyticsHeroCard}>
          <View style={styles.analyticsHeroRow}>
            <View style={styles.analyticsHeroLeft}>
              <Text style={styles.analyticsHeroLabel}>
                {isBig3 ? t('big3Total') : t('customCardTotal', { title: cardConfig.title })}
              </Text>
              <Text style={styles.analyticsHeroTotal}>
                {activeTotalKg > 0 ? `${activeTotalDisplay} ${weightUnit}` : `0 ${weightUnit}`}
              </Text>
            </View>
            {isBig3 ? (
              <View style={styles.analyticsHeroRight}>
                <View style={styles.exerciseTitleRow}>
                  <Text style={styles.analyticsHeroLabel}>{t('strengthScore')}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('analyticsInfoLabel')}
                    accessibilityState={{ expanded: infoOpen }}
                    style={styles.analyticsInfoButton}
                    onPress={() => setInfoOpen((prev) => !prev)}
                  >
                    <Text style={styles.analyticsInfoButtonText}>i</Text>
                  </Pressable>
                </View>
                {summary.dotsScore !== null ? (
                  <View style={styles.exerciseTitleRow}>
                    <Text style={styles.analyticsHeroScore}>{summary.dotsScore}</Text>
                    {summary.overallTier && (
                      <View style={styles.prBadge}>
                        <Text style={styles.prBadgeText}>{t(TIER_KEYS[summary.overallTier])}</Text>
                      </View>
                    )}
                  </View>
                ) : (
                  <>
                    <Text style={styles.analyticsHeroScore}>—</Text>
                    {!hasBodyWeight && <Text style={styles.analyticsHeroHint}>{t('setBwInProfile')}</Text>}
                  </>
                )}
              </View>
            ) : (
              hasBodyWeight &&
              summary.totalBwRatio !== null && (
                <View style={styles.analyticsHeroRight}>
                  <Text style={styles.analyticsHeroScore}>{t('bwRatioLabel', { ratio: summary.totalBwRatio })}</Text>
                </View>
              )
            )}
          </View>
          {isBig3 && infoOpen && (
            <View style={styles.analyticsInfoBox}>
              <Text style={styles.analyticsInfoText}>{t('analyticsInfoBody')}</Text>
            </View>
          )}
        </View>

        <View style={useThreeUp ? styles.analyticsLiftRow : styles.analyticsLiftGrid}>
          {summary.lifts.map((lift) => {
            const isJa = language === 'ja-JP';
            const liftName = isJa ? lift.matchedNameJa || lift.spec.nameJa : lift.matchedName;
            const primaryKg = mode === 'est1rm' ? lift.bestEst1rmKg : lift.maxWeightKg;
            const secondaryKg = mode === 'est1rm' ? lift.maxWeightKg : lift.bestEst1rmKg;
            const secondaryLabel = mode === 'est1rm' ? t('analyticsMaxWeight') : t('est1rm');
            const primaryText =
              primaryKg > 0
                ? `${toDisplayWeight(primaryKg, weightUnit).toLocaleString('en-US', { maximumFractionDigits: 1 })} ${weightUnit}`
                : '—';
            const secondaryText =
              secondaryKg > 0
                ? `${toDisplayWeight(secondaryKg, weightUnit).toLocaleString('en-US', { maximumFractionDigits: 1 })} ${weightUnit}`
                : '—';
            const tappable = !!lift.exerciseId && !!onSelectExercise;

            return (
              <Pressable
                key={lift.spec.key}
                accessibilityRole={tappable ? 'button' : undefined}
                disabled={!tappable}
                style={useThreeUp ? styles.analyticsLiftCard : styles.analyticsLiftCardGrid}
                onPress={() => {
                  if (lift.exerciseId && onSelectExercise) onSelectExercise(lift.exerciseId);
                }}
              >
                <View style={styles.categoryBadge}>
                  <Image
                    source={exerciseIcon(lift.matchedName, lift.spec.category)}
                    style={styles.categoryIcon}
                    resizeMode="contain"
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                  />
                </View>
                <Text style={styles.analyticsLiftName} numberOfLines={2}>
                  {liftName}
                </Text>
                <Text style={styles.analyticsLiftPrimary}>{primaryText}</Text>
                <Text style={styles.analyticsLiftSub} numberOfLines={1}>
                  {secondaryLabel}: {secondaryText}
                </Text>
                {lift.bwRatio !== null && lift.tier ? (
                  <Text style={styles.analyticsLiftSub} numberOfLines={1}>
                    {t('bwRatioLabel', { ratio: lift.bwRatio })} · {t(TIER_KEYS[lift.tier])}
                  </Text>
                ) : (
                  <Text style={styles.analyticsLiftSub}>—</Text>
                )}
              </Pressable>
            );
          })}
        </View>

        <Pressable accessibilityRole="button" style={styles.softButton} onPress={() => handleShare(activeEntry)}>
          <Text style={styles.softButtonText}>{copied ? t('copiedExclaim') : t('shareSummary')}</Text>
        </Pressable>

        {summary.growth.length >= 2 && (
          <View style={styles.card}>
            <View style={styles.exerciseHeader}>
              <Text style={styles.dayTitle}>{t('big3Growth')}</Text>
              <Text style={styles.unitNote}>
                {growthDeltaDisplay >= 0 ? `+${growthDeltaDisplay}` : growthDeltaDisplay} {weightUnit}
              </Text>
            </View>
            <View style={styles.analyticsSparklineRow}>
              {summary.growth.map((pt) => {
                const val = mode === 'est1rm' ? pt.totalEst1rmKg : pt.totalMaxWeightKg;
                const pct = maxGrowth > 0 ? Math.max(10, Math.round((val / maxGrowth) * 100)) : 10;
                return (
                  <View key={pt.date} style={styles.analyticsSparkBarWrap}>
                    <View style={[styles.analyticsSparkBar, { height: `${pct}%` }]} />
                  </View>
                );
              })}
            </View>
            <View style={styles.analyticsSparkFooter}>
              <Text style={styles.progressMeta}>{formatShortDate(summary.growth[0].date)}</Text>
              <Text style={styles.progressMeta}>{formatShortDate(summary.growth[summary.growth.length - 1].date)}</Text>
            </View>
          </View>
        )}

        <AnalyticsCardEditorModal
          visible={editorOpen}
          initialCard={editingCard}
          catalog={catalog}
          language={language}
          onClose={() => {
            setEditorOpen(false);
            setEditingCard(null);
          }}
          onSave={handleSaveCard}
          onDelete={handleDeleteCard}
        />
      </View>
    );
  }

  return (
    <View style={styles.modeContent}>
      {cardSummaries.map(({ cardConfig, summary }) => {
        const isBig3 = !!cardConfig.isBig3;
        const totalKg = summary.totalMaxWeightKg;
        const totalDisplay = toDisplayWeight(totalKg, weightUnit).toLocaleString('en-US', {
          maximumFractionDigits: 1,
        });
        const exCount = summary.lifts.length;
        const exCountLabel = t('setCountLabel', {
          count: exCount,
          unit: exCount === 1 ? t('exerciseSingular') : t('exercisePlural'),
        });

        return (
          <Pressable
            key={cardConfig.id}
            accessibilityRole="button"
            style={styles.analyticsHeroCard}
            onPress={() => {
              setSelectedCardId(cardConfig.id);
              setInfoOpen(false);
            }}
          >
            <View style={styles.analyticsHeroRow}>
              <View style={styles.analyticsHeroLeft}>
                <Text style={styles.analyticsHeroLabel}>
                  {isBig3 ? t('big3Total') : `${cardConfig.title} · ${exCountLabel}`}
                </Text>
                <Text style={styles.analyticsHeroTotal}>
                  {totalKg > 0 ? `${totalDisplay} ${weightUnit}` : `0 ${weightUnit}`}
                </Text>
              </View>
              <View style={styles.analyticsHeroRight}>
                {isBig3 ? (
                  <>
                    <View style={styles.exerciseTitleRow}>
                      <Text style={styles.analyticsHeroLabel}>{t('strengthScore')}</Text>
                      <Text style={styles.analyticsCardChevron}>›</Text>
                    </View>
                    {summary.dotsScore !== null ? (
                      <View style={styles.exerciseTitleRow}>
                        <Text style={styles.analyticsHeroScore}>{summary.dotsScore}</Text>
                        {summary.overallTier && (
                          <View style={styles.prBadge}>
                            <Text style={styles.prBadgeText}>{t(TIER_KEYS[summary.overallTier])}</Text>
                          </View>
                        )}
                      </View>
                    ) : (
                      <Text style={styles.analyticsHeroScore}>—</Text>
                    )}
                  </>
                ) : (
                  <View style={styles.exerciseTitleRow}>
                    <Text style={styles.analyticsCardMeta}>
                      {hasBodyWeight && summary.totalBwRatio !== null
                        ? t('bwRatioLabel', { ratio: summary.totalBwRatio })
                        : exCountLabel}
                    </Text>
                    <Text style={styles.analyticsCardChevron}>›</Text>
                  </View>
                )}
              </View>
            </View>
          </Pressable>
        );
      })}

      {customCards.length < MAX_CUSTOM_ANALYTICS_CARDS && (
        <Pressable
          accessibilityRole="button"
          style={styles.softButton}
          onPress={() => {
            setEditingCard(null);
            setEditorOpen(true);
          }}
        >
          <Text style={styles.softButtonText}>{t('addCard')}</Text>
        </Pressable>
      )}

      <View style={styles.card}>
        <View style={styles.exerciseHeader}>
          <Text style={styles.dayTitle}>{t('trainingOverview')}</Text>
          <Segmented<'30d' | 'all'>
            variant="pill"
            options={[
              { value: '30d', label: t('range30d') },
              { value: 'all', label: t('rangeAll') },
            ]}
            value={range}
            onChange={setRange}
          />
        </View>

        <View style={styles.progressStatsGrid}>
          <View style={styles.progressStatCell}>
            <Text style={styles.statNumber}>{overview.workoutCount}</Text>
            <Text style={styles.statLabel}>{t('workoutsCountLabel')}</Text>
          </View>
          <View style={styles.progressStatCell}>
            <Text style={styles.statNumber}>{overview.totalSets}</Text>
            <Text style={styles.statLabel}>{t('totalSetsLabel')}</Text>
          </View>
          <View style={styles.progressStatCell}>
            <Text style={styles.statNumber}>
              {Math.round(toDisplayWeight(overview.totalVolumeKg, weightUnit)).toLocaleString('en-US')} {weightUnit}
            </Text>
            <Text style={styles.statLabel}>{t('totalVolumeLabel')}</Text>
          </View>
        </View>

        {overview.categories.length > 0 && (
          <>
            <Text style={styles.notifSectionTitle}>{t('muscleGroupsLabel')}</Text>
            {overview.categories.map((cat) => {
              const pct = Math.max(4, Math.round(cat.share * 100));
              return (
                <View key={cat.category} style={styles.progressRow}>
                  <View style={styles.progressRowHeader}>
                    <Text style={styles.progressDate}>{categoryLabel(cat.category)}</Text>
                    <Text style={styles.progressMeta}>
                      {t('setCountLabel', {
                        count: cat.sets,
                        unit: cat.sets === 1 ? t('setSingular') : t('setPlural'),
                      })}{' '}
                      · {Math.round(cat.share * 100)}%
                    </Text>
                  </View>
                  <View style={styles.progressBarTrack}>
                    <View style={[styles.progressBarFill, { width: `${pct}%` }]} />
                  </View>
                </View>
              );
            })}
          </>
        )}
      </View>

      <AnalyticsCardEditorModal
        visible={editorOpen}
        initialCard={editingCard}
        catalog={catalog}
        language={language}
        onClose={() => {
          setEditorOpen(false);
          setEditingCard(null);
        }}
        onSave={handleSaveCard}
        onDelete={handleDeleteCard}
      />
    </View>
  );
}
