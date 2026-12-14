"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  LogOut,
  Plus,
  ShieldCheck,
  Users,
  RefreshCcw,
  Pencil,
  Eye,
  EyeOff,
  CreditCard,
} from "lucide-react";
import dynamic from "next/dynamic";
import { fetchJson } from "@/lib/http";
import { toTenantMapPoints } from "@/lib/tenant-map-points";
import { PageHeader } from "./ui/page-header";
import { CardHeading } from "./ui/card-heading";
import { EmptyState } from "./ui/empty-state";
import { Skeleton, SkeletonRows } from "./ui/skeleton";
import { TenantCell } from "./ui/tenant-cell";
import { StatusPill } from "./ui/status-pill";
import { Modal } from "./ui/modal";
import { DialogActions } from "./ui/dialog-actions";
import { Select } from "./select";
import { Toast } from "./ui/toast";
import { useToast } from "@/lib/hooks/use-toast";
import { SearchInput } from "./ui/search-input";
import { Pagination } from "./ui/pagination";

const PAGE_SIZE = 10;

type SubscriptionPackage = {
  code: string;
  displayName: string;
  defaultMaxFirms: number | null;
  defaultMaxStaffPerFirm: number | null;
  defaultMaxStaffTotal: number | null;
  defaultMaxProducts: number | null;
  defaultMaxCategories: number | null;
  defaultMaxCategoryMappings: number | null;
  defaultMaxTransportFirms: number | null;
  defaultMaxAttributes: number | null;
  monthlyPrice: number;
};

type PaymentStatus = "Pending" | "Paid" | "Failed" | "Cancelled";

type TenantUsage = {
  tenantId: number;
  tenantName: string;
  sourceUrl: string | null;
  subscriptionPackage: string;
  isCustomOverride: boolean;
  maxFirms: number | null;
  firmsUsed: number;
  maxStaffPerFirm: number | null;
  maxStaffTotal: number | null;
  staffUsed: number;
  maxProducts: number | null;
  maxCategories: number | null;
  maxCategoryMappings: number | null;
  maxTransportFirms: number | null;
  maxAttributes: number | null;
  isActive: boolean;
  ownerUsername: string;
  ownerEmail: string;
  ownerFirstName: string | null;
  ownerLastName: string | null;
  paymentStatus: PaymentStatus;
  paymentAmount: number | null;
  paymentLinkUrl: string | null;
  subscriptionExpiresAt: string | null;
  isAccessBlocked: boolean;
  onboardingStage: "payment_pending" | "setup_pending" | "onboarded";
  onboardingStageLabel: string;
  city: string | null;
  state: string | null;
};

const TenantMap = dynamic(() => import("./tenant-map"), {
  ssr: false,
  loading: () => <div className="tenant-map-canvas tenant-map-loading">Loading map…</div>,
});

const ONBOARDING_TONE: Record<TenantUsage["onboardingStage"], "amber" | "green"> = {
  payment_pending: "amber",
  setup_pending: "amber",
  onboarded: "green",
};

const CHART_COLORS = ["#6366f1", "#22c55e", "#f59e0b", "#06b6d4", "#a855f7", "#ef4444"];
const PAYMENT_CHART_COLORS: Record<PaymentStatus, string> = {
  Paid: "#22c55e",
  Pending: "#f59e0b",
  Failed: "#ef4444",
  Cancelled: "#94a3b8",
};
const ONBOARDING_CHART_COLORS: Record<TenantUsage["onboardingStage"], string> = {
  payment_pending: "#f59e0b",
  setup_pending: "#06b6d4",
  onboarded: "#22c55e",
};

function MiniBarRow({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="bar-row">
      <span className="bar-label" title={label}>
        {label}
      </span>
      <div className="bar-track">
        <div className="bar-fill" style={{ width: `${pct}%`, background: color }} />
      </div>
      <span className="bar-value">{value}</span>
    </div>
  );
}

