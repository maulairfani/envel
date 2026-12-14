import * as React from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { toast } from "sonner";
import { authClient } from "../../lib/auth";
import { Button } from "../../components/ui/Button";
import { Input, Label } from "../../components/ui/Input";

interface AuthPageProps {
  mode: "login" | "register";
}

export function AuthPage({ mode }: AuthPageProps) {
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { redirect?: string };
  const redirectTarget = search.redirect || "/";

  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const isRegister = mode === "register";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      if (isRegister) {
        const res = await authClient.signUp.email({
          name: name.trim(),
          email: email.trim(),
          password,
        });
        if (res.error) {
          setErrorMsg(res.error.message ?? "Failed to create account");
          return;
        }
        toast.success("Account created");
      } else {
        const res = await authClient.signIn.email({
          email: email.trim(),
          password,
        });
        if (res.error) {
          setErrorMsg(res.error.message ?? "Invalid email or password");
          return;
        }
        toast.success("Signed in");
      }

      if (redirectTarget.startsWith("http") || redirectTarget.includes("?")) {
        window.location.assign(redirectTarget);
      } else {
        await navigate({ to: redirectTarget as "/" });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] px-4 py-10">
      <div className="w-full max-w-[380px] rounded-[var(--r-lg)] border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-modal)] overflow-hidden">
        <div className="px-6 pt-6 pb-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5 mb-3">
            <div className="w-7 h-7 rounded-[var(--r-sm)] bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center font-semibold text-[13px]">
              E
            </div>
            <span className="font-semibold text-[15px] tracking-[-0.02em] text-[var(--text-primary)]">
              Envel
            </span>
          </div>
          <h1 className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            {isRegister ? "Create your account" : "Sign in to Envel"}
          </h1>
          <p className="text-[12.5px] text-[var(--text-muted)] mt-1">
            {isRegister
              ? "Zero-based envelope budgeting, ledger-derived."
              : "Enter your credentials to access your budget."}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {errorMsg && (
            <div className="px-3 py-2 rounded-[var(--r-sm)] border border-[var(--negative-border)] bg-[var(--negative-bg)] text-[var(--negative)] text-[12.5px]">
              {errorMsg}
            </div>
          )}

          {isRegister && (
            <div>
              <Label htmlFor="auth-name">Name</Label>
              <Input
                id="auth-name"
                type="text"
                required
                autoComplete="name"
                placeholder="Alex Rivera"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          )}

          <div>
            <Label htmlFor="auth-email">Email</Label>
            <Input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div>
            <Label htmlFor="auth-password">Password</Label>
            <Input
              id="auth-password"
              type="password"
              required
              minLength={8}
              autoComplete={isRegister ? "new-password" : "current-password"}
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <Button
            type="submit"
            variant="primary"
            className="w-full"
            disabled={submitting}
          >
            {submitting
              ? isRegister
                ? "Creating account..."
                : "Signing in..."
              : isRegister
                ? "Create account"
                : "Sign in"}
          </Button>
        </form>

        <div className="px-6 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[12.5px] text-[var(--text-secondary)] text-center">
          {isRegister ? (
            <>
              Already have an account?{" "}
              <Link
                to="/login"
                search={search.redirect ? { redirect: search.redirect } : {}}
                className="font-medium text-[var(--text-primary)] underline underline-offset-2"
              >
                Sign in
              </Link>
            </>
          ) : (
            <>
              New to Envel?{" "}
              <Link
                to="/register"
                search={search.redirect ? { redirect: search.redirect } : {}}
                className="font-medium text-[var(--text-primary)] underline underline-offset-2"
              >
                Create an account
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
