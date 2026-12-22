import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";

interface SignerNameFieldProps {
  id: string;
  value: string;
  onChange: (name: string) => void;
}

/** The name of whoever signs, for installations without a login. */
export function SignerNameField({ id, value, onChange }: SignerNameFieldProps) {
  const { t } = useTranslation("report");
  return (
    <div className="space-y-2">
      <label className="text-sm font-medium text-foreground" htmlFor={id}>
        {t("approval.signature")}
      </label>
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={t("approval.signaturePlaceholder")}
        autoComplete="name"
      />
    </div>
  );
}
