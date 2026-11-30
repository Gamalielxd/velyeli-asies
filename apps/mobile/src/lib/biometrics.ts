import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';

const KEY = 'velyeli.biometric_lock';

export async function isBiometricEnabled(): Promise<boolean> {
  return (await AsyncStorage.getItem(KEY)) === '1';
}

export async function setBiometricEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(KEY, enabled ? '1' : '0');
}

export async function biometricsAvailable(): Promise<boolean> {
  const hasHardware = await LocalAuthentication.hasHardwareAsync();
  const enrolled = await LocalAuthentication.isEnrolledAsync();
  return hasHardware && enrolled;
}

export async function authenticateIfEnabled(): Promise<boolean> {
  if (!(await isBiometricEnabled())) return true;
  if (!(await biometricsAvailable())) return true;

  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: 'Desbloquea Velyeli',
    cancelLabel: 'Usar otro método',
    disableDeviceFallback: false,
  });
  return result.success;
}
