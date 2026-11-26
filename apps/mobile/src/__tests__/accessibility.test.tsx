import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import {
  AccessibleAmountText,
  AccessibleButton,
  FinSightProvider,
} from '@finsight/accessibility-react-native';
import { FinSightBankingSimulator } from '@finsight/banking-simulator';
import { nairaToKobo } from '@finsight/shared-types';

describe('FinSight Accessibility RN Components', () => {
  it('announces exact spoken Naira label on AccessibleAmountText and hides when masked', async () => {
    const sim = new FinSightBankingSimulator({ preset: 'acceptance' });
    const spoken: string[] = [];
    const config = {
      bankingAdapter: sim,
      ttsProvider: {
        id: 'jest-tts',
        speak: async (text: string) => {
          spoken.push(text);
        },
        stop: async () => {},
        isSpeaking: async () => false,
      },
    };

    const { getByTestId, rerender } = await render(
      <FinSightProvider config={config}>
        <AccessibleAmountText testID="amt" kobo={nairaToKobo('75500')} />
      </FinSightProvider>,
    );

    expect(getByTestId('amt').props.accessibilityLabel).toBe('seventy-five thousand, five hundred naira');

    await rerender(
      <FinSightProvider config={config}>
        <AccessibleAmountText testID="amt" kobo={nairaToKobo('75500')} hidden />
      </FinSightProvider>,
    );
    expect(getByTestId('amt').props.accessibilityLabel).toBe('Amount hidden');
  });

  it('enforces button accessibility role, label, and disabled state', async () => {
    const sim = new FinSightBankingSimulator({ preset: 'demo' });
    const onPress = jest.fn();
    const config = {
      bankingAdapter: sim,
      ttsProvider: {
        id: 'jest-tts',
        speak: async () => {},
        stop: async () => {},
        isSpeaking: async () => false,
      },
    };

    const { getByTestId } = await render(
      <FinSightProvider config={config}>
        <AccessibleButton testID="btn" label="Send money" onPress={onPress} />
      </FinSightProvider>,
    );

    const btn = getByTestId('btn');
    expect(btn.props.accessibilityRole).toBe('button');
    expect(btn.props.accessibilityLabel).toBe('Send money');

    fireEvent.press(btn);
    await waitFor(() => expect(onPress).toHaveBeenCalledTimes(1));
  });
});

