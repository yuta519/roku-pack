import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import {
  buildMcpConfigSnippet,
  type CreatedMcpToken,
  DEFAULT_MCP_URL,
  MAX_TOKEN_LABEL_CHARS,
  type McpScope,
  type McpTokenRecord,
  validateTokenLabel,
} from '@/domain/mcp-tokens';
import { copyText } from '@/infra/clipboard';
import { services } from '@/infra/services';
import { useI18n } from '@/ui/i18n';
import { useStyles } from '@/ui/styles';
import { useTheme } from '@/ui/theme';

function shortDate(iso: string): string {
  return iso.slice(0, 10);
}

export function ConnectAiModal(props: { visible: boolean; onClose: () => void }) {
  const { visible, onClose } = props;
  const styles = useStyles();
  const theme = useTheme();
  const { t } = useI18n();

  const [tokens, setTokens] = useState<McpTokenRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [scopes, setScopes] = useState<McpScope>('read');
  const [createdToken, setCreatedToken] = useState<CreatedMcpToken | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'url' | 'token' | 'json' | null>(null);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setLoading(true);
    setError(null);
    setCreatedToken(null);
    setCopiedKey(null);
    services
      .listMcpTokens()
      .then((res) => {
        if (!active) return;
        if (res.result === 'done' && res.tokens) {
          setTokens(res.tokens);
        } else {
          setError(t('connectAiLoadError'));
        }
      })
      .catch(() => {
        if (active) setError(t('connectAiLoadError'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [visible, t]);

  async function handleCopy(key: 'url' | 'token' | 'json', value: string) {
    if (await copyText(value)) {
      setCopiedKey(key);
    }
  }

  async function handleCreate() {
    const validated = validateTokenLabel(label);
    if (!validated.ok) {
      setError(validated.error === 'empty' ? t('tokenLabelRequired') : t('tokenLabelTooLong'));
      return;
    }
    setCreating(true);
    setError(null);
    setCopiedKey(null);
    try {
      const res = await services.createMcpToken(validated.label, scopes);
      if (res.result === 'done' && res.created) {
        setCreatedToken(res.created);
        setTokens((prev) => [res.created!.record, ...prev]);
        setLabel('');
      } else {
        setError(t('connectAiCreateError'));
      }
    } catch {
      setError(t('connectAiCreateError'));
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(tokenId: string) {
    setRevokingId(tokenId);
    setError(null);
    try {
      const result = await services.revokeMcpToken(tokenId);
      if (result === 'done') {
        setTokens((prev) => prev.filter((item) => item.id !== tokenId));
        if (createdToken?.record.id === tokenId) {
          setCreatedToken(null);
        }
      } else {
        setError(t('connectAiRevokeError'));
      }
    } catch {
      setError(t('connectAiRevokeError'));
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessibilityLabel={t('close')} style={styles.backdrop} onPress={onClose} />
        <View style={[styles.card, { width: '100%', maxWidth: 440, maxHeight: '85%' }]}>
          <View style={styles.calendarHeader}>
            <Text style={styles.menuName}>{t('connectAiTitle')}</Text>
            <Pressable accessibilityRole="button" style={styles.softButton} onPress={onClose}>
              <Text style={styles.softButtonText}>{t('close')}</Text>
            </Pressable>
          </View>

          {error ? <Text style={styles.commentError}>{error}</Text> : null}

          <ScrollView contentContainerStyle={{ gap: 12 }}>
            <View style={{ gap: 6 }}>
              <Text style={styles.notifSectionTitle}>{t('mcpServerUrl')}</Text>
              <View style={styles.commentRow}>
                <Text selectable style={[styles.commentText, { flex: 1 }]}>
                  {DEFAULT_MCP_URL}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  style={styles.softButton}
                  onPress={() => handleCopy('url', DEFAULT_MCP_URL)}
                >
                  <Text style={styles.softButtonText}>{copiedKey === 'url' ? t('copied') : t('copyUrl')}</Text>
                </Pressable>
              </View>
            </View>

            {createdToken ? (
              <View
                style={{
                  gap: 8,
                  padding: 12,
                  borderRadius: 12,
                  backgroundColor: theme.accentSoft,
                  borderWidth: 1,
                  borderColor: theme.accent,
                }}
              >
                <Text style={[styles.notifSectionTitle, { color: theme.accent }]}>{t('tokenCreatedBanner')}</Text>
                <Text selectable style={styles.prefLabel}>
                  {createdToken.token}
                </Text>
                <View style={styles.actionButtons}>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.primarySmallButton}
                    onPress={() => handleCopy('token', createdToken.token)}
                  >
                    <Text style={styles.primarySmallButtonText}>
                      {copiedKey === 'token' ? t('copied') : t('copyToken')}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.softButton}
                    onPress={() => handleCopy('json', buildMcpConfigSnippet(DEFAULT_MCP_URL, createdToken.token))}
                  >
                    <Text style={styles.softButtonText}>
                      {copiedKey === 'json' ? t('copied') : t('copyJsonConfig')}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            <View style={[styles.notifSection, { gap: 8 }]}>
              <Text style={styles.notifSectionTitle}>{t('createTokenTitle')}</Text>
              <TextInput
                style={styles.commentInput}
                value={label}
                onChangeText={setLabel}
                placeholder={t('tokenLabelPlaceholder')}
                placeholderTextColor={theme.placeholder}
                maxLength={MAX_TOKEN_LABEL_CHARS}
                editable={!creating}
              />
              <View style={styles.chips} accessibilityRole="radiogroup">
                {(
                  [
                    { value: 'read', label: t('scopeReadOnly') },
                    { value: 'read_write', label: t('scopeReadWrite') },
                  ] as const
                ).map((opt) => (
                  <Pressable
                    key={opt.value}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: scopes === opt.value }}
                    style={[styles.chip, scopes === opt.value && styles.chipSelected]}
                    onPress={() => setScopes(opt.value)}
                  >
                    <Text style={[styles.chipText, scopes === opt.value && styles.chipTextSelected]}>{opt.label}</Text>
                  </Pressable>
                ))}
              </View>
              <Pressable
                accessibilityRole="button"
                style={[styles.primarySmallButton, creating && styles.buttonDisabled]}
                disabled={creating}
                onPress={handleCreate}
              >
                <Text style={styles.primarySmallButtonText}>
                  {creating ? t('creatingToken') : t('createTokenButton')}
                </Text>
              </Pressable>
            </View>

            <View style={[styles.notifSection, { gap: 8 }]}>
              <Text style={styles.notifSectionTitle}>{t('activeTokensTitle')}</Text>
              {loading ? (
                <ActivityIndicator />
              ) : tokens.length === 0 ? (
                <Text style={styles.note}>{t('noActiveTokens')}</Text>
              ) : (
                <View style={{ gap: 8 }}>
                  {tokens.map((item) => (
                    <View key={item.id} style={styles.notifRow}>
                      <View style={styles.notifBody}>
                        <Text style={styles.commentAuthor}>
                          {item.label} · {item.scopes === 'read_write' ? t('scopeReadWrite') : t('scopeReadOnly')}
                        </Text>
                        <Text style={styles.notifMeta}>
                          {t('tokenExpires', { date: shortDate(item.expires_at) })} ·{' '}
                          {item.last_used_at
                            ? t('tokenLastUsed', { date: shortDate(item.last_used_at) })
                            : t('tokenNeverUsed')}
                        </Text>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        style={[styles.dangerButton, revokingId === item.id && styles.buttonDisabled]}
                        disabled={revokingId === item.id}
                        onPress={() => handleRevoke(item.id)}
                      >
                        <Text style={styles.dangerButtonText}>
                          {revokingId === item.id ? t('revokingToken') : t('revokeToken')}
                        </Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