function MiniDonut({ segments }: { segments: { label: string; value: number; color: string }[] }) {
  const total = segments.reduce((s, seg) => s + seg.value, 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 108 108" width={120} height={120}>
        <g transform="translate(54,54) rotate(-90)">
          <circle r={radius} fill="none" stroke="var(--border-soft, #e2e8f0)" strokeWidth={16} />
          {total > 0 &&
            segments.map((seg) => {
              const fraction = seg.value / total;
              const dash = fraction * circumference;
              const circle = (
                <circle
                  key={seg.label}
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={16}
                  strokeDasharray={`${dash} ${circumference - dash}`}
                  strokeDashoffset={-offset}
                  strokeLinecap="butt"
                />
              );
              offset += dash;
              return circle;
            })}
        </g>
        <text x={54} y={50} textAnchor="middle" fontSize={18} fontWeight={700} fill="var(--text-primary, #0f172a)">
          {total}
        </text>
        <text x={54} y={66} textAnchor="middle" fontSize={9} fill="var(--text-muted, #64748b)">
          total
        </text>
      </svg>
      <ul className="donut-legend">
        {segments.map((seg) => (
          <li key={seg.label}>
            <span className="dot" style={{ background: seg.color }} />
            {seg.label}
            <strong>{seg.value}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

function OnboardingStagePill({ stage, label }: { stage: TenantUsage["onboardingStage"]; label: string }) {
  return <span className={`usage-pill usage-${ONBOARDING_TONE[stage]}`}>{label}</span>;
}

function fmtLimit(value: number | null) {
  return value === null || value >= 2147483647 ? "∞" : String(value);
}

function usageRatio(used: number, max: number | null) {
  if (max === null || max === 0) return 0;
  return used / max;
}

function UsagePill({ used, max }: { used: number; max: number | null }) {
  const ratio = usageRatio(used, max);
  const tone = max !== null && used >= max ? "red" : ratio >= 0.8 ? "amber" : "green";
  return (
    <span className={`usage-pill usage-${tone}`}>
      {used}/{fmtLimit(max)}
    </span>
  );
}

const PAYMENT_TONE: Record<PaymentStatus, "green" | "amber" | "red"> = {
  Paid: "green",
  Pending: "amber",
  Failed: "red",
  Cancelled: "red",
};

function PaymentStatusPill({ status, isAccessBlocked }: { status: PaymentStatus; isAccessBlocked: boolean }) {
  const expired = status === "Paid" && isAccessBlocked;
  return (
    <span className={`usage-pill usage-${expired ? "red" : PAYMENT_TONE[status]}`}>
      {expired ? "Expired" : status}
    </span>
  );
}

function fmtDate(value: string | null) {
  if (!value) return null;
  return new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}


export default function AdminDashboard() {
  const router = useRouter();
  const [tenants, setTenants] = useState<TenantUsage[]>([]);
  const [packages, setPackages] = useState<SubscriptionPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<TenantUsage | null>(null);
  const { toast, show: notify, dismiss: dismissToast } = useToast();

  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [stageFilter, setStageFilter] = useState("all");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const [tenantsData, packagesData] = await Promise.all([
          fetchJson<TenantUsage[]>(
            "/api/tenants",
            { signal: controller.signal },
            "Unable to load tenants.",
          ),
          fetchJson<SubscriptionPackage[]>(
            "/api/subscription-packages",
            { signal: controller.signal },
            "Unable to load subscription packages.",
          ),
        ]);
        if (!controller.signal.aborted) {
          setTenants(tenantsData);
          setPackages(packagesData);
        }
      } catch (err) {
        if (!controller.signal.aborted)
          setError(err instanceof Error ? err.message : "Unable to load data.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [retry]);

  const [resendingId, setResendingId] = useState<number | null>(null);

  async function resendPaymentLink(tenant: TenantUsage) {
    setResendingId(tenant.tenantId);
    try {
      const result = await fetchJson<{ paymentLinkUrl: string; emailSent: boolean }>(
        `/api/tenants/${tenant.tenantId}/resend-payment-link`,
        { method: "POST" },
        "Unable to resend payment link.",
      );
      notify(
        result.emailSent
          ? `Payment link resent to ${tenant.ownerEmail}.`
          : "Payment link created, but the email could not be sent.",
      );
      setRetry((n) => n + 1);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Unable to resend payment link.");
    } finally {
      setResendingId(null);
    }
  }

  const [markingPaidId, setMarkingPaidId] = useState<number | null>(null);

  async function markPaid(tenant: TenantUsage) {
    if (!window.confirm(`Mark "${tenant.tenantName}" as paid for a fresh 1-month cycle? Use this only for grandfathering or an offline payment — it does not touch Razorpay.`))
      return;
    setMarkingPaidId(tenant.tenantId);
    try {
      await fetchJson(
        `/api/tenants/${tenant.tenantId}/mark-paid`,
        { method: "POST" },
        "Unable to mark tenant as paid.",
      );
      notify(`"${tenant.tenantName}" marked Paid for the next month.`);
      setRetry((n) => n + 1);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Unable to mark tenant as paid.");
    } finally {
      setMarkingPaidId(null);
    }
  }

  async function logout() {
    try {
      await fetch("/api/logout", { method: "POST" });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  const totals = useMemo(
    () => ({
      tenants: tenants.length,
      firms: tenants.reduce((sum, t) => sum + t.firmsUsed, 0),
      staff: tenants.reduce((sum, t) => sum + t.staffUsed, 0),
      atLimit: tenants.filter(
        (t) =>
          (t.maxFirms !== null && t.firmsUsed >= t.maxFirms) ||
          (t.maxStaffTotal !== null && t.staffUsed >= t.maxStaffTotal),
      ).length,
    }),
    [tenants],
  );

  const planBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of tenants) counts.set(t.subscriptionPackage, (counts.get(t.subscriptionPackage) ?? 0) + 1);
    return packages
      .map((p) => ({ code: p.code, label: p.displayName, value: counts.get(p.code) ?? 0 }))
      .sort((a, b) => b.value - a.value);
  }, [tenants, packages]);
  const maxPlanBreakdown = Math.max(1, ...planBreakdown.map((p) => p.value));

  const paymentStatusBreakdown = useMemo(() => {
    const counts = new Map<PaymentStatus, number>();
    for (const t of tenants) counts.set(t.paymentStatus, (counts.get(t.paymentStatus) ?? 0) + 1);
    return (["Paid", "Pending", "Failed", "Cancelled"] as PaymentStatus[])
      .filter((s) => counts.has(s))
      .map((label) => ({ label, value: counts.get(label) ?? 0, color: PAYMENT_CHART_COLORS[label] }));
  }, [tenants]);

  const onboardingBreakdown = useMemo(() => {
    const counts = new Map<TenantUsage["onboardingStage"], number>();
    for (const t of tenants) counts.set(t.onboardingStage, (counts.get(t.onboardingStage) ?? 0) + 1);
    return (["payment_pending", "setup_pending", "onboarded"] as TenantUsage["onboardingStage"][])
      .filter((s) => counts.has(s))
      .map((stage) => ({
        stage,
        label: tenants.find((t) => t.onboardingStage === stage)?.onboardingStageLabel ?? stage,
        value: counts.get(stage) ?? 0,
      }));
  }, [tenants]);
  const maxOnboardingBreakdown = Math.max(1, ...onboardingBreakdown.map((o) => o.value));

  const statusBreakdown = useMemo(() => {
    const active = tenants.filter((t) => t.isActive).length;
    const inactive = tenants.length - active;
    return [
      { label: "Active", value: active, color: "#22c55e" },
      { label: "Inactive", value: inactive, color: "#ef4444" },
    ].filter((s) => s.value > 0);
  }, [tenants]);

  const [showMap, setShowMap] = useState(true);
  const mapPoints = useMemo(() => toTenantMapPoints(tenants), [tenants]);

  useEffect(() => {
    setPage(1);
  }, [search, planFilter, statusFilter, paymentFilter, stageFilter]);

  const filteredTenants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenants.filter((t) => {
      if (planFilter !== "all" && t.subscriptionPackage !== planFilter) return false;
      if (statusFilter === "active" && !t.isActive) return false;
      if (statusFilter === "inactive" && t.isActive) return false;
      if (paymentFilter !== "all" && t.paymentStatus !== paymentFilter) return false;
      if (stageFilter !== "all" && t.onboardingStage !== stageFilter) return false;
      if (
        q &&
        !t.tenantName.toLowerCase().includes(q) &&
        !t.ownerUsername.toLowerCase().includes(q) &&
        !t.ownerEmail.toLowerCase().includes(q)
      )
        return false;
      return true;
    });
  }, [tenants, search, planFilter, statusFilter, paymentFilter, stageFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredTenants.length / PAGE_SIZE));
  const pagedTenants = filteredTenants.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <>
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-left">
            <span className="topbar-label">Platform Admin</span>
          </div>
          <div className="topbar-right">
            <button type="button" className="button" onClick={() => setRetry((n) => n + 1)}>
              <RefreshCcw size={16} /> Refresh
            </button>
            <button type="button" className="button" onClick={logout}>
              <LogOut size={16} /> Sign out
            </button>
          </div>
        </header>
        <main className="content">
          <PageHeader
            trail="Admin"
            title="Tenants & Subscriptions"
            description="Create tenants, assign subscription plans, and manage firm/staff limits."
            actions={
              <button type="button" className="primary" onClick={() => setCreating(true)}>
                <Plus size={17} /> Add tenant
              </button>
            }
          />

          <section className="stats">
            {[
              { label: "Tenants", value: totals.tenants, icon: ShieldCheck, color: "purple" },
              { label: "Firms provisioned", value: totals.firms, icon: Building2, color: "blue" },
              { label: "Staff provisioned", value: totals.staff, icon: Users, color: "green" },
              { label: "At/near limit", value: totals.atLimit, icon: RefreshCcw, color: "orange" },
            ].map(({ label, value, icon: Icon, color }) => (
              <article className="card stat" key={label}>
                <div>
                  <span>{label}</span>
                  <h2>{loading ? <Skeleton width={46} height={24} /> : String(value).padStart(2, "0")}</h2>
                </div>
                <span className={"icon-tile " + color}>
                  <Icon size={23} />
                </span>
              </article>
            ))}
          </section>

          <div className="analytics-grid">
            <section className="card catalogue">
              <CardHeading title="Tenants by plan" text="Current subscription package mix." />
              <div className="bar-chart">
                {planBreakdown.some((p) => p.value > 0) ? (
                  planBreakdown
                    .filter((p) => p.value > 0)
                    .map((p, i) => (
                      <MiniBarRow key={p.code} label={p.label} value={p.value} max={maxPlanBreakdown} color={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))
                ) : (
                  <p className="text-muted">No tenants yet.</p>
                )}
              </div>
            </section>

            <section className="card catalogue">
              <CardHeading title="Payment status" text="Billing status across every tenant." />
              <MiniDonut segments={paymentStatusBreakdown} />
            </section>

            <section className="card catalogue">
              <CardHeading title="Onboarding stage" text="Where tenants currently sit in onboarding." />
              <div className="bar-chart">
                {onboardingBreakdown.length ? (
                  onboardingBreakdown.map((o, i) => (
                    <MiniBarRow
                      key={o.stage}
                      label={o.label}
                      value={o.value}
                      max={maxOnboardingBreakdown}
                      color={ONBOARDING_CHART_COLORS[o.stage] ?? CHART_COLORS[i % CHART_COLORS.length]}
                    />
                  ))
                ) : (
                  <p className="text-muted">No tenants yet.</p>
                )}
              </div>
            </section>

            <section className="card catalogue">
              <CardHeading title="Tenant status" text="Active vs. inactive, across the full tenant base." />
              <MiniDonut segments={statusBreakdown} />
            </section>
          </div>

          <section className="card widget-card tenant-map-card">
            <div className="widget-header">
              <div>
                <h3>Tenant locations</h3>
                <small>{mapPoints.length} of {tenants.length} tenants mapped, by first firm&apos;s city/state. Green = active, red = inactive.</small>
              </div>
              <button type="button" className="button" onClick={() => setShowMap((v) => !v)}>
                {showMap ? "Hide map" : "Show map"}
              </button>
            </div>
            {showMap && (mapPoints.length ? <TenantMap points={mapPoints} /> : <p className="low">No tenants have a city/state on file yet — add one from a tenant&apos;s firm details.</p>)}
          </section>

          <section className="card catalogue">
            <CardHeading
              title="Tenants"
              count={`${filteredTenants.length} of ${tenants.length} tenants`}
              text="Every onboarded tenant and its current plan."
            />
            <div className="filters">
              <SearchInput
                value={search}
                onChange={setSearch}
                label="Search tenants"
                placeholder="Search by tenant, owner username or email…"
              />
              <Select
                ariaLabel="Filter by plan"
                value={planFilter}
                onChange={setPlanFilter}
                options={[
                  { value: "all", label: "All plans" },
                  ...packages.map((p) => ({ value: p.code, label: p.displayName })),
                ]}
              />
              <Select
                ariaLabel="Filter by status"
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  { value: "all", label: "All statuses" },
                  { value: "active", label: "Active" },
                  { value: "inactive", label: "Inactive" },
                ]}
              />
              <Select
                ariaLabel="Filter by payment status"
                value={paymentFilter}
                onChange={setPaymentFilter}
                options={[
                  { value: "all", label: "All payments" },
                  { value: "Paid", label: "Paid" },
                  { value: "Pending", label: "Pending" },
                  { value: "Failed", label: "Failed" },
                  { value: "Cancelled", label: "Cancelled" },
                ]}
              />
              <Select
                ariaLabel="Filter by onboarding stage"
                value={stageFilter}
                onChange={setStageFilter}
                options={[
                  { value: "all", label: "All onboarding stages" },
                  { value: "payment_pending", label: "Payment pending" },
                  { value: "setup_pending", label: "Setting up" },
                  { value: "onboarded", label: "Onboarded" },
                ]}
              />
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>TENANT</th>
                    <th>PLAN</th>
                    <th>FIRMS</th>
                    <th>STAFF</th>
                    <th>STATUS</th>
                    <th>PAYMENT</th>
                    <th>ONBOARDING</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {loading && <SkeletonRows cols={8} widths={["60%", "40%", "50%", "50%", "40%", "60%", "60%", "20%"]} />}
                  {!loading && pagedTenants.map((t) => (
                    <tr key={t.tenantId}>
                      <td>
                        <TenantCell tenantId={t.tenantId} tenantName={t.tenantName} subtext={t.ownerEmail} />
                      </td>
                      <td>
                        {t.subscriptionPackage}
                        {t.isCustomOverride && <span className="pill" style={{ marginLeft: 6 }}>Custom override</span>}
                      </td>
                      <td>
                        <UsagePill used={t.firmsUsed} max={t.maxFirms} />
                      </td>
                      <td>
                        <UsagePill used={t.staffUsed} max={t.maxStaffTotal} />
                      </td>
                      <td>
                        <StatusPill on={t.isActive} />
                      </td>
                      <td>
                        <PaymentStatusPill status={t.paymentStatus} isAccessBlocked={t.isAccessBlocked} />
                        {t.paymentAmount !== null && (
                          <div className="text-muted" style={{ marginTop: 2 }}>
                            ₹{t.paymentAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                          </div>
                        )}
                        {t.subscriptionExpiresAt && (
                          <div className={t.isAccessBlocked ? "low" : "text-muted"} style={{ marginTop: 2 }}>
                            {t.isAccessBlocked ? "Expired " : "Renews "}
                            {fmtDate(t.subscriptionExpiresAt)}
                          </div>
                        )}
                      </td>
                      <td>
                        <OnboardingStagePill stage={t.onboardingStage} label={t.onboardingStageLabel} />
                      </td>
                      <td>
                        <div className="row-actions">
                          {t.isAccessBlocked && (
                            <>
                              <button
                                type="button"
                                title="Send payment link"
                                aria-label={"Send payment link for " + t.tenantName}
                                disabled={resendingId === t.tenantId}
                                onClick={() => resendPaymentLink(t)}
                              >
                                <RefreshCcw size={15} />
                              </button>
                              <button
                                type="button"
                                title="Mark as paid"
                                aria-label={"Mark " + t.tenantName + " as paid"}
                                disabled={markingPaidId === t.tenantId}
                                onClick={() => markPaid(t)}
                              >
                                <CreditCard size={15} />
                              </button>
                            </>
                          )}
                          <button type="button" title="Edit limits" aria-label={"Edit limits for " + t.tenantName} onClick={() => setEditing(t)}>
                            <Pencil size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!loading && !pagedTenants.length && (
                <EmptyState
                  icon={<Building2 size={28} />}
                  title={
                    error
                      ? "Unable to load tenants"
                      : tenants.length
                        ? "No tenants match your filters"
                        : "No tenants yet"
                  }
                  text={
                    <span role={error ? "alert" : "status"}>
                      {error || (tenants.length ? "Try a different search or filter." : "Create your first tenant to get started.")}
                    </span>
                  }
                  action={
                    error ? (
                      <button type="button" className="button" onClick={() => setRetry((n) => n + 1)}>
                        Retry
                      </button>
                    ) : undefined
                  }
                />
              )}
            </div>
            <Pagination page={page} pages={totalPages} onPageChange={setPage} />
          </section>
        </main>
      </div>
      <Toast message={toast} onDismiss={dismissToast} />
      <CreateTenantModal
        open={creating}
        packages={packages}
        onClose={() => setCreating(false)}
        onCreated={(name, warning, emailSent) => {
          setCreating(false);
          if (warning) notify(`Tenant "${name}" was created, but: ${warning}`);
          else notify(`Tenant "${name}" was created${emailSent ? " and a welcome email was sent." : "."}`);
          setRetry((n) => n + 1);
        }}
      />
      <EditLimitsModal
        tenant={editing}
        packages={packages}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          notify("Tenant limits were updated.");
          setRetry((n) => n + 1);
        }}
      />
    </>
  );
}

type LimitFieldErrors = Partial<Record<"tenantName" | "sourceUrl" | "ownerUsername" | "ownerEmail" | "ownerPassword" | "maxFirms" | "maxStaffPerFirm" | "maxStaffTotal" | "maxProducts" | "maxCategories" | "maxCategoryMappings" | "maxTransportFirms" | "maxAttributes", string>>;

type LimitField = "maxFirms" | "maxStaffPerFirm" | "maxStaffTotal" | "maxProducts" | "maxCategories" | "maxCategoryMappings" | "maxTransportFirms" | "maxAttributes";

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p className="form-error" role="alert">
      {message}
    </p>
  );
}

