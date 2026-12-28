import React from 'react';
import { AppState } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';
import { PaymentAnnouncements } from '../components/PaymentAnnouncements.tsx';

let mockPath = '/';
let mockActive = false;
let mockDetails = false;
let mockNotices: Array<{ category: string; transactionId: string; isRead: boolean }> = [];
const mockAnnounce = jest.fn(async () => {});
const mockLookup = jest.fn(async (id: string) => ({
  id, direction: 'credit', state: 'successful', counterpartyName: 'Bola', amountKobo: 1500000n,
}));
const mockState = { sessionRevision: 1, isDemoSession: false, notifications: [] };
const mockSdk = {
  getScreenContext: () => ({ requiresAuth: mockPath.includes('pin') }),
  voiceStateMachine: { getState: () => mockActive ? 'listening' : 'idle' },
  coordinator: { announce: mockAnnounce },
};
jest.mock('expo-router', () => ({ usePathname: () => mockPath }));
jest.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: mockNotices }) }));
jest.mock('../store/useAppStore.ts', () => ({
  useAppStore: Object.assign((select: (s: typeof mockState) => unknown) => select(mockState), {
    getState: () => mockState,
  }),
}));
jest.mock('../lib/bankingClient.ts', () => ({
  bankingSimulator: { getTransactionStatus: (id: string) => mockLookup(id) },
  ttsProvider: { isSpeaking: async () => false },
}));
jest.mock('@finsight/accessibility-react-native', () => ({
  useFinSight: () => ({
    sdk: mockSdk, preferences: { speakSensitiveInfo: mockDetails },
    isConversationActive: mockActive, voiceState: mockActive ? 'listening' : 'idle',
  }),
}));

test('a new credit waits through PIN and conversation, speaks once privately, and honours opt-in', async () => {
  const before = AppState.currentState;
  AppState.currentState = 'active';
  try {
    const item = { category: 'incoming', transactionId: 'first', isRead: false };
    mockNotices = [item];
    const view = await render(<PaymentAnnouncements />);
    mockPath = '/transfer/pin';
    mockNotices = [{ ...item, transactionId: 'second' }, item];
    await view.rerender(<PaymentAnnouncements />);
    await new Promise(resolve => setTimeout(resolve, 600));
    mockPath = '/';
    mockActive = true;
    await view.rerender(<PaymentAnnouncements />);
    await new Promise(resolve => setTimeout(resolve, 600));
    expect(mockLookup).not.toHaveBeenCalled();
    mockActive = false;
    await view.rerender(<PaymentAnnouncements />);
    await waitFor(() => expect(mockAnnounce).toHaveBeenCalledTimes(1), {timeout: 1800});
    expect(mockAnnounce).toHaveBeenCalledWith(expect.objectContaining({text: 'Payment received.'}));
    mockNotices = [{...item, transactionId: 'third'}, ...mockNotices];
    mockDetails = true;
    await view.rerender(<PaymentAnnouncements />);
    await waitFor(() => expect(mockAnnounce).toHaveBeenCalledTimes(2), {timeout: 1800});
    expect(mockAnnounce).toHaveBeenLastCalledWith(expect.objectContaining({
      text: expect.stringMatching(/fifteen thousand naira from Bola/i), containsSensitiveInfo: true,
    }));
    expect(mockLookup.mock.calls).toEqual([['second'], ['third']]);
  } finally {
    AppState.currentState = before;
  }
}, 8000);
