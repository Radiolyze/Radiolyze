import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FilePlus2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { SignerNameField } from "@/components/Forms/SignerNameField";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useSigner } from "@/hooks/useSigner";
import type { ReportAddendum } from "@/types/radiology";

interface AddendumPanelProps {
  reportId: string;
  addenda: ReportAddendum[];
  isFinal: boolean;
  isSaving?: boolean;
  /** Resolves to whether the addendum was added. */
  onAdd: (text: string, author?: string) => Promise<boolean>;
}

/**
 * The only way to correct a signed report: supplements, each with its author
 * and time. The text being written is kept per report, so that it cannot be
 * signed into the next patient's.
 */
export function AddendumPanel({
  reportId,
  addenda,
  isFinal,
  isSaving = false,
  onAdd,
}: AddendumPanelProps) {
  const { t } = useTranslation("report");
  const { formatDate, formatTime } = useDateFormat();
  const { signer, isLoggedIn, name, setName } = useSigner();
  const [texts, setTexts] = useState<Record<string, string>>({});

  if (!isFinal) return null;

  const text = texts[reportId] ?? "";
  const setText = (next: string) => setTexts((prev) => ({ ...prev, [reportId]: next }));

  const handleAdd = async () => {
    if (await onAdd(text.trim(), signer)) setText("");
  };

  return (
    <section
      aria-label={t("addendum.title")}
      className="space-y-3 border-t border-border px-4 py-3 text-sm"
    >
      <h3 className="flex items-center gap-2 font-medium">
        <FilePlus2 className="h-4 w-4" />
        {t("addendum.title")}
      </h3>
      {addenda.map((addendum) => (
        <article key={addendum.id} className="rounded-md border border-border bg-card px-3 py-2">
          <p className="whitespace-pre-wrap">{addendum.text}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {t("addendum.signedBy", {
              author: addendum.authorName,
              date: `${formatDate(addendum.createdAt)} ${formatTime(addendum.createdAt)}`,
            })}
          </p>
        </article>
      ))}
      <Textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={t("addendum.placeholder")}
        aria-label={t("addendum.new")}
      />
      {!isLoggedIn && <SignerNameField id="addendum-signature" value={name} onChange={setName} />}
      <p className="text-xs text-muted-foreground">
        {t("addendum.hint")}
        {isLoggedIn && ` ${t("approval.signingAs", { name: signer })}`}
      </p>
      <Button
        size="sm"
        variant="outline"
        className="w-full"
        onClick={() => void handleAdd()}
        disabled={!text.trim() || !signer || isSaving}
      >
        {t("addendum.add")}
      </Button>
    </section>
  );
}
