import { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { ScreenHeader } from '@/components/ScreenHeader';
import { checkServer, hostOf, parseServerUrl, ServerError } from '@/features/sync/server';
import { useAccount } from '@/store/account';
import { makeStyles, useTheme } from '@/theme/useTheme';

const MIN_PASSWORD = 10;

const ERRORS: Record<string, string> = {
  invalid_url: 'Esa dirección no es válida.',
  https_required:
    'La dirección tiene que empezar por https://. Sin eso, la contraseña iría sin proteger.',
  offline: 'El servidor no responde. Comprueba la dirección y la conexión.',
  not_volta: 'En esa dirección no hay un servidor de Volta.',
  app_outdated: 'El servidor es más nuevo que la app. Actualiza la app.',
  server_outdated: 'El servidor es más antiguo que la app. Avisa a quien lo administra.',
  wrong_credentials: 'El usuario o la contraseña no son correctos.',
  too_many_attempts: 'Demasiados intentos. Espera 15 minutos.',
  busy: 'El servidor está ocupado. Inténtalo dentro de un momento.',
  invalid_invitation: 'La invitación no existe, ya se ha usado o ha caducado.',
  invalid_username:
    'El usuario debe tener entre 3 y 30 caracteres: letras sin acentos, números, puntos o guiones.',
  username_taken: 'Ese nombre de usuario ya está cogido.',
  invalid_password: `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`,
  weak_password:
    'Esa contraseña es fácil de adivinar. Usa varias palabras y no incluyas tu nombre de usuario.',
  last_admin: 'Eres el único administrador del servidor. Antes tiene que haber otro.',
  signed_out: 'Se ha cerrado la sesión. Vuelve a entrar.',
};

const errorText = (error: unknown): string =>
  (error instanceof ServerError && ERRORS[error.code]) || 'Algo ha fallado. Inténtalo de nuevo.';

interface ButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  kind?: 'primary' | 'plain';
}

