import * as Haptics from 'expo-haptics';

/** Graceful haptic wrappers — silently no-op on unsupported devices. */
export function hapticLight(): void {
  try {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  } catch {
    /* ignore */
  }
}

export function hapticMedium(): void {
  try {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  } catch {
    /* ignore */
  }
}

export function hapticSelection(): void {
  try {
    void Haptics.selectionAsync().catch(() => {});
  } catch {
    /* ignore */
  }
}

export function hapticSuccess(): void {
  try {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  } catch {
    /* ignore */
  }
}
