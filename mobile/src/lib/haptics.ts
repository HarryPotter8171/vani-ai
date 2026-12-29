import * as Haptics from 'expo-haptics';
import { isHapticsEnabled, setHapticsEnabledState } from './settingsHelpers';

export { isHapticsEnabled, setHapticsEnabledState };

/** Graceful haptic wrappers — silently no-op when disabled or unsupported. */
export function hapticLight(): void {
  if (!isHapticsEnabled()) return;
  try {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  } catch {
    /* ignore */
  }
}

export function hapticMedium(): void {
  if (!isHapticsEnabled()) return;
  try {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  } catch {
    /* ignore */
  }
}

export function hapticSelection(): void {
  if (!isHapticsEnabled()) return;
  try {
    void Haptics.selectionAsync().catch(() => {});
  } catch {
    /* ignore */
  }
}

export function hapticSuccess(): void {
  if (!isHapticsEnabled()) return;
  try {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  } catch {
    /* ignore */
  }
}
