import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const KEY = 'clinix.token';

// SecureStore only exists on iOS/Android; the web build falls back to localStorage.
export async function getStoredToken(): Promise<string | null> {
  try {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(KEY) ?? null;
    return await SecureStore.getItemAsync(KEY);
  } catch {
    return null;
  }
}

export async function storeToken(token: string) {
  if (Platform.OS === 'web') return globalThis.localStorage?.setItem(KEY, token);
  await SecureStore.setItemAsync(KEY, token);
}

export async function clearToken() {
  try {
    if (Platform.OS === 'web') return globalThis.localStorage?.removeItem(KEY);
    await SecureStore.deleteItemAsync(KEY);
  } catch {
    // nothing stored; nothing to clear
  }
}
