import { Tabs } from 'expo-router';

import { Icon, type IconName } from '@/components/Icon';
import { useTheme } from '@/theme/useTheme';

const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'Mapa', icon: 'map' },
  { name: 'passport', title: 'Pasaporte', icon: 'passport' },
  { name: 'trips', title: 'Viajes', icon: 'bag-suitcase' },
  { name: 'friends', title: 'Amigos', icon: 'account-multiple' },
];

export default function TabsLayout() {
  const { colors } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopWidth: 0 },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      {TABS.map(({ name, title, icon }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title,
            tabBarIcon: ({ color, size }) => (
              <Icon name={icon} size={size} color={color as string} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
