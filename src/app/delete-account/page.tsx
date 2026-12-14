import LegalContent from "../../components/LegalContent";
import { infoMetadata } from "../../components/InfoPage";

export const metadata = infoMetadata(
  "Request account deletion",
  "Delete your Kaamdaar account and personal data.",
);

export default function DeleteAccountPage() {
  return <LegalContent page="deleteAccount" />;
}
