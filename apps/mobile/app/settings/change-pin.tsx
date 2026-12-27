import { useScreenContext } from '../../src/lib/useFocusedScreen.ts';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { CheckCircle, WarningCircle } from 'phosphor-react-native';
import { AccessibleButton, useFinSight } from '@finsight/accessibility-react-native';
import { TYPOGRAPHY } from '@finsight/design-system';
import { bankingSimulator, isCloudBackendActive } from '../../src/lib/bankingClient.ts';
import { ScreenShell } from '../../src/components/ScreenShell.tsx';
import { NumericKeypad } from '../../src/components/NumericKeypad.tsx';

export default function ChangePinScreen() {
  const router = useRouter();
  const { palette } = useFinSight();
  const [step, setStep] = useState<'current' | 'new' | 'done'>('current');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [error, setError] = useState('');

  useScreenContext({
    screenId: 'change_pin',
    title: 'Change Transaction PIN',
    summary: 'Verify your current 4-digit PIN and enter a new 4-digit PIN.',
    availableActions: ['Enter current PIN', 'Enter new PIN', 'Save PIN'],
    requiresAuth: true,
  });

  const handleNext = async () => {
    setError('');
    if (step === 'current') {
      try {
        if (!isCloudBackendActive()) {
          const ok = await bankingSimulator.verifyTransactionPin(currentPin);
          if (!ok) {
            setError('Current transaction PIN is incorrect.');
            setCurrentPin('');
            return;
          }
        } else if (!/^\d{4}$/.test(currentPin)) {
          setError('Enter your current 4-digit PIN.');
          return;
        }
        setStep('new');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to verify PIN');
      }
      return;
    }
    if (step === 'new') {
      try {
        await bankingSimulator.setupTransactionPin(newPin, currentPin);
        setCurrentPin('');
        setNewPin('');
        setStep('done');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not update transaction PIN.');
        setStep('current');
        setCurrentPin('');
      }
    }
  };

  return (
    <ScreenShell showAssistantBar={false}
      title={step === 'current' ? 'Verify current PIN' : step === 'new' ? 'Enter new PIN' : 'PIN updated'}
      subtitle={
        step === 'current'
          ? 'Enter your current 4-digit transaction PIN.'
          : step === 'new'
            ? 'Choose 4 new digits for simulated transfer authorisation.'
            : 'Your transaction PIN has been updated.'
      }
    >
      {step === 'done' ? (
        <View style={[styles.doneCard, { backgroundColor: palette.successBg }]} accessibilityLiveRegion="polite">
          <CheckCircle size={40} color={palette.successText} weight="fill" />
          <Text style={{ color: palette.successText, fontFamily: TYPOGRAPHY.uiBold, fontSize: 17 }}>
            New PIN active for this session
          </Text>
          <AccessibleButton label="Back to Security" onPress={() => router.back()} />
        </View>
      ) : (
        <>
          <View style={styles.pinRow}>
            {[0, 1, 2, 3].map((i) => {
              const val = step === 'current' ? currentPin : newPin;
              return (
                <View key={i} style={[styles.pinBox, { borderColor: palette.line }]}>
                  <Text style={{ color: palette.ink, fontSize: 28 }}>{val.length > i ? '•' : ''}</Text>
                </View>
              );
            })}
          </View>
          <NumericKeypad
            value={step === 'current' ? currentPin : newPin}
            onChange={step === 'current' ? setCurrentPin : setNewPin}
            secure
          />
          {error ? (
            <View style={[styles.errBox, { backgroundColor: palette.errorBg }]} accessibilityLiveRegion="assertive">
              <WarningCircle size={18} color={palette.errorText} />
              <Text style={{ color: palette.errorText, flex: 1 }}>{error}</Text>
            </View>
          ) : null}
          <AccessibleButton
            label={step === 'current' ? 'Verify PIN' : 'Save new PIN'}
            disabled={(step === 'current' ? currentPin.length : newPin.length) !== 4}
            onPress={handleNext}
          />
        </>
      )}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  pinRow: { flexDirection: 'row', justifyContent: 'center', gap: 14, marginVertical: 14 },
  pinBox: { width: 56, height: 60, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  errBox: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 10 },
  doneCard: { padding: 24, borderRadius: 12, alignItems: 'center', gap: 12 },
});
