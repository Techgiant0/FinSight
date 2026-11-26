import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HUMAN_RHYTHM_LIGHT,
  OCEAN_RHYTHM_DARK,
  TOUCH_TARGETS,
  getScaledFontSizes,
  resolveThemePalette,
} from './tokens.ts';

test('design system preserves Tidal Ledger tokens and 48dp touch minimums', () => {
  assert.equal(HUMAN_RHYTHM_LIGHT.paper, '#FBF7EF');
  assert.equal(HUMAN_RHYTHM_LIGHT.brand, '#073B3A');
  assert.equal(HUMAN_RHYTHM_LIGHT.accent, '#F4B183');
  assert.equal(OCEAN_RHYTHM_DARK.paper, '#121A1E');
  assert.equal(OCEAN_RHYTHM_DARK.brand, '#6CDED1');
  assert.ok(TOUCH_TARGETS.minControlHeight >= 48);
  assert.equal(TOUCH_TARGETS.primaryButtonHeight, 55);
});

test('high-contrast and low-vision scaling produce distinct accessible values', () => {
  const hcLight = resolveThemePalette({ isDark: false, highContrast: true });
  assert.equal(hcLight.paper, '#FFFFFF');
  assert.equal(hcLight.line, '#172C2C');

  const scaled = getScaledFontSizes({ fontScale: 1.2, interactionMode: 'low_vision' });
  assert.ok(scaled.body >= 20);
});