function Button({ label, onPress, disabled = false, kind = 'primary' }: ButtonProps) {
  const styles = useStyles();
  return (
    <Pressable
      style={[styles.button, kind === 'primary' && styles.primary, disabled && styles.dimmed]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
    >
      <Text style={[styles.buttonLabel, kind === 'primary' && styles.primaryLabel]}>{label}</Text>
    </Pressable>
  );
}

function Field({ label, ...props }: { label: string } & TextInputProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);
  const secret = props.secureTextEntry === true;
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={label}
          {...props}
          secureTextEntry={secret && !visible}
        />
        {secret && (
          <Pressable
            style={styles.eye}
            onPress={() => setVisible(!visible)}
            accessibilityRole="button"
            accessibilityLabel={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          >
            <Icon name={visible ? 'eye-off-outline' : 'eye-outline'} color={colors.textMuted} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

interface StepProps {
  busy: boolean;
  /** Ejecuta la acción y, si falla, lo explica. */
  run: (action: () => Promise<void>, failure: string) => Promise<void>;
}

function Connect({ busy, run, onConnect }: StepProps & { onConnect: (url: string) => void }) {
  const styles = useStyles();
  const { lastUrl, expired } = useAccount();
  const [address, setAddress] = useState(hostOf(lastUrl));
  const connect = () =>
    run(async () => {
      const url = parseServerUrl(address);
      await checkServer(url);
      onConnect(url);
    }, 'No se pudo conectar');
  return (
    <>
      {expired && (
        <Text style={styles.notice}>
          El servidor ha cerrado tu sesión. Vuelve a entrar para seguir sincronizando; en el móvil
          no se ha perdido nada.
        </Text>
      )}
      <Text style={styles.text}>
        Conecta la app a un servidor de Volta para guardar tus lugares y viajes también fuera del
        móvil y tenerlos en todos tus dispositivos. Es opcional: sin servidor la app funciona igual.
      </Text>
      <Field
        label="Dirección del servidor"
        value={address}
        onChangeText={setAddress}
        placeholder="volta.ejemplo.com"
        keyboardType="url"
        onSubmitEditing={connect}
      />
      <Button label="Conectar" onPress={connect} disabled={busy || !address.trim()} />
    </>
  );
}

function SignIn({ url, busy, run, onBack }: StepProps & { url: string; onBack: () => void }) {
  const styles = useStyles();
  const { login, register } = useAccount();
  const [isNew, setIsNew] = useState(false);
  const [code, setCode] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const ready = username.trim() && password && (!isNew || code.trim());

  return (
    <>
      <Text style={styles.title}>{hostOf(url)}</Text>
      <View style={styles.tabs}>
        {[false, true].map((option) => (
          <Pressable
            key={String(option)}
            style={[styles.tab, option === isNew && styles.tabSelected]}
            onPress={() => setIsNew(option)}
            accessibilityRole="tab"
            accessibilityState={{ selected: option === isNew }}
          >
            <Text style={[styles.tabLabel, option === isNew && styles.tabLabelSelected]}>
              {option ? 'Tengo una invitación' : 'Ya tengo cuenta'}
            </Text>
          </Pressable>
        ))}
      </View>
      {isNew && <Field label="Código de invitación" value={code} onChangeText={setCode} />}
      <Field
        label="Usuario"
        value={username}
        onChangeText={setUsername}
        autoComplete={isNew ? 'username-new' : 'username'}
      />
      <Field
        label="Contraseña"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete={isNew ? 'new-password' : 'current-password'}
      />
      <Text style={styles.muted}>
        {isNew && `Elige una contraseña de ${MIN_PASSWORD} caracteres o más. `}
        Tus lugares y viajes se guardarán en {hostOf(url)}. La persona que administra este servidor
        puede acceder a ellos.
      </Text>
      {isNew ? (
        <Button
          label="Crear cuenta"
          onPress={() =>
            run(() => register(url, code.trim(), username, password), 'No se pudo crear la cuenta')
          }
          disabled={busy || !ready}
        />
      ) : (
        <Button
          label="Entrar"
          onPress={() => run(() => login(url, username, password), 'No se pudo entrar')}
          disabled={busy || !ready}
        />
      )}
      <Button kind="plain" label="Usar otro servidor" onPress={onBack} disabled={busy} />
    </>
  );
}

function ChangePassword({ busy, run, onDone }: StepProps & { onDone: () => void }) {
  const styles = useStyles();
  const { changePassword } = useAccount();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const save = () =>
    run(async () => {
      await changePassword(current, next);
      onDone();
      Alert.alert('Contraseña cambiada', 'En tus otros móviles tendrás que volver a entrar.');
    }, 'No se pudo cambiar la contraseña');
  return (
    <>
      <Text style={styles.title}>Cambiar contraseña</Text>
      <Field label="Contraseña actual" value={current} onChangeText={setCurrent} secureTextEntry />
      <Field label="Contraseña nueva" value={next} onChangeText={setNext} secureTextEntry />
      <Button
        label="Cambiar contraseña"
        onPress={save}
        disabled={busy || !current || next.length < MIN_PASSWORD}
      />
      <Button kind="plain" label="Cancelar" onPress={onDone} disabled={busy} />
    </>
  );
}

function DeleteAccount({ busy, run, onDone }: StepProps & { onDone: () => void }) {
  const styles = useStyles();
  const { deleteAccount } = useAccount();
  const [password, setPassword] = useState('');
  return (
    <>
      <Text style={styles.title}>Eliminar cuenta</Text>
      <Text style={styles.text}>
        Se borran la cuenta y todo lo que tiene guardado en el servidor, y no se puede deshacer. Lo
        que hay en este móvil se queda.
      </Text>
      <Field label="Contraseña" value={password} onChangeText={setPassword} secureTextEntry />
      <Button
        label="Eliminar definitivamente"
        onPress={() => run(() => deleteAccount(password), 'No se pudo eliminar la cuenta')}
        disabled={busy || !password}
      />
      <Button kind="plain" label="Cancelar" onPress={onDone} disabled={busy} />
    </>
  );
}

function SignedIn({ busy, run }: StepProps) {
  const styles = useStyles();
  const { session, syncing, lastSync, syncFailed, sync, logout } = useAccount();
  const [view, setView] = useState<'main' | 'password' | 'delete'>('main');
  const showMain = () => setView('main');
  if (!session) return null;
  if (view === 'password') return <ChangePassword busy={busy} run={run} onDone={showMain} />;
  if (view === 'delete') return <DeleteAccount busy={busy} run={run} onDone={showMain} />;

  let state = 'Todavía no se ha sincronizado';
  if (syncing) state = 'Sincronizando...';
  else if (syncFailed) state = 'No se pudo sincronizar. Se volverá a intentar solo.';
  else if (lastSync) {
    const time = [lastSync.getHours(), lastSync.getMinutes()];
    state = `Sincronizado a las ${time.map((n) => String(n).padStart(2, '0')).join(':')}`;
  }
  return (
    <>
      <View>
        <Text style={styles.title}>{session.username}</Text>
        <Text style={styles.muted}>{hostOf(session.url)}</Text>
      </View>
      <Text style={styles.text}>{state}</Text>
      <Text style={styles.muted}>
        Se sincronizan tus lugares y viajes. El tema y el resto de ajustes son de cada móvil.
      </Text>
      <Button label="Sincronizar ahora" onPress={sync} disabled={busy || syncing} />
      <Button kind="plain" label="Cambiar contraseña" onPress={() => setView('password')} />
      <Button kind="plain" label="Cerrar sesión" onPress={logout} />
      <Button kind="plain" label="Eliminar cuenta" onPress={() => setView('delete')} />
    </>
  );
}

export default function AccountScreen() {
  const styles = useStyles();
  const { session } = useAccount();
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run: StepProps['run'] = async (action, failure) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      if (!(error instanceof ServerError)) console.error('[account]', failure, error);
      Alert.alert(failure, errorText(error));
    } finally {
      setBusy(false);
    }
  };

  let step = <Connect busy={busy} run={run} onConnect={setUrl} />;
  if (session) step = <SignedIn busy={busy} run={run} />;
  else if (url) step = <SignIn url={url} busy={busy} run={run} onBack={() => setUrl(null)} />;

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title="Servidor y cuenta" />
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {step}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    content: { padding: 20, gap: 16 },
    title: { fontSize: 20, fontWeight: '700', color: colors.text },
    text: { fontSize: 16, lineHeight: 23, color: colors.text },
    muted: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
    notice: {
      padding: 14,
      borderRadius: 14,
      fontSize: 15,
      lineHeight: 21,
      color: colors.text,
      backgroundColor: colors.raised,
    },
    field: { gap: 6 },
    fieldLabel: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
    inputRow: {
      height: 54,
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: 14,
      backgroundColor: colors.raised,
    },
    input: { flex: 1, height: 54, paddingHorizontal: 16, fontSize: 17, color: colors.text },
    eye: { width: 52, height: 54, alignItems: 'center', justifyContent: 'center' },
    tabs: { flexDirection: 'row', padding: 3, borderRadius: 14, backgroundColor: colors.track },
    tab: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 11 },
    tabSelected: { backgroundColor: colors.accent },
    tabLabel: { fontSize: 14, color: colors.text },
    tabLabelSelected: { fontWeight: '600', color: colors.onAccent },
    button: { height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 26 },
    primary: { backgroundColor: colors.accent },
    dimmed: { opacity: 0.5 },
    buttonLabel: { fontSize: 16, fontWeight: '600', color: colors.accent },
    primaryLabel: { color: colors.onAccent },
  }),
);
