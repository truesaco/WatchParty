// Placeholder header (Maya restyles in wave 2): logo, Matches, For bars, Sign in/Account.
import { useSession } from '../lib/auth';

export function Header() {
  const { session } = useSession();
  return (
    <header>
      <nav aria-label="Main">
        <a href="/">WatchParty</a> <a href="/">Matches</a> <a href="/for-bars">For bars</a>{' '}
        {session ? <a href="/account">Account</a> : <a href="/auth/login">Sign in</a>}
      </nav>
    </header>
  );
}
