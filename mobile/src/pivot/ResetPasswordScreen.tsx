import { useState } from 'react';
import { ApiError, confirmPasswordReset, resetTokenFromLink } from '../ApiService';
import { AccountButton, AccountField, AccountMessage, AccountScreen } from './AccountUI';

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
