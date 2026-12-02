import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as LocalAuthentication from 'expo-local-authentication';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Fingerprint } from 'phosphor-react-native';
import { AccessibleButton, useFinSight, useScreenContext } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { isSupabaseConfigured, supabase } from '../../src/lib/supabase.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address.'),
  password: z.string().min(4, 'Enter your password.'),
});

type LoginForm = z.infer<typeof loginSchema>;

export default function LoginScreen() {
  const router = useRouter();
  const { palette } = useFinSight();
  const enterDemoAccount = useAppStore((s) => s.enterDemoAccount);
  const signInUser = useAppStore((s) => s.signInUser);
  const [bioMsg, setBioMsg] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: 'simon@finsight.demo', password: '' },
  });

  useScreenContext({
    screenId: 'login',
    title: 'Welcome back',
    summary: 'Sign in with email and password, use biometrics, or enter the demo account.',
    availableActions: ['Sign in', 'Use biometrics', 'Forgot password', 'Explore demo'],
    requiresAuth: true,
  });

  const handleBiometricLogin = async () => {
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !isEnrolled) {
        setBioMsg('Biometric authentication is not available or not enrolled on this device. Use your password or demo access.');
        return;
      }
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Sign in to FinSight Demo',
        cancelLabel: 'Use password',
      });
      if (res.success) {
        enterDemoAccount('demo');
        router.replace('/(tabs)');
      } else {
        setBioMsg('Biometric verification did not complete. Use your password or demo access.');
      }
    } catch {
      setBioMsg('Biometric verification is unavailable on this device. Use your password or demo access.');
    }
  };

  return (
    <ScreenShell showAssistantBar={false} title="Welcome back" subtitle="Sign in without visual CAPTCHA barriers.">
      <View style={styles.field}>
        <Text style={[styles.label, { color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }]}>Email address</Text>
        <Controller
          control={control}
          name="email"
          render={({ field: { onChange, value } }) => (
            <TextInput
              value={value}
              onChangeText={onChange}
              keyboardType="email-address"
              autoCapitalize="none"
              accessibilityLabel="Email address"
              style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
            />
          )}
        />
        {errors.email ? <Text style={{ color: palette.errorText }}>{errors.email.message}</Text> : null}
      </View>

      <View style={styles.field}>
        <Text style={[styles.label, { color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }]}>Password</Text>
        <Controller
          control={control}
          name="password"
          render={({ field: { onChange, value } }) => (
            <TextInput
              value={value}
              onChangeText={onChange}
              secureTextEntry
              placeholder="Enter password"
              placeholderTextColor={palette.muted}
              accessibilityLabel="Password"
              style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
            />
          )}
        />
        {errors.password ? <Text style={{ color: palette.errorText }}>{errors.password.message}</Text> : null}
      </View>

      {bioMsg ? <Text accessibilityLiveRegion="polite" style={{ color: palette.errorText }}>{bioMsg}</Text> : null}

      <AccessibleButton
        label={signingIn ? 'Signing in…' : 'Sign in'}
        disabled={signingIn}
        onPress={handleSubmit(async (d) => {
          setBioMsg('');
          if (isSupabaseConfigured() && supabase) {
            setSigningIn(true);
            try {
              const { data, error } = await supabase.auth.signInWithPassword({
                email: d.email.trim().toLowerCase(),
                password: d.password,
              });
              if (error?.code === 'email_not_confirmed') {
                router.push({ pathname: '/auth/verify', params: { email: d.email.trim().toLowerCase() } });
                return;
              }
              if (error || !data.user) {
                setBioMsg(error?.message ?? 'Invalid email or password.');
                return;
              }
              const name = String(data.user.user_metadata?.full_name ?? data.user.email?.split('@')[0] ?? 'FinSight User');
              signInUser(name, data.user.email ?? d.email, true);
              router.replace('/(tabs)');
              return;
            } catch (err) {
              setBioMsg(err instanceof Error ? err.message : 'Unable to reach Supabase authentication.');
              return;
            } finally {
              setSigningIn(false);
            }
          }
          signInUser('Simon Samuel', d.email, false);
          router.replace('/(tabs)');
        })}
      />
      <AccessibleButton
        label="Sign in with biometrics"
        variant="secondary"
        leftIcon={<Fingerprint size={20} color={palette.ink} />}
        onPress={handleBiometricLogin}
      />
      <AccessibleButton
        label="Forgot password"
        variant="ghost"
        onPress={() => router.push('/auth/forgot-password')}
      />
      <AccessibleButton
        label="Continue with Demo Account (₦128,450.00)"
        variant="accent"
        onPress={() => {
          enterDemoAccount('demo');
          router.replace('/(tabs)');
        }}
      />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 14 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 52, fontSize: 16 },
});

