import AboutContent from "../../components/AboutContent";
import { infoMetadata } from "../../components/InfoPage";

export const metadata = infoMetadata(
  "About us",
  "Kaamdaar is a home-services marketplace connecting households with trained, verified professionals.",
);

export default function AboutPage() {
  return <AboutContent />;
}
