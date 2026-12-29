import React, { useEffect, useMemo } from 'react';
import {
  Dimensions,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { filterChats, groupChatsByDate } from '../lib/chatGrouping';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing } from '../theme/colors';
import type { AuthUser, ChatSummary } from '../types/api';

const DRAWER_WIDTH = Math.min(316, Math.round(Dimensions.get('window').width * 0.84));

interface ChatHistoryDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chats: ChatSummary[];
  activeChatId: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  isRefreshing: boolean;
  onRefresh: () => void;
  onSelectChat: (chatId: string) => void;
  onNewChat: () => void;
  onLongPressChat: (chat: ChatSummary) => void;
  onOpenResearch: () => void;
  onOpenMemory: () => void;
  onOpenSettings: () => void;
  user: AuthUser | null;
}

export function ChatHistoryDrawer({
  open,
  onOpenChange,
  chats,
  activeChatId,
  searchQuery,
  onSearchChange,
  isRefreshing,
  onRefresh,
  onSelectChat,
  onNewChat,
  onLongPressChat,
  onOpenResearch,
  onOpenMemory,
  onOpenSettings,
  user,
}: ChatHistoryDrawerProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const translateX = useSharedValue(-DRAWER_WIDTH);

  useEffect(() => {
    translateX.value = open
      ? withSpring(0, { damping: 24, stiffness: 240, overshootClamping: true })
      : withTiming(-DRAWER_WIDTH, { duration: 220 });
  }, [open, translateX]);

  const sections = useMemo(() => {
    const filtered = filterChats(chats, searchQuery);
    return groupChatsByDate(filtered);
  }, [chats, searchQuery]);

  // Edge swipe from left to open drawer
  const openPan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX(14)
        .failOffsetY([-12, 12])
        .onUpdate((e) => {
          if (open) return;
          const next = Math.min(0, Math.max(-DRAWER_WIDTH, -DRAWER_WIDTH + e.translationX));
          translateX.value = next;
        })
        .onEnd((e) => {
          if (open) return;
          if (e.translationX > DRAWER_WIDTH * 0.28 || e.velocityX > 450) {
            runOnJS(onOpenChange)(true);
          } else {
            translateX.value = withTiming(-DRAWER_WIDTH, { duration: 180 });
          }
        }),
    [open, onOpenChange, translateX]
  );

  // Swipe left on open drawer to close
  const closePan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-14, 14])
        .failOffsetY([-14, 14])
        .onUpdate((e) => {
          if (!open) return;
          const next = Math.min(0, Math.max(-DRAWER_WIDTH, e.translationX));
          translateX.value = next;
        })
        .onEnd((e) => {
          if (!open) return;
          if (e.translationX < -DRAWER_WIDTH * 0.28 || e.velocityX < -450) {
            runOnJS(onOpenChange)(false);
          } else {
            translateX.value = withSpring(0, { damping: 24, stiffness: 240 });
          }
        }),
    [open, onOpenChange, translateX]
  );

  const drawerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const scrimStyle = useAnimatedStyle(() => {
    const progress = (translateX.value + DRAWER_WIDTH) / DRAWER_WIDTH;
    return { opacity: Math.max(0, Math.min(1, progress)) };
  });

  const initials = (user?.name || user?.email || 'V')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      {/* Left-edge gesture zone to open drawer by swiping */}
      {!open ? (
        <GestureDetector gesture={openPan}>
          <View style={styles.edgeZone} />
        </GestureDetector>
      ) : null}

      <Animated.View
        pointerEvents={open ? 'auto' : 'none'}
        style={[
          StyleSheet.absoluteFill,
          styles.scrim,
          { backgroundColor: colors.scrim },
          scrimStyle,
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={() => onOpenChange(false)} />
      </Animated.View>

      <GestureDetector gesture={closePan}>
        <Animated.View
          style={[
            styles.panel,
            {
              width: DRAWER_WIDTH,
              backgroundColor: colors.surface,
              borderRightColor: colors.border,
              paddingTop: insets.top + spacing.md,
              paddingBottom: Math.max(insets.bottom, spacing.md),
            },
            drawerStyle,
          ]}
        >
          <View style={styles.header}>
            <View style={styles.brandRow}>
              <View style={[styles.logoDot, { backgroundColor: colors.accent }]}>
                <Ionicons name="sparkles" size={14} color="#FFFFFF" />
              </View>
              <Text style={[styles.brandText, { color: colors.text }]}>VANI AI</Text>
            </View>
            <Pressable
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onNewChat();
                onOpenChange(false);
              }}
              accessibilityRole="button"
              accessibilityLabel="New chat"
              style={({ pressed }) => [
                styles.newChatBtn,
                { backgroundColor: colors.surfaceVariant },
                pressed && { opacity: 0.75 },
              ]}
            >
              <Ionicons name="create-outline" size={19} color={colors.text} />
            </Pressable>
          </View>

          <View
            style={[
              styles.searchBox,
              { backgroundColor: colors.background, borderColor: colors.border },
            ]}
          >
            <Ionicons name="search-outline" size={17} color={colors.textMuted} />
            <TextInput
              value={searchQuery}
              onChangeText={onSearchChange}
              placeholder="Search chats…"
              placeholderTextColor={colors.textMuted}
              style={[styles.searchInput, { color: colors.text }]}
              returnKeyType="search"
            />
            {searchQuery ? (
              <Pressable onPress={() => onSearchChange('')} hitSlop={8}>
                <Ionicons name="close-circle" size={17} color={colors.textMuted} />
              </Pressable>
            ) : null}
          </View>

          <SectionList
            sections={sections}
            keyExtractor={(item) => item._id}
            stickySectionHeadersEnabled={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={onRefresh}
                tintColor={colors.accent}
                colors={[colors.accent]}
              />
            }
            renderSectionHeader={({ section }) => (
              <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>
                {section.title}
              </Text>
            )}
            renderItem={({ item }) => {
              const active = item._id === activeChatId;
              return (
                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onSelectChat(item._id);
                    onOpenChange(false);
                  }}
                  onLongPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    onLongPressChat(item);
                  }}
                  style={({ pressed }) => [
                    styles.chatRow,
                    active && { backgroundColor: colors.accentSoft },
                    pressed && !active && { backgroundColor: colors.surfaceVariant },
                  ]}
                >
                  {item.pinned ? (
                    <Ionicons
                      name="pin"
                      size={14}
                      color={active ? colors.accent : colors.textMuted}
                    />
                  ) : null}
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.chatTitle,
                      {
                        color: active ? colors.text : colors.textSecondary,
                        fontWeight: active ? '600' : '400',
                      },
                    ]}
                  >
                    {item.title || 'New Chat'}
                  </Text>
                </Pressable>
              );
            }}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  {searchQuery.trim()
                    ? 'No matching conversations'
                    : 'Your conversations will appear here'}
                </Text>
              </View>
            }
          />

          <View style={[styles.footer, { borderTopColor: colors.border }]}>
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                onOpenChange(false);
                onOpenResearch();
              }}
              accessibilityRole="button"
              accessibilityLabel="Open deep research"
              style={({ pressed }) => [
                styles.navFooterRow,
                pressed && { backgroundColor: colors.surfaceVariant },
              ]}
            >
              <Ionicons name="globe-outline" size={20} color="#10A37F" />
              <Text style={[styles.navFooterLabel, { color: colors.text }]}>
                Deep Research
              </Text>
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </Pressable>

            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                onOpenChange(false);
                onOpenMemory();
              }}
              accessibilityRole="button"
              accessibilityLabel="Open memory manager"
              style={({ pressed }) => [
                styles.navFooterRow,
                pressed && { backgroundColor: colors.surfaceVariant },
              ]}
            >
              <Ionicons name="albums-outline" size={20} color={colors.accent} />
              <Text style={[styles.navFooterLabel, { color: colors.text }]}>Memory</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </Pressable>

            <Pressable
              onPress={() => {
                onOpenChange(false);
                onOpenSettings();
              }}
              accessibilityRole="button"
              accessibilityLabel="Open settings"
              style={({ pressed }) => [
                styles.profileRow,
                pressed && { backgroundColor: colors.surfaceVariant },
              ]}
            >
              <View style={[styles.avatar, { backgroundColor: colors.accent }]}>
                <Text style={styles.avatarText}>{initials}</Text>
              </View>
              <View style={styles.profileInfo}>
                <Text style={[styles.profileName, { color: colors.text }]} numberOfLines={1}>
                  {user?.name || 'VANI User'}
                </Text>
                <Text
                  style={[styles.profileEmail, { color: colors.textMuted }]}
                  numberOfLines={1}
                >
                  {user?.email || ''}
                </Text>
              </View>
              <Ionicons name="settings-outline" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>
        </Animated.View>
      </GestureDetector>
    </>
  );
}

const styles = StyleSheet.create({
  edgeZone: {
    position: 'absolute',
    left: 0,
    top: 64,
    bottom: 96,
    width: 24,
    zIndex: 20,
  },
  scrim: {
    zIndex: 40,
  },
  panel: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    zIndex: 50,
    borderRightWidth: StyleSheet.hairlineWidth,
    elevation: 16,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 4, height: 0 },
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.md,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  logoDot: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  newChatBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    paddingVertical: 8,
  },
  listContent: {
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.lg,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
    textTransform: 'uppercase',
  },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 46,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
  },
  chatTitle: {
    flex: 1,
    fontSize: 14.5,
  },
  emptyBox: {
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13.5,
    textAlign: 'center',
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
    gap: 2,
  },
  navFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  navFooterLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  profileInfo: {
    flex: 1,
    gap: 1,
  },
  profileName: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  profileEmail: {
    fontSize: 12,
  },
});
