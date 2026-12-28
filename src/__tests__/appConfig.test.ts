import app from '../../app.json';

const evaluate = jest.requireActual<
  (context: { config: unknown }) => {
    android: { blockedPermissions?: string[] };
    plugins: unknown[];
  }
>('../../app.config.js');

const configOf = (variant?: string) => {
  const previous = process.env.APP_VARIANT;
  if (variant) process.env.APP_VARIANT = variant;
  else delete process.env.APP_VARIANT;
  try {
    return evaluate({ config: app.expo });
  } finally {
    if (previous === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = previous;
  }
};

const blocked = (variant?: string) => configOf(variant).android.blockedPermissions ?? [];

const STORAGE = [
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.WRITE_EXTERNAL_STORAGE',
];
const OVERLAY = 'android.permission.SYSTEM_ALERT_WINDOW';

it('la app normal no pide el almacenamiento ni mostrarse sobre otras apps', () => {
  expect([...blocked()].sort()).toEqual([...STORAGE, OVERLAY].sort());
});

it('la de desarrollo solo conserva mostrarse sobre otras, para sus avisos', () => {
  expect([...blocked('development')].sort()).toEqual([...STORAGE].sort());
});

it('solo la app normal deja fuera los procesadores de los emuladores', () => {
  const architectures = (variant?: string) =>
    configOf(variant).plugins.find(
      (plugin) => (plugin as unknown[])[0] === 'expo-build-properties',
    );
  expect(architectures()).toEqual([
    'expo-build-properties',
    { android: { buildArchs: ['armeabi-v7a', 'arm64-v8a'] } },
  ]);
  expect(architectures('development')).toBeUndefined();
});
