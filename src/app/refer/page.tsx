import InfoPage, { infoMetadata } from "../../components/InfoPage";

export const metadata = infoMetadata(
  "Refer & Earn",
  "Share your referral code and earn credits on your friends' bookings.",
);

export default function ReferPage() {
  return (
    <InfoPage
      title="Refer & Earn"
      intro="Invite friends to Kaamdaar and earn 5 reward points for every new customer who signs up with your code. Points can be used in your next 3 bookings."
      blocks={[
        {
          heading: "How it works",
          bullets: [
            "Open your dashboard and copy your referral code or referral link.",
            "Share it with a friend who is new to Kaamdaar.",
            "When they create an account with your code, 5 reward points are added to your account.",
            "Use those points as a discount in your next 3 bookings. 1 point = ₹1.",
          ],
        },
        {
          heading: "Terms of the offer",
          paragraphs: [
            "5 reward points are granted per new customer, once per referred number. Points are valid only for the next 3 bookings after the reward is added. Unused points expire after the third booking. Points have no cash value and cannot be transferred to a bank account. We may withdraw or change the offer with notice.",
            "The offer applies to customer accounts. Professionals who want to refer other professionals should use the Pro referral programme in the partner app.",
          ],
        },
        {
          heading: "Where do I find my code?",
          paragraphs: [
            "Sign in with your phone number, open My profile, and your code sits right under the Refer & Earn card.",
          ],
        },
      ]}
    />
  );
}