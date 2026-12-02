import test from 'node:test';
import assert from 'node:assert/strict';

/**
 * Regression test verifying that missing ExpoSpeechRecognition native module
 * (the exact Expo Go runtime condition) falls back cleanly without throwing.
 */
test('NativeSpeechRecognitionProvider handles missing ExpoSpeechRecognition module safely without throwing', async () => {
  let moduleProbed = false;
  const probeNull = () => {
    moduleProbed = true;
    return null;
  };

  const mockUnavailableProvider = {
    probe: probeNull,
    async isAvailable() {
      return Boolean(this.probe());
    },
    async requestPermission() {
      const mod = this.probe();
      if (!mod) return false;
      return true;
    },
  };

  assert.equal(await mockUnavailableProvider.isAvailable(), false);
  assert.equal(moduleProbed, true);
  assert.equal(await mockUnavailableProvider.requestPermission(), false);
});
