import type { Metadata } from "next";
import { PageTransition } from "@/components/page-transition";
import { BibliotecaPage } from "@/components/pages/biblioteca-page";

export const metadata: Metadata = {
  title: "Biblioteca",
};

export default function Page() {
  return (
    <PageTransition>
      <BibliotecaPage />
    </PageTransition>
  );
}
