import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { Suspense } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { DATABASE_NAME, migrateDatabase } from '@/db/schema';
import { AccountProvider } from '@/store/account';
import { CountryStatusProvider } from '@/store/countryStatus';
import { PreferencesProvider } from '@/store/preferences';
import { TripsProvider } from '@/store/trips';
import { UpdatesProvider } from '@/store/updates';
import { useTheme } from '@/theme/useTheme';

function LoadingScreen() {
  const { colors } = useTheme();
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.background,
      }}
    >
      <ActivityIndicator color={colors.accent} />
    </View>
  );
}

function Navigation() {
  const { colors, isDark } = useTheme();
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="places" options={{ presentation: 'modal' }} />
        <Stack.Screen name="trip" options={{ presentation: 'modal' }} />
        <Stack.Screen name="trip-stats" />
        <Stack.Screen name="stamps" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="account" />
      </Stack>
    </>
  );
}

// `SQLiteProvider` abre (y migra, ver src/db/schema.ts) la base de datos local antes de
// renderizar nada; `CountryStatusProvider` y `TripsProvider` cargan lo guardado y lo exponen al resto.
export default function RootLayout() {
  return (
    <PreferencesProvider>
      <Suspense fallback={<LoadingScreen />}>
        <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDatabase} useSuspense>
          <CountryStatusProvider>
            <TripsProvider>
              <AccountProvider>
                <UpdatesProvider>
                  <Navigation />
                </UpdatesProvider>
              </AccountProvider>
            </TripsProvider>
          </CountryStatusProvider>
        </SQLiteProvider>
      </Suspense>
    </PreferencesProvider>
  );
}