function limitsFromPackage(pkg: SubscriptionPackage | undefined) {
  function f(value: number | null | undefined) {
    return value === null || value === undefined ? "" : String(value);
  }
  return {
    maxFirms: f(pkg?.defaultMaxFirms),
    maxStaffPerFirm: f(pkg?.defaultMaxStaffPerFirm),
    maxStaffTotal: f(pkg?.defaultMaxStaffTotal),
    maxProducts: f(pkg?.defaultMaxProducts),
    maxCategories: f(pkg?.defaultMaxCategories),
    maxCategoryMappings: f(pkg?.defaultMaxCategoryMappings),
    maxTransportFirms: f(pkg?.defaultMaxTransportFirms),
    maxAttributes: f(pkg?.defaultMaxAttributes),
  };
}

function isOverridden(pkg: SubscriptionPackage | undefined, field: LimitField, value: string) {
  if (!pkg) return false;
  const defaultValue =
    field === "maxFirms" ? pkg.defaultMaxFirms :
    field === "maxStaffPerFirm" ? pkg.defaultMaxStaffPerFirm :
    field === "maxStaffTotal" ? pkg.defaultMaxStaffTotal :
    field === "maxProducts" ? pkg.defaultMaxProducts :
    field === "maxCategories" ? pkg.defaultMaxCategories :
    field === "maxCategoryMappings" ? pkg.defaultMaxCategoryMappings :
    field === "maxTransportFirms" ? pkg.defaultMaxTransportFirms :
    pkg.defaultMaxAttributes;
  const defaultText = defaultValue === null || defaultValue === undefined ? "" : String(defaultValue);
  return value !== defaultText;
}

