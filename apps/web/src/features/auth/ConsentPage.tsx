import * as React from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "../../components/ui/Button";

interface ConsentResponse {
  redirect?: boolean;
  url?: string;
  error?: { message?: string };
}

function currentSearch(): URLSearchParams {
  if (typeof window === "undefined") return new URLSearchParams();
  return new URLSearchParams(window.location.search);
}

export function ConsentPage() {
  const search = currentSearch();
  const clientId = search.get("client_id") ?? "An application";
  const scopes = (search.get("scope") ?? "")
    .split(" ")
    .map((scope) => scope.trim())
    .filter(Boolean);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [needsLogin, setNeedsLogin] = React.useState(false);

  async function decide(accept: boolean) {
    setSubmitting(true);
    setError(null);
    setNeedsLogin(false);

    try {
      const oauthQuery =
        typeof window === "undefined"
          ? ""
          : window.location.search.replace(/^\?/, "");
      const response = await fetch("/api/auth/oauth2/consent", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accept, oauth_query: oauthQuery }),
      });
      const json = (await response
        .json()
        .catch(() => null)) as ConsentResponse | null;

      if (response.status === 401) {
        setNeedsLogin(true);
        return;
      }
      if (!response.ok) {
        setError(json?.error?.message ?? "Could not record your consent.");
        return;
      }
      if (json?.url) {
        window.location.assign(json.url);
        return;
      }
      setError("The authorization server did not return a redirect.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not record your consent.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] px-4 py-10">
      <div className="w-full max-w-[420px] rounded-[var(--r-lg)] border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-modal)] overflow-hidden">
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
            Authorize access
          </h1>
          <p className="mt-1.5 text-[13px] text-[var(--text-secondary)] break-all">
            {clientId} wants to access your Envel account.
          </p>
        </div>

        <div className="px-6 py-5 space-y-4">
          {scopes.length > 0 ? (
            <div>
              <div className="text-[12px] font-medium text-[var(--text-secondary)] mb-2">
                Requested access
              </div>
              <ul className="space-y-1.5">
                {scopes.map((scope) => (
                  <li
                    key={scope}
                    className="flex items-center gap-2 text-[13px] text-[var(--text-primary)]"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                    {scope}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {error ? (
            <p className="text-[12px] text-[var(--negative)]">{error}</p>
          ) : null}

          {needsLogin ? (
            <p className="text-[12px] text-[var(--text-secondary)]">
              <Link
                to="/login"
                search={{
                  redirect:
                    typeof window === "undefined"
                      ? "/consent"
                      : `${window.location.pathname}${window.location.search}`,
                }}
                className="text-[var(--accent)] underline"
              >
                Sign in
              </Link>{" "}
              to continue.
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              variant="ghost"
              disabled={submitting}
              onClick={() => void decide(false)}
            >
              Deny
            </Button>
            <Button
              variant="primary"
              disabled={submitting}
              onClick={() => void decide(true)}
            >
              {submitting ? "Working…" : "Allow"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
