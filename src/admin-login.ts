import { Component, inject, signal } from '@angular/core';
import { CanActivateFn, Router, RouterLink } from '@angular/router';

export const requireAdmin: CanActivateFn = async () => {
  const router = inject(Router);
  try {
    const response = await fetch('/api/admin/session');
    if (response.ok && (await response.json()).signedIn === true) return true;
  } catch {
    // An unavailable API must not grant access to the admin page.
  }
  return router.createUrlTree(['/admin/login']);
};

@Component({
  imports: [RouterLink],
  styleUrl: './admin.css',
  template: `
    <section class="wrap admin">
      <div class="panel login-panel">
        <h1>Admin sign-in</h1>
        <form (submit)="$event.preventDefault(); signIn(username.value, password.value)">
          <fieldset [disabled]="busy()">
            <div class="fields">
              <label>Username <input #username name="username" autocomplete="username" maxlength="100" required></label>
              <label>Password <input #password name="password" type="password" autocomplete="current-password" maxlength="500" required></label>
            </div>
            @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
            <div class="actions">
              <button type="submit" class="primary">{{ busy() ? 'Signing in…' : 'Sign in' }}</button>
              <a routerLink="/">Back to website</a>
            </div>
          </fieldset>
        </form>
      </div>
    </section>
  `,
})
export class AdminLoginPage {
  private readonly router = inject(Router);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected async signIn(username: string, password: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const result = await response.json();
      if (!response.ok) {
        this.error.set(result.message ?? 'Sign-in failed.');
        return;
      }
      await this.router.navigateByUrl('/admin', { replaceUrl: true });
    } catch {
      this.error.set('The sign-in API is unavailable. Try again in a moment.');
    } finally {
      this.busy.set(false);
    }
  }
}
