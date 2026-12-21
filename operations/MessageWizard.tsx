import { useEffect, useId, useState } from "react";
import {
  CustomerChoice,
  useOps,
  useLoad,
  json,
  errorText,
  options,
} from "./shared";
import type { Template } from "./types";
type Recipient = {
  customer_id: number;
  name: string;
  recipient: string | null;
  eligible: boolean;
  reason: string | null;
};
export default function MessageWizard({
  ids: initialIds,
  recipientCount: initialRecipientCount,
  templates,
  desktop = false,
  fixedCustomer = false,
  onClose,
  onSaved,
}: {
  ids: number[];
  recipientCount?: number;
  templates: Template[];
  desktop?: boolean;
  fixedCustomer?: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { ui: U, t, request, params } = useOps();
  const [step, setStep] = useState(0);
  const [templateId, setTemplateId] = useState("");
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const templatesId = useId();
  const channel = "email";
  const [timing, setTiming] = useState("now"),
    [date, setDate] = useState(""),
    [delay, setDelay] = useState("0");
  const [ids, setIds] = useState([...new Set(initialIds)]),
    [pick, setPick] = useState("");
  const [names, setNames] = useState<Record<number, string>>({});
  const [purpose, setPurpose] = useState("service"),
    [subject, setSubject] = useState(""),
    [body, setBody] = useState("");
  const [key, setKey] = useState(() => crypto.randomUUID()),
    [review, setReview] = useState<Recipient[]>([]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [done, setDone] = useState(false);
  const selectedCount = ids.length === new Set(initialIds).size ? (initialRecipientCount ?? ids.length) : ids.length;
  const countText = (translationKey: string, count: number) =>
    t(translationKey).replace("{count}", String(count));
  const readiness = useLoad<{
    data: { email: boolean; email_issues?: string[] };
  }>("/communications/readiness", 15000);
  useEffect(() => {
    let active = true;
    for (const id of ids) {
      void request<{ data: { first_name: string; last_name: string } }>(
        "/customers/" + id,
      )
        .then((r) => {
          if (active)
            setNames((n) => ({
              ...n,
              [id]: r.data.first_name + " " + r.data.last_name,
            }));
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [ids, request]);
  const titles = [
    "wizard.channel",
    "wizard.when",
    "wizard.recipients",
    "wizard.compose",
    "wizard.review",
  ];
  function edit(fn: () => void) {
    fn();
    setReview([]);
    setKey(crypto.randomUUID());
    setError("");
  }
  const activeTemplates = templates.filter((template) => template.active && template.channel === channel);
  function applyTemplate(id: string) {
    const row = activeTemplates.find((item) => String(item.id) === id);
    if (id && !row) return;
    edit(() => {
      setTemplateId(id);
      if (row) {
        setSubject(row.subject ?? "");
        setBody(row.body);
        setPurpose(row.purpose);
      }
    });
  }
  function payload() {
    return {
      customer_ids: ids,
      channel,
      purpose,
      subject,
      body,
      creation_key: key,
      scheduled_at: timing === "date" ? new Date(date).toISOString() : null,
      delay_minutes: timing === "delay" ? Number(delay) : 0,
    };
  }
  const valid =
    (step === 0 && !!readiness.data?.data.email) ||
    (step === 1 &&
      (timing === "now" ||
        (timing === "date" && new Date(date).getTime() > Date.now()) ||
        (timing === "delay" &&
          Number.isInteger(Number(delay)) &&
          Number(delay) > 0 &&
          Number(delay) <= 525600))) ||
    (step === 2 && ids.length > 0 && ids.length <= 1000) ||
    (step === 3 &&
      body.trim().length > 0 &&
      body.length <= 4000 &&
      subject.trim().length > 0 && subject.length <= 200);
  async function next() {
    setError("");
    if (step !== 3) {
      setStep(step + 1);
      return;
    }
    setBusy(true);
    try {
      const r = await request<{ data: { rows: Recipient[] } }>(
        "/communications/bulk/preview",
        json("POST", payload()),
      );
      setReview(r.data.rows);
      setStep(4);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function send() {
    setBusy(true);
    setError("");
    try {
      const p = payload();
      if (ids.length === 1) {
        const { customer_ids, ...d } = p;
        await request(
          "/communications/messages",
          json("POST", {
            ...d,
            customer_id: customer_ids[0],
            reminder_id: params.get("reminder")
              ? Number(params.get("reminder"))
              : null,
          }),
        );
      } else {
        await request("/communications/bulk", json("POST", p));
      }
      setDone(true);
      await onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <U.Dialog
      title={t("ops.compose")}
      onClose={() => {
        if (!busy || done) onClose();
      }}
    >
      <div className={desktop ? 'crm-message-wizard' : undefined}>
      <U.Stack>
        {done ? (
          <>
            <U.Alert>
              {t(timing === "now" ? "wizard.queued" : "wizard.scheduled")}
            </U.Alert>
            <div className="crm-message-wizard-footer"><U.Button onClick={onClose}>{t("ops.close")}</U.Button></div>
          </>
        ) : (
          <>
            <nav aria-label={t("wizard.steps")}>
              <U.Stack inline>
                {titles.map((title, i) => (
                  <U.Button
                    key={title}
                    secondary={i !== step}
                    disabled={busy || i > step}
                    onClick={() => setStep(i)}
                  >
                    {i + 1}. {t(title)}
                  </U.Button>
                ))}
              </U.Stack>
            </nav>
            <div className="crm-message-wizard-work" data-templates-expanded={desktop && step === 3 && templatesOpen}>
            <section className="crm-message-wizard-fields" aria-labelledby={templatesId + "-stage"}>
            <h2 id={templatesId + "-stage"}>{t(titles[step])}</h2>
            {error && <U.Alert error>{error}</U.Alert>}
            {step === 0 && (
              <>
                <U.Alert>{t("ops.email")}</U.Alert>
                {readiness.busy && <U.Alert>{t("ops.loading")}</U.Alert>}
                {readiness.error && <U.Alert error>{readiness.error}</U.Alert>}
                {readiness.data && !readiness.data.data.email && (
                    <U.Alert error>
                      {t("wizard.notReady")}
                      {readiness.data.data.email_issues?.map((issue) => <p key={issue}>{issue}</p>)}
                    </U.Alert>
                  )}
              </>
            )}
            {step === 1 && (
              <>
                <U.Field
                  disabled={busy}
                  label={t("wizard.when")}
                  type="select"
                  value={timing}
                  onChange={(v) => edit(() => setTiming(v))}
                  options={["now", "date", "delay"].map((value) => ({
                    value,
                    label: t("wizard." + value),
                  }))}
                />
                {timing === "date" && (
                  <U.Field
                    disabled={busy}
                    label={t("ops.sendAt")}
                    type="datetime-local"
                    required
                    value={date}
                    onChange={(v) => edit(() => setDate(v))}
                  />
                )}
                {timing === "delay" && (
                  <U.Field
                    disabled={busy}
                    label={t("ops.delayMinutes")}
                    type="number"
                    min={1}
                    max={525600}
                    value={delay}
                    onChange={(v) => edit(() => setDelay(v))}
                  />
                )}
                <p>{t("wizard.timingHelp")}</p>
              </>
            )}
            {step === 2 && (
              <>
                {!fixedCustomer && <>
                <CustomerChoice value={pick} onChange={setPick} />
                <U.Button
                  secondary
                  disabled={
                    busy ||
                    !pick ||
                    ids.includes(Number(pick)) ||
                    ids.length >= 1000
                  }
                  onClick={() =>
                    edit(() => {
                      setIds([...ids, Number(pick)]);
                      setPick("");
                    })
                  }
                >
                  {t("wizard.addRecipient")}
                </U.Button>
                </>}
                <p>
                  {t("ops.selectedCustomers")}: {selectedCount}
                </p>
                <U.Table
                  headers={fixedCustomer ? [t("ops.customer")] : [t("ops.customer"), t("ops.actions")]}
                  rows={ids.slice(0, 100).map((id) => [
                    names[id] ?? "#" + id,
                    ...(fixedCustomer ? [] : [<U.Button
                      secondary
                      disabled={busy}
                      onClick={() =>
                        edit(() => setIds(ids.filter((v) => v !== id)))
                      }
                    >
                      {t("ops.removeRecipient")}
                    </U.Button>]),
                  ])}
                />
                {ids.length > 100 && <p>{countText("ops.recipientListTruncated", ids.length - 100)}</p>}
              </>
            )}
            {step === 3 && (
              <>
                <U.Field
                  disabled={busy}
                  label={t("wizard.useTemplate")}
                  type="select"
                  value={templateId}
                  options={[
                    { value: "", label: t("wizard.writeOwn") },
                    ...activeTemplates.map((value) => ({ value: String(value.id), label: value.name })),
                  ]}
                  onChange={applyTemplate}
                />
                <U.Field
                  disabled={busy}
                  label={t("ops.purpose")}
                  type="select"
                  options={options(["service", "marketing"], t)}
                  value={purpose}
                  onChange={(v) => edit(() => setPurpose(v))}
                />
                <U.Field
                  disabled={busy}
                  label={t("ops.subject")}
                  required
                  value={subject}
                  onChange={(v) => edit(() => setSubject(v))}
                />
                <U.Field
                  disabled={busy}
                  label={t("ops.message")}
                  type="textarea"
                  required
                  value={body}
                  onChange={(v) => edit(() => setBody(v))}
                />
                <p>{t("ops.bulkVariables")}</p>
              </>
            )}
            {step === 4 && (
              <>
                <p>
                  {t("ops." + channel)} · {t("ops." + purpose)} ·{" "}
                  {t("wizard." + timing)}{" "}
                  {timing === "date"
                    ? new Date(date).toLocaleString()
                    : timing === "delay"
                      ? delay + " " + t("ops.delayMinutes")
                      : ""}
                </p>
                <strong>{subject}</strong>
                <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                  {body}
                </p>
                <p><strong>{countText("ops.recipientCount", selectedCount)}</strong></p>
                <U.Table
                  headers={[
                    t("ops.customer"),
                    t("ops.recipient"),
                    t("ops.status"),
                  ]}
                  rows={review.slice(0, 100).map((r) => [
                    r.name,
                    r.recipient ?? "—",
                    t(r.eligible ? "ops.eligible" : "ops.bulk." + r.reason),
                  ])}
                />
                {review.length > 100 && <p>{countText("ops.recipientListTruncated", review.length - 100)}</p>}
              </>
            )}
            </section>
            {desktop && step === 3 && <aside className="crm-message-wizard-templates" aria-label={t("ops.templates")}>
              <button type="button" className="crm-message-wizard-command" disabled={busy} aria-expanded={templatesOpen}
                aria-controls={templatesId} onClick={() => setTemplatesOpen((open) => !open)}>{t("ops.templates")}</button>
              <div id={templatesId} hidden={!templatesOpen}>
                {activeTemplates.length === 0 ? <p>{t("ops.noRecords")}</p> : <ul>
                  {activeTemplates.map((row) => <li key={row.id}>
                    <button type="button" disabled={busy} aria-pressed={String(row.id) === templateId}
                      onClick={() => applyTemplate(String(row.id))}>
                      <strong>{row.name}</strong><span>{row.subject || t("ops.email")}</span>
                    </button>
                  </li>)}
                </ul>}
              </div>
            </aside>}
            </div>
            <div className="crm-message-wizard-footer">
            <U.Stack inline>
              <U.Button secondary disabled={busy} onClick={onClose}>{t("ops.cancel")}</U.Button>
              {step > 0 && (
                <U.Button
                  secondary
                  disabled={busy}
                  onClick={() => setStep(step - 1)}
                >
                  {t("wizard.back")}
                </U.Button>
              )}
              {step < 4 && (
                <U.Button disabled={busy || !valid} onClick={() => void next()}>
                  {t(busy ? "ops.loading" : "wizard.next")}
                </U.Button>
              )}
              {step === 4 && <U.Button
                disabled={busy || review.length !== ids.length || review.some((row) => !row.eligible)}
                onClick={() => void send()}>
                {t(busy ? "ops.loading" : timing === "now" ? "wizard.send" : "wizard.schedule")}
              </U.Button>}
            </U.Stack>
            </div>
          </>
        )}
      </U.Stack>
      </div>
    </U.Dialog>
  );
}
