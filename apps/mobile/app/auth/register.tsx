import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { WarningCircle } from 'phosphor-react-native';
import { AccessibleButton, useFinSight, useScreenContext } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

const registerSchema = z.object({
  fullName: z.string().min(2, 'Enter your full name (at least 2 characters).'),
  email: z.string().email('Enter a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
});

type RegisterForm = z.infer<typeof registerSchema>;

export default function RegisterScreen() {
  const router = useRouter();
  const { palette } = useFinSight();
  const signInUser = useAppStore((s) => s.signInUser);
  const [submitError, setSubmitError] = useState('');

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: '', email: '', password: '' },
  });

  useScreenContext({
    screenId: 'register',
    title: 'Create your FinSight account',
    summary: 'Enter your full name, email address, and password to set up your simulated profile.',
    availableActions: ['Enter full name', 'Enter email', 'Create password', 'Continue'],
  });

  const onSubmit = (data: RegisterForm) => {
    setSubmitError('');
    signInUser(data.fullName.trim(), data.email.trim());
    router.push('/auth/verify');
  };

  return (
    <ScreenShell
      title="Create your account"
      subtitle="Simulated onboarding preview. Never enter real banking passwords."
      showAssistantChip={false}
    >
      <View style={styles.field}>
        <Text style={[styles.label, { color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }]}>Full name</Text>
        <Controller
          control={control}
          name="fullName"
          render={({ field: { onChange, value } }) => (
            <TextInput
              value={value}
              onChangeText={onChange}
              placeholder="e.g. Simon Samuel"
              placeholderTextColor={palette.muted}
              accessibilityLabel="Full name"
              style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
            />
          )}
        />
        {errors.fullName ? (
          <Text accessibilityLiveRegion="polite" style={{ color: palette.errorText, fontSize: 13 }}>
            {errors.fullName.message}
          </Text>
        ) : null}
      </View>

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
              placeholder="you@example.com"
              placeholderTextColor={palette.muted}
              accessibilityLabel="Email address"
              style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
            />
          )}
        />
        {errors.email ? (
          <Text accessibilityLiveRegion="polite" style={{ color: palette.errorText, fontSize: 13 }}>
            {errors.email.message}
          </Text>
        ) : null}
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
              placeholder="At least 8 characters"
              placeholderTextColor={palette.muted}
              accessibilityLabel="Password"
              style={[styles.input, { color: palette.ink, borderColor: palette.line }]}
            />
          )}
        />
        {errors.password ? (
          <Text accessibilityLiveRegion="polite" style={{ color: palette.errorText, fontSize: 13 }}>
            {errors.password.message}
          </Text>
        ) : null}
      </View>

      {submitError ? (
        <View style={[styles.errBox, { backgroundColor: palette.errorBg }]}>
          <WarningCircle size={18} color={palette.errorText} />
          <Text style={{ color: palette.errorText }}>{submitError}</Text>
        </View>
      ) : null}

      <AccessibleButton label="Continue" onPress={handleSubmit(onSubmit)} />
      <AccessibleButton
        label="Already have an account? Sign in"
        variant="secondary"
        onPress={() => router.replace('/auth/login')}
      />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 14 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, minHeight: 52, fontSize: 16 },
  errBox: { flexDirection: 'row', gap: 8, padding: 12, borderRadius: 8, alignItems: 'center' },
});

