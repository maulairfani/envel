import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Check,
  Copy,
  Database,
  Download,
  FolderTree,
  Pencil,
  Plug,
  Shield,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type {
  AccountDto,
  CategoryDto,
  CategoryKind,
  EnvelopeDto,
  EnvelopeGroupDto,
  TransactionListDto,
  UserSettingsDto,
  WorkspaceSnapshotDto,
} from "@envel/contracts";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Input, Label } from "../../components/ui/Input";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { Select } from "../../components/ui/Select";
import { Switch } from "../../components/ui/Switch";
import { apiFetch, ApiError } from "../../lib/api";
import { authClient } from "../../lib/auth";
import {
  currentMonthPeriod,
  formatCycleRange,
  formatIDR,
  formatMonthLabel,
  getPeriodDateRange,
} from "../../lib/format";
import { usePreferences, type ThemePreference } from "../../lib/preferences";
import { queryKeys } from "../../lib/query-keys";

export type SettingsTab =
  | "general"
  | "account"
  | "mcp"
  | "categories"
  | "archive";

export interface SettingsPageProps {
  user: {
    id: string;
    name?: string | null;
    email: string;
    defaultCurrency?: string;
  };
  activeTab?: SettingsTab;
  onTabChange?: (tab: SettingsTab) => void;
}

const NAV_ITEMS: Array<{
  id: SettingsTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "general", label: "General", icon: SlidersHorizontal },
  { id: "account", label: "Account & Security", icon: Shield },
  { id: "mcp", label: "MCP & Clients", icon: Plug },
  { id: "categories", label: "Categories & Groups", icon: FolderTree },
  { id: "archive", label: "Archive & Integrity", icon: Database },
];

export function SettingsPage({
  user,
  activeTab,
  onTabChange,
}: SettingsPageProps) {
  const [internalTab, setInternalTab] = React.useState<SettingsTab>("general");
  const currentTab = activeTab ?? internalTab;
  const setTab = (tab: SettingsTab) => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };

  return (
    <div className="mx-auto w-full max-w-[960px] px-4 py-6 sm:px-6">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
          Settings
        </h1>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[204px_minmax(0,680px)] lg:items-start">
        <nav
          aria-label="Settings navigation"
          className="flex flex-row gap-1 overflow-x-auto pb-2 lg:sticky lg:top-6 lg:flex-col lg:overflow-visible lg:pb-0"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = currentTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors ${
                  active
                    ? "bg-[var(--bg-well)] text-[var(--text-primary)] font-semibold"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="min-w-0 space-y-6">
          {currentTab === "general" && (
            <GeneralTab defaultCurrency={user.defaultCurrency} />
          )}
          {currentTab === "account" && <AccountTab user={user} />}
          {currentTab === "mcp" && <McpTab />}
          {currentTab === "categories" && <CategoriesTab />}
          {currentTab === "archive" && <ArchiveTab />}
        </div>
      </div>
    </div>
  );
}

