import LegalContent from "../../components/LegalContent";
import { infoMetadata } from "../../components/InfoPage";

export const metadata = infoMetadata(
  "Terms of Service",
  "Terms governing the use of the Kaamdaar website and bookings.",
);

export default function TermsPage() {
  return <LegalContent page="terms" />;
}
