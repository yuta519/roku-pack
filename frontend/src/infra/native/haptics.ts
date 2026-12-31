// Native haptic feedback adapter backed by expo-haptics (issue 191).
import * as Haptics from 'expo-haptics';

export async function hapticSetSaved(): Promise<void> {
  try {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {
    // Haptics are optional enhancements; ignore unsupported devices or errors.
  }
}

export async function hapticPersonalRecord(): Promise<void> {
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } catch {
    // Haptics are optional enhancements; ignore unsupported devices or errors.
  }
}

export async function hapticRestDone(): Promise<void> {
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } catch {
    // Haptics are optional enhancements; ignore unsupported devices or errors.
  }
}
