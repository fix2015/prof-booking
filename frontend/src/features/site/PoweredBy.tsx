import { Link } from "react-router-dom";
import { t } from "@/i18n";

/** On every page a business shares with its clients: how other businesses find ProBook. */
export function PoweredBy() {
  return (
    <p className="py-ds-6 text-center">
      <Link to="/business" className="ds-body-small text-ds-text-secondary underline underline-offset-4">{t("page.powered")}</Link>
    </p>
  );
}
