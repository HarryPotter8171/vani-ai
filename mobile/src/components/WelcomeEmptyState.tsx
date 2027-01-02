import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { STARTER_PROMPTS } from '../lib/constants';
import { hapticLight } from '../lib/haptics';
import { getTimeAwareGreeting } from '../lib/uiHelpers';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing, typography } from '../theme/colors';

interface WelcomeEmptyStateProps {
  userName?: string | null;
  onSelectPrompt: (prompt: string) => void;
  onOpenResearch: () => void;
}

export function WelcomeEmptyState({
  userName,
  onSelectPrompt,
  onOpenResearch,
}: WelcomeEmptyStateProps) {
  const { colors, resolved } = useTheme();
  const isDark = resolved === 'dark';
  const greeting = getTimeAwareGreeting(userName);

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.hero}>
        <View style={styles.markAmbientWrap}>
          <View
            pointerEvents="none"
            style={[
              styles.ambientOuter,
              {
                backgroundColor: isDark
                  ? `${colors.accent}20`
                  : `${colors.accent}12`,
              },
            ]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.ambientInner,
              {
                backgroundColor: isDark
                  ? `${colors.accent}30`
                  : `${colors.accent}1E`,
              },
            ]}
          />
          <View
            style={[
              styles.markRing,
              {
                backgroundColor: colors.accent,
                borderColor: 'rgba(255,255,255,0.2)',
                shadowColor: colors.accent,
              },
            ]}
          >
            <Ionicons name="sparkles" size={32} color="#FFFFFF" />
          </View>
        </View>

        <Text style={[styles.greeting, { color: colors.text }]}>{greeting}</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          How can I help you think, build, or explore today?
        </Text>
      </View>

      <View style={styles.grid}>
        {STARTER_PROMPTS.map((item) => {
          const isResearch = 'action' in item && item.action === 'research';
          return (
            <Pressable
              key={item.id}
              onPress={() => {
                hapticLight();
                if (isResearch) {
                  onOpenResearch();
                } else {
                  onSelectPrompt(item.prompt);
                }
              }}
              accessibilityRole="button"
              accessibilityLabel={item.title}
              style={({ pressed }) => [
                styles.card,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.borderSubtle,
                },
                pressed && {
                  opacity: 0.82,
                  backgroundColor: colors.surfaceVariant,
                  transform: [{ scale: 0.985 }],
                },
              ]}
            >
              <View style={[styles.cardIcon, { backgroundColor: `${item.color}1E` }]}>
                <Ionicons name={item.icon} size={20} color={item.color} />
              </View>
              <Text style={[styles.cardTitle, { color: colors.text }]}>{item.title}</Text>
              <Text
                style={[styles.cardSubtitle, { color: colors.textMuted }]}
                numberOfLines={2}
              >
                {item.subtitle}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
  },
  hero: {
    alignItems: 'center',
    marginBottom: spacing.xl + 4,
  },
  markAmbientWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 148,
    height: 112,
    marginBottom: spacing.sm,
  },
  ambientOuter: {
    position: 'absolute',
    width: 148,
    height: 148,
    borderRadius: 74,
  },
  ambientInner: {
    position: 'absolute',
    width: 104,
    height: 104,
    borderRadius: 52,
  },
  markRing: {
    width: 68,
    height: 68,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowOpacity: 0.28,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
  },
  greeting: {
    ...typography.display,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15.5,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: spacing.xs + 2,
    maxWidth: 300,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.sm + 2,
  },
  card: {
    width: '48.4%',
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md + 2,
    gap: 6,
    minHeight: 122,
  },
  cardIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  cardTitle: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  cardSubtitle: {
    fontSize: 12.5,
    lineHeight: 17,
  },
});
