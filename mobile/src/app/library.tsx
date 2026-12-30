import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../theme/ThemeProvider';
import { ApiError, fetchMediaLibrary } from '../lib/apiClient';
import { resolveAttachmentImageUrl } from '../lib/attachments';
import { hapticLight } from '../lib/haptics';
import { ImageLightboxModal } from '../components/ImageLightboxModal';
import { radius, spacing } from '../theme/colors';
import type { ImagePreviewItem, MediaLibraryItem } from '../types/api';

const NUM_COLS = 3;
const GRID_GAP = 4;
const TILE_SIZE = Math.floor(
  (Dimensions.get('window').width - spacing.md * 2 - GRID_GAP * (NUM_COLS - 1)) /
    NUM_COLS
);

export default function MediaLibraryScreen() {
  const { colors } = useTheme();
  const { token, apiBaseUrl, handleUnauthorized } = useAuth();
  const insets = useSafeAreaInsets();

  const [items, setItems] = useState<MediaLibraryItem[]>([]);
  const [failedIds, setFailedIds] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<ImagePreviewItem | null>(null);

  const loadMedia = useCallback(
    async (isRefresh = false) => {
      if (!token) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await fetchMediaLibrary(apiBaseUrl, token);
        setItems(Array.isArray(res.items) ? res.items : []);
        setFailedIds(new Set());
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await handleUnauthorized();
          return;
        }
        setError(err instanceof Error ? err.message : 'Unable to load media library');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [apiBaseUrl, token, handleUnauthorized]
  );

  useEffect(() => {
    void loadMedia(false);
  }, [loadMedia]);

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + spacing.xs,
            borderBottomColor: colors.borderSubtle,
          },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>Media Library</Text>
          {items.length > 0 ? (
            <Text style={[styles.headerCount, { color: colors.textMuted }]}>
              {items.length} {items.length === 1 ? 'image' : 'images'}
            </Text>
          ) : null}
        </View>
        <View style={styles.iconBtn} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Ionicons name="images-outline" size={32} color={colors.danger} />
          <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
          <Pressable
            onPress={() => {
              void loadMedia(false);
            }}
            style={[styles.retryBtn, { borderColor: colors.border }]}
          >
            <Text style={[styles.retryText, { color: colors.text }]}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={items}
          numColumns={NUM_COLS}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.gridContent,
            { paddingBottom: Math.max(insets.bottom, spacing.xl) },
          ]}
          columnWrapperStyle={styles.row}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                void loadMedia(true);
              }}
              tintColor={colors.accent}
              colors={[colors.accent]}
            />
          }
          renderItem={({ item }) => {
            const resolved = resolveAttachmentImageUrl(
              {
                fileId: item.fileId,
                imageUrl: item.imageUrl,
                mimeType: item.mimeType,
              },
              apiBaseUrl
            );
            if (!resolved) return null;

            const source =
              resolved.needsAuth && token
                ? { uri: resolved.uri, headers: { Authorization: `Bearer ${token}` } }
                : { uri: resolved.uri };

            const showSparkle =
              item.isGenerated === true ||
              (item.isGenerated === undefined && item.role === 'assistant');
            const failed = failedIds.has(item.id);

            return (
              <Pressable
                onPress={() => {
                  hapticLight();
                  setLightboxImage({
                    fileId: item.fileId,
                    uri: item.imageUrl,
                    mimeType: item.mimeType,
                    name: item.name,
                    size: item.size,
                    prompt: item.name,
                  });
                }}
                style={({ pressed }) => [
                  styles.tile,
                  { backgroundColor: colors.surfaceVariant },
                  pressed && { opacity: 0.8 },
                ]}
              >
                {failed ? (
                  <View style={styles.tileFallback}>
                    <Ionicons
                      name="image-outline"
                      size={24}
                      color={colors.textMuted}
                    />
                  </View>
                ) : (
                  <Image
                    source={source}
                    style={styles.tileImage}
                    contentFit="cover"
                    transition={160}
                    onError={() => {
                      setFailedIds((prev) => {
                        if (prev.has(item.id)) return prev;
                        const next = new Set(prev);
                        next.add(item.id);
                        return next;
                      });
                    }}
                  />
                )}
                {showSparkle && !failed ? (
                  <View style={styles.genBadge}>
                    <Ionicons name="sparkles" size={10} color="#FFFFFF" />
                  </View>
                ) : null}
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <View style={styles.empty}>
              <View style={[styles.emptyIcon, { backgroundColor: colors.accentSoft }]}>
                <Ionicons name="images-outline" size={28} color={colors.accent} />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                No images yet
              </Text>
              <Text style={[styles.emptyBody, { color: colors.textSecondary }]}>
                Images you generate or attach in conversations will appear here.
              </Text>
            </View>
          }
        />
      )}

      <ImageLightboxModal
        image={lightboxImage}
        apiBaseUrl={apiBaseUrl}
        token={token}
        onClose={() => setLightboxImage(null)}
        onEditImage={() => {
          setLightboxImage(null);
          router.replace('/');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.xs + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  headerCount: {
    fontSize: 11.5,
    marginTop: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.md,
  },
  errorText: {
    fontSize: 14,
    textAlign: 'center',
  },
  retryBtn: {
    minHeight: 42,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  retryText: {
    fontSize: 14,
    fontWeight: '600',
  },
  gridContent: {
    padding: spacing.md,
    gap: GRID_GAP,
  },
  row: {
    gap: GRID_GAP,
  },
  tile: {
    width: TILE_SIZE,
    height: TILE_SIZE,
    borderRadius: radius.sm,
    overflow: 'hidden',
    position: 'relative',
  },
  tileImage: {
    width: '100%',
    height: '100%',
  },
  tileFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  genBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.58)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    paddingTop: spacing.xxl * 2,
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  emptyTitle: {
    fontSize: 19,
    fontWeight: '700',
  },
  emptyBody: {
    fontSize: 14.5,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 280,
  },
});
