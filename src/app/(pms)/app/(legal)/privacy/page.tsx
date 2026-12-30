import type { Metadata } from "next";
import { privacyPolicy } from "@/core";
import { LegalDocView } from "@/ui/legal/LegalDocView";

export const metadata: Metadata = { title: "개인정보 처리방침", robots: { index: true, follow: true } };

export default function PrivacyPage() {
  return <LegalDocView doc={privacyPolicy()} other={{ href: "/app/terms", label: "이용약관" }} />;
}
