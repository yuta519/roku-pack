import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import {
  AGE_BRACKETS,
  type AgeBracket,
  DEFAULT_EDITABLE_PROFILE,
  type EditableMemberProfile,
  MAX_BIO_CHARS,
  MAX_DISPLAY_NAME_CHARS,
  MAX_HOBBIES_CHARS,
  MAX_REGION_CHARS,
  type ProfileFieldKey,
  type ProfileVisibility,
  validateDisplayName,
} from '@/domain/editable-profile';
import { toDisplayWeight, toKg, type WeightUnit } from '@/domain/weight-unit';
import { getSignedInUser } from '@/infra/auth';
import { loadEditableProfile } from '@/infra/editable-profile-storage';
import { services } from '@/infra/services';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

function VisibilityToggle(props: { value: ProfileVisibility; onChange: (next: ProfileVisibility) => void }) {
  const { value, onChange } = props;
  const styles = useStyles();
  return (
    <View style={styles.chips} accessibilityRole="radiogroup">
      {(['private', 'friends'] as const).map((opt) => (
        <Pressable
          key={opt}
          accessibilityRole="radio"
          accessibilityState={{ selected: value === opt }}
          style={[styles.chip, value === opt && styles.chipSelected]}
          onPress={() => onChange(opt)}
        >
          <Text style={[styles.chipText, value === opt && styles.chipTextSelected]}>
            {opt === 'private' ? 'Private' : 'Friends'}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function EditableProfileSection(props: { visible: boolean; weightUnit: WeightUnit }) {
  const { visible, weightUnit } = props;
  const styles = useStyles();
  const theme = useTheme();
  const { language } = useI18n();
  const isJa = language === 'ja-JP';
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [profile, setProfile] = useState<EditableMemberProfile>(DEFAULT_EDITABLE_PROFILE);
  const [weightInput, setWeightInput] = useState('');
  const [heightInput, setHeightInput] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [ageMenuOpen, setAgeMenuOpen] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setStatus(null);
    setAgeMenuOpen(false);
    setDisplayNameInput(getSignedInUser()?.name ?? '');
    loadEditableProfile().then((loaded) => {
      if (!active) return;
      setProfile(loaded);
      setWeightInput(loaded.weightKg !== null ? String(toDisplayWeight(loaded.weightKg, weightUnit)) : '');
      setHeightInput(loaded.heightCm !== null ? String(loaded.heightCm) : '');
    });
    services.loadMyProfile().then((res) => {
      if (!active || res.result !== 'done') return;
      if (typeof res.displayName === 'string' && res.displayName) setDisplayNameInput(res.displayName);
      setProfile(res.profile);
      setWeightInput(res.profile.weightKg !== null ? String(toDisplayWeight(res.profile.weightKg, weightUnit)) : '');
      setHeightInput(res.profile.heightCm !== null ? String(res.profile.heightCm) : '');
    });
    return () => {
      active = false;
    };
  }, [visible, weightUnit]);

  function setVis(key: ProfileFieldKey, next: ProfileVisibility) {
    setProfile((prev) => ({ ...prev, visibility: { ...prev.visibility, [key]: next } }));
    setStatus(null);
  }

  async function handleSave() {
    const checkedName = validateDisplayName(displayNameInput);
    if (!checkedName.ok) {
      const tooLong = displayNameInput.trim().length > MAX_DISPLAY_NAME_CHARS;
      setStatus(
        tooLong
          ? isJa
            ? '表示名は' + MAX_DISPLAY_NAME_CHARS + '文字以内で入力してください。'
            : 'Display name must be ' + MAX_DISPLAY_NAME_CHARS + ' characters or fewer.'
          : isJa
            ? '表示名を入力してください。'
            : 'Please enter a display name.',
      );
      return;
    }
    setSaving(true);
    setStatus(null);
    try {
      const parsedWeight = weightInput.trim() === '' ? null : Number(weightInput.trim());
      const weightKg =
        parsedWeight !== null && Number.isFinite(parsedWeight) && parsedWeight > 0
          ? toKg(parsedWeight, weightUnit)
          : null;
      const parsedHeight = heightInput.trim() === '' ? null : Number(heightInput.trim());
      const heightCm = parsedHeight !== null && Number.isFinite(parsedHeight) && parsedHeight > 0 ? parsedHeight : null;

      const res = await services.saveMyProfile(
        {
          ...profile,
          weightKg,
          heightCm,
        },
        checkedName.value,
      );
      setProfile(res.profile);
      setDisplayNameInput(checkedName.value);
      setWeightInput(res.profile.weightKg !== null ? String(toDisplayWeight(res.profile.weightKg, weightUnit)) : '');
      setHeightInput(res.profile.heightCm !== null ? String(res.profile.heightCm) : '');
      setStatus(
        res.result === 'done'
          ? 'Profile saved.'
          : res.result === 'offline'
            ? 'Profile saved locally (offline).'
            : 'Profile saved locally.',
      );
    } catch {
      setStatus('Could not save profile.');
    } finally {
      setSaving(false);
    }
  }

  const inputStyle = {
    backgroundColor: theme.field,
    color: theme.text,
    borderColor: theme.inputBorder,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
  };

  return (
    <View style={styles.notifSection}>
      <Text style={styles.notifSectionTitle}>Member profile (optional)</Text>
      <View style={{ gap: 6 }}>
        <View style={styles.prefRow}>
          <Text style={styles.prefLabel}>{isJa ? '表示名' : 'Display name'}</Text>
          <Text style={styles.notifMeta}>
            {displayNameInput.trim().length}/{MAX_DISPLAY_NAME_CHARS}
          </Text>
        </View>
        <TextInput
          style={inputStyle}
          value={displayNameInput}
          onChangeText={setDisplayNameInput}
          maxLength={MAX_DISPLAY_NAME_CHARS}
          placeholder={isJa ? '表示名を入力' : 'Enter display name'}
          placeholderTextColor={theme.placeholder}
          accessibilityLabel={isJa ? '表示名' : 'Display name'}
        />
      </View>
      <View style={{ gap: 6 }}>
        <View style={styles.prefRow}>
          <Text style={styles.prefLabel}>Weight ({weightUnit})</Text>
          <VisibilityToggle value={profile.visibility.weightKg} onChange={(v) => setVis('weightKg', v)} />
        </View>
        <TextInput
          style={inputStyle}
          value={weightInput}
          onChangeText={setWeightInput}
          keyboardType="decimal-pad"
          placeholder={`Optional (${weightUnit})`}
          placeholderTextColor={theme.placeholder}
        />
      </View>
      <View style={{ gap: 6 }}>
        <View style={styles.prefRow}>
          <Text style={styles.prefLabel}>Height (cm)</Text>
          <VisibilityToggle value={profile.visibility.heightCm} onChange={(v) => setVis('heightCm', v)} />
        </View>
        <TextInput
          style={inputStyle}
          value={heightInput}
          onChangeText={setHeightInput}
          keyboardType="decimal-pad"
          placeholder="Optional (cm)"
          placeholderTextColor={theme.placeholder}
        />
      </View>
      <View style={{ gap: 6 }}>
        <View style={styles.prefRow}>
          <Text style={styles.prefLabel}>Age bracket</Text>
          <VisibilityToggle value={profile.visibility.ageBracket} onChange={(v) => setVis('ageBracket', v)} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: ageMenuOpen }}
          accessibilityLabel="Age bracket"
          style={styles.dropdownTrigger}
          onPress={() => setAgeMenuOpen((prev) => !prev)}
        >
          <Text style={profile.ageBracket ? styles.pickText : styles.dropdownTriggerText}>
            {profile.ageBracket || 'Unset'}
          </Text>
          <Text style={styles.dropdownChevron}>{ageMenuOpen ? '▲' : '▼'}</Text>
        </Pressable>
        {ageMenuOpen && (
          <View style={styles.dropdownMenu} accessibilityRole="radiogroup">
            {AGE_BRACKETS.map((bracket) => {
              const selected = profile.ageBracket === bracket;
              return (
                <Pressable
                  key={bracket || 'none'}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={styles.pickRow}
                  onPress={() => {
                    setProfile((prev) => ({ ...prev, ageBracket: bracket as AgeBracket }));
                    setAgeMenuOpen(false);
                  }}
                >
                  <View style={styles.pickRowContent}>
                    <Text style={selected ? [styles.pickText, styles.useLink] : styles.pickText}>
                      {bracket || 'Unset'}
                    </Text>
                    {selected && <Text style={styles.useLink}>✓</Text>}
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
      <View style={{ gap: 6 }}>
        <View style={styles.prefRow}>
          <Text style={styles.prefLabel}>Region</Text>
          <VisibilityToggle value={profile.visibility.region} onChange={(v) => setVis('region', v)} />
        </View>
        <TextInput
          style={inputStyle}
          value={profile.region}
          onChangeText={(region) => setProfile((prev) => ({ ...prev, region }))}
          maxLength={MAX_REGION_CHARS}
          placeholder="City or area (e.g. Toronto)"
          placeholderTextColor={theme.placeholder}
        />
      </View>
      <View style={{ gap: 6 }}>
        <View style={styles.prefRow}>
          <Text style={styles.prefLabel}>Bio</Text>
          <VisibilityToggle value={profile.visibility.bio} onChange={(v) => setVis('bio', v)} />
        </View>
        <TextInput
          style={[inputStyle, { minHeight: 56 }]}
          value={profile.bio}
          onChangeText={(bio) => setProfile((prev) => ({ ...prev, bio }))}
          maxLength={MAX_BIO_CHARS}
          multiline
          placeholder="Short intro"
          placeholderTextColor={theme.placeholder}
        />
      </View>
      <View style={{ gap: 6 }}>
        <View style={styles.prefRow}>
          <Text style={styles.prefLabel}>Hobbies</Text>
          <VisibilityToggle value={profile.visibility.hobbies} onChange={(v) => setVis('hobbies', v)} />
        </View>
        <TextInput
          style={inputStyle}
          value={profile.hobbies}
          onChangeText={(hobbies) => setProfile((prev) => ({ ...prev, hobbies }))}
          maxLength={MAX_HOBBIES_CHARS}
          placeholder="e.g. Running, bouldering"
          placeholderTextColor={theme.placeholder}
        />
      </View>
      <Pressable
        accessibilityRole="button"
        disabled={saving}
        style={[styles.softButton, saving && styles.buttonDisabled, { alignSelf: 'flex-start', marginTop: 4 }]}
        onPress={handleSave}
      >
        <Text style={styles.softButtonText}>{saving ? 'Saving…' : 'Save profile'}</Text>
      </Pressable>
      {status ? <Text style={styles.notifMeta}>{status}</Text> : null}
      <Text style={styles.notifMeta}>
        Optional profile fields sync to Google Sheets when online with graceful offline fallback. Private fields are
        never shared, and email/auth metadata are never exposed.
      </Text>
    </View>
  );
}
