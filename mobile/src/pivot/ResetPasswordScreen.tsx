import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronRight, Compass, Download, KeyRound, Shield, Trash2 } from 'lucide-react-native';
import { ApiError, changePassword, confirmPasswordReset, resetTokenFromLink } from '../ApiService';
import { AccountButton, AccountField, AccountMessage, AccountScreen } from './AccountUI';
import { colors } from './PivotUI';

export function ResetPasswordScreen({ close, login, requestLink }: {
  close: () => void; login: () => void; requestLink: () => void;
}) {
  const [link, setLink] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'done' | 'expired'>();
  const [error, setError] = useState('');

  if (result === 'done') return <AccountScreen title="Password updated" subtitle="You can now log in with your new password.">
    <AccountButton label="Back to log in" onPress={login} />
  </AccountScreen>;
  if (result === 'expired') return <AccountScreen title="Reset link expired"
    subtitle="This link is invalid or has expired. Request a new link to continue." back={close}>
    <AccountButton label="Request a new reset link" onPress={requestLink} />
  </AccountScreen>;

  const submit = async () => {
    if (busy) return;
    const token = resetTokenFromLink(link);
    if (!token) { setError('Paste the full AERIVA reset link from your email.'); return; }
    if (password.length < 12 || password.length > 128) { setError('Use 12–128 characters.'); return; }
    if (password !== repeat) { setError('Passwords do not match.'); return; }
    setBusy(true); setError('');
    try {
      await confirmPasswordReset(token, password);
      setResult('done');
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 400) setResult('expired');
      else setError(failure instanceof ApiError ? failure.message : 'Could not update your password. Try again.');
    } finally {
      setLink('');
      setPassword('');
      setRepeat('');
      setBusy(false);
    }
  };
  return <AccountScreen title="Choose a new password" subtitle="Paste the reset link from your email. Use 12–128 characters." back={busy ? undefined : close}>
    <AccountField label="Reset link" value={link} onChangeText={setLink} autoCapitalize="none" autoCorrect={false}
      keyboardType="url" maxLength={512} editable={!busy} secureTextEntry />
    <AccountField label="New password" password value={password} onChangeText={setPassword} maxLength={128} autoComplete="new-password" editable={!busy} />
    <AccountField label="Confirm new password" password value={repeat} onChangeText={setRepeat} maxLength={128}
      autoComplete="new-password" editable={!busy} onSubmitEditing={() => void submit()} />
    {error && <AccountMessage error>{error}</AccountMessage>}
    <AccountButton label={busy ? 'Updating password…' : 'Update password'} disabled={busy} onPress={() => void submit()} />
  </AccountScreen>;
}

function SettingRow({ icon: Icon, title, detail, danger, disabled, onPress }: {
  icon: typeof KeyRound; title: string; detail: string; danger?: boolean; disabled?: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={title} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [p.row, (pressed || disabled) && p.pressed]}>
    <View style={[p.rowIcon, danger && p.dangerIcon]}>
      <Icon size={18} strokeWidth={1.75} color={danger ? colors.danger : colors.ink} />
    </View>
    <View style={p.copy}>
      <Text style={[p.rowTitle, danger && p.dangerText]}>{title}</Text>
      <Text style={p.rowDetail}>{detail}</Text>
    </View>
    {!danger && <ChevronRight size={17} strokeWidth={1.75} color={colors.muted} />}
  </Pressable>;
}

export function PrivacyAccountScreen({ email, name, onNameChange, busy, error, onSaveName, onChangePassword, onOnboarding, onExport, onPermissions, onDelete, back }: {
  email: string; name: string; onNameChange: (value: string) => void; busy: boolean; error: string;
  onSaveName: () => void; onChangePassword: () => void; onOnboarding: () => void;
  onExport: () => void; onPermissions?: () => void; onDelete: () => void; back?: () => void;
}) {
  return <AccountScreen title="Privacy & data"
    subtitle="Activities stay private unless you choose to share a card." back={busy ? undefined : back}>
    <View style={p.section}>
      <AccountField label="Display name" value={name} onChangeText={onNameChange} editable={!busy} maxLength={100} autoComplete="name" />
      <AccountMessage>{email}</AccountMessage>
      {!!error && <AccountMessage error>{error}</AccountMessage>}
      <AccountButton label={busy ? 'Saving…' : 'Save display name'} disabled={busy} onPress={onSaveName} />
    </View>
    <View style={p.group}>
      <Text accessibilityRole="header" style={p.groupTitle}>Account & setup</Text>
      <View>
        <SettingRow icon={KeyRound} title="Change password" detail="Update your login password" disabled={busy} onPress={onChangePassword} />
        <SettingRow icon={Compass} title="Run onboarding setup" detail="Update forecast area, priorities, and sports" disabled={busy} onPress={onOnboarding} />
      </View>
    </View>
    <View style={p.group}>
      <Text accessibilityRole="header" style={p.groupTitle}>Data & device</Text>
      <View>
        <SettingRow icon={Download} title="Export preferences and log" detail="Download local JSON · Export GPS from Activity" disabled={busy} onPress={onExport} />
        {Platform.OS !== 'web' && onPermissions && (
          <SettingRow icon={Shield} title="Device permissions" detail="Manage location and notifications in settings" disabled={busy} onPress={onPermissions} />
        )}
      </View>
    </View>
    <View style={p.dangerZone}>
      <SettingRow icon={Trash2} title="Delete online account" detail="Requires your current password" danger disabled={busy} onPress={onDelete} />
    </View>
  </AccountScreen>;
}

export function ChangePasswordScreen({ token, back, onUpdated }: {
  token: string; back: () => void; onUpdated: () => void;
}) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (busy) return;
    if (!current) { setError('Enter your current password.'); return; }
    if (next.length < 12 || next.length > 128) { setError('Use 12–128 characters for your new password.'); return; }
    if (next !== confirm) { setError('New passwords do not match.'); return; }
    setBusy(true); setError('');
    try {
      await changePassword(token, current, next);
      onUpdated();
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 403 ? 'Current password is incorrect.'
        : failure instanceof ApiError ? failure.message : 'Could not update password. Try again.');
    } finally { setBusy(false); }
  };

  return <AccountScreen title="Change password" subtitle="Enter your current password, then choose a new 12–128 character password." back={busy ? undefined : back}>
    <AccountField label="Current password" password value={current} onChangeText={v => { setCurrent(v); setError(''); }} editable={!busy} maxLength={128} autoComplete="current-password" />
    <AccountField label="New password" password value={next} onChangeText={v => { setNext(v); setError(''); }} editable={!busy} maxLength={128} autoComplete="new-password" />
    <AccountField label="Confirm new password" password value={confirm} onChangeText={v => { setConfirm(v); setError(''); }} editable={!busy} maxLength={128} autoComplete="new-password" onSubmitEditing={() => void submit()} />
    {!!error && <AccountMessage error>{error}</AccountMessage>}
    <AccountButton label={busy ? 'Updating password…' : 'Update password'} disabled={busy} onPress={() => void submit()} />
  </AccountScreen>;
}

const p = StyleSheet.create({
  section: { gap: 12 },
  group: { gap: 8, paddingTop: 10 },
  groupTitle: { color: colors.ink, fontSize: 15, fontWeight: '800', letterSpacing: -0.2 },
  row: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  rowIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  dangerIcon: { backgroundColor: colors.dangerBg },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  rowDetail: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  dangerZone: { paddingTop: 12 },
  dangerText: { color: colors.danger },
  pressed: { opacity: 0.65 },
});
