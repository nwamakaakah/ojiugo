import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import * as Linking from 'expo-linking';
import { supabase, isDemo } from './supabase';
import { forgetThisPhone, removeAllPhotos } from './sync';
import { storage } from './storage';

/** `closingAt` is set while a diary is waiting out its 30 days after the birder asked to delete it. */
export type User = { id: string; email: string; name?: string; country?: string; createdAt?: string; closingAt?: string };

/** How long a closed diary is kept before it's cleared for good. */
export const CLOSING_DAYS = 30;
export const clearsOn = (closingAt: string) => new Date(new Date(closingAt).getTime() + CLOSING_DAYS * 86_400_000);
/** `needsCode`: a code has been emailed and the birder should go to the code screen. */
type Result = { error?: string; needsCode?: boolean };
/** Length of the emailed codes — must match "Email OTP length" in Supabase (Auth → Providers → Email). */
export const CODE_LENGTH = 6;
/** Supabase won't send another email to the same address within this many seconds. */
export const RESEND_SECS = 60;
const clean = (email: string) => email.trim().toLowerCase();

type AuthCtx = {
  user: User | null;
  ready: boolean;
  isDemo: boolean;
  signUp: (name: string, email: string, password: string) => Promise<Result>;
  signIn: (email: string, password: string) => Promise<Result>;
  sendResetCode: (email: string) => Promise<Result>;
  verifyResetCode: (email: string, code: string) => Promise<Result>;
  /** Signing up: the 6-digit code from the "confirm your email" message. */
  verifySignupCode: (email: string, code: string) => Promise<Result>;
  resendSignupCode: (email: string) => Promise<Result>;
  updatePassword: (password: string) => Promise<Result>;
  updateProfile: (p: Partial<Pick<User, 'name' | 'country'>>) => Promise<Result>;
  /** Checks the current password before setting a new one. */
  changePassword: (current: string, next: string) => Promise<Result>;
  deleteAccount: () => Promise<Result>;
  /** Offboarding: note why (anonymously), put the diary away for 30 days, sign out. */
  closeDiary: (reasons: string[], note?: string) => Promise<Result>;
  /** Changed their mind within the 30 days. */
  reopenDiary: () => Promise<Result>;
  signOut: () => Promise<void>;
};
const Ctx = createContext<AuthCtx | null>(null);

// Friendly wording in the ọjịugo voice
const friendly = (msg?: string) => {
  if (!msg) return 'something went a little sideways, try again?';
  const m = msg.toLowerCase();
  if (m.includes('invalid login')) return 'that email and password don’t match a diary yet';
  if (m.includes('email not confirmed')) return 'your email isn’t confirmed yet';
  if (m.includes('already registered') || m.includes('already exists')) return 'there’s already a diary with this email — try opening it instead';
  if (m.includes('expired')) return 'that code has expired — ask for a new one below';
  if (m.includes('token') || m.includes('otp')) return 'that code didn’t work — check it, or ask for a new one';
  // Supabase: "For security purposes, you can only request this after 42 seconds."
  const wait = m.match(/after (\d+) seconds?/);
  if (wait) return `give it ${wait[1]} more seconds, then try again`;
  if (m.includes('rate limit') || m.includes('too many')) return 'we’ve sent a lot of emails just now — wait a few minutes and try again';
  if (m.includes('error sending') || m.includes('smtp')) return 'we couldn’t send the email just now — try again in a minute';
  if (m.includes('network') || m.includes('fetch')) return 'can’t reach ọjịugo right now — check your connection';
  if (m.includes('should be different') || m.includes('same password')) return 'that’s your old password — pick a new one';
  if (m.includes('weak') || m.includes('at least')) return 'that password is too easy to guess — make it a little longer';
  if (m.includes('session missing') || m.includes('not authenticated') || m.includes('jwt')) return 'this reset has timed out — ask for a new code and try again';
  if (m.includes('delete_my_account') || m.includes('could not find the function')) return 'the diary database isn’t set up yet — run schema.sql in Supabase first';
  return msg;
};

// ---------- demo mode: everything is kept on this device ----------
type DemoAccount = { id: string; email: string; password: string; name?: string; country?: string; createdAt?: string; closingAt?: string };
const DEMO_KEY = 'ojiugo.demo.accounts';
const DEMO_SESSION = 'ojiugo.demo.session';
const DEMO_CODE = '123456';

