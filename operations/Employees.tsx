import Output from "./Output";
import ShopOperators from "./ShopOperators";
import { useState, type ComponentType, type ReactNode } from "react";
import type { Employee, Page } from "./types";
import {
  useOps,
  useLoad,
  State,
  Pager,
  Edit,
  initial,
  json,
  Choice,
  options,
} from "./shared";
export type WorkforceState<T> = {
  data?: Page<T>;
  error: string;
  busy: boolean;
  reload: () => Promise<void>;
};

export type EmployeeHistoryProps = {
  state: WorkforceState<Employee>;
  page: number;
  setPage: (page: number) => void;
  filter: ReactNode;
  notices: ReactNode;
  invite?: () => void;
  edit?: (employee: Employee) => void;
  renew?: (employee: Employee) => void;
  canEdit: (employee: Employee) => boolean;
  canReset?: (employee: Employee, type: "pin" | "password") => boolean;
  resetPin?: (employee: Employee) => void;
  resetPassword?: (employee: Employee) => void;
};

export type EmployeeHistoryLayout = ComponentType<EmployeeHistoryProps>;
export type AuditRow = {
  id: number;
  action: string;
  actor?: { name: string };
  actor_id?: number;
  actor_name?: string | null;
  target_operator_name?: string | null;
  subject_type?: string;
  subject_id?: number;
  created_at: string;
};

export type ActivityHistoryProps = {
  state: WorkforceState<AuditRow>;
  page: number;
  setPage: (page: number) => void;
  filters: ReactNode;
  output: ReactNode;
  timezone?: string;
};

export default function Employees({ HistoryLayout }: { HistoryLayout?: EmployeeHistoryLayout } = {}) {
  return HistoryLayout ? <ShopOperators HistoryLayout={HistoryLayout} /> : <LegacyEmployees />;
}

