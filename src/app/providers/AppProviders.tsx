import React, { useEffect } from 'react';
import { StatusBar } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import i18n from '../../i18n';
import { queryClient as defaultQueryClient } from '../../services/api/queryClient';
import { useAppStore } from '../../store';

export interface AppProvidersProps {
  children: React.ReactNode;
  /** Override for tests. */
  queryClient?: QueryClient;
}

export function AppProviders({
  children,
  queryClient = defaultQueryClient,
}: AppProvidersProps) {
  const language = useAppStore((s) => s.language);

  // Keep i18next in sync with the in-memory language preference.
  useEffect(() => {
    if (i18n.language !== language) {
      i18n.changeLanguage(language);
    }
  }, [language]);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <NavigationContainer>
          <StatusBar barStyle="dark-content" />
          {children}
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
