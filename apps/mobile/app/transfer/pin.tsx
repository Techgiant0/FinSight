import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as LocalAuthentication from 'expo-local-authentication';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Fingerprint, WarningCircle } from 'phosphor-react-native';
import {
  AccessibleButton,
  useFinSight,
} from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { FinSightError, formatNaira, koboToSpokenNaira } from '@finsight/shared-types';
import { refreshAccount } from '../../src/lib/accountSync.ts';
import { bankingSimulator, isCloudBackendActive } from '../../src/lib/bankingClient.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';
import { NumericKeypad } from '../../src/components/NumericKeypad.tsx';

export default function PinAuthoriseScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { sdk, palette } = useFinSight();
  const cloud = isCloudBackendActive();

  const preview = useAppStore((s) => s.transferDraft.preview);
  const saveBeneficiary = useAppStore((s) => s.transferDraft.saveBeneficiary);
  const biometricEnabled = useAppStore((s) => s.biometricEnabled);
  const setLastResult = useAppStore((s) => s.setLastResult);
  const setLastFailureReason = useAppStore((s) => s.setLastFailureReason);
  const pushNotification = useAppStore((s) => s.pushNotification);

  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [needsPin, setNeedsPin] = useState(false);

  // One stable idempotency key per confirmation session prevents double debits on retries/double-taps
  const idempotencyKey = useMemo(
    () => `idem_${preview?.confirmationSessionId ?? Date.now()}`,
    [preview?.confirmationSessionId],
  );

  useScreenContext({
    screenId: 'transfer_pin',
    title: 'Authorise Transfer',
    summary: cloud ? 'Enter your 4-digit transaction PIN.' : 'Enter your 4-digit PIN to authorise the simulated transfer.',
    availableActions: ['Enter 4-digit PIN', 'Authorise transfer', 'Cancel transfer'],
    nextStepHint: 'Use the secure on-screen keypad to enter your 4-digit PIN (never speak your PIN aloud), then tap Authorise transfer.',
    validationError: error,
    requiresAuth: true,
  });

  if (!preview) {
    return (
      <ScreenShell showAssistantBar={false} title="Authorise transfer" subtitle="No pending transfer confirmation.">
        <AccessibleButton label="Back home" onPress={() => router.replace('/(tabs)')} />
      </ScreenShell>
    );
  }

  const executeWithProof = async (method: 'pin' | 'biometric_plus_session', pinValue?: string) => {
    if (isProcessing) return;
    const sessionRevision = useAppStore.getState().sessionRevision;
    setIsProcessing(true);
    setError('');
    try {
      const result = await bankingSimulator.executeTransfer({
        confirmationSessionId: preview.confirmationSessionId,
        snapshotHash: preview.snapshotHash,
        idempotencyKey,
        correlationId: `corr_${Date.now()}`,
        saveBeneficiary,
        authorization:
          method === 'pin'
            ? { method: 'pin', pin: pinValue }
            : { method: 'biometric_plus_session', sessionChallengeToken: `bio_sess_${Date.now()}` },
      });

      if (useAppStore.getState().sessionRevision !== sessionRevision) return;
      void Promise.allSettled([
        refreshAccount(queryClient),
        queryClient.invalidateQueries({ queryKey: ['beneficiaries'] }),
        sdk.coordinator.triggerHaptic('completed'),
        sdk.coordinator.announce({
          text: `Transfer successful. ${koboToSpokenNaira(result.transaction.amountKobo)} sent to ${result.transaction.counterpartyName}. Your new balance is ${koboToSpokenNaira(result.updatedBalance.availableBalanceKobo)}.`,
          priority: 'interrupt',
          containsSensitiveInfo: true,
        }),
      ]);
      if (!cloud) pushNotification({
        category: 'outgoing',
        transactionId: result.transaction.id,
        title: `Sent ${formatNaira(result.transaction.amountKobo)}`,
        body: `Transfer to ${result.transaction.counterpartyName} succeeded (${result.transaction.reference}).`,
      });
      setLastResult(result);
      setLastFailureReason(null);
      router.replace('/transfer/outcome?status=success');
    } catch (err) {
      if (useAppStore.getState().sessionRevision !== sessionRevision) return;
      void sdk.coordinator.triggerHaptic('error').catch(() => {});
      if (err instanceof FinSightError && err.code === 'PIN_NOT_CONFIGURED') {
        setPin('');
        setNeedsPin(true);
        setError('Set a transaction PIN, then review your transfer again.');
        return;
      }
      if (err instanceof FinSightError && err.code === 'PIN_INVALID') {
        setError('Incorrect transaction PIN. No money was debited.');
        setPin('');
        setIsProcessing(false);
        return;
      }
      if (err instanceof FinSightError && err.code === 'NETWORK_TIMEOUT') {
        setError(err.userMessage);
        setPin('');
        return;
      }
      if (!cloud && err instanceof FinSightError && err.code === 'INTERNAL_ERROR' && err.details?.transaction) {
        useAppStore.getState().setSimulateNextFailure(false);
        void refreshAccount(queryClient);
      }
      const msg = err instanceof FinSightError ? err.userMessage : err instanceof Error ? err.message : 'Transfer could not be completed.';
      setLastFailureReason(msg);
      if (!cloud) pushNotification({
        category: 'failed',
        title: 'Transfer not completed',
        body: msg,
      });
      router.replace('/transfer/outcome?status=failed');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleBiometric = async () => {
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !isEnrolled) {
        setError('Biometrics not available or not enrolled on this device. Enter your 4-digit PIN instead.');
        return;
      }
      const bio = await LocalAuthentication.authenticateAsync({
        promptMessage: `Authorise ${formatNaira(preview.totalDebitKobo)} to ${preview.recipientName}`,
        cancelLabel: 'Use PIN instead',
      });
      if (bio.success) {
        await executeWithProof('biometric_plus_session');
      } else {
        setError('Biometric verification cancelled. Enter your 4-digit PIN instead.');
      }
    } catch {
      setError('Biometric authentication is unavailable here. Enter your 4-digit PIN instead.');
    }
  };

  return (
    <ScreenShell showAssistantBar={false}
      title="Authorise transfer"
      subtitle="Enter your 4-digit transaction PIN using the keypad. Keep it private."
      footer={
        <View style={styles.footerActions}>
          {needsPin ? (
            <AccessibleButton label="Set transaction PIN" onPress={() => router.replace('/auth/pin-setup')} />
          ) : (
            <AccessibleButton
              label={isProcessing ? 'Processing transfer…' : 'Authorise transfer'}
              disabled={pin.length !== 4 || isProcessing}
              onPress={() => executeWithProof('pin', pin)}
              rightIcon={<ArrowRight size={20} color={palette.onBrand} weight="bold" />}
            />
          )}
          {biometricEnabled && !cloud ? (
            <AccessibleButton
              label="Authorise with biometrics"
              variant="secondary"
              disabled={isProcessing}
              onPress={handleBiometric}
              leftIcon={<Fingerprint size={20} color={palette.ink} />}
            />
          ) : null}
          <AccessibleButton
            label="Cancel transfer"
            variant="secondary"
            disabled={isProcessing}
            onPress={async () => {
              await bankingSimulator.invalidateConfirmation(preview.confirmationSessionId);
              router.replace('/(tabs)');
            }}
          />
        </View>
      }
    >
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 4, now: pin.length }}
        accessibilityLiveRegion="polite"
        accessibilityLabel={`${pin.length} of 4 PIN digits entered`}
        style={styles.pinRow}
      >
        {[0, 1, 2, 3].map((i) => (
          <View
            key={i}
            style={[
              styles.pinBox,
              {
                borderColor: pin.length === i ? palette.brand : palette.line,
                borderWidth: palette.highContrast || pin.length === i ? 2 : 1,
              },
            ]}
          >
            <Text style={[styles.pinDot, { color: palette.ink }]}>{pin.length > i ? '•' : ''}</Text>
          </View>
        ))}
      </View>

      {isProcessing ? (
        <View style={styles.processingBox} accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={palette.brand} />
          <Text style={{ color: palette.ink, fontFamily: TYPOGRAPHY.uiMedium }}>
            Processing simulated transfer atomically…
          </Text>
        </View>
      ) : (
        <NumericKeypad value={pin} onChange={setPin} secure />
      )}

      {error ? (
        <View accessibilityLiveRegion="assertive" style={[styles.errorBox, { backgroundColor: palette.errorBg }]}>
          <WarningCircle size={20} color={palette.errorText} />
          <Text style={{ color: palette.errorText, fontFamily: TYPOGRAPHY.uiMedium, flex: 1 }}>{error}</Text>
        </View>
      ) : null}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  pinRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 14,
    marginVertical: 16,
  },
  pinBox: {
    width: 56,
    height: 62,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinDot: { fontSize: 32 },
  processingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 24,
  },
  footerActions: { gap: 10 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 14,
    borderRadius: 10,
  },
});