function CreateTenantModal({
  open,
  packages,
  onClose,
  onCreated,
}: {
  open: boolean;
  packages: SubscriptionPackage[];
  onClose: () => void;
  onCreated: (tenantName: string, warning: string | null, emailSent: boolean) => void;
}) {
  const [tenantName, setTenantName] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [subscriptionPackage, setSubscriptionPackage] = useState("");
  const [maxFirms, setMaxFirms] = useState("");
  const [maxStaffPerFirm, setMaxStaffPerFirm] = useState("");
  const [maxStaffTotal, setMaxStaffTotal] = useState("");
  const [maxProducts, setMaxProducts] = useState("");
  const [maxCategories, setMaxCategories] = useState("");
  const [maxCategoryMappings, setMaxCategoryMappings] = useState("");
  const [maxTransportFirms, setMaxTransportFirms] = useState("");
  const [maxAttributes, setMaxAttributes] = useState("");
  const [ownerUsername, setOwnerUsername] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerPassword, setOwnerPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [ownerFirstName, setOwnerFirstName] = useState("");
  const [ownerLastName, setOwnerLastName] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [fieldErrors, setFieldErrors] = useState<LimitFieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const selectedPackage = packages.find((p) => p.code === subscriptionPackage);

  function reset() {
    setTenantName("");
    setSourceUrl("");
    setSubscriptionPackage("");
    setMaxFirms("");
    setMaxStaffPerFirm("");
    setMaxStaffTotal("");
    setMaxProducts("");
    setMaxCategories("");
    setMaxCategoryMappings("");
    setMaxTransportFirms("");
    setMaxAttributes("");
    setOwnerUsername("");
    setOwnerEmail("");
    setOwnerPassword("");
    setShowPassword(false);
    setOwnerFirstName("");
    setOwnerLastName("");
    setPaymentAmount("");
    setFieldErrors({});
    setError("");
  }

  function close() {
    reset();
    onClose();
  }

  function pickPackage(code: string) {
    setSubscriptionPackage(code);
    if (code === "Custom") {
      setMaxFirms("");
      setMaxStaffPerFirm("");
      setMaxStaffTotal("");
      setMaxProducts("");
      setMaxCategories("");
      setMaxCategoryMappings("");
      setMaxTransportFirms("");
      setMaxAttributes("");
      return;
    }
    const pkg = packages.find((p) => p.code === code);
    const defaults = limitsFromPackage(pkg);
    setMaxFirms(defaults.maxFirms);
    setMaxStaffPerFirm(defaults.maxStaffPerFirm);
    setMaxStaffTotal(defaults.maxStaffTotal);
    setMaxProducts(defaults.maxProducts);
    setMaxCategories(defaults.maxCategories);
    setMaxCategoryMappings(defaults.maxCategoryMappings);
    setMaxTransportFirms(defaults.maxTransportFirms);
    setMaxAttributes(defaults.maxAttributes);
    setPaymentAmount(pkg ? String(pkg.monthlyPrice) : "");
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const errors: LimitFieldErrors = {};
    if (!tenantName.trim()) errors.tenantName = "Tenant name is required.";
    if (sourceUrl.trim() && !/^https?:\/\/.+/i.test(sourceUrl.trim()))
      errors.sourceUrl = "Enter a valid URL (starting with http:// or https://).";
    if (!ownerUsername.trim()) errors.ownerUsername = "Owner username is required.";
    if (!ownerEmail.trim()) errors.ownerEmail = "Owner email is required.";
    if (!ownerPassword) errors.ownerPassword = "Owner password is required.";
    if (subscriptionPackage === "Custom") {
      if (!maxFirms.trim()) errors.maxFirms = "Required for Custom plans.";
      if (!maxStaffPerFirm.trim()) errors.maxStaffPerFirm = "Required for Custom plans.";
      if (!maxStaffTotal.trim()) errors.maxStaffTotal = "Required for Custom plans.";
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;

    setSaving(true);
    setError("");
    try {
      const created = await fetchJson<{ tenantName: string; paymentLinkUrl: string | null; emailSent: boolean; warning: string | null }>(
        "/api/tenants",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tenantName: tenantName.trim(),
            sourceUrl: sourceUrl.trim() || null,
            subscriptionPackage,
            maxFirms: maxFirms.trim() === "" ? null : Number(maxFirms),
            maxStaffPerFirm: maxStaffPerFirm.trim() === "" ? null : Number(maxStaffPerFirm),
            maxStaffTotal: maxStaffTotal.trim() === "" ? null : Number(maxStaffTotal),
            maxProducts: maxProducts.trim() === "" ? null : Number(maxProducts),
            maxCategories: maxCategories.trim() === "" ? null : Number(maxCategories),
            maxCategoryMappings: maxCategoryMappings.trim() === "" ? null : Number(maxCategoryMappings),
            maxTransportFirms: maxTransportFirms.trim() === "" ? null : Number(maxTransportFirms),
            maxAttributes: maxAttributes.trim() === "" ? null : Number(maxAttributes),
            ownerUsername: ownerUsername.trim(),
            ownerEmail: ownerEmail.trim(),
            ownerPassword,
            ownerFirstName: ownerFirstName.trim(),
            ownerLastName: ownerLastName.trim(),
            paymentAmount: paymentAmount.trim() === "" ? null : Number(paymentAmount),
          }),
        },
        "Unable to create tenant.",
      );
      onCreated(created.tenantName, created.warning, created.emailSent);
      reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create tenant.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={close} titleId="create-tenant-title" title="Add tenant" className="dialog-wide">
      <form onSubmit={submit} noValidate>
        <div className="form-grid">
          <label>
            <span>Tenant name <span className="required-marker" aria-hidden="true">*</span></span>
            <input
              maxLength={200}
              autoComplete="off"
              placeholder="e.g. Acme Retail Pvt Ltd"
              value={tenantName}
              aria-invalid={!!fieldErrors.tenantName}
              onChange={(e) => {
                setTenantName(e.target.value);
                setFieldErrors((p) => ({ ...p, tenantName: undefined }));
              }}
            />
            <FieldError message={fieldErrors.tenantName} />
          </label>
          <label>
            <span>Source URL</span>
            <input
              type="url"
              maxLength={500}
              autoComplete="off"
              placeholder="https://example.com"
              value={sourceUrl}
              aria-invalid={!!fieldErrors.sourceUrl}
              onChange={(e) => {
                setSourceUrl(e.target.value);
                setFieldErrors((p) => ({ ...p, sourceUrl: undefined }));
              }}
            />
            <FieldError message={fieldErrors.sourceUrl} />
          </label>
          <label>
            <span>Subscription package <span className="required-marker" aria-hidden="true">*</span></span>
            <Select
              ariaLabel="Subscription package"
              placeholder="Select package"
              value={subscriptionPackage}
              onChange={pickPackage}
              options={packages.map((p) => ({ value: p.code, label: p.displayName }))}
            />
          </label>
        </div>

        {subscriptionPackage && (
          <div className="form-grid">
            <label>
              <span>Max firms</span>
              <input
                type="number"
                min={0}
                placeholder="e.g. 5"
                value={maxFirms}
                aria-invalid={!!fieldErrors.maxFirms}
                onChange={(e) => setMaxFirms(e.target.value)}
              />
              {isOverridden(selectedPackage, "maxFirms", maxFirms) && <small className="pill">Custom override</small>}
              <FieldError message={fieldErrors.maxFirms} />
            </label>
            <label>
              <span>Max staff per firm</span>
              <input
                type="number"
                min={0}
                placeholder="e.g. 10"
                value={maxStaffPerFirm}
                aria-invalid={!!fieldErrors.maxStaffPerFirm}
                onChange={(e) => setMaxStaffPerFirm(e.target.value)}
              />
              {isOverridden(selectedPackage, "maxStaffPerFirm", maxStaffPerFirm) && <small className="pill">Custom override</small>}
              <FieldError message={fieldErrors.maxStaffPerFirm} />
            </label>
            <label>
              <span>Max staff total</span>
              <input
                type="number"
                min={0}
                placeholder="e.g. 50"
                value={maxStaffTotal}
                aria-invalid={!!fieldErrors.maxStaffTotal}
                onChange={(e) => setMaxStaffTotal(e.target.value)}
              />
              {isOverridden(selectedPackage, "maxStaffTotal", maxStaffTotal) && <small className="pill">Custom override</small>}
              <FieldError message={fieldErrors.maxStaffTotal} />
            </label>
          </div>
        )}

        {subscriptionPackage && (
          <div className="form-grid">
            <label>
              <span>Max products</span>
              <input type="number" min={0} placeholder="e.g. 500" value={maxProducts} onChange={(e) => setMaxProducts(e.target.value)} />
              {isOverridden(selectedPackage, "maxProducts", maxProducts) && <small className="pill">Custom override</small>}
            </label>
            <label>
              <span>Max categories</span>
              <input type="number" min={0} placeholder="e.g. 20" value={maxCategories} onChange={(e) => setMaxCategories(e.target.value)} />
              {isOverridden(selectedPackage, "maxCategories", maxCategories) && <small className="pill">Custom override</small>}
            </label>
            <label>
              <span>Max category mappings</span>
              <input type="number" min={0} placeholder="e.g. 50" value={maxCategoryMappings} onChange={(e) => setMaxCategoryMappings(e.target.value)} />
              {isOverridden(selectedPackage, "maxCategoryMappings", maxCategoryMappings) && <small className="pill">Custom override</small>}
            </label>
          </div>
        )}

        {subscriptionPackage && (
          <div className="form-grid">
            <label>
              <span>Max transport firms</span>
              <input type="number" min={0} placeholder="e.g. 5" value={maxTransportFirms} onChange={(e) => setMaxTransportFirms(e.target.value)} />
              {isOverridden(selectedPackage, "maxTransportFirms", maxTransportFirms) && <small className="pill">Custom override</small>}
            </label>
            <label>
              <span>Max attributes</span>
              <input type="number" min={0} placeholder="e.g. 20" value={maxAttributes} onChange={(e) => setMaxAttributes(e.target.value)} />
              {isOverridden(selectedPackage, "maxAttributes", maxAttributes) && <small className="pill">Custom override</small>}
            </label>
          </div>
        )}

        {subscriptionPackage && (
          <p role="status" className="text-muted">
            This tenant can create up to <strong>{maxFirms || "∞"}</strong> firms, each with up to{" "}
            <strong>{maxStaffPerFirm || "∞"}</strong> staff, and <strong>{maxStaffTotal || "∞"}</strong> staff in total.
          </p>
        )}

        {subscriptionPackage && (
          <div className="form-grid">
            <label>
              <span>Payment amount (₹)</span>
              <input
                type="number"
                min={0}
                step="0.01"
                placeholder="e.g. 999.00"
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
              />
            </label>
          </div>
        )}
        {subscriptionPackage && Number(paymentAmount) > 0 && (
          <p className="text-muted">
            A Razorpay payment link for ₹{paymentAmount} will be emailed to the owner along with their login credentials.
          </p>
        )}
        {subscriptionPackage && Number(paymentAmount) === 0 && (
          <p className="text-muted">No payment link will be created (amount is ₹0) — only the welcome email with login credentials is sent.</p>
        )}

        <div className="form-grid">
          <label>
            <span>Owner username <span className="required-marker" aria-hidden="true">*</span></span>
            <input
              maxLength={100}
              autoComplete="off"
              placeholder="e.g. acme_admin"
              value={ownerUsername}
              aria-invalid={!!fieldErrors.ownerUsername}
              onChange={(e) => {
                setOwnerUsername(e.target.value);
                setFieldErrors((p) => ({ ...p, ownerUsername: undefined }));
              }}
            />
            <FieldError message={fieldErrors.ownerUsername} />
          </label>
          <label>
            <span>Owner email <span className="required-marker" aria-hidden="true">*</span></span>
            <input
              type="email"
              maxLength={256}
              autoComplete="off"
              placeholder="owner@company.com"
              value={ownerEmail}
              aria-invalid={!!fieldErrors.ownerEmail}
              onChange={(e) => {
                setOwnerEmail(e.target.value);
                setFieldErrors((p) => ({ ...p, ownerEmail: undefined }));
              }}
            />
            <FieldError message={fieldErrors.ownerEmail} />
          </label>
        </div>
        <div className="form-grid">
          <label>
            <span>Owner first name</span>
            <input autoComplete="off" placeholder="e.g. Priya" value={ownerFirstName} onChange={(e) => setOwnerFirstName(e.target.value)} />
          </label>
          <label>
            <span>Owner last name</span>
            <input autoComplete="off" placeholder="e.g. Sharma" value={ownerLastName} onChange={(e) => setOwnerLastName(e.target.value)} />
          </label>
        </div>
        <div className="form-grid">
          <label>
            <span>Password <span className="required-marker" aria-hidden="true">*</span></span>
            <div className="password-wrap">
              <input
                type={showPassword ? "text" : "password"}
                maxLength={1024}
                autoComplete="new-password"
                placeholder="Minimum 8 characters"
                value={ownerPassword}
                aria-invalid={!!fieldErrors.ownerPassword}
                onChange={(e) => {
                  setOwnerPassword(e.target.value);
                  setFieldErrors((p) => ({ ...p, ownerPassword: undefined }));
                }}
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
            <FieldError message={fieldErrors.ownerPassword} />
          </label>
        </div>
        {!!error && (
          <p className="form-alert" role="alert">
            {error}
          </p>
        )}
        <DialogActions onCancel={close} submitLabel={saving ? "Creating…" : "Create tenant"} disabled={saving} />
      </form>
    </Modal>
  );
}

