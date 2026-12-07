"use client";

import Link from "next/link";
import { LockKeyhole, ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";

export function PrivateAccessPage() {
  return (
    <main className="auth-page">
      <div className="auth-frame">
        <div className="auth-brand">
          <BrandMark />
          <span>dashboard<span className="brand-suffix">pessoal</span></span>
          <span className="auth-brand-file">acesso privado</span>
        </div>

        <section className="auth-card">
          <span className="auth-icon"><LockKeyhole size={20} /></span>
          <span className="auth-eyebrow">CONTA RESTRITA</span>
          <h1>Este espaço é privado.</h1>
          <p className="auth-subtitle">
            O cadastro público está desativado. Somente a conta autorizada pelo proprietário
            pode acessar este dashboard e seus arquivos.
          </p>
          <div className="library-notice">
            <ShieldCheck size={17} />
            <span>Se você já possui acesso, entre com seu e-mail e senha.</span>
          </div>
          <Link href="/entrar" className="btn btn-primary btn-block">
            Ir para o login
          </Link>
        </section>
      </div>
    </main>
  );
}
