import { useState } from 'react';
import { ApiError, authenticate, registerVerified, requestRegistrationCode, verifyRegistrationCode } from '../ApiService';
import { AccountButton, AccountField, AccountMessage, AccountScreen, VerificationCode } from './AccountUI';

export function SignupScreen({ back, signIn, completed }: {
  back: () => void; signIn: () => void; completed: (email: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [stage, setStage] = useState<'email' | 'code' | 'name' | 'password'>('email');
  const [ticket, setTicket] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [requestedAt, setRequestedAt] = useState(0);
  const address = email.trim().toLowerCase();

  async function run(work: () => Promise<void>, unavailable: string, invalid?: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (failure) {
      setError(failure instanceof ApiError ? [404, 503].includes(failure.status) ? unavailable
        : failure.status === 400 && invalid ? invalid : failure.message : unavailable);
    } finally { setBusy(false); }
  }

  const restart = () => {
    setStage('email'); setTicket(''); setCode(''); setPassword(''); setConfirm(''); setError('');
  };
  const send = () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { setError('Enter a valid email address.'); return; }
    if (Date.now() < requestedAt + 120_000 && stage === 'code') {
      setError('Wait two minutes between requests. Your previous code may still work.');
      return;
    }
    void run(async () => {
      try {
        await requestRegistrationCode(address);
        setRequestedAt(Date.now());
        setCode('');
        setStage('code');
      } catch (failure) {
        if (failure instanceof ApiError && [404, 503].includes(failure.status)) {
          setTicket('');
          setCode('');
          setStage('name');
          return;
        }
        throw failure;
      }
    }, 'Email verification is unavailable on this server. If you already have an account, log in instead.');
  };
  const verify = () => {
    if (!/^\d{6}$/.test(code)) return;
    void run(async () => {
      setTicket(await verifyRegistrationCode(address, code));
      setCode('');
      setStage('name');
    }, 'Could not verify your email right now.', 'Code is incorrect or expired. Try again or request a new code.');
  };
  const titles = { email: 'Create an account', code: 'Enter your verification code', name: "What's your name?", password: 'Choose a password' };
  const subtitles = { email: undefined, code: `Check ${address} for a 6-digit code. It expires after 10 minutes.`,
    name: 'This name appears on your AERIVA profile.', password: 'Use 12–128 characters.' };
  const previous = stage === 'email' ? back : stage === 'password' ? () => {
    setPassword(''); setConfirm(''); setError(''); setStage('name');
  } : restart;
  const feedback = error ? <AccountMessage error>{error}</AccountMessage> : null;

  return <AccountScreen key={stage} title={titles[stage]} subtitle={subtitles[stage]} close={stage === 'email'} back={busy ? undefined : previous}>
    {stage === 'email' ? <>
      <AccountField label="Email address" placeholder="Email" value={email} onChangeText={setEmail}
        editable={!busy} autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" />
      {feedback}
      <AccountButton label={busy ? 'Sending…' : 'Sign up'} onPress={send} disabled={busy} />
      <AccountButton label="Already have an account? Log in" variant="link" disabled={busy} onPress={signIn} />
    </> : stage === 'code' ? <>
      <VerificationCode value={code} change={value => { setCode(value); setError(''); }} submit={verify} editable={!busy} />
      {feedback}
      <AccountButton label={busy ? 'Verifying…' : 'Verify code'} onPress={verify} disabled={busy || code.length !== 6} />
      <AccountButton label="Resend code" variant="outline" onPress={send} disabled={busy} />
      <AccountButton label="Change email address" variant="link" onPress={restart} disabled={busy} />
    </> : stage === 'name' ? <>
      <AccountField label="Name" placeholder="Name" value={name} onChangeText={setName} maxLength={100} autoComplete="name" autoCapitalize="words" />
      {feedback}
      <AccountButton label="Continue" onPress={() => {
        if (!name.trim()) { setError('Enter a name to continue.'); return; }
        setError(''); setStage('password');
      }} />
    </> : <>
      <AccountField label="Password" placeholder="Password" value={password} onChangeText={setPassword}
        editable={!busy} maxLength={128} autoComplete="new-password" autoCapitalize="none" password />
      <AccountField label="Confirm password" placeholder="Confirm password" value={confirm} onChangeText={setConfirm}
        editable={!busy} maxLength={128} autoCapitalize="none" password />
      {feedback}
      <AccountButton label={busy ? 'Creating…' : 'Create account'} disabled={busy} onPress={() => {
        if (password.length < 12 || confirm !== password) {
          setError('Enter matching passwords of at least 12 characters.');
          return;
        }
        void run(async () => {
          if (ticket) await registerVerified(address, name.trim(), password, ticket);
          else await authenticate(address, password, name.trim());
          completed(address);
        }, 'Could not create your account right now.', 'Email verification expired or the account details are invalid.');
      }} />
      <AccountButton label="Start verification again" variant="link" onPress={restart} disabled={busy} />
    </>}
  </AccountScreen>;
}
