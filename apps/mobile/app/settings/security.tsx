import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React, { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Fingerprint, Key, ShieldCheck } from 'phosphor-react-native';
import { AccessibleButton, useFinSight } from '@finsight/accessibility-react-native';
import { TOUCH_TARGETS, TYPOGRAPHY } from '@finsight/design-system';
import { bankingSimulator } from '../../src/lib/bankingClient.ts';
import { useAppStore } from '../../src/store/useAppStore.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';

export default function SecuritySettingsScreen() {
  const router = useRouter();
  const { palette } = useFinSight();
  const offline = useAppStore(s => s.isDemoSession);
  const biometricEnabled = useAppStore((s) => s.biometricEnabled);
  const simulateNextFailure = useAppStore((s) => s.simulateNextFailure);
  const setBiometricEnabled = useAppStore((s) => s.setBiometricEnabled);
  const setSimulateNextFailure = useAppStore((s) => s.setSimulateNextFailure);
  const [reconcileMsg, setReconcileMsg] = useState('');

  useScreenContext({
    screenId: 'security_settings',
    title: 'Security Settings',
    summary: offline
      ? 'Manage offline demo biometrics, simulated failures and reconciliation.'
      : 'Manage your transaction PIN and reconcile your simulated account.',
    availableActions: ['Change transaction PIN', 'Verify ledger reconciliation',
      ...(offline ? ['Toggle biometrics', 'Toggle simulated failure'] : [])],
  });

  return (
    <ScreenShell title="Security" subtitle="You authorise every transfer explicitly.">
      <View style={[styles.card, { backgroundColor: palette.soft }]}>
        <Fingerprint size={34} color={palette.brand} />
        <Text style={{ color: palette.ink, fontSize: 17, fontFamily: TYPOGRAPHY.uiBold }}>
          Snapshot-bound confirmation
        </Text>
        <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20, fontFamily: TYPOGRAPHY.uiRegular }}>
          Every transfer creates a single-use expiring confirmation snapshot. Changing recipient or amount invalidates prior confirmation.
        </Text>
      </View>

      {offline ? (
        <>
          <View style={[styles.row, { borderBottomColor: palette.line }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.ink, fontSize: 16, fontFamily: TYPOGRAPHY.uiBold }}>
                Biometric quick authorisation
              </Text>
              <Text style={{ color: palette.muted, fontSize: 13 }}>
                Use your phone’s biometric prompt for offline demo transfers
              </Text>
            </View>
            <Switch accessibilityLabel="Biometric quick authorisation" value={biometricEnabled} onValueChange={setBiometricEnabled} />
          </View>

          <View style={[styles.row, { borderBottomColor: palette.line }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.ink, fontSize: 16, fontFamily: TYPOGRAPHY.uiBold }}>
                Simulate next transfer failing
              </Text>
              <Text style={{ color: palette.muted, fontSize: 13 }}>
                Test failure recovery without debiting the balance
              </Text>
            </View>
            <Switch accessibilityLabel="Simulate next transfer failing" value={simulateNextFailure} onValueChange={setSimulateNextFailure} />
          </View>
        </>
      ) : (
        <Text style={{ color: palette.muted, fontFamily: TYPOGRAPHY.uiRegular }}>
          Registered transfers require your transaction PIN. Failure simulation and biometric approval are offline demo options.
        </Text>
      )}

      <AccessibleButton
        label="Change transaction PIN"
        variant="secondary"
        leftIcon={<Key size={18} color={palette.ink} />}
        onPress={() => router.push('/settings/change-pin')}
      />

      <AccessibleButton
        label="Run double-entry ledger reconciliation"
        variant="secondary"
        leftIcon={<ShieldCheck size={18} color={palette.ink} />}
        onPress={async () => {
          try {
            const rep = await bankingSimulator.reconcileActiveAccount();
            setReconcileMsg(
              rep.isBalanced
                ? `Balanced (${rep.mode})! Ledger verified (${rep.recordedLedgerKobo} kobo).`
                : 'Reconciliation discrepancy detected!',
            );
          } catch (err) {
            setReconcileMsg(err instanceof Error ? err.message : 'Unable to reconcile right now.');
          }
        }}
      />

      {reconcileMsg ? (
        <Text accessibilityLiveRegion="polite" style={{ color: palette.brand, fontFamily: TYPOGRAPHY.uiSemiBold }}>
          {reconcileMsg}
        </Text>
      ) : null}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  card: { padding: 18, borderRadius: 12, gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 1,
    minHeight: TOUCH_TARGETS.minControlHeight + 12,
    gap: 12,
  },
});