type EditTenantFieldErrors = Partial<Record<"tenantName" | "sourceUrl" | "ownerUsername" | "ownerEmail" | "newOwnerPassword", string>>;

function EditLimitsModal({
  tenant,
  packages,
  onClose,
  onSaved,
}: {
  tenant: TenantUsage | null;
  packages: SubscriptionPackage[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [tenantName, setTenantName] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [tenantActive, setTenantActive] = useState(true);
  const [ownerUsername, setOwnerUsername] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerFirstName, setOwnerFirstName] = useState("");
  const [ownerLastName, setOwnerLastName] = useState("");
  const [newOwnerPassword, setNewOwnerPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<EditTenantFieldErrors>({});

  const [subscriptionPackage, setSubscriptionPackage] = useState("");
  const [maxFirms, setMaxFirms] = useState("");
  const [maxStaffPerFirm, setMaxStaffPerFirm] = useState("");
  const [maxStaffTotal, setMaxStaffTotal] = useState("");
  const [maxProducts, setMaxProducts] = useState("");
  const [maxCategories, setMaxCategories] = useState("");
  const [maxCategoryMappings, setMaxCategoryMappings] = useState("");
  const [maxTransportFirms, setMaxTransportFirms] = useState("");
  const [maxAttributes, setMaxAttributes] = useState("");
  const [allowOverLimit, setAllowOverLimit] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!tenant) return;
    setTenantName(tenant.tenantName);
    setSourceUrl(tenant.sourceUrl ?? "");
    setTenantActive(tenant.isActive);
    setOwnerUsername(tenant.ownerUsername);
    setOwnerEmail(tenant.ownerEmail);
    setOwnerFirstName(tenant.ownerFirstName ?? "");
    setOwnerLastName(tenant.ownerLastName ?? "");
    setNewOwnerPassword("");
    setShowPassword(false);
    setFieldErrors({});
    setSubscriptionPackage(tenant.subscriptionPackage);
    setMaxFirms(tenant.maxFirms === null ? "" : String(tenant.maxFirms));
    setMaxStaffPerFirm(tenant.maxStaffPerFirm === null ? "" : String(tenant.maxStaffPerFirm));
    setMaxStaffTotal(tenant.maxStaffTotal === null ? "" : String(tenant.maxStaffTotal));
    setMaxProducts(tenant.maxProducts === null ? "" : String(tenant.maxProducts));
    setMaxCategories(tenant.maxCategories === null ? "" : String(tenant.maxCategories));
    setMaxCategoryMappings(tenant.maxCategoryMappings === null ? "" : String(tenant.maxCategoryMappings));
    setMaxTransportFirms(tenant.maxTransportFirms === null ? "" : String(tenant.maxTransportFirms));
    setMaxAttributes(tenant.maxAttributes === null ? "" : String(tenant.maxAttributes));
    setAllowOverLimit(false);
    setError("");
  }, [tenant]);

  if (!tenant) return null;
  const activeTenant = tenant;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const errors: EditTenantFieldErrors = {};
    if (!tenantName.trim()) errors.tenantName = "Tenant name is required.";
    if (sourceUrl.trim() && !/^https?:\/\/.+/i.test(sourceUrl.trim()))
      errors.sourceUrl = "Enter a valid URL (starting with http:// or https://).";
    if (!ownerUsername.trim()) errors.ownerUsername = "Owner username is required.";
    if (!ownerEmail.trim()) errors.ownerEmail = "Owner email is required.";
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;

    setSaving(true);
    setError("");
    try {
      await fetchJson(
        `/api/tenants/${activeTenant.tenantId}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tenantName: tenantName.trim(),
            sourceUrl: sourceUrl.trim() || null,
            ownerUsername: ownerUsername.trim(),
            ownerEmail: ownerEmail.trim(),
            ownerFirstName: ownerFirstName.trim(),
            ownerLastName: ownerLastName.trim(),
            newOwnerPassword: newOwnerPassword || null,
            isActive: tenantActive,
          }),
        },
        "Unable to update tenant details.",
      );
      await fetchJson(
        `/api/tenants/${activeTenant.tenantId}/limits`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subscriptionPackage,
            maxFirms: maxFirms.trim() === "" ? null : Number(maxFirms),
            maxStaffPerFirm: maxStaffPerFirm.trim() === "" ? null : Number(maxStaffPerFirm),
            maxStaffTotal: maxStaffTotal.trim() === "" ? null : Number(maxStaffTotal),
            maxProducts: maxProducts.trim() === "" ? null : Number(maxProducts),
            maxCategories: maxCategories.trim() === "" ? null : Number(maxCategories),
            maxCategoryMappings: maxCategoryMappings.trim() === "" ? null : Number(maxCategoryMappings),
            maxTransportFirms: maxTransportFirms.trim() === "" ? null : Number(maxTransportFirms),
            maxAttributes: maxAttributes.trim() === "" ? null : Number(maxAttributes),
            allowOverLimit,
          }),
        },
        "Unable to update tenant limits.",
      );
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update tenant.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={!!tenant} onClose={onClose} titleId="edit-tenant-title" title={`Edit tenant — ${tenant.tenantName}`} className="dialog-wide">
      <form onSubmit={submit} noValidate>
        <p className="text-muted">
          Current usage: <strong>{tenant.firmsUsed}</strong> firms, <strong>{tenant.staffUsed}</strong> staff.
        </p>

        <div className="form-grid">
          <label>
            <span>Tenant name <span className="required-marker" aria-hidden="true">*</span></span>
            <input
              maxLength={200}
              autoComplete="off"
              value={tenantName}
              aria-invalid={!!fieldErrors.tenantName}
              onChange={(e) => {
                setTenantName(e.target.value);
                setFieldErrors((p) => ({ ...p, tenantName: undefined }));
              }}
            />
            <FieldError message={fieldErrors.tenantName} />
          </label>
          <label>
            <span>Source URL</span>
            <input
              type="url"
              maxLength={500}
              autoComplete="off"
              placeholder="https://example.com"
              value={sourceUrl}
              aria-invalid={!!fieldErrors.sourceUrl}
              onChange={(e) => {
                setSourceUrl(e.target.value);
                setFieldErrors((p) => ({ ...p, sourceUrl: undefined }));
              }}
            />
            <FieldError message={fieldErrors.sourceUrl} />
          </label>
          <label className="checkbox-label" style={{ alignSelf: "end", marginBottom: 2 }}>
            <input className="checkbox" type="checkbox" checked={tenantActive} onChange={(e) => setTenantActive(e.target.checked)} />{" "}
            Tenant active
          </label>
        </div>

        <div className="form-grid">
          <label>
            <span>Owner username <span className="required-marker" aria-hidden="true">*</span></span>
            <input
              maxLength={100}
              autoComplete="off"
              value={ownerUsername}
              aria-invalid={!!fieldErrors.ownerUsername}
              onChange={(e) => {
                setOwnerUsername(e.target.value);
                setFieldErrors((p) => ({ ...p, ownerUsername: undefined }));
              }}
            />
            <FieldError message={fieldErrors.ownerUsername} />
          </label>
          <label>
            <span>Owner email <span className="required-marker" aria-hidden="true">*</span></span>
            <input
              type="email"
              maxLength={256}
              autoComplete="off"
              value={ownerEmail}
              aria-invalid={!!fieldErrors.ownerEmail}
              onChange={(e) => {
                setOwnerEmail(e.target.value);
                setFieldErrors((p) => ({ ...p, ownerEmail: undefined }));
              }}
            />
            <FieldError message={fieldErrors.ownerEmail} />
          </label>
        </div>
        <div className="form-grid">
          <label>
            <span>Owner first name</span>
            <input autoComplete="off" value={ownerFirstName} onChange={(e) => setOwnerFirstName(e.target.value)} />
          </label>
          <label>
            <span>Owner last name</span>
            <input autoComplete="off" value={ownerLastName} onChange={(e) => setOwnerLastName(e.target.value)} />
          </label>
        </div>
        <div className="form-grid">
          <label>
            <span>Reset owner password</span>
            <div className="password-wrap">
              <input
                type={showPassword ? "text" : "password"}
                maxLength={1024}
                autoComplete="new-password"
                placeholder="Leave blank to keep current password"
                value={newOwnerPassword}
                onChange={(e) => setNewOwnerPassword(e.target.value)}
              />
              <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((v) => !v)}>
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </label>
        </div>

        <div className="form-grid">
          <label>
            <span>Subscription package</span>
            <Select
              ariaLabel="Subscription package"
              value={subscriptionPackage}
              onChange={setSubscriptionPackage}
              options={packages.map((p) => ({ value: p.code, label: p.displayName }))}
            />
          </label>
        </div>
        <div className="form-grid">
          <label>
            <span>Max firms</span>
            <input type="number" min={0} value={maxFirms} onChange={(e) => setMaxFirms(e.target.value)} />
          </label>
          <label>
            <span>Max staff per firm</span>
            <input type="number" min={0} value={maxStaffPerFirm} onChange={(e) => setMaxStaffPerFirm(e.target.value)} />
          </label>
          <label>
            <span>Max staff total</span>
            <input type="number" min={0} value={maxStaffTotal} onChange={(e) => setMaxStaffTotal(e.target.value)} />
          </label>
        </div>
        <div className="form-grid">
          <label>
            <span>Max products</span>
            <input type="number" min={0} value={maxProducts} onChange={(e) => setMaxProducts(e.target.value)} />
          </label>
          <label>
            <span>Max categories</span>
            <input type="number" min={0} value={maxCategories} onChange={(e) => setMaxCategories(e.target.value)} />
          </label>
          <label>
            <span>Max category mappings</span>
            <input type="number" min={0} value={maxCategoryMappings} onChange={(e) => setMaxCategoryMappings(e.target.value)} />
          </label>
        </div>
        <div className="form-grid">
          <label>
            <span>Max transport firms</span>
            <input type="number" min={0} value={maxTransportFirms} onChange={(e) => setMaxTransportFirms(e.target.value)} />
          </label>
          <label>
            <span>Max attributes</span>
            <input type="number" min={0} value={maxAttributes} onChange={(e) => setMaxAttributes(e.target.value)} />
          </label>
        </div>
        <label className="checkbox-label">
          <input
            className="checkbox"
            type="checkbox"
            checked={allowOverLimit}
            onChange={(e) => setAllowOverLimit(e.target.checked)}
          />{" "}
          Allow over-limit (grace period) — force downgrade even if current usage exceeds the new limits
        </label>
        {!!error && (
          <p className="form-alert" role="alert">
            {error}
          </p>
        )}
        <DialogActions onCancel={onClose} submitLabel={saving ? "Saving…" : "Save changes"} disabled={saving} />
      </form>
    </Modal>
  );
}
