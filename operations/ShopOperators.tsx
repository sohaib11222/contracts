import { useId, useState } from "react";
import { useOps, useLoad, State, Choice, json, errorText, Edit } from "./shared";
import type { Employee, Page } from "./types";
import type { EmployeeHistoryProps, EmployeeHistoryLayout } from "./Employees";

type Role = { name: string; permissions: string[] };
type Presets = { roles: Role[]; permissions: string[] };
type Draft = { first_name: string; last_name: string; username: string; email: string; role: string; status: string };
const actionNames = ["read", "create", "edit", "archive", "print", "export"];
const presets = new Set(["operator_administrator", "operator_accounting", "operator_manager", "operator_optometrist", "operator_sales", "operator_cashier", "operator_warehouse", "operator_laboratory"]);
const financialKeys = ["financial.cost", "financial.margin", "financial.turnover", "financial.accounting"];
const roleDefaults = (role: string, catalog?: Presets) => new Set(catalog?.roles.find(x => x.name === role)?.permissions ?? []);
const fieldOrder = ["first_name", "last_name", "username", "email"] as const;

function RuleCell({ permission, caption, value, fallback, change }: {
  permission: string; caption: string; value: boolean | undefined; fallback: boolean;
  change: (next: string) => void;
}) {
  const { t } = useOps();
  return <select className="crm-operator-rule" aria-label={caption} data-permission={permission}
    value={value === undefined ? "default" : String(value)} onChange={e => change(e.target.value)}>
    <option value="default">{t(fallback ? "ops.operator.defaultAllow" : "ops.operator.defaultDeny")}</option>
    <option value="true">{t("ops.allowed")}</option>
    <option value="false">{t("ops.denied")}</option>
  </select>;
}

