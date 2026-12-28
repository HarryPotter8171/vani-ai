/**
 * Lazy wrapper around `@react-native-google-signin/google-signin` so the app
 * cleanly reports a helpful message if run inside Expo Go (where custom native
 * modules are unavailable), while working natively in an Expo Dev Build / APK.
 */
interface GoogleSignInResult {
  idToken: string;
}

type GoogleSignInModule = typeof import('@react-native-google-signin/google-signin');

function loadNativeModule(): GoogleSignInModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@react-native-google-signin/google-signin') as GoogleSignInModule;
    return mod?.GoogleSignin ? mod : null;
  } catch {
    return null;
  }
}

export async function signInWithNativeGoogle(): Promise<GoogleSignInResult> {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
  if (!webClientId) {
    throw new Error(
      'Google Sign-In is not configured yet. Set EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID in mobile/.env, or use Dev Sign-In locally.'
    );
  }

  const mod = loadNativeModule();
  if (!mod) {
    throw new Error(
      'Native Google Sign-In requires an Expo Dev Build or standalone APK (not Expo Go). Use Dev Sign-In for local testing.'
    );
  }

  const { GoogleSignin, isSuccessResponse, statusCodes } = mod;
  GoogleSignin.configure({
    webClientId,
    offlineAccess: false,
  });

  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });

  try {
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) {
      throw new Error('SIGN_IN_CANCELLED');
    }
    const idToken = response.data.idToken;
    if (!idToken) {
      throw new Error('Google did not return an ID token. Verify your Web client ID configuration.');
    }
    return { idToken };
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === statusCodes.SIGN_IN_CANCELLED) {
      throw new Error('SIGN_IN_CANCELLED');
    }
    if (code === statusCodes.IN_PROGRESS) {
      throw new Error('Sign-in is already in progress.');
    }
    if (code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      throw new Error('Google Play Services is not available on this device.');
    }
    throw err instanceof Error ? err : new Error('Google Sign-In failed.');
  }
}

export async function signOutNativeGoogle(): Promise<void> {
  const mod = loadNativeModule();
  if (!mod) return;
  try {
    await mod.GoogleSignin.signOut();
  } catch {
    /* ignore */
  }
}
