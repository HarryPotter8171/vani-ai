import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { resolveAttachmentImageUrl } from '../lib/attachments';
import { saveImageToGallery, shareImageFile } from '../lib/mediaActions';
import { useToast } from '../context/ToastContext';
import { radius, spacing } from '../theme/colors';
import type { ImagePreviewItem } from '../types/api';

interface ImageLightboxModalProps {
  image: ImagePreviewItem | null;
  apiBaseUrl: string;
  token: string | null;
  onClose: () => void;
  onEditImage: (image: ImagePreviewItem) => void;
}

export function ImageLightboxModal({
  image,
  apiBaseUrl,
  token,
  onClose,
  onEditImage,
}: ImageLightboxModalProps) {
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const [busyAction, setBusyAction] = useState<'save' | 'share' | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);

  useEffect(() => {
    scale.value = 1;
    savedScale.value = 1;
    translateX.value = 0;
    translateY.value = 0;
    savedX.value = 0;
    savedY.value = 0;
    setLoadError(false);
    setIsLoading(Boolean(image));
  }, [image, scale, savedScale, translateX, translateY, savedX, savedY]);

  const resolved = image
    ? resolveAttachmentImageUrl(
        {
          fileId: image.fileId,
          imageUrl: image.uri,
          dataBase64: image.dataBase64,
          mimeType: image.mimeType,
        },
        apiBaseUrl
      )
    : null;

  const pinchGesture = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.max(1, Math.min(4, savedScale.value * e.scale));
    })
    .onEnd(() => {
      if (scale.value <= 1.05) {
        scale.value = withTiming(1);
        savedScale.value = 1;
        translateX.value = withTiming(0);
        translateY.value = withTiming(0);
        savedX.value = 0;
        savedY.value = 0;
      } else {
        savedScale.value = scale.value;
      }
    });

  const panGesture = Gesture.Pan()
    .onUpdate((e) => {
      if (savedScale.value <= 1.05) return;
      translateX.value = savedX.value + e.translationX;
      translateY.value = savedY.value + e.translationY;
    })
    .onEnd(() => {
      savedX.value = translateX.value;
      savedY.value = translateY.value;
    });

  const doubleTapGesture = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      if (savedScale.value > 1.05) {
        scale.value = withTiming(1);
        savedScale.value = 1;
        translateX.value = withTiming(0);
        translateY.value = withTiming(0);
        savedX.value = 0;
        savedY.value = 0;
      } else {
        scale.value = withTiming(2.5);
        savedScale.value = 2.5;
      }
    });

  const composed = Gesture.Simultaneous(pinchGesture, panGesture, doubleTapGesture);

  const imageAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  const handleSave = async () => {
    if (!image || busyAction) return;
    setBusyAction('save');
    try {
      await saveImageToGallery(image, apiBaseUrl, token);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast('Saved to gallery', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save image', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleShare = async () => {
    if (!image || busyAction) return;
    setBusyAction('share');
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      await shareImageFile(image, apiBaseUrl, token);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to share image', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const canEdit = Boolean(image?.fileId);

  return (
    <Modal
      visible={Boolean(image)}
      transparent={false}
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <GestureHandlerRootView style={styles.container}>
        {/* Top bar */}
        <View style={[styles.topBar, { paddingTop: insets.top + spacing.xs }]}>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close image viewer"
            style={({ pressed }) => [styles.topBtn, pressed && { opacity: 0.7 }]}
          >
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.title} numberOfLines={1}>
            {image?.prompt || image?.name || 'Image'}
          </Text>
          <View style={styles.topBtn} />
        </View>

        {/* Pinch / double-tap zoomable canvas */}
        <View style={styles.canvas}>
          {resolved && !loadError ? (
            <>
              <GestureDetector gesture={composed}>
                <Animated.View style={[styles.imageWrap, imageAnimatedStyle]}>
                  <Image
                    source={
                      resolved.needsAuth && token
                        ? { uri: resolved.uri, headers: { Authorization: `Bearer ${token}` } }
                        : { uri: resolved.uri }
                    }
                    contentFit="contain"
                    style={styles.fullImage}
                    transition={160}
                    onLoadStart={() => setIsLoading(true)}
                    onLoad={() => setIsLoading(false)}
                    onError={() => {
                      setIsLoading(false);
                      setLoadError(true);
                    }}
                  />
                </Animated.View>
              </GestureDetector>
              {isLoading ? (
                <View pointerEvents="none" style={styles.loadingOverlay}>
                  <ActivityIndicator size="large" color="#FFFFFF" />
                </View>
              ) : null}
            </>
          ) : (
            <View style={styles.errorBox}>
              <View style={styles.errorIconCircle}>
                <Ionicons name="image-outline" size={32} color="rgba(255,255,255,0.72)" />
              </View>
              <Text style={styles.missingTitle}>Image unavailable</Text>
              <Text style={styles.missingText}>
                {loadError
                  ? 'This image could not be loaded or is no longer available on the server.'
                  : 'Image preview unavailable.'}
              </Text>
            </View>
          )}
        </View>

        {/* Bottom action bar */}
        <View
          style={[
            styles.bottomBar,
            { paddingBottom: Math.max(insets.bottom, spacing.lg) },
          ]}
        >
          <Pressable
            onPress={() => {
              void handleSave();
            }}
            disabled={busyAction !== null}
            accessibilityRole="button"
            accessibilityLabel="Save to Gallery"
            style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.75 }]}
          >
            {busyAction === 'save' ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Ionicons name="download-outline" size={22} color="#FFFFFF" />
            )}
            <Text style={styles.actionLabel}>Save</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              void handleShare();
            }}
            disabled={busyAction !== null}
            accessibilityRole="button"
            accessibilityLabel="Share image"
            style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.75 }]}
          >
            {busyAction === 'share' ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Ionicons name="share-social-outline" size={22} color="#FFFFFF" />
            )}
            <Text style={styles.actionLabel}>Share</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              if (!image || !canEdit) return;
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onEditImage(image);
            }}
            disabled={!canEdit}
            accessibilityRole="button"
            accessibilityLabel="Edit Image"
            style={({ pressed }) => [
              styles.editBtn,
              { opacity: canEdit ? (pressed ? 0.85 : 1) : 0.4 },
            ]}
          >
            <Ionicons name="color-wand-outline" size={20} color="#FFFFFF" />
            <Text style={styles.editLabel}>Edit Image</Text>
          </Pressable>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#050608',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.sm,
    zIndex: 10,
  },
  topBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    color: 'rgba(255,255,255,0.9)',
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  canvas: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  imageWrap: {
    width: '100%',
    height: '100%',
  },
  fullImage: {
    width: '100%',
    height: '100%',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  errorIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  missingTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  missingText: {
    color: 'rgba(255,255,255,0.68)',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 280,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.14)',
    gap: spacing.sm,
  },
  actionBtn: {
    minWidth: 68,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
  },
  actionLabel: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    minHeight: 46,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: '#7C6BFF',
  },
  editLabel: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