function OperatorEditor({ employee, catalog, onClose, onSave }: {
  employee: Employee | null; catalog?: Presets; onClose: () => void;
  onSave: (values: Draft, overrides: Record<string, boolean>) => Promise<void>;
}) {
  const { ui: U, t } = useOps();
  const tabId = useId();
  const storedName = employee?.name.trim().match(/^(\S+)(?:\s+(.*))?$/);
  const [tab, setTab] = useState<"account" | "permissions">("account");
  const [draft, setDraft] = useState<Draft>({
    first_name: employee?.first_name ?? storedName?.[1] ?? "",
    last_name: employee?.last_name ?? storedName?.[2] ?? "",
    username: employee?.username ?? "",
    email: employee?.email ?? "",
    role: employee?.role ?? "operator_sales",
    status: employee?.status === "suspended" ? "suspended" : "active",
  });
  const [overrides, setOverrides] = useState<Record<string, boolean>>(employee?.permission_overrides ?? {});
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const update = (key: keyof Draft, value: string) => setDraft(prev => ({ ...prev, [key]: value }));
  const defaults = roleDefaults(draft.role, catalog);
  const permitted = catalog?.permissions ?? [];
  const permissionSet = new Set(permitted);
  const sections = [...new Set(permitted.map(p => p.split(".")[0]))].sort();
  const roleOrder = [...presets];
  const roles = (catalog?.roles ?? []).filter(r => presets.has(r.name) || r.name === employee?.role).sort((a, b) => roleOrder.indexOf(a.name) - roleOrder.indexOf(b.name));
  const translate = (key: string, fallback: string = key) => {
    const label = t(key);
    return label === key ? fallback : label;
  };
  const sectionLabel = (s: string) => translate("ops.operator.section." + s, s.replace(/_/g, " "));
  const matches = (...values: string[]) => values.join(" ").toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase());
  const matrix = sections.filter(s => actionNames.some(a => permissionSet.has(s + "." + a)) && matches(s, sectionLabel(s)));
  const sensitive = financialKeys.filter(p => permissionSet.has(p) && matches(p, t("ops.operator." + p), t("ops.operator.sensitive")));
  const advanced = permitted.filter(p => !financialKeys.includes(p) && !actionNames.includes(p.split(".")[1])
    && matches(p, sectionLabel(p.split(".")[0]), translate("ops.operator.action." + p, ""))).sort();
  const change = (permission: string, next: string) => setOverrides(prev => {
    const updated = { ...prev };
    if (next === "default") delete updated[permission];
    else updated[permission] = next === "true";
    return updated;
  });
  const cell = (p: string, label: string) => permitted.includes(p)
    ? <RuleCell permission={p} caption={label} value={overrides[p]} fallback={defaults.has(p)} change={v => change(p, v)} />
    : <span className="crm-operator-na" aria-label={t("ops.operator.na")}>{t("ops.operator.naShort")}</span>;
  const switchTab = (next: "account" | "permissions") => { setError(""); setTab(next); };
  const validAccount = () => draft.first_name.trim() && (employee && !draft.username.trim() || (draft.last_name.trim() && draft.username.trim()))
      && (employee || draft.email.trim()) && draft.role;
  return <U.Dialog title={t(employee ? "ops.operator.edit" : "ops.operator.add")} onClose={() => { if (!busy) onClose(); }}>
    <form className="crm-operator-editor" onSubmit={e => {
      e.preventDefault();
      if (busy) return;
      if (!validAccount()) { setTab("account"); setError(t("ops.operator.required")); return; }
      if (tab === "account") { switchTab("permissions"); return; }
      setBusy(true);
      setError("");
      void onSave(draft, overrides).then(onClose).catch(e => setError(errorText(e))).finally(() => setBusy(false));
    }}>
      <div className="crm-operator-tabs" role="tablist" aria-label={t("ops.operator.editor")}>
        {(["account","permissions"] as const).map((name, i) => <button type="button" key={name} id={tabId + name}
          role="tab" aria-controls={tabId + "-panel"} aria-selected={tab === name} tabIndex={tab === name ? 0 : -1}
          onKeyDown={e => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
            e.preventDefault();
            const next = e.key === "Home" ? "account" : e.key === "End" ? "permissions" : name === "account" ? "permissions" : "account";
            switchTab(next);
            document.getElementById(tabId + next)?.focus();
          }}
          disabled={busy} onClick={() => switchTab(name)}>{i + 1} {t("ops.operator." + name)}</button>)}
      </div>
      <div id={tabId + "-panel"} role="tabpanel" aria-labelledby={tabId + tab}>
        {tab === "account" ? <>
          <div className="crm-operator-fields">
            {fieldOrder.map(key => <U.Field key={key} label={t("ops.operator." + key)} type={key === "email" ? "email" : "text"}
              value={draft[key]} max={key === "username" ? 40 : 75} disabled={(!!employee && key === "email") || busy}
              required={key === "first_name" || !employee}
              onChange={v => update(key, v)} />)}
            <Choice label={t("ops.role")} value={draft.role} onChange={v => update("role", v)}
              choices={roles.map(r => ({ value: r.name, label: t("ops." + r.name) }))} />
            <Choice label={t("ops.status")} value={draft.status} onChange={v => update("status", v)}
              choices={[{ value: "active", label: t("ops.active") }, { value: "suspended", label: t("ops.operator.inactive") }]} />
          </div>
          <section className="crm-operator-credentials">
            <h3>{t("ops.operator.setup")}</h3>
            <p>{t(employee ? "ops.operator.credentialsHelp" : "ops.operator.inviteHelp")}</p>
            {employee && <p>{t("ops.operator.pinStatus")}: {t(employee.pin_set ? "ops.operator.pinSet" : "ops.operator.pinNotSet")}</p>}
          </section>
          {employee && !employee.username && <p>{t("ops.operator.legacy")}</p>}
        </> : <>
          <div className="crm-operator-matrix-toolbar">
            <U.Field label={t("ops.operator.sectionSearch")} value={filter} onChange={setFilter} />
            <U.Button type="button" secondary disabled={busy || !Object.keys(overrides).some(p => permissionSet.has(p))}
              onClick={() => setOverrides(current => Object.fromEntries(Object.entries(current).filter(([p]) => !permissionSet.has(p))))}>
              {t("ops.operator.resetOverrides")}
            </U.Button>
          </div>
          <p>{t("ops.permissionHelp")}</p>
          <section className="crm-workforce-permissions crm-operator-permissions">
            <h3>{t("ops.operator.permissions")}</h3>
            <div tabIndex={0} aria-label={t("ops.operator.permissions")}>
              <table aria-label={t("ops.operator.permissions")}>
                <thead><tr><th scope="col">{t("ops.operator.section")}</th>
                  {actionNames.map(a => <th key={a} scope="col">{t("ops.operator.matrix." + a)}</th>)}
                </tr></thead>
                <tbody>{matrix.map(s => <tr key={s}><th scope="row">{sectionLabel(s)}</th>
                  {actionNames.map(a => <td key={a}>{cell(s + "." + a, sectionLabel(s) + " / " + t("ops.operator.matrix." + a))}</td>)}
                </tr>)}
                  {sensitive.map(p => <tr key={p}><th scope="row">{t("ops.operator." + p)}</th>
                    <td>{cell(p, t("ops.operator." + p) + " / " + t("ops.operator.matrix.read"))}</td>
                    {actionNames.slice(1).map(a => <td key={a}>{cell("__unavailable__", "")}</td>)}
                  </tr>)}
                </tbody>
              </table>
            </div>
          </section>
          {advanced.length > 0 && <details className="crm-operator-advanced" open={filter.trim() ? true : undefined}>
            <summary>{t("ops.operator.advanced")}</summary>
            <div className="crm-workforce-permissions">
              <div tabIndex={0} aria-label={t("ops.operator.advanced")}>
                <table><thead><tr><th scope="col">{t("ops.operator.section")}</th><th scope="col">{t("ops.operator.advanced")}</th><th scope="col">{t("ops.operator.override")}</th></tr></thead>
                  <tbody>{advanced.map(p => <tr key={p}>
                    <td>{sectionLabel(p.split(".")[0])}</td>
                    <th scope="row">{translate("ops.operator.action." + p, translate("ops.operator.action." + p.split(".").slice(1).join("."), p))}</th>
                    <td>{cell(p, p)}</td>
                  </tr>)}</tbody>
                </table>
              </div>
            </div>
          </details>}
          <p>{t("ops.operator.archiveHelp")}</p>
        </>}
      </div>
      {error && <U.Alert error>{error}</U.Alert>}
      <div className="crm-operator-footer">
        <U.Button type="button" secondary disabled={busy} onClick={onClose}>{t("ops.cancel")}</U.Button>
        {tab === "permissions" && <U.Button type="button" secondary disabled={busy} onClick={() => switchTab("account")}>{t("ops.previous")}</U.Button>}
        <U.Button type="submit" disabled={busy || !catalog}>{busy ? t("ops.saving") : t(tab === "account" ? "ops.operator.permissions" : "ops.operator.save")}</U.Button>
      </div>
    </form>
  </U.Dialog>;
}

