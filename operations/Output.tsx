import { useState } from "react";
import { useOps, errorText } from "./shared";
export default function Output({
  module,
  customerId,
  recordId,
  compact = false,
}: {
  module: string;
  customerId?: number;
  recordId?: number;
  compact?: boolean;
}) {
  const { ui: U, t, request, can } = useOps();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!can(module + ".export")) return null;
  const run = async () => {
    if (!from) {
      setError(t("ops.outputDateRequired"));
      return;
    }
    if (to && to < from) {
      setError(t("ops.outputDateInvalid"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await request<{
        filename: string;
        csv: string;
      }>(
        "/record-output/" +
          module +
          "?" +
          new URLSearchParams({
            purpose: "export",
            from,
            to: to || from,
            ...(recordId ? { record_id: String(recordId) } : {}),
            ...(customerId ? { customer_id: String(customerId) } : {}),
          }),
      );
      const url = URL.createObjectURL(
        new Blob([result.csv], { type: "text/csv;charset=utf-8" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = result.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setOpen(false);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  if (U.CsvExport) return (
    <U.CsvExport
      title={t("ops.export")}
      description={t("ops.outputHelp")}
      caption={compact ? t("customers.exportCsv") : t("ops.export")}
      cancelLabel={t("common.cancel")}
      busyLabel={t("common.loading")}
      fromLabel={t("ops.from")}
      toLabel={t("ops.to")}
      from={from}
      to={to}
      onFrom={(value) => { setFrom(value); setError(""); }}
      onTo={(value) => { setTo(value); setError(""); }}
      busy={busy}
      error={error}
      open={open}
      onOpenChange={(value) => { if (!busy) { setOpen(value); setError(""); } }}
      onSubmit={() => { if (!busy) void run(); }}
    />
  );
  return (
    <>
      <U.Button secondary disabled={busy} onClick={() => { setError(""); setOpen(true); }}>
        {compact ? t("customers.exportCsv") : t("ops.export")}
      </U.Button>
      {open && <U.Dialog title={t("ops.export")} onClose={() => { if (!busy) setOpen(false); }}>
        <U.Stack>
          <p>{t("ops.outputHelp")}</p>
          <U.Stack inline>
            <U.Field label={t("ops.from")} type="date" value={from} onChange={setFrom} disabled={busy} required />
            <U.Field label={t("ops.to")} type="date" value={to} onChange={setTo} disabled={busy} />
          </U.Stack>
          {error && <U.Alert error>{error}</U.Alert>}
          <U.Stack inline>
            <U.Button secondary disabled={busy} onClick={() => setOpen(false)}>{t("common.cancel")}</U.Button>
            <U.Button disabled={busy} onClick={() => void run()}>{t("ops.export")}</U.Button>
          </U.Stack>
        </U.Stack>
      </U.Dialog>}
      {!open && error && <U.Alert error>{error}</U.Alert>}
    </>
  );
}
