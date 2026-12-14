"use client";

import InfoPage from "./InfoPage";
import { useLang } from "../lib/i18n";

/** Terms, privacy and account-deletion pages in the current site language. */
export default function LegalContent({ page }: { page: "terms" | "privacy" | "deleteAccount" }) {
  const { s } = useLang();
  const doc = s.legal[page];
  return (
    <InfoPage
      title={doc.title}
      intro={doc.intro}
      updated={"updated" in doc ? doc.updated : undefined}
      updatedLabel={s.legal.updatedLabel}
      blocks={doc.blocks}
    />
  );
}
