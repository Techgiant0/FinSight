import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, Microphone } from 'phosphor-react-native';
import { useFinSight } from '@finsight/accessibility-react-native';
import { SPACING, TOUCH_TARGETS, TYPOGRAPHY, getScaledFontSizes } from '@finsight/design-system';

interface ScreenShellProps {
  title?: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  showAssistantChip?: boolean;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  scrollable?: boolean;
  contentStyle?: ViewStyle;
}

export function ScreenShell({
  title,
  subtitle,
  showBack = true,
  onBack,
  showAssistantChip = true,
  rightSlot,
  children,
  footer,
  scrollable = true,
  contentStyle,
}: ScreenShellProps) {
  const router = useRouter();
  const { palette, preferences } = useFinSight();
  const sizes = getScaledFontSizes(preferences);

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  const Body = (
    <View style={[styles.body, contentStyle]}>
      {title ? (
        <View style={styles.headingBlock}>
          <Text
            accessibilityRole="header"
            style={[
              styles.h1,
              {
                color: palette.ink,
                fontSize: sizes.h1,
                fontFamily: TYPOGRAPHY.uiBold,
              },
            ]}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              style={[
                styles.sub,
                {
                  color: palette.muted,
                  fontSize: sizes.sub,
                  fontFamily: TYPOGRAPHY.uiRegular,
                },
              ]}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
      ) : null}
      {children}
    </View>
  );

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.paper }]} edges={['top', 'left', 'right']}>
      <View style={styles.toolbar}>
        {showBack ? (
          <Pressable
            onPress={handleBack}
            accessible
            accessibilityRole="button"
            accessibilityLabel="Back"
            accessibilityHint="Return to previous screen"
            style={styles.backBtn}
          >
            <ArrowLeft size={22} color={palette.ink} weight="regular" />
            <Text style={[styles.backText, { color: palette.ink, fontSize: sizes.label, fontFamily: TYPOGRAPHY.uiMedium }]}>
              Back
            </Text>
          </Pressable>
        ) : (
          <View />
        )}

        <View style={styles.toolbarRight}>
          {rightSlot}
          <View style={[styles.demoPill, { backgroundColor: palette.demoBadgeBg }]}>
            <Text style={[styles.demoText, { color: palette.demoBadgeText, fontFamily: TYPOGRAPHY.uiSemiBold }]}>
              Demo account
            </Text>
          </View>
          {showAssistantChip ? (
            <Pressable
              onPress={() => router.push('/assistant')}
              accessible
              accessibilityRole="button"
              accessibilityLabel="Talk to FinSight assistant"
              accessibilityHint="Opens voice and text financial assistant"
              style={[styles.assistantChip, { backgroundColor: palette.accent }]}
            >
              <Microphone size={18} color={palette.onAccent} weight="fill" />
            </Pressable>
          ) : null}
        </View>
      </View>

      {scrollable ? (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {Body}
        </ScrollView>
      ) : (
        <View style={[styles.flex, styles.scrollContent]}>{Body}</View>
      )}

      {footer ? (
        <View style={[styles.footer, { backgroundColor: palette.paper, borderTopColor: palette.line }]}>
          {footer}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xs,
    minHeight: TOUCH_TARGETS.minControlHeight,
  },
  toolbarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: TOUCH_TARGETS.minControlHeight,
    minWidth: TOUCH_TARGETS.minControlHeight,
    paddingRight: 8,
  },
  backText: {
    fontWeight: '500',
  },
  demoPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  demoText: {
    fontSize: 11,
  },
  assistantChip: {
    width: TOUCH_TARGETS.minControlHeight,
    height: TOUCH_TARGETS.minControlHeight,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: 28,
  },
  body: {
    gap: 16,
    paddingTop: 8,
  },
  headingBlock: {
    gap: 6,
  },
  h1: {
    letterSpacing: -1.1,
    lineHeight: 34,
  },
  sub: {
    lineHeight: 22,
  },
  footer: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: 14,
    borderTopWidth: 1,
    gap: 10,
  },
});

