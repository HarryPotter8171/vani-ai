import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { filterChats, groupChatsByDate } from '../lib/chatGrouping';
import { hapticLight, hapticMedium, hapticSelection } from '../lib/haptics';
import { getUserInitials } from '../lib/uiHelpers';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing } from '../theme/colors';
import type { AuthUser, ChatSummary } from '../types/api';

const DRAWER_WIDTH = Math.min(320, Math.round(Dimensions.get('window').width * 0.85));

interface ChatHistoryDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chats: ChatSummary[];
  serverSearchResults?: ChatSummary[] | null;
  isSearchingServer?: boolean;
  activeChatId: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  isRefreshing: boolean;
  onRefresh: () => void;
  onSelectChat: (chatId: string) => void;
  onNewChat: () => void;
  onOpenChatOptions: (chat: ChatSummary) => void;
  onOpenLibrary: () => void;
  onOpenResearch: () => void;
  onOpenMemory: () => void;
  onOpenSettings: () => void;
  user: AuthUser | null;
}

export function ChatHistoryDrawer({
  open,
  onOpenChange,
  chats,
  serverSearchResults,
  isSearchingServer,
  activeChatId,
  searchQuery,
  onSearchChange,
  isRefreshing,
  onRefresh,
  onSelectChat,
  onNewChat,
  onOpenChatOptions,
  onOpenLibrary,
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
    const trimmed = searchQuery.trim();
    if (!trimmed) return groupChatsByDate(chats);

    const localHits = filterChats(chats, trimmed);
    if (!serverSearchResults?.length) return groupChatsByDate(localHits);

    // Merge local instant matches with server results without duplicates.
    const merged = new Map<string, ChatSummary>();
    for (const item of localHits) merged.set(item._id, item);
    for (const item of serverSearchResults) merged.set(item._id, item);
    return groupChatsByDate(Array.from(merged.values()));
  }, [chats, searchQuery, serverSearchResults]);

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

  const initials = getUserInitials(user?.name, user?.email);
  const [avatarError, setAvatarError] = useState(false);

  useEffect(() => {
    setAvatarError(false);
  }, [user?.avatar]);

  return (
    <>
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
              borderRightColor: colors.borderSubtle,
              paddingTop: insets.top + spacing.md,
              paddingBottom: Math.max(insets.bottom, spacing.md),
            },
            drawerStyle,
          ]}
        >
          {/* Top Search + New Chat row */}
          <View style={styles.topRow}>
            <View
              style={[
                styles.searchBox,
                { backgroundColor: colors.background, borderColor: colors.borderSubtle },
              ]}
            >
              <Ionicons name="search-outline" size={17} color={colors.textMuted} />
              <TextInput
                value={searchQuery}
                onChangeText={onSearchChange}
                placeholder="Search chats"
                placeholderTextColor={colors.textMuted}
                style={[styles.searchInput, { color: colors.text }]}
                returnKeyType="search"
              />
              {isSearchingServer ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : searchQuery ? (
                <Pressable onPress={() => onSearchChange('')} hitSlop={8}>
                  <Ionicons name="close-circle" size={17} color={colors.textMuted} />
                </Pressable>
              ) : null}
            </View>

            <Pressable
              onPress={() => {
                hapticLight();
                onNewChat();
                onOpenChange(false);
              }}
              accessibilityRole="button"
              accessibilityLabel="New chat"
              style={({ pressed }) => [
                styles.newChatBtn,
                { backgroundColor: colors.surfaceElevated, borderColor: colors.borderSubtle },
                pressed && { opacity: 0.75 },
              ]}
            >
              <Ionicons name="create-outline" size={20} color={colors.text} />
            </Pressable>
          </View>

          {/* Library shortcut above Chat History */}
          <Pressable
            onPress={() => {
              hapticSelection();
              onOpenChange(false);
              onOpenLibrary();
            }}
            accessibilityRole="button"
            accessibilityLabel="Open media library"
            style={({ pressed }) => [
              styles.libraryShortcut,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.borderSubtle,
              },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Ionicons name="images-outline" size={18} color={colors.accent} />
            <Text style={[styles.libraryShortcutLabel, { color: colors.text }]}>
              Library
            </Text>
            <Ionicons name="chevron-forward" size={15} color={colors.textMuted} />
          </Pressable>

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
              <View style={styles.sectionHeaderRow}>
                {section.title === 'Pinned' ? (
                  <Ionicons name="pin" size={11} color={colors.accent} />
                ) : null}
                <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>
                  {section.title}
                </Text>
              </View>
            )}
            renderItem={({ item }) => {
              const active = item._id === activeChatId;
              return (
                <Pressable
                  onPress={() => {
                    hapticSelection();
                    onSelectChat(item._id);
                    onOpenChange(false);
                  }}
                  onLongPress={() => {
                    hapticMedium();
                    onOpenChatOptions(item);
                  }}
                  style={({ pressed }) => [
                    styles.chatRow,
                    active && { backgroundColor: colors.accentSoft },
                    pressed && !active && { backgroundColor: colors.surfaceVariant },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    ellipsizeMode="tail"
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
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      hapticLight();
                      onOpenChatOptions(item);
                    }}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={`Options for ${item.title || 'chat'}`}
                    style={({ pressed }) => [
                      styles.moreBtn,
                      pressed && { opacity: 0.6 },
                    ]}
                  >
                    <Ionicons
                      name="ellipsis-horizontal"
                      size={16}
                      color={active ? colors.textSecondary : colors.textMuted}
                    />
                  </Pressable>
                </Pressable>
              );
            }}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Ionicons name="chatbubbles-outline" size={28} color={colors.textMuted} />
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  {searchQuery.trim()
                    ? 'No matching conversations'
                    : 'Your conversations will appear here'}
                </Text>
              </View>
            }
          />

          <View style={[styles.footer, { borderTopColor: colors.borderSubtle }]}>
            <Pressable
              onPress={() => {
                hapticSelection();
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
              <Ionicons name="library-outline" size={19} color="#10A37F" />
              <Text style={[styles.navFooterLabel, { color: colors.text }]}>
                Deep Research
              </Text>
              <Ionicons name="chevron-forward" size={15} color={colors.textMuted} />
            </Pressable>

            <Pressable
              onPress={() => {
                hapticSelection();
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
              <Ionicons name="albums-outline" size={19} color={colors.accent} />
              <Text style={[styles.navFooterLabel, { color: colors.text }]}>Memory</Text>
              <Ionicons name="chevron-forward" size={15} color={colors.textMuted} />
            </Pressable>

            {/* Elevated Profile Footer Card */}
            <Pressable
              onPress={() => {
                hapticLight();
                onOpenChange(false);
                onOpenSettings();
              }}
              accessibilityRole="button"
              accessibilityLabel="Open profile and settings"
              style={({ pressed }) => [
                styles.profileCard,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.borderSubtle,
                },
                pressed && { opacity: 0.85 },
              ]}
            >
              {user?.avatar && !avatarError ? (
                <Image
                  source={{ uri: user.avatar }}
                  style={styles.avatarImage}
                  contentFit="cover"
                  onError={() => setAvatarError(true)}
                />
              ) : (
                <View style={[styles.avatar, { backgroundColor: colors.accent }]}>
                  <Text style={styles.avatarText}>{initials}</Text>
                </View>
              )}
              <View style={styles.profileInfo}>
                <Text style={[styles.profileName, { color: colors.text }]} numberOfLines={1}>
                  {user?.name || 'VANI User'}
                </Text>
                <Text
                  style={[styles.profileEmail, { color: colors.textMuted }]}
                  numberOfLines={1}
                >
                  {user?.email || 'Manage account'}
                </Text>
              </View>
              <View style={[styles.gearCircle, { backgroundColor: colors.surfaceVariant }]}>
                <Ionicons name="settings-outline" size={18} color={colors.textSecondary} />
              </View>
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
    elevation: 18,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 18,
    shadowOffset: { width: 4, height: 0 },
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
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
  newChatBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  libraryShortcut: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    marginHorizontal: spacing.md,
    marginBottom: spacing.xs,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  libraryShortcutLabel: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '600',
  },
  listContent: {
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.lg,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  sectionTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 46,
    borderRadius: radius.md,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
  },
  chatTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 14.5,
  },
  moreBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    gap: spacing.sm,
  },
  emptyText: {
    fontSize: 13.5,
    textAlign: 'center',
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.sm + 2,
    paddingTop: spacing.xs + 2,
    gap: 2,
  },
  navFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 46,
    paddingHorizontal: spacing.sm + 2,
    borderRadius: radius.md,
  },
  navFooterLabel: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '600',
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    minHeight: 62,
    marginTop: spacing.xs + 2,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  avatarImage: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  profileInfo: {
    flex: 1,
    gap: 1,
  },
  profileName: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  profileEmail: {
    fontSize: 12,
  },
  gearCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