export default function ShopOperators({ HistoryLayout }: { HistoryLayout: EmployeeHistoryLayout }) {
  const { ui: U, t, can, request, actorId, invitationUrl } = useOps();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [role, setRole] = useState("");
  const [editing, setEditing] = useState<Employee | null | undefined>();
  const [invite, setInvite] = useState("");
  const [notice, setNotice] = useState("");
  const [renewing, setRenewing] = useState<Employee>();
  const [resetting, setResetting] = useState<{ employee: Employee; type: "pin" | "password" }>();
  const rows = useLoad<Page<Employee>>("/employees?" + new URLSearchParams({ page: String(page), search, role, status }));
  const catalog = useLoad<Presets>("/employees/catalog");
  const canEdit = (e: Employee) => can("employees.manage") && e.role !== "owner" && e.user_id !== actorId
    && e.permissions.every(p => can(p));
  const canReset = (e: Employee, type: "pin" | "password") => canEdit(e) && e.status === "active"
    && (type === "pin" ? (e.pin_reset_available ?? !!e.pin_set) : (e.password_reset_available ?? e.email_verified === true));
  const reset = (employee: Employee, type: "pin" | "password") => {
    if (canReset(employee, type)) { setNotice(""); setResetting({ employee, type }); }
  };
  const filter = <div className="crm-operator-filters">
    <U.Field label={t("ops.operator.search")} value={search} max={150} onChange={v => { setPage(1); setSearch(v); }} />
    <Choice label={t("ops.role")} value={role} onChange={v => { setPage(1); setRole(v); }}
      choices={[{ value: "", label: t("ops.operator.allRoles") }, { value: "owner", label: t("ops.owner") },
        ...(catalog.data?.roles ?? []).map(r => ({ value: r.name, label: t("ops." + r.name) }))]} />
    <Choice label={t("ops.status")} value={status} onChange={v => { setPage(1); setStatus(v); }}
      choices={[{ value: "", label: t("ops.operator.allStatuses") }, { value: "active", label: t("ops.active") },
        { value: "suspended", label: t("ops.operator.inactive") }, { value: "invited", label: t("ops.operator.pending") }]} />
  </div>;
  const notices = <><State {...catalog} />{notice && <U.Alert>{notice}</U.Alert>}{invite &&
    <U.Panel title={t("ops.invitation")}><p>{t("ops.invitationHelp")}</p>
      <U.Field label={t("ops.invitation")} value={invite} onChange={() => undefined} />
      <U.Button secondary onClick={() => setInvite("")}>{t("ops.close")}</U.Button>
    </U.Panel>}
  </>;
  const histories: EmployeeHistoryProps = { state: rows, page, setPage, filter, notices, canEdit, canReset,
    invite: can("employees.manage") ? () => setEditing(null) : undefined,
    edit: e => { if (canEdit(e)) setEditing(e); },
    renew: e => { if (canEdit(e) && e.status === "invited") setRenewing(e); },
    resetPin: e => reset(e, "pin"),
    resetPassword: e => reset(e, "password"),
  };
  return <>
    <HistoryLayout {...histories} />
    {editing !== undefined && <OperatorEditor employee={editing} catalog={catalog.data} onClose={() => setEditing(undefined)}
      onSave={async (draft, overrides) => {
        const name = [draft.first_name.trim(), draft.last_name.trim()].filter(Boolean).join(" ");
        const identity = draft.username.trim() ? {
          first_name: draft.first_name.trim(), last_name: draft.last_name.trim(), username: draft.username.trim(),
        } : {};
        const r = await request<{ invitation_token?: string }>("/employees" + (editing ? "/" + editing.id : ""), json(editing ? "PATCH" : "POST", {
          ...identity, name, ...(editing ? { version: editing.version } : { email: draft.email.trim() }),
          status: draft.status, role: draft.role, permission_overrides: overrides,
        }));
        if (r.invitation_token) setInvite(invitationUrl(r.invitation_token));
        setNotice(t(editing ? "ops.operator.updated" : "ops.operator.created"));
        await rows.reload();
      }} />}
    {renewing && <Edit title={t("ops.renewInvitation")} fields={[]} values={{}} onClose={() => setRenewing(undefined)}
      submit={async () => {
        const r = await request<{ invitation_token: string }>("/employees/" + renewing.id + "/invite", json("POST", {}));
        setInvite(invitationUrl(r.invitation_token));
        await rows.reload();
      }}>
        <p>{renewing.name} · {renewing.email}</p><p>{t("ops.renewHelp")}</p>
    </Edit>}
    {resetting && <Edit title={t(resetting.type === "pin" ? "ops.operator.resetPin" : "ops.operator.resetPassword")}
      fields={[{ key: "password", label: t("ops.operator.yourPassword"), type: "password", required: true }]}
      values={{ password: "" }} onClose={() => setResetting(undefined)}
      beforeFields={<><strong>{resetting.employee.name}</strong><p>{t(resetHelpKey(resetting.type))}</p></>}
      submit={async v => {
        await request("/employees/" + resetting.employee.id + "/reset-" + resetting.type, json("POST", {
          password: v.password, version: resetting.employee.version,
        }));
        setNotice(t(resetting.type === "pin" ? "ops.operator.pinReset" : "ops.operator.passwordReset"));
        await rows.reload();
      }} />}
  </>;
}

function resetHelpKey(type: "pin" | "password") {
  return type === "pin" ? "ops.operator.resetPinHelp" : "ops.operator.resetPasswordHelp";
}

