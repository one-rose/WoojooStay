import type { Metadata } from "next";
import { termsOfService } from "@/core";
import { LegalDocView } from "@/ui/legal/LegalDocView";

export const metadata: Metadata = { title: "이용약관", robots: { index: true, follow: true } };

export default function TermsPage() {
  return <LegalDocView doc={termsOfService()} other={{ href: "/app/privacy", label: "개인정보 처리방침" }} />;
}