function SettingsGroup({
  title,
  description,
  headerAction,
  children,
}: {
  title: string;
  description?: string;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-5">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border)] pb-3">
        <div>
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
            {title}
          </h2>
          {description && (
            <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
              {description}
            </p>
          )}
        </div>
        {headerAction}
      </div>
      {children}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 1. General Tab                                                             */
/* -------------------------------------------------------------------------- */

function GeneralTab({ defaultCurrency }: { defaultCurrency?: string }) {
  const { theme, setTheme, privacyMode, setPrivacyMode } = usePreferences();
  const queryClient = useQueryClient();
  const [currency, setCurrency] = React.useState(defaultCurrency ?? "IDR");
  const [monthStartDay, setMonthStartDay] = React.useState<number | null>(null);

  const settingsQuery = useQuery({
    queryKey: queryKeys.settings,
    queryFn: () => apiFetch<UserSettingsDto>("/settings"),
  });

  React.useEffect(() => {
    if (settingsQuery.data) {
      setMonthStartDay(settingsQuery.data.monthStartDay);
    }
  }, [settingsQuery.data]);

  const updateSettingsMutation = useMutation({
    mutationFn: (nextMonthStartDay: number) =>
      apiFetch<UserSettingsDto>("/settings", {
        method: "PATCH",
        body: JSON.stringify({ monthStartDay: nextMonthStartDay }),
      }),
    onSuccess: async (data) => {
      setMonthStartDay(data.monthStartDay);
      queryClient.setQueryData(queryKeys.settings, data);
      await queryClient.invalidateQueries({ queryKey: ["workspace"] });
      toast.success("Budget cycle updated");
    },
    onError: (err) => {
      setMonthStartDay(settingsQuery.data?.monthStartDay ?? 1);
      toast.error(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Failed to update budget cycle",
      );
    },
  });

  const effectiveMonthStartDay =
    monthStartDay ?? settingsQuery.data?.monthStartDay ?? 1;
  const previewPeriod = currentMonthPeriod(new Date(), effectiveMonthStartDay);
  const previewRange = getPeriodDateRange(
    previewPeriod,
    effectiveMonthStartDay,
  );

  return (
    <SettingsGroup
      title="Preferences"
      description="Currency display, appearance, and workspace behavior."
    >
      <div className="divide-y divide-[var(--border)]">
        <div className="flex flex-wrap items-center justify-between gap-4 py-3 first:pt-0">
          <div>
            <div className="text-[13px] font-medium text-[var(--text-primary)]">
              Default currency
            </div>
            <div className="text-[12px] text-[var(--text-muted)]">
              Whole-unit integer formatting · Preview:{" "}
              <span className="amount font-medium text-[var(--text-primary)]">
                Rp 1.250.000
              </span>
            </div>
          </div>
          <Select
            aria-label="Default currency"
            value={currency}
            onChange={(e) => {
              setCurrency(e.target.value);
              toast.success("Currency preference updated");
            }}
            className="w-[140px]"
          >
            <option value="IDR">IDR (Rp)</option>
          </Select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 py-3">
          <div>
            <div className="text-[13px] font-medium text-[var(--text-primary)]">
              Budget cycle start
            </div>
            <div className="text-[12px] text-[var(--text-muted)]">
              Payday-aligned cycle · Current preview:{" "}
              <span className="font-medium text-[var(--text-primary)]">
                {formatCycleRange(
                  previewRange.periodStart,
                  previewRange.periodEnd,
                )}
              </span>{" "}
              ({formatMonthLabel(previewPeriod)}). Days beyond a month&apos;s
              length use its last day.
            </div>
          </div>
          <Select
            aria-label="Budget cycle start day"
            value={String(effectiveMonthStartDay)}
            onChange={(e) => {
              const nextMonthStartDay = Number(e.target.value);
              setMonthStartDay(nextMonthStartDay);
              updateSettingsMutation.mutate(nextMonthStartDay);
            }}
            disabled={
              settingsQuery.isLoading || updateSettingsMutation.isPending
            }
            className="w-[140px]"
          >
            {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
              <option key={day} value={day}>
                Day {day}
              </option>
            ))}
          </Select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 py-3">
          <div>
            <div className="text-[13px] font-medium text-[var(--text-primary)]">
              Appearance
            </div>
            <div className="text-[12px] text-[var(--text-muted)]">
              Choose how Envel looks on this device.
            </div>
          </div>
          <SegmentedControl<ThemePreference>
            value={theme}
            onChange={setTheme}
            options={[
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
              { value: "system", label: "System" },
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 py-3 last:pb-0">
          <div>
            <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-primary)]">
              <span>Privacy mode</span>
              <kbd className="rounded border border-[var(--border)] bg-[var(--bg-well)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                P
              </kbd>
            </div>
            <div className="text-[12px] text-[var(--text-muted)]">
              Blur all monetary amounts across the dashboard.
            </div>
          </div>
          <Switch
            aria-label="Privacy mode"
            checked={privacyMode}
            onCheckedChange={setPrivacyMode}
          />
        </div>
      </div>
    </SettingsGroup>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Account & Security Tab                                                  */
/* -------------------------------------------------------------------------- */

interface SessionItem {
  id: string;
  token?: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  updatedAt?: string | Date;
  isCurrent?: boolean;
}

function AccountTab({
  user,
}: {
  user: { id: string; name?: string | null; email: string };
}) {
  const [name, setName] = React.useState(user.name ?? "");
  const [savingProfile, setSavingProfile] = React.useState(false);

  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [savingPassword, setSavingPassword] = React.useState(false);

  const [sessions, setSessions] = React.useState<SessionItem[]>([]);
  const [loadingSessions, setLoadingSessions] = React.useState(true);

  const fetchSessions = React.useCallback(async () => {
    setLoadingSessions(true);
    try {
      const client = authClient as unknown as {
        listSessions?: () => Promise<{ data?: SessionItem[] | null }>;
      };
      if (typeof client.listSessions === "function") {
        const res = await client.listSessions();
        if (Array.isArray(res?.data)) {
          setSessions(res.data);
        } else {
          setSessions([]);
        }
      } else {
        setSessions([]);
      }
    } catch {
      setSessions([]);
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  React.useEffect(() => {
    void fetchSessions();
  }, [fetchSessions]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("Display name cannot be empty");
      return;
    }
    setSavingProfile(true);
    try {
      const res = await authClient.updateUser({ name: trimmed });
      if (res && "error" in res && res.error) {
        toast.error(res.error.message ?? "Failed to update profile");
      } else {
        toast.success("Profile updated");
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to update profile",
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || !newPassword) {
      toast.error("Please fill in both password fields");
      return;
    }
    if (newPassword.length < 8) {
      toast.error("New password must be at least 8 characters");
      return;
    }
    setSavingPassword(true);
    try {
      const res = await authClient.changePassword({
        currentPassword,
        newPassword,
      });
      if (res && "error" in res && res.error) {
        toast.error(res.error.message ?? "Failed to update password");
      } else {
        setCurrentPassword("");
        setNewPassword("");
        toast.success("Password updated");
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to update password",
      );
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRevokeSession = async (session: SessionItem) => {
    try {
      const client = authClient as unknown as {
        revokeSession?: (args: { token: string }) => Promise<unknown>;
      };
      if (typeof client.revokeSession === "function" && session.token) {
        await client.revokeSession({ token: session.token });
        toast.success("Session revoked");
        await fetchSessions();
      }
    } catch {
      toast.error("Failed to revoke session");
    }
  };

  const handleRevokeOtherSessions = async () => {
    try {
      const client = authClient as unknown as {
        revokeOtherSessions?: () => Promise<unknown>;
      };
      if (typeof client.revokeOtherSessions === "function") {
        await client.revokeOtherSessions();
        toast.success("Signed out other devices");
        await fetchSessions();
      }
    } catch {
      toast.error("Failed to sign out other devices");
    }
  };

  return (
    <div className="space-y-6">
      <SettingsGroup
        title="Profile"
        description="Personal details associated with your session."
      >
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="profile-name">Display name</Label>
              <Input
                id="profile-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={savingProfile}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="profile-email">Email</Label>
              <Input
                id="profile-email"
                type="email"
                value={user.email}
                readOnly
                disabled
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={savingProfile}
            >
              {savingProfile ? "Saving..." : "Save profile"}
            </Button>
          </div>
        </form>
      </SettingsGroup>

      <SettingsGroup
        title="Password"
        description="Update your email & password credentials."
      >
        <form onSubmit={handleChangePassword} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pwd-current">Current password</Label>
              <Input
                id="pwd-current"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••"
                disabled={savingPassword}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pwd-new">New password</Label>
              <Input
                id="pwd-new"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min. 8 characters"
                disabled={savingPassword}
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              disabled={savingPassword}
            >
              {savingPassword ? "Updating..." : "Update password"}
            </Button>
          </div>
        </form>
      </SettingsGroup>

      <SettingsGroup
        title="Active sessions"
        description="Devices currently authenticated with your workspace."
        headerAction={
          sessions.length > 1 ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleRevokeOtherSessions}
            >
              Sign out other devices
            </Button>
          ) : null
        }
      >
        {loadingSessions ? (
          <p className="text-[13px] text-[var(--text-muted)]">
            Loading sessions...
          </p>
        ) : sessions.length === 0 ? (
          <p className="text-[13px] text-[var(--text-muted)]">
            No active session details available.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {sessions.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)]">
                    <span className="truncate">
                      {s.userAgent || "Unknown device"}
                    </span>
                    {s.isCurrent && <Badge variant="positive">Current</Badge>}
                  </div>
                  <div className="text-[12px] text-[var(--text-muted)]">
                    {s.ipAddress ? `${s.ipAddress} · ` : ""}
                    {s.updatedAt
                      ? new Date(s.updatedAt).toLocaleString()
                      : "Active"}
                  </div>
                </div>
                {!s.isCurrent && s.token && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => handleRevokeSession(s)}
                  >
                    Revoke
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </SettingsGroup>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. MCP & Clients Tab                                                       */
/* -------------------------------------------------------------------------- */

function McpTab() {
  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://envel.app";
  const mcpUrl = `${origin}/mcp`;
  const snippet = JSON.stringify(
    {
      mcpServers: {
        envel: {
          url: mcpUrl,
          transport: "streamable-http",
        },
      },
    },
    null,
    2,
  );

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied to clipboard`);
    } catch {
      toast.error(`Failed to copy ${label}`);
    }
  };

  return (
    <SettingsGroup
      title="MCP Server Endpoint"
      description="Connect external AI clients using OAuth 2.1 Streamable HTTP."
    >
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label>Server URL</Label>
          <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-well)] px-3 py-2">
            <span className="truncate font-mono text-[12.5px] text-[var(--text-primary)]">
              {mcpUrl}
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => copyText(mcpUrl, "Endpoint URL")}
            >
              <Copy className="mr-1.5 h-3.5 w-3.5" />
              Copy
            </Button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label>Client configuration</Label>
            <button
              type="button"
              onClick={() => copyText(snippet, "JSON snippet")}
              className="text-[12px] font-medium text-[var(--accent)] hover:underline"
            >
              Copy JSON
            </button>
          </div>
          <pre className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--bg-well)] p-3 font-mono text-[12px] leading-relaxed text-[var(--text-primary)]">
            {snippet}
          </pre>
        </div>
      </div>
    </SettingsGroup>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Categories & Groups Tab                                                 */
/* -------------------------------------------------------------------------- */

function CategoriesTab() {
  const queryClient = useQueryClient();
  const [newCatName, setNewCatName] = React.useState("");
  const [newCatKind, setNewCatKind] = React.useState<CategoryKind>("expense");
  const [newCatParentId, setNewCatParentId] = React.useState("");

  const [editingCatId, setEditingCatId] = React.useState<string | null>(null);
  const [editingCatName, setEditingCatName] = React.useState("");

  const [newGroupName, setNewGroupName] = React.useState("");
  const [editingGroupId, setEditingGroupId] = React.useState<string | null>(
    null,
  );
  const [editingGroupName, setEditingGroupName] = React.useState("");

  const { data: categories = [] } = useQuery({
    queryKey: queryKeys.categories,
    queryFn: () => apiFetch<CategoryDto[]>("/categories"),
  });

  const { data: groups = [] } = useQuery({
    queryKey: ["envelope-groups"],
    queryFn: () => apiFetch<EnvelopeGroupDto[]>("/envelope-groups"),
  });

  const activeCategories = categories.filter((c) => !c.isArchived);
  const topLevelParents = activeCategories.filter((c) => !c.parentId);
  const matchingParents = topLevelParents.filter((c) => c.kind === newCatKind);
  const activeGroups = groups.filter((g) => !g.isArchived);

  const addCategoryMutation = useMutation({
    mutationFn: async () => {
      const trimmed = newCatName.trim();
      if (!trimmed) throw new Error("Category name is required");
      await apiFetch<CategoryDto>("/categories", {
        method: "POST",
        body: JSON.stringify({
          name: trimmed,
          kind: newCatKind,
          parentId: newCatParentId || null,
        }),
      });
    },
    onSuccess: async () => {
      setNewCatName("");
      setNewCatParentId("");
      await queryClient.invalidateQueries({ queryKey: queryKeys.categories });
      toast.success("Category added");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Failed to add category",
      );
    },
  });

  const renameCategoryMutation = useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const trimmed = name.trim();
      if (!trimmed) throw new Error("Category name is required");
      await apiFetch<CategoryDto>(`/categories/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: trimmed }),
      });
    },
    onSuccess: async () => {
      setEditingCatId(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.categories });
      toast.success("Category renamed");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Failed to rename category",
      );
    },
  });

  const archiveCategoryMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiFetch<CategoryDto>(`/categories/${id}/archive`, {
        method: "POST",
        body: JSON.stringify({ archived: true }),
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.categories });
      toast.success("Category archived");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Failed to archive category",
      );
    },
  });

  const addGroupMutation = useMutation({
    mutationFn: async () => {
      const trimmed = newGroupName.trim();
      if (!trimmed) throw new Error("Group name is required");
      await apiFetch<EnvelopeGroupDto>("/envelope-groups", {
        method: "POST",
        body: JSON.stringify({ name: trimmed }),
      });
    },
    onSuccess: async () => {
      setNewGroupName("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["envelope-groups"] }),
        queryClient.invalidateQueries({ queryKey: ["workspace"] }),
      ]);
      toast.success("Envelope group added");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Failed to add group",
      );
    },
  });

  const renameGroupMutation = useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const trimmed = name.trim();
      if (!trimmed) throw new Error("Group name is required");
      await apiFetch<EnvelopeGroupDto>(`/envelope-groups/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: trimmed }),
      });
    },
    onSuccess: async () => {
      setEditingGroupId(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["envelope-groups"] }),
        queryClient.invalidateQueries({ queryKey: ["workspace"] }),
      ]);
      toast.success("Envelope group renamed");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Failed to rename group",
      );
    },
  });

  const archiveGroupMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiFetch<EnvelopeGroupDto>(`/envelope-groups/${id}/archive`, {
        method: "POST",
        body: JSON.stringify({ archived: true }),
      });
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["envelope-groups"] }),
        queryClient.invalidateQueries({ queryKey: ["workspace"] }),
      ]);
      toast.success("Envelope group archived");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Failed to archive group",
      );
    },
  });

  return (
    <div className="space-y-6">
      <SettingsGroup
        title="Categories"
        description="Analytics classification for expenses and income (up to 1 level of nesting)."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addCategoryMutation.mutate();
          }}
          className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-[1.2fr_0.8fr_1fr_auto]"
        >
          <Input
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="New category name"
          />
          <Select
            value={newCatKind}
            onChange={(e) => {
              setNewCatKind(e.target.value as CategoryKind);
              setNewCatParentId("");
            }}
          >
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </Select>
          <Select
            value={newCatParentId}
            onChange={(e) => setNewCatParentId(e.target.value)}
          >
            <option value="">Top-level</option>
            {matchingParents.map((p) => (
              <option key={p.id} value={p.id}>
                Under {p.name}
              </option>
            ))}
          </Select>
          <Button
            type="submit"
            variant="primary"
            disabled={addCategoryMutation.isPending}
          >
            Add
          </Button>
        </form>

        {topLevelParents.length === 0 ? (
          <p className="text-[13px] text-[var(--text-muted)]">
            No active categories yet.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {topLevelParents.map((parent) => {
              const children = activeCategories.filter(
                (c) => c.parentId === parent.id,
              );
              const isEditing = editingCatId === parent.id;
              return (
                <div
                  key={parent.id}
                  className="space-y-2 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    {isEditing ? (
                      <div className="flex flex-1 items-center gap-2">
                        <Input
                          value={editingCatName}
                          onChange={(e) => setEditingCatName(e.target.value)}
                          className="h-8 max-w-[240px]"
                          autoFocus
                        />
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={() =>
                            renameCategoryMutation.mutate({
                              id: parent.id,
                              name: editingCatName,
                            })
                          }
                        >
                          <Check className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingCatId(null)}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] font-medium text-[var(--text-primary)]">
                          {parent.name}
                        </span>
                        <Badge
                          variant={
                            parent.kind === "income" ? "positive" : "neutral"
                          }
                        >
                          {parent.kind}
                        </Badge>
                      </div>
                    )}

                    {!isEditing && (
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditingCatId(parent.id);
                            setEditingCatName(parent.name);
                          }}
                          aria-label={`Rename ${parent.name}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            archiveCategoryMutation.mutate(parent.id)
                          }
                        >
                          Archive
                        </Button>
                      </div>
                    )}
                  </div>

                  {children.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pl-3">
                      {children.map((ch) => (
                        <Badge
                          key={ch.id}
                          variant="neutral"
                          className="gap-1.5 px-2 py-0.5"
                        >
                          <span>{ch.name}</span>
                          <button
                            type="button"
                            onClick={() =>
                              archiveCategoryMutation.mutate(ch.id)
                            }
                            className="text-[11px] leading-none text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            title={`Archive ${ch.name}`}
                            aria-label={`Archive ${ch.name}`}
                          >
                            ×
                          </button>
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </SettingsGroup>

      <SettingsGroup
        title="Envelope groups"
        description="Organize envelopes on the Budget screen."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addGroupMutation.mutate();
          }}
          className="mb-4 flex gap-2"
        >
          <Input
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            placeholder="New group name (e.g. Investasi)"
          />
          <Button
            type="submit"
            variant="secondary"
            disabled={addGroupMutation.isPending}
          >
            Add group
          </Button>
        </form>

        {activeGroups.length === 0 ? (
          <p className="text-[13px] text-[var(--text-muted)]">
            No active envelope groups.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {activeGroups.map((g) => {
              const isEditing = editingGroupId === g.id;
              return (
                <div
                  key={g.id}
                  className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                >
                  {isEditing ? (
                    <div className="flex flex-1 items-center gap-2">
                      <Input
                        value={editingGroupName}
                        onChange={(e) => setEditingGroupName(e.target.value)}
                        className="h-8 max-w-[240px]"
                        autoFocus
                      />
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() =>
                          renameGroupMutation.mutate({
                            id: g.id,
                            name: editingGroupName,
                          })
                        }
                      >
                        <Check className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingGroupId(null)}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : (
                    <span className="text-[13px] font-medium text-[var(--text-primary)]">
                      {g.name}
                    </span>
                  )}

                  {!isEditing && (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditingGroupId(g.id);
                          setEditingGroupName(g.name);
                        }}
                        aria-label={`Rename ${g.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => archiveGroupMutation.mutate(g.id)}
                      >
                        Archive
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </SettingsGroup>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Archive & Integrity Tab                                                 */
/* -------------------------------------------------------------------------- */

type ArchiveSubTab = "envelopes" | "accounts" | "categories";

function ArchiveTab() {
  const queryClient = useQueryClient();
  const period = currentMonthPeriod();
  const [archiveTab, setArchiveTab] =
    React.useState<ArchiveSubTab>("envelopes");
  const [exporting, setExporting] = React.useState<"csv" | "json" | null>(null);

  const { data: workspace } = useQuery({
    queryKey: queryKeys.workspace(period),
    queryFn: () =>
      apiFetch<WorkspaceSnapshotDto>(`/workspace?period=${period}`),
  });

  const { data: allEnvelopes = [] } = useQuery({
    queryKey: ["envelopes", { includeArchived: true }],
    queryFn: () => apiFetch<EnvelopeDto[]>("/envelopes?includeArchived=true"),
  });

  const { data: allAccounts = [] } = useQuery({
    queryKey: ["accounts", { includeArchived: true }],
    queryFn: () => apiFetch<AccountDto[]>("/accounts?includeArchived=true"),
  });

  const { data: allCategories = [] } = useQuery({
    queryKey: ["categories", { includeArchived: true }],
    queryFn: () => apiFetch<CategoryDto[]>("/categories?includeArchived=true"),
  });

  const archivedEnvelopes = allEnvelopes.filter((e) => e.isArchived);
  const archivedAccounts = allAccounts.filter((a) => a.isArchived);
  const archivedCategories = allCategories.filter((c) => c.isArchived);

  const restoreMutation = useMutation({
    mutationFn: async ({ kind, id }: { kind: ArchiveSubTab; id: string }) => {
      await apiFetch(`/${kind}/${id}/archive`, {
        method: "POST",
        body: JSON.stringify({ archived: false }),
      });
    },
    onSuccess: async (_, vars) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["workspace"] }),
        queryClient.invalidateQueries({ queryKey: [vars.kind] }),
      ]);
      toast.success("Item restored");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Failed to restore item",
      );
    },
  });

  const handleExport = async (format: "csv" | "json") => {
    setExporting(format);
    try {
      const [txList, ws] = await Promise.all([
        apiFetch<TransactionListDto>("/transactions?limit=200"),
        workspace
          ? Promise.resolve(workspace)
          : apiFetch<WorkspaceSnapshotDto>(`/workspace?period=${period}`),
      ]);

      let content = "";
      let mime = "application/json";
      if (format === "json") {
        content = JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            period: ws.period,
            workspace: ws,
            transactions: txList.items,
          },
          null,
          2,
        );
      } else {
        mime = "text/csv;charset=utf-8";
        const headers = [
          "id",
          "occurredDate",
          "type",
          "amount",
          "accountId",
          "transferAccountId",
          "categoryId",
          "envelopeId",
          "payee",
          "memo",
        ];
        const escapeCell = (v: unknown) => {
          const s = v === null || v === undefined ? "" : String(v);
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        };
        const rows = txList.items.map((t) =>
          [
            t.id,
            t.occurredDate,
            t.type,
            t.amount,
            t.accountId,
            t.transferAccountId,
            t.categoryId,
            t.envelopeId,
            t.payee,
            t.memo,
          ]
            .map(escapeCell)
            .join(","),
        );
        content = [headers.join(","), ...rows].join("\n");
      }

      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `envel-backup-${period}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${format.toUpperCase()} backup`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to export backup",
      );
    } finally {
      setExporting(null);
    }
  };

  const inv = workspace?.invariant;
  const activeEnvelopesSum = workspace
    ? workspace.envelopes
        .filter((e) => !e.isArchived)
        .reduce((sum, e) => sum + e.available, 0)
    : 0;
  const archivedEnvelopeHeld = inv
    ? inv.totalEnvelopes - activeEnvelopesSum
    : 0;

  return (
    <div className="space-y-6">
      <SettingsGroup
        title="Archive vault"
        description="Restore archived accounts, envelopes, or categories at any time."
        headerAction={
          <SegmentedControl<ArchiveSubTab>
            value={archiveTab}
            onChange={setArchiveTab}
            options={[
              {
                value: "envelopes",
                label: `Envelopes (${archivedEnvelopes.length})`,
              },
              {
                value: "accounts",
                label: `Accounts (${archivedAccounts.length})`,
              },
              {
                value: "categories",
                label: `Categories (${archivedCategories.length})`,
              },
            ]}
          />
        }
      >
        {archiveTab === "envelopes" && (
          <ArchiveList
            emptyText="No archived envelopes."
            items={archivedEnvelopes.map((e) => ({
              id: e.id,
              title: e.name,
              subtitle: "Archived envelope",
            }))}
            onRestore={(id) =>
              restoreMutation.mutate({ kind: "envelopes", id })
            }
          />
        )}
        {archiveTab === "accounts" && (
          <ArchiveList
            emptyText="No archived accounts."
            items={archivedAccounts.map((a) => ({
              id: a.id,
              title: a.name,
              subtitle: `Type: ${a.type}`,
            }))}
            onRestore={(id) => restoreMutation.mutate({ kind: "accounts", id })}
          />
        )}
        {archiveTab === "categories" && (
          <ArchiveList
            emptyText="No archived categories."
            items={archivedCategories.map((c) => ({
              id: c.id,
              title: c.name,
              subtitle: c.kind,
            }))}
            onRestore={(id) =>
              restoreMutation.mutate({ kind: "categories", id })
            }
          />
        )}
      </SettingsGroup>

      <SettingsGroup
        title="Ledger integrity"
        description={`Real-time verification of account cash against Ready to Assign and envelopes (${formatMonthLabel(period)}).`}
      >
        {inv ? (
          <div className="space-y-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg-well)] p-4 text-[13px]">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">
                Total cash across accounts
              </span>
              <span className="amount font-semibold text-[var(--text-primary)]">
                {formatIDR(inv.totalCash)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">
                Ready to Assign + Envelopes
              </span>
              <span className="amount font-semibold text-[var(--text-primary)]">
                {formatIDR(inv.totalRta + inv.totalEnvelopes)}
              </span>
            </div>
            {archivedEnvelopeHeld !== 0 && (
              <div className="flex justify-between text-[12px] text-[var(--warning)]">
                <span>Held inside archived envelopes</span>
                <span className="amount">
                  {formatIDR(archivedEnvelopeHeld)}
                </span>
              </div>
            )}
            <div className="my-1 h-px bg-[var(--border)]" />
            <div className="flex items-center justify-between">
              <span className="font-medium text-[var(--text-primary)]">
                Discrepancy
              </span>
              <Badge
                variant={inv.isBalanced ? "positive" : "negative"}
                className="amount"
              >
                {formatIDR(inv.discrepancy)} ·{" "}
                {inv.isBalanced ? "Balanced" : "Unbalanced"}
              </Badge>
            </div>
          </div>
        ) : (
          <p className="text-[13px] text-[var(--text-muted)]">
            Loading ledger integrity...
          </p>
        )}
      </SettingsGroup>

      <SettingsGroup
        title="Data export"
        description="Download a local backup of your ledger transactions and budget snapshot."
      >
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={exporting !== null}
            onClick={() => handleExport("csv")}
          >
            <Download className="mr-1.5 h-4 w-4" />
            {exporting === "csv" ? "Exporting..." : "Export CSV"}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={exporting !== null}
            onClick={() => handleExport("json")}
          >
            <Download className="mr-1.5 h-4 w-4" />
            {exporting === "json" ? "Exporting..." : "Export JSON"}
          </Button>
        </div>
      </SettingsGroup>
    </div>
  );
}

function ArchiveList({
  items,
  emptyText,
  onRestore,
}: {
  items: Array<{ id: string; title: string; subtitle: string }>;
  emptyText: string;
  onRestore: (id: string) => void;
}) {
  if (items.length === 0) {
    return (
      <p className="py-2 text-[13px] text-[var(--text-muted)]">{emptyText}</p>
    );
  }
  return (
    <div className="divide-y divide-[var(--border)]">
      {items.map((item) => (
        <div
          key={item.id}
          className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
        >
          <div>
            <div className="text-[13px] font-medium text-[var(--text-primary)]">
              {item.title}
            </div>
            <div className="text-[12px] text-[var(--text-muted)]">
              {item.subtitle}
            </div>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => onRestore(item.id)}
          >
            Restore
          </Button>
        </div>
      ))}
    </div>
  );
}
