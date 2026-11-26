import { FinSightBankingSimulator } from '@finsight/banking-simulator';
import {
  EdgeFunctionLLMProvider,
  ExpoHapticsProvider,
  ExpoTTSProvider,
  NativeSpeechRecognitionProvider,
} from '@finsight/accessibility-react-native';
import { getEdgeFunctionUrl, supabase } from './supabase.ts';

const initialPreset = process.env.EXPO_PUBLIC_DEMO_PROFILE === 'acceptance' ? 'acceptance' : 'demo';

export const bankingSimulator = new FinSightBankingSimulator({
  preset: initialPreset,
  demoPin: '1234',
});

export const ttsProvider = new ExpoTTSProvider();
export const sttProvider = new NativeSpeechRecognitionProvider();
export const hapticsProvider = new ExpoHapticsProvider();

export const llmProvider = new EdgeFunctionLLMProvider({
  endpointUrl: getEdgeFunctionUrl('gemini-assistant'),
  getAccessToken: async () => {
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  },
});

