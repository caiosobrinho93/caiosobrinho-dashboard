import type { Metadata } from "next";
import { PageTransition } from "@/components/page-transition";
import { PrivateAccessPage } from "@/components/pages/private-access-page";

export const metadata: Metadata = {
  title: "Acesso privado",
  description: "O cadastro deste dashboard é restrito à conta autorizada.",
};

export default function Page() {
  return (
    <PageTransition>
      <PrivateAccessPage />
    </PageTransition>
  );
}
