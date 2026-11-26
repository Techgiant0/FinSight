import { Redirect } from 'expo-router';
import { useAppStore } from '../src/store/useAppStore.ts';

export default function IndexGate() {
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  return <Redirect href={isAuthenticated ? '/(tabs)' : '/welcome'} />;
}

