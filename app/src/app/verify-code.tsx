import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Press as Pressable } from '../components/Press';
import { router, useLocalSearchParams } from 'expo-router';
import { BackLink, Button, Heading, Notice, Screen, T } from '../components/ui';
import { CodeInput } from '../components/CodeInput';
import { CODE_LENGTH, DEMO_RESET_CODE, RESEND_SECS, useAuth } from '../lib/auth';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { startFresh } from '../lib/nav';

/**
 * Typing the 6-digit code we emailed. Used for two things:
 *   purpose=signup  confirming a new diary's email (then on to picking a country)
 *   purpose=reset   getting back in after a forgotten password (then on to a new password)
 * The code checks itself as soon as the last digit is in. "Send again" waits out Supabase's one-email-a-minute rule.
 */
export default function VerifyCode() {
  const p = useLocalSearchParams<{ email?: string; purpose?: string; unconfirmed?: string; sendError?: string }>();
  const email = (p.email ?? '').trim().toLowerCase();
  const signup = p.purpose === 'signup';
  const { verifyResetCode, sendResetCode, verifySignupCode, resendSignupCode, isDemo } = useAuth();
  const { colors } = useTheme();
  const [code, setCode] = useState('');
  const [secs, setSecs] = useState(RESEND_SECS);
  const [error, setError] = useState<string | undefined>(p.sendError);
  const [sent, setSent] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const checking = useRef(false);

  useEffect(() => {
    if (secs <= 0) return;
    const t = setTimeout(() => setSecs((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [secs]);

  const resend = async () => {
    setError(undefined); setSent(undefined); setCode('');
    const r = signup ? await resendSignupCode(email) : await sendResetCode(email);
    if (r.error) {
      setError(r.error);
      const wait = r.error.match(/give it (\d+)/);   // Supabase told us how long is left
      setSecs(wait ? Number(wait[1]) : 0);
      return;
    }
    setSecs(RESEND_SECS);
    setSent('a new code is on its way — the old one won’t work any more');
  };

  const check = async (c = code) => {
    if (c.length < CODE_LENGTH || checking.current) return;
    checking.current = true; setBusy(true); setError(undefined); setSent(undefined);
    const res = signup ? await verifySignupCode(email, c) : await verifyResetCode(email, c);
    setBusy(false); checking.current = false;
    if (res.error) { setError(res.error); setCode(''); return; }
    if (signup) startFresh('/');        // signed in now — home sends them to pick a country, then their diary
    else router.replace('/new-password');
  };

  if (!email) {
    // reached without an email (a refresh, an old link) — there's nothing to check against
    return (
      <Screen scroll>
        <BackLink to={'/log-in'} />
        <View style={{ gap: space.lg, marginTop: space.xl }}>
          <Heading sub="start again and we’ll send you a fresh code">this page lost track of your email</Heading>
        </View>
        <View style={{ flex: 1, minHeight: space['3xl'] }} />
        <Button title={signup ? 'back to sign up' : 'reset my password'} onPress={() => router.replace(signup ? '/sign-up' : '/reset-password')} />
      </Screen>
    );
  }

  return (
    <Screen scroll>
      <View style={{ gap: space.sm }}>
        <BackLink to={signup ? '/sign-up' : '/log-in'} />
        <Heading sub={signup
          ? (p.unconfirmed ? 'your email still needs confirming — we’ve sent a fresh code to' : 'one last step — we’ve sent a 6-digit code to')
          : 'we’ve sent a 6-digit code to'}>
          {signup ? 'confirm your email' : 'check your email'}
        </Heading>
        <T v="label">{email}</T>
      </View>
      <View style={{ gap: space.lg, marginTop: space.xl }}>
        <T v="label" color={colors.textLight}>ENTER CODE</T>
        <CodeInput value={code} length={CODE_LENGTH} onChange={(v) => { setCode(v); setError(undefined); }} onFilled={check} />
        <T v="bodySm" color={colors.textSubtle}>it can take a minute to arrive — check spam or promotions too.</T>
        {secs > 0
          ? <T v="bodySm" color={colors.textSubtle}>you can ask for a new code in {secs} secs</T>
          : (
            <Pressable onPress={resend} hitSlop={8} style={{ alignSelf: 'flex-start' }}>
              <T v="bodySm" color={colors.textSubtle}>didn’t get it? <T v="bodySm" color={colors.textInteractive} style={{ textDecorationLine: 'underline' }}>send a new code</T></T>
            </Pressable>
          )}
        {error ? <Notice>{error}</Notice> : null}
        {sent ? <T v="bodySm" color={colors.textSubtle}>{sent}</T> : null}
        <Pressable onPress={() => router.replace(signup ? '/sign-up' : '/reset-password')} hitSlop={8} style={{ alignSelf: 'flex-start' }}>
          <T v="bodySm" color={colors.textSubtle}>wrong email? <T v="bodySm" color={colors.textInteractive} style={{ textDecorationLine: 'underline' }}>change it</T></T>
        </Pressable>
        {isDemo ? <Notice>demo mode: use the code {DEMO_RESET_CODE}</Notice> : null}
      </View>
      <View style={{ flex: 1, minHeight: space['3xl'] }} />
      <Button title={signup ? 'confirm & open my diary' : 'verify & continue'} onPress={() => check()} disabled={code.length < CODE_LENGTH} loading={busy} />
    </Screen>
  );
}