type SbUser = { id: string; email?: string; created_at?: string; user_metadata?: Record<string, unknown> };
const toUser = (u: SbUser): User => ({
  id: u.id, email: u.email ?? '', createdAt: u.created_at,
  name: u.user_metadata?.name as string | undefined, country: u.user_metadata?.country as string | undefined,
  closingAt: (u.user_metadata?.closing_at as string | null) || undefined,
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [pendingResetEmail, setPendingResetEmail] = useState<string | null>(null);

  useEffect(() => {
    if (supabase) {
      supabase.auth.getSession().then(({ data }) => {
        const u = data.session?.user;
        setUser(u ? toUser(u) : null);
        setReady(true);
      });
      const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
        const u = session?.user;
        setUser(u ? toUser(u) : null);
      });
      return () => sub.subscription.unsubscribe();
    }
    storage.get<User | null>(DEMO_SESSION, null).then((u) => { setUser(u); setReady(true); });
  }, []);

  const value = useMemo<AuthCtx>(() => {
    const demoAccounts = () => storage.get<DemoAccount[]>(DEMO_KEY, []);
    const demoLogin = async (a: DemoAccount) => {
      const u = { id: a.id, email: a.email, name: a.name, country: a.country, createdAt: a.createdAt, closingAt: a.closingAt };
      await storage.set(DEMO_SESSION, u); setUser(u);
    };
    return {
      user, ready, isDemo,
      async signUp(name, rawEmail, password) {
        const email = clean(rawEmail);
        if (supabase) {
          // the email carries a 6-digit code (typed into the app) and a link (a fallback that lands on ojiugo.club/auth/callback)
          const back = Linking.createURL('auth-callback');
          const emailRedirectTo = `https://ojiugo.club/auth/callback?to=${encodeURIComponent(back)}`;
          const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { name }, emailRedirectTo } });
          if (error) return { error: friendly(error.message) };
          // Supabase hides whether an email is taken: for an existing, confirmed address it "succeeds" with no identities
          if (data.user && (data.user.identities ?? []).length === 0) return { error: friendly('already registered') };
          // "Confirm email" on: no session until they type the code
          if (!data.session) return { needsCode: true };
          return {};
        }
        const list = await demoAccounts();
        if (list.some((a) => a.email === email)) return { error: friendly('already registered') };
        const acc = { id: String(Date.now()), email, password, name, createdAt: new Date().toISOString() };
        await storage.set(DEMO_KEY, [...list, acc]); await demoLogin(acc); return {};
      },
      async verifySignupCode(rawEmail, code) {
        const email = clean(rawEmail);
        if (supabase) {
          let { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'signup' });
          // some projects issue the confirm code as a plain email code
          if (error && !/expired|rate|after \d+/i.test(error.message)) ({ error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' }));
          return { error: error ? friendly(error.message) : undefined };
        }
        return code === DEMO_CODE ? {} : { error: friendly('otp') };
      },
      async resendSignupCode(rawEmail) {
        const email = clean(rawEmail);
        if (supabase) {
          const { error } = await supabase.auth.resend({ type: 'signup', email });
          return { error: error ? friendly(error.message) : undefined };
        }
        return {};
      },
      async signIn(rawEmail, password) {
        const email = clean(rawEmail);
        if (supabase) {
          const { error } = await supabase.auth.signInWithPassword({ email, password });
          if (error && /email not confirmed/i.test(error.message)) {
            // signed up but never confirmed: send a fresh code and take them to type it
            const r = await supabase.auth.resend({ type: 'signup', email });
            return r.error ? { error: friendly(r.error.message) } : { needsCode: true };
          }
          return { error: error ? friendly(error.message) : undefined };
        }
        const acc = (await demoAccounts()).find((a) => a.email === email && a.password === password);
        if (!acc) return { error: friendly('invalid login') };
        await demoLogin(acc); return {};
      },
      async sendResetCode(rawEmail) {
        const email = clean(rawEmail);
        setPendingResetEmail(email);
        if (supabase) {
          // The "Reset password" email must show {{ .Token }} (the 6-digit code) — see README.
          const back = Linking.createURL('auth-callback');
          const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `https://ojiugo.club/auth/callback?to=${encodeURIComponent(back)}` });
          return { error: error ? friendly(error.message) : undefined };
        }
        return {};
      },
      async verifyResetCode(rawEmail, code) {
        const email = clean(rawEmail);
        if (supabase) {
          const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'recovery' });
          return { error: error ? friendly(error.message) : undefined };
        }
        if (code !== DEMO_CODE) return { error: friendly('otp') };
        const acc = (await demoAccounts()).find((a) => a.email === (pendingResetEmail ?? email));
        if (acc) await demoLogin(acc);
        return {};
      },
      async updatePassword(password) {
        if (supabase) {
          const { error } = await supabase.auth.updateUser({ password });
          return { error: error ? friendly(error.message) : undefined };
        }
        const list = await demoAccounts();
        const email = user?.email ?? pendingResetEmail;
        await storage.set(DEMO_KEY, list.map((a) => (a.email === email ? { ...a, password } : a)));
        return {};
      },
      async updateProfile(p) {
        if (supabase) {
          const { error } = await supabase.auth.updateUser({ data: p });
          if (!error && user) setUser({ ...user, ...p });
          return { error: error ? friendly(error.message) : undefined };
        }
        if (!user) return {};
        const next = { ...user, ...p };
        const list = await demoAccounts();
        await storage.set(DEMO_KEY, list.map((a) => (a.id === user.id ? { ...a, ...p } : a)));
        await storage.set(DEMO_SESSION, next); setUser(next); return {};
      },
      async changePassword(current, next) {
        const wrong = 'hmm, that’s not your current lock — mind checking?';
        if (!user) return { error: wrong };
        if (supabase) {
          const check = await supabase.auth.signInWithPassword({ email: user.email, password: current });
          if (check.error) return { error: wrong };
          const { error } = await supabase.auth.updateUser({ password: next });
          return { error: error ? friendly(error.message) : undefined };
        }
        const list = await demoAccounts();
        const acc = list.find((a) => a.id === user.id);
        if (!acc || acc.password !== current) return { error: wrong };
        await storage.set(DEMO_KEY, list.map((a) => (a.id === user.id ? { ...a, password: next } : a)));
        return {};
      },
      async deleteAccount() {
        if (supabase) {
          // Needs the `delete_my_account` database function — see README.
          await removeAllPhotos().catch(() => {});
          const { error } = await supabase.rpc('delete_my_account');
          if (error) return { error: friendly(error.message) };
          await supabase.auth.signOut(); setUser(null); return {};
        }
        if (!user) return {};
        const list = await demoAccounts();
        await storage.set(DEMO_KEY, list.filter((a) => a.id !== user.id));
        await storage.remove(DEMO_SESSION); setUser(null); return {};
      },
      async closeDiary(reasons, note) {
        if (!user) return {};
        const closingAt = new Date().toISOString();
        if (supabase) {
          // the reasons are kept on their own, with nothing that points back to the birder
          await supabase.from('goodbyes').insert({ reasons, note: note?.trim() || null }).then(() => {}, () => {});
          const { error } = await supabase.auth.updateUser({ data: { closing_at: closingAt } });
          if (error) return { error: friendly(error.message) };
          await forgetThisPhone().catch(() => {});
          await supabase.auth.signOut(); setUser(null); return {};
        }
        const list = await demoAccounts();
        await storage.set(DEMO_KEY, list.map((a) => (a.id === user.id ? { ...a, closingAt } : a)));
        await storage.remove(DEMO_SESSION); setUser(null); return {};
      },
      async reopenDiary() {
        if (!user) return {};
        if (supabase) {
          const { error } = await supabase.auth.updateUser({ data: { closing_at: null } });
          if (error) return { error: friendly(error.message) };
        } else {
          const list = await demoAccounts();
          await storage.set(DEMO_KEY, list.map((a) => (a.id === user.id ? { ...a, closingAt: undefined } : a)));
          await storage.set(DEMO_SESSION, { ...user, closingAt: undefined });
        }
        setUser({ ...user, closingAt: undefined }); return {};
      },
      async signOut() {
        if (supabase) await supabase.auth.signOut();
        await storage.remove(DEMO_SESSION); setUser(null);
      },
    };
  }, [user, ready, pendingResetEmail]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
export const DEMO_RESET_CODE = DEMO_CODE;
