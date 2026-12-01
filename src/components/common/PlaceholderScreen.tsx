import React from 'react';
import { useTranslation } from 'react-i18next';
import { AppText } from './AppText';
import { PlaceholderBanner } from './PlaceholderBanner';
import { Screen } from '../layout/Screen';

export interface PlaceholderScreenProps {
  /** i18n key of the screen title, e.g. "tabs.home". */
  titleKey: string;
  children?: React.ReactNode;
}

/** Shared body for Phase 1 placeholder tab screens. */
export function PlaceholderScreen({ titleKey, children }: PlaceholderScreenProps) {
  const { t } = useTranslation();
  return (
    <Screen>
      <AppText variant="title" accessibilityRole="header">
        {t(titleKey)}
      </AppText>
      <PlaceholderBanner message={t('placeholder.notice')} />
      {children}
    </Screen>
  );
}
