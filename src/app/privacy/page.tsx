import LegalContent from "../../components/LegalContent";
import { infoMetadata } from "../../components/InfoPage";

export const metadata = infoMetadata(
  "Privacy Policy",
  "How Kaamdaar collects, uses and protects your personal data.",
);

export default function PrivacyPage() {
  return <LegalContent page="privacy" />;
}
