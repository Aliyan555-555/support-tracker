"use client";

import { useState } from "react";
import { send } from "../lib/api";
import type { User } from "../types";
import { LoadingForm, LoadingSubmitButton } from "../ui/loading";

export type SetupState = { setupRequired: boolean; setupAvailable: boolean };

export function AuthScreen({ setup, onSignedIn }: { setup: SetupState | null; onSignedIn: (user: User) => void | Promise<void> }) {
  const [mode, setMode] = useState<"login" | "setup">(setup?.setupRequired ? "setup" : "login");
  const [showPassword, setShowPassword] = useState(false);
  const isSetup = mode === "setup";

  async function submit(form: FormData) {
    const body = isSetup
      ? { name: form.get("name"), email: form.get("email"), password: form.get("password"), token: form.get("token") }
      : { email: form.get("email"), password: form.get("password") };
    const result = await send<{ user: User }>(isSetup ? "/api/auth/setup" : "/api/auth/login", "POST", body);
    await onSignedIn(result.user);
  }

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="brand brand-dark"><span className="brand-mark">ST</span><strong>Support Tracker</strong></div>
        <h1>{isSetup ? "Create your admin account" : "Welcome back"}</h1>
        <p className="muted">{isSetup ? "Set up the first Super Admin. The setup token is stored in the server environment." : "Sign in with your organization account."}</p>
        <LoadingForm key={mode} onSubmit={submit}>
          {isSetup && <label>Your name<input name="name" required minLength={2} autoComplete="name" /></label>}
          <label>Email address<input name="email" type="email" required autoComplete="email" autoFocus /></label>
          <label>Password<input name="password" type={showPassword ? "text" : "password"} required minLength={isSetup ? 12 : 1} autoComplete={isSetup ? "new-password" : "current-password"} /></label>
          <label className="check"><input type="checkbox" checked={showPassword} onChange={(event) => setShowPassword(event.target.checked)} />Show password</label>
          {isSetup && <label>Setup token<input name="token" type="password" required autoComplete="off" /></label>}
          {isSetup && !setup?.setupAvailable && <div className="alert alert-warning">First-admin creation is disabled. Set <code>BOOTSTRAP_TOKEN</code> in the server environment, then restart the app.</div>}
          <LoadingSubmitButton className="btn btn-primary btn-block" loadingText="Please wait…" disabled={isSetup && !setup?.setupAvailable}>{isSetup ? "Create Super Admin" : "Sign in"}</LoadingSubmitButton>
        </LoadingForm>
        {setup?.setupRequired && setup.setupAvailable && <button className="link" type="button" onClick={() => setMode(isSetup ? "login" : "setup")}>{isSetup ? "Back to sign in" : "Initial setup"}</button>}
      </div>
    </div>
  );
}
