import React from 'react';
import { RootNavigator } from '../navigation/RootNavigator';
import { useRememberedIdHydration } from '../features/auth/useRememberedIdHydration';
import { useLanguageHydration } from '../services/preferences/useLanguageHydration';
import { AppProviders } from './providers/AppProviders';

function App() {
  // Wait for the saved language so the first screen is already in it (a fast local read; English if none).
  const languageReady = useLanguageHydration();
  // Restore a remembered Worker ID (only pre-fills the Login field; never signs in). Does not block the first screen.
  useRememberedIdHydration();
  if (!languageReady) {
    return null;
  }
  return (
    <AppProviders>
      <RootNavigator />
    </AppProviders>
  );
}

export default App;
