import * as React from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  ArrowLeftRight,
  Banknote,
  Eye,
  EyeOff,
  Landmark,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  Pencil,
  Plus,
  Settings,
  Smartphone,
  Sun,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { AccountBalanceDto } from "@envel/contracts";
import { authClient } from "../../lib/auth";
import { cn } from "../../lib/cn";
import { formatIDR } from "../../lib/format";
import { usePreferences } from "../../lib/preferences";
import { Button } from "../ui/Button";
import { Skeleton } from "../ui/Skeleton";

export interface AppShellProps {
  user: {
    id: string;
    name?: string | null;
    email: string;
  };
  accounts?: AccountBalanceDto[];
  accountsLoading?: boolean;
  transactionCount?: number;
  onNewTransaction?: () => void;
  onNewAccount?: () => void;
  onEditAccount?: (account: AccountBalanceDto) => void;
  onSelectAccount?: (account: AccountBalanceDto) => void;
  children: React.ReactNode;
}

function AccountTypeIcon({ type }: { type: AccountBalanceDto["type"] }) {
  if (type === "ewallet") {
    return (
      <Smartphone className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
    );
  }
  if (type === "cash") {
    return (
      <Banknote className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
    );
  }
  return <Landmark className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />;
}

function getInitials(name?: string | null, email?: string): string {
  const source = (name && name.trim()) || email || "U";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function AppShell({
  user,
  accounts = [],
  accountsLoading = false,
  transactionCount,
  onNewTransaction,
  onNewAccount,
  onEditAccount,
  onSelectAccount,
  children,
}: AppShellProps) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { resolvedTheme, toggleTheme, privacyMode, togglePrivacyMode } =
    usePreferences();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const handleNewTransaction = React.useCallback(() => {
    if (onNewTransaction) {
      onNewTransaction();
      return;
    }
    toast.info("Quick transaction modal will open here in Milestone 3");
  }, [onNewTransaction]);

  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "p" || e.key === "P") {
        e.preventDefault();
        togglePrivacyMode();
      } else if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        handleNewTransaction();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [togglePrivacyMode, handleNewTransaction]);

  async function handleSignOut() {
    await authClient.signOut();
    await navigate({ to: "/login" });
  }

  const activeAccounts = accounts.filter((a) => !a.isArchived);
  const totalCash = activeAccounts.reduce((sum, a) => sum + a.balance, 0);

  const navItems = [
    { to: "/", label: "Budget", icon: LayoutGrid },
    {
      to: "/transactions",
      label: "Transactions",
      icon: ArrowLeftRight,
      badge: transactionCount,
    },
    { to: "/settings", label: "Settings", icon: Settings },
  ] as const;

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand + quick + */}
      <div className="flex items-center justify-between px-4 h-[52px] border-b border-[var(--border-subtle)] shrink-0">
        <Link
          to="/"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5 text-[var(--text-primary)] no-underline"
        >
          <div className="w-6 h-6 rounded-[6px] bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center font-semibold text-[12px]">
            E
          </div>
          <span className="font-semibold text-[14px] tracking-[-0.02em]">
            Envel
          </span>
        </Link>
        <button
          type="button"
          onClick={handleNewTransaction}
          title="New transaction (N)"
          className="w-7 h-7 rounded-[var(--r-sm)] border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] inline-flex items-center justify-center transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Primary CTA */}
      <div className="p-3">
        <Button
          variant="primary"
          className="w-full justify-between"
          onClick={handleNewTransaction}
        >
          <span className="inline-flex items-center gap-2">
            <Plus className="w-3.5 h-3.5" />
            New transaction
          </span>
          <span className="kbd bg-white/15 border-white/20 text-[var(--accent-fg)]">
            N
          </span>
        </Button>
      </div>

      {/* Navigation */}
      <nav className="px-2.5 space-y-0.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center justify-between px-2.5 h-[32px] rounded-[var(--r-sm)] text-[13px] font-medium transition-colors no-underline",
                active
                  ? "bg-[var(--bg-active)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
              )}
            >
              <span className="inline-flex items-center gap-2.5">
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </span>
              {"badge" in item && typeof item.badge === "number" && (
                <span className="text-[11px] mono px-1.5 py-0.5 rounded-full bg-[var(--bg-well)] text-[var(--text-muted)]">
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="my-3 mx-3 border-t border-[var(--border-subtle)]" />

      {/* Accounts */}
      <div className="px-3 flex-1 overflow-y-auto min-h-0">
        <div className="flex items-center justify-between px-1 mb-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
            Accounts
          </span>
          {onNewAccount && (
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onNewAccount();
              }}
              title="Add account"
              aria-label="Add account"
              className="w-5 h-5 rounded-[var(--r-xs)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {accountsLoading ? (
          <div className="space-y-1.5 px-1">
            <Skeleton className="h-6 w-full" />
            <Skeleton className="h-6 w-full" />
          </div>
        ) : activeAccounts.length === 0 ? (
          <p className="px-1 py-2 text-[12px] text-[var(--text-muted)]">
            No accounts yet.
          </p>
        ) : (
          <div className="space-y-0.5">
            {activeAccounts.map((acc) => (
              <div
                key={acc.id}
                className="group flex items-center justify-between px-2 py-1.5 rounded-[var(--r-sm)] text-[12.5px] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onSelectAccount?.(acc);
                  }}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <AccountTypeIcon type={acc.type} />
                  <span className="truncate text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]">
                    {acc.name}
                  </span>
                </button>
                <div className="flex items-center gap-1 shrink-0 ml-2">
                  {onEditAccount && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMobileOpen(false);
                        onEditAccount(acc);
                      }}
                      title={`Edit ${acc.name}`}
                      aria-label={`Edit ${acc.name}`}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 max-[960px]:opacity-100 w-5 h-5 rounded-[var(--r-xs)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-active)] inline-flex items-center justify-center transition-opacity cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  )}
                  <span className="amount mono text-[12px] text-[var(--text-primary)]">
                    {formatIDR(acc.balance)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-2 pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between px-2 text-[12.5px]">
          <span className="text-[var(--text-muted)] font-medium">
            Total cash
          </span>
          <span className="amount mono font-semibold text-[var(--text-primary)]">
            {formatIDR(totalCash)}
          </span>
        </div>
      </div>

      {/* Footer */}
      <div className="p-3 border-t border-[var(--border-subtle)] space-y-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={togglePrivacyMode}
            title="Toggle privacy mode (P)"
            className="flex-1 h-[30px] px-2.5 rounded-[var(--r-sm)] border border-[var(--border)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[12px] text-[var(--text-secondary)] flex items-center justify-between transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              {privacyMode ? (
                <EyeOff className="w-3.5 h-3.5" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
              Privacy
            </span>
            <span className="kbd">P</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            title="Toggle theme"
            aria-label="Toggle theme"
            className="w-[30px] h-[30px] rounded-[var(--r-sm)] border border-[var(--border)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] inline-flex items-center justify-center transition-colors cursor-pointer"
          >
            {resolvedTheme === "dark" ? (
              <Sun className="w-3.5 h-3.5" />
            ) : (
              <Moon className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-[var(--r-sm)] bg-[var(--bg-well)]">
          <Link
            to="/settings"
            search={{ tab: "account" }}
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2 min-w-0 flex-1 no-underline"
          >
            <div className="w-6 h-6 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-[10.5px] font-semibold flex items-center justify-center shrink-0">
              {getInitials(user.name, user.email)}
            </div>
            <div className="min-w-0">
              <div className="text-[12px] font-medium text-[var(--text-primary)] truncate">
                {user.name || user.email}
              </div>
            </div>
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            title="Sign out"
            aria-label="Sign out"
            className="w-6 h-6 rounded-[var(--r-xs)] text-[var(--text-muted)] hover:text-[var(--negative)] hover:bg-[var(--bg-hover)] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col min-[961px]:grid min-[961px]:grid-cols-[252px_1fr]">
      {/* Mobile topbar (<=960px) */}
      <header className="min-[961px]:hidden flex items-center justify-between px-4 h-[52px] border-b border-[var(--border)] bg-[var(--bg-surface)] sticky top-0 z-30">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
            className="w-8 h-8 rounded-[var(--r-sm)] border border-[var(--border)] inline-flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>
          <span className="font-semibold text-[14px] tracking-[-0.02em]">
            Envel
          </span>
        </div>
        <Button size="sm" variant="primary" onClick={handleNewTransaction}>
          <Plus className="w-3.5 h-3.5" />
          New
        </Button>
      </header>

      {/* Desktop sticky sidebar */}
      <aside className="hidden min-[961px]:block sticky top-0 h-screen border-r border-[var(--border)] bg-[var(--bg-surface)]">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="min-[961px]:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-[264px] max-w-[85vw] h-full bg-[var(--bg-surface)] border-r border-[var(--border)] z-10">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close menu"
              className="absolute right-3 top-3 w-7 h-7 rounded-[var(--r-sm)] inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main content */}
      <main className="flex-1 min-w-0 px-4 py-5 min-[961px]:px-8 min-[961px]:py-7">
        <div className="max-w-[1120px] mx-auto">{children}</div>
      </main>
    </div>
  );
}