function LegacyEmployees({ HistoryLayout }: { HistoryLayout?: EmployeeHistoryLayout } = {}) {
  const { ui: U, t, can, request, actorId, invitationUrl } = useOps();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Employee | null | undefined>();
  const [role, setRole] = useState("salesperson");
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [invite, setInvite] = useState("");
  const [renewing, setRenewing] = useState<Employee>();
  const rows = useLoad<Page<Employee>>(
    `/employees?page=${page}&search=${encodeURIComponent(search)}`,
  );
  const catalog = useLoad<{
    roles: { name: string; permissions: string[] }[];
    permissions: string[];
  }>("/employees/catalog");
  const open = (employee: Employee | null) => {
    setEditing(employee);
    setRole(employee?.role ?? "salesperson");
    setOverrides(employee?.permission_overrides ?? {});
  };
  const defaults =
    catalog.data?.roles.find((r) => r.name === role)?.permissions ?? [];
  const canEdit = (employee: Employee) => can("employees.manage") && employee.role !== "owner" && employee.user_id !== actorId;
  const filter = (
        <U.Field
          key="search"
          label={t("ops.search")}
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
        />
  );
  const invitePanel = (
invite && (
          <U.Panel title={t("ops.invitation")}>
            <p>{t("ops.invitationHelp")}</p>
            <U.Field
              key="invitation-link"
              label={t("ops.invitation")}
              value={invite}
              onChange={() => undefined}
            />
            <U.Button secondary onClick={() => setInvite("")}>
              {t("ops.close")}
            </U.Button>
          </U.Panel>
        )  );
  const dialogs = <>
        {editing !== undefined && (
          <Edit
            title={t(editing ? "ops.editEmployee" : "ops.inviteEmployee")}
            values={initial(editing ?? { status: "active" })}
            fields={[
              { key: "name", label: t("ops.name"), required: true, max: 150 },
              ...(!editing
                ? [
                    {
                      key: "email",
                      label: t("ops.email"),
                      type: "email",
                      required: true,
                    },
                  ]
                : []),
              {
                key: "status",
                label: t("ops.status"),
                type: "select",
                options: options(["active", "suspended"], t),
              },
            ]}
            onClose={() => setEditing(undefined)}
            submit={async (v) => {
              const result = await request<{ invitation_token?: string }>(
                "/employees" + (editing ? "/" + editing.id : ""),
                json(editing ? "PATCH" : "POST", {
                  name: v.name,
                  ...(!editing
                    ? { email: v.email }
                    : { version: editing.version }),
                  role,
                  permission_overrides: overrides,
                  status: v.status === "suspended" ? "suspended" : "active",
                }),
              );
              if (result.invitation_token)
                setInvite(invitationUrl(result.invitation_token));
              await rows.reload();
            }}
          >
            <Choice
              label={t("ops.role")}
              value={role}
              onChange={(v) => {
                setRole(v);
                setOverrides({});
              }}
              choices={(catalog.data?.roles ?? []).map((r) => ({
                value: r.name,
                label: t("ops." + r.name),
              }))}
            />
            <p>{t("ops.permissionHelp")}</p>
            {HistoryLayout ? (
              <div className="crm-workforce-permissions">
                <h3>{t("home.workforce.permissions")}</h3>
                <div tabIndex={0} aria-label={t("ops.permissionHelp")}>
                  <table>
                    <thead><tr><th scope="col">{t("home.workforce.permissions")}</th><th scope="col">{t("ops.roleDefault")}</th><th scope="col">{t("home.workforce.override")}</th></tr></thead>
                    <tbody>{(catalog.data?.permissions ?? []).map((p) => <tr key={p}>
                      <th scope="row">{p}</th><td>{t(defaults.includes(p) ? "ops.allowed" : "ops.denied")}</td>
                      <td><Choice

                label={p}
                value={p in overrides ? String(overrides[p]) : "default"}
                onChange={(v) =>
                  setOverrides((old) => {
                    const next = { ...old };
                    if (v === "default") delete next[p];
                    else next[p] = v === "true";
                    return next;
                  })
                }
                choices={[
                  {
                    value: "default",
                    label:
                      t("ops.roleDefault") +
                      ": " +
                      t(defaults.includes(p) ? "ops.allowed" : "ops.denied"),
                  },
                  { value: "true", label: t("ops.allowed") },
                  { value: "false", label: t("ops.denied") },
                ]}
              /></td>
                    </tr>)}</tbody>
                  </table>
                </div>
              </div>
            ) : <>
            {(catalog.data?.permissions ?? []).map((p) => (
              <Choice
                key={p}
                label={p}
                value={p in overrides ? String(overrides[p]) : "default"}
                onChange={(v) =>
                  setOverrides((old) => {
                    const next = { ...old };
                    if (v === "default") delete next[p];
                    else next[p] = v === "true";
                    return next;
                  })
                }
                choices={[
                  {
                    value: "default",
                    label:
                      t("ops.roleDefault") +
                      ": " +
                      t(defaults.includes(p) ? "ops.allowed" : "ops.denied"),
                  },
                  { value: "true", label: t("ops.allowed") },
                  { value: "false", label: t("ops.denied") },
                ]}
              />
            ))}
            </>}
          </Edit>
        )}
        {renewing && (
          <Edit
            title={t("ops.renewInvitation")}
            fields={[]}
            values={{}}
            onClose={() => setRenewing(undefined)}
            submit={async () => {
              const r = await request<{ invitation_token: string }>(
                "/employees/" + renewing.id + "/invite",
                json("POST", {}),
              );
              setInvite(invitationUrl(r.invitation_token));
              await rows.reload();
            }}
          >
            <p>
              {renewing.name} · {renewing.email}
            </p>
            <p>{t("ops.renewHelp")}</p>
          </Edit>
        )}
  </>;
  if (HistoryLayout) return <>
    <HistoryLayout state={rows} page={page} setPage={setPage} filter={filter} canEdit={canEdit}
      notices={<><State {...catalog} />{invitePanel}</>}
      invite={can("employees.manage") ? () => open(null) : undefined}
      edit={(employee) => { if (canEdit(employee)) open(employee); }}
      renew={(employee) => { if (canEdit(employee) && employee.status === "invited") setRenewing(employee); }} />
    {dialogs}
  </>;
  return (
    <U.Panel
      title={t("ops.employees")}
      actions={
        can("employees.manage") && (
          <U.Button onClick={() => open(null)}>
            {t("ops.inviteEmployee")}
          </U.Button>
        )
      }
    >
      <U.Stack>
        <U.Alert>{t("ops.employeeHelp")}</U.Alert>
        {filter}
        <State {...rows} />
        <State {...catalog} />
        {invitePanel}
        <U.Table
          headers={[
            t("ops.name"),
            t("ops.email"),
            t("ops.role"),
            t("ops.status"),
            t("ops.actions"),
          ]}
          rows={(rows.data?.data ?? []).map((e) => [
            e.name,
            e.email,
            t("ops." + e.role),
            t("ops." + e.status),
            canEdit(e) && (
              <U.Stack inline>
                <U.Button secondary onClick={() => open(e)}>{t("ops.edit")}</U.Button>
                {e.status === "invited" && <U.Button secondary onClick={() => setRenewing(e)}>{t("ops.renewInvitation")}</U.Button>}
              </U.Stack>
            ),
          ])}
        />
        <Pager page={page} last={rows.data?.last_page} setPage={setPage} />
        {dialogs}
      </U.Stack>
    </U.Panel>
  );
}
export function ActivityLog({ HistoryLayout }: { HistoryLayout?: ComponentType<ActivityHistoryProps> } = {}) {
  const { ui: U, t, timezone } = useOps();
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  const [actor, setActor] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const query = new URLSearchParams({
    page: String(page),
    action,
    [HistoryLayout ? "actor_name" : "actor_id"]: actor,
    from,
    to,
  });
  const q = useLoad<Page<AuditRow>>("/activity?" + query);
  const filters = (
        <U.Stack inline>
          {[
            ["action", action, setAction],
            [HistoryLayout ? "operator.auditOperator" : "actorId", actor, setActor],
            ["from", from, setFrom],
            ["to", to, setTo],
          ].map(([key, value, update]) => (
            <U.Field
              key={key as string}
              label={t("ops." + key)}
              value={value as string}
              type={["from", "to"].includes(key as string) ? "date" : "text"}
              onChange={(v) => {
                (update as (v: string) => void)(v);
                setPage(1);
              }}
            />
          ))}
        </U.Stack>
  );
  if (HistoryLayout) return <HistoryLayout state={q} page={page} setPage={setPage} filters={filters} timezone={timezone} output={<Output module="audit" />} />;
  return (
    <U.Panel title={t("ops.audit")}>
      <U.Stack>
        <Output module="audit" />
        {filters}
        <State {...q} />
        <U.Table
          headers={[
            t("ops.date"),
            t("ops.actor"),
            t("ops.action"),
            t("ops.record"),
          ]}
          rows={(q.data?.data ?? []).map((r) => [
            new Date(r.created_at).toLocaleString(),
            r.actor_name ?? r.actor?.name ?? String(r.actor_id ?? ""),
            r.action,
            [r.subject_type, r.subject_id].join(" #"),
          ])}
        />
        <Pager page={page} last={q.data?.last_page} setPage={setPage} />
      </U.Stack>
    </U.Panel>
  );
}
