import { Redirect } from 'expo-router';
import { useAuth } from '../lib/auth';

export default function Index() {
  const { user, ready } = useAuth();
  if (!ready) return null;
  if (!user) return <Redirect href="/welcome" />;
  if (user.closingAt) return <Redirect href="/welcome-back" />;   // a closed diary still in its 30 days
  return <Redirect href={user.country ? '/entries' : '/country'} />;
}
