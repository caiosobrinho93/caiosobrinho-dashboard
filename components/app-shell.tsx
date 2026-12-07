"use client";

import { App as CapacitorApp } from "@capacitor/app";
import {
  Check,
  Cloud,
  Menu,
  RefreshCw,
  Search,
  Settings,
  TriangleAlert,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/components/auth-provider";
import { BootScreen, useIntroDelay } from "@/components/boot-screen";
import { CloudOverlay } from "@/components/cloud/cloud-overlay";
import { CommandPalette } from "@/components/command-palette";
import { BrandMark } from "@/components/brand-mark";
import { Modal } from "@/components/ui/modal";
import {
  isActivePath,
  NAV_ITEMS,
  MOBILE_NAV,
  SETTINGS_ITEM,
} from "@/components/nav";
import { stripBasePath } from "@/lib/base-path";
import { hideNativeSplash, hapticTap, isNativeApp } from "@/lib/native";
import { useStore } from "@/lib/store";
import { usePullRefresh } from "@/components/use-pull-refresh";
import { PULL_THRESHOLD } from "@/lib/pull-refresh";

const TITLES: Record<string, string> = {
  "/": "Início",
  "/tarefas": "Tarefas",
  "/compras": "Compras",
  "/financas": "Finanças",
  "/midia": "Mídia",
  "/biblioteca": "Biblioteca",
  "/metas": "Metas",
  "/notas": "Notas",
  "/mais": "Mais",
  "/ferramentas": "Ferramentas",
  "/ferramentas/mercado": "Mercado Inteligente",
  "/ferramentas/assinaturas": "Assinaturas",
  "/ferramentas/calculadora": "Calculadora Financeira",
  "/configuracoes": "Configurações",
  "/entrar": "Entrar",
  "/criar-conta": "Criar conta",
  "/recuperar-senha": "Recuperar senha",
  "/redefinir-senha": "Redefinir senha",
};

export const AUTH_PATHS = [
  "/entrar",
  "/criar-conta",
  "/recuperar-senha",
  "/redefinir-senha",
];

function formatCount(count: number): string {
  return count > 9 ? "9+" : String(count);
}

function TitleBar({
  onOpenPalette,
  onOpenMenu,
  onRefresh,
  refreshing,
}: {
  onOpenPalette: () => void;
  onOpenMenu: () => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  return (
    <header className="titlebar">
      <div className="titlebar-left">
        <Link href="/" className="titlebar-title">
          <BrandMark />
          <span>
            dashboard<span className="brand-suffix">pessoal</span>
          </span>
        </Link>
      </div>

      <button
        type="button"
        className="titlebar-command"
        onClick={onOpenPalette}
      >
        <Search size={16} />
        <span className="command-text">O que você está procurando?</span>
        <span className="kbd">Ctrl K</span>
      </button>

      <div className="titlebar-actions">
        <button
          type="button"
          className="icon-btn mobile-only"
          onClick={onOpenPalette}
          aria-label="Buscar ou executar comando"
        >
          <Search size={17} />
        </button>
        <button
          type="button"
          className={`titlebar-refresh-btn desktop-toolbar-action${refreshing ? " refreshing" : ""}`}
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="Atualizar dados do app"
          title="Atualizar dados e sincronizar"
        >
          <RefreshCw size={13} className={refreshing ? "spin" : ""} />
          <span className="titlebar-refresh-text">
            {refreshing ? "Atualizando..." : "Atualizar"}
          </span>
        </button>
        <Link
          className="icon-btn desktop-toolbar-action"
          href="/configuracoes"
          aria-label="Configurações"
        >
          <Settings size={16} />
        </Link>
        <button type="button" className="icon-btn mobile-only mobile-menu-trigger" onClick={onOpenMenu} aria-label="Abrir menu de navegação" aria-haspopup="dialog"><Menu size={21} /></button>
      </div>
    </header>
  );
}

function ActivityBar({
  pathname,
  pendingTasks,
  pendingShopping,
  name,
}: {
  pathname: string;
  pendingTasks: number;
  pendingShopping: number;
  name: string;
}) {
  return (
    <nav className="activity-bar" aria-label="Navegação do workspace">
      <div className="sidebar-workspace">
        <span className="workspace-emblem">
          <BrandMark />
        </span>
        <div>
          <strong>Meu espaço</strong>
          <span>Do seu jeito. No seu ritmo.</span>
        </div>
      </div>
      <span className="sidebar-label">PRINCIPAL</span>

      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = isActivePath(pathname, item.href);
        const badge =
          item.href === "/tarefas"
            ? pendingTasks
            : item.href === "/compras"
              ? pendingShopping
              : 0;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`activity-item${active ? " active" : ""}`}
            aria-label={
              badge > 0 ? `${item.label}, ${badge} em aberto` : item.label
            }
            aria-current={active ? "page" : undefined}
            title={item.label}
          >
            <Icon size={18} strokeWidth={1.7} />
            <span className="activity-label">{item.label}</span>
            {badge > 0 ? (
              <span className="activity-badge" aria-hidden="true">
                {formatCount(badge)}
              </span>
            ) : null}
          </Link>
        );
      })}

      <div className="activity-spacer" />
      <Link
        href={SETTINGS_ITEM.href}
        className={`activity-item${isActivePath(pathname, SETTINGS_ITEM.href) ? " active" : ""}`}
        aria-label="Configurações"
        title="Configurações"
      >
        <Settings size={18} strokeWidth={1.7} />
        <span className="activity-label">Configurações</span>
      </Link>
      <Link className="sidebar-profile" href="/configuracoes">
        <span className="profile-initial">
          {name.trim().slice(0, 1).toUpperCase() || "D"}
        </span>
        <span>
          <strong>{name}</strong>
          <small>Seu painel pessoal</small>
        </span>
      </Link>
    </nav>
  );
}

function Clock() {
  const [time, setTime] = useState("");

  useEffect(() => {
    const update = () =>
      setTime(
        new Intl.DateTimeFormat("pt-BR", {
          hour: "2-digit",
          minute: "2-digit",
        }).format(new Date()),
      );
    update();
    const interval = window.setInterval(update, 30_000);
    return () => window.clearInterval(interval);
  }, []);

  return <span>{time}</span>;
}

function StatusBar() {
  const {
    cloudConfigured,
    cloudPhase,
    syncState,
    syncError,
    pendingCount,
    lastSyncedAt,
  } = useStore();
  const { user } = useAuth();

  let label = "Local";
  let detail = "Dados salvos neste dispositivo";
  let tone = "";

  if (!cloudConfigured) {
    label = "Nuvem não configurada";
    detail =
      "Preencha as variáveis públicas do Supabase para ativar a sincronização.";
    tone = "warning";
  } else if (cloudPhase === "choice") {
    label = "Configurar nuvem";
    detail = "Escolha como combinar os dados deste dispositivo com a conta.";
    tone = "warning";
  } else if (syncState === "connecting") {
    label = "Conectando à nuvem";
    detail = "Verificando sua conta e carregando os dados.";
  } else if (!user) {
    label = "Local";
    detail = "Entre na sua conta para sincronizar entre dispositivos.";
  } else if (syncState === "syncing") {
    label =
      pendingCount > 0 ? `Sincronizando (${pendingCount})` : "Sincronizando";
    detail = "Enviando alterações para a nuvem.";
  } else if (syncState === "offline") {
    label = pendingCount > 0 ? `Offline (${pendingCount})` : "Offline";
    detail = "As alterações ficam neste dispositivo até a conexão voltar.";
    tone = "warning";
  } else if (syncState === "error") {
    label = "Erro de sincronização";
    detail = syncError ?? "Abra Configurações para tentar novamente.";
    tone = "danger";
  } else if (syncState === "synced") {
    label = "Nuvem sincronizada";
    detail = lastSyncedAt
      ? `Última sincronização às ${new Intl.DateTimeFormat("pt-BR", {
          hour: "2-digit",
          minute: "2-digit",
        }).format(new Date(lastSyncedAt))}.`
      : "Seus dados estão atualizados.";
  }

  return (
    <footer className="status-bar" aria-label="Status do workspace">
      <div className="status-group">
        <span className={`status-item status-cloud ${tone}`} title={detail}>
          {tone === "danger" ? (
            <TriangleAlert size={11} />
          ) : (
            <Cloud size={11} />
          )}
          {label}
        </span>
      </div>
      <div className="status-group">
        <span
          className="status-item"
          title={
            user ? "Dados sincronizados na nuvem" : "Dados salvos no navegador"
          }
        >
          {user ? <UserRound size={11} /> : null}
          {user ? "nuvem" : "local"}
        </span>
        <span className="status-item status-signature">
          Feito para o seu dia.
        </span>
        <span className="status-item" title="Hora local">
          <Clock />
        </span>
      </div>
    </footer>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data, hydrated, syncNow, cloudConfigured, cloudPhase } = useStore();
  const { user, loading: authLoading } = useAuth();
  const normalizedPath = stripBasePath(pathname).replace(/\/+$/, "") || "/";
  const isAuthRoute = AUTH_PATHS.includes(normalizedPath);
  const introReady = useIntroDelay(isAuthRoute ? 0 : 280);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const dockRef = useRef<HTMLElement>(null);

  const refreshLock = useRef(false);
  const [refreshMessage,setRefreshMessage]=useState("");
  const handleRefresh = async () => {
    if(refreshLock.current)return;
    refreshLock.current=true;
    setRefreshing(true);
    setRefreshMessage("");
    void hapticTap();
    try {
      if(!navigator.onLine)throw Error("Sem conexão. Seus dados locais foram preservados.");
      if (cloudConfigured && user) {
        const result=await syncNow();
        if(!result.ok)throw Error(result.message);
      }
      // Full navigation revalidates HTML and loads the current deployment's hashed assets.
      window.location.reload();
    } catch(error) {
      setRefreshMessage(error instanceof Error?error.message:"Não foi possível atualizar. Tente novamente.");
      setRefreshing(false);
      refreshLock.current=false;
    }
  };
  const pull=usePullRefresh(mainRef,hydrated&&!authLoading&&introReady&&!isAuthRoute&&(!cloudConfigured||cloudPhase==="ready")&&!menuOpen&&!paletteOpen,refreshing,handleRefresh,normalizedPath);

  const pendingTasks = data.tasks.filter((task) => !task.done).length;
  const pendingShopping = data.shopping.filter((item) => !item.done).length;
  const pageTitle = TITLES[normalizedPath] ?? "Dashboard";

  useEffect(() => {
    document.title = `${pageTitle} · Dashboard pessoal`;
  }, [pageTitle]);

  useEffect(() => {
    setPaletteOpen(false);
    setMenuOpen(false);
    mainRef.current?.scrollTo({ top: 0 });
    if (typeof window !== "undefined") window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!hydrated || !introReady) return;
    void hideNativeSplash();
  }, [hydrated, introReady]);

  useEffect(() => {
    if (!isNativeApp()) return;

    let disposed = false;
    let listener: { remove: () => Promise<void> } | undefined;

    void CapacitorApp.addListener("backButton", ({ canGoBack }) => {
      if (document.querySelector(".palette-overlay")) {
        setPaletteOpen(false);
        return;
      }

      if (document.querySelector(".overlay")) {
        document.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
        return;
      }

      if (normalizedPath !== "/") {
        if (canGoBack) router.back();
        else router.push("/");
        return;
      }

      void CapacitorApp.exitApp();
    }).then((handle) => {
      if (disposed) void handle.remove();
      else listener = handle;
    });

    return () => {
      disposed = true;
      void listener?.remove();
    };
  }, [normalizedPath, router]);

  useEffect(() => {
    const dock = dockRef.current;
    const active = dock?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!dock || !active || !dock.clientWidth) return;
    const bounds = dock.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    if (item.left < bounds.left || item.right > bounds.right) {
      const left = dock.scrollLeft + item.left - bounds.left - (dock.clientWidth - item.width) / 2;
      dock.scrollTo({ left, behavior: "instant" });
    }
  }, [normalizedPath, hydrated, authLoading, introReady, cloudPhase]);

  if (!hydrated || authLoading || !introReady) {
    return <BootScreen />;
  }

  if (isAuthRoute) {
    return <div className="auth-app">{children}</div>;
  }

  if (cloudConfigured && user && cloudPhase !== "ready") {
    return <><BootScreen /><CloudOverlay /></>;
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#conteudo">
        Pular para o conteúdo
      </a>

      <TitleBar
        onOpenPalette={() => setPaletteOpen(true)}
        onOpenMenu={() => setMenuOpen(true)}
        onRefresh={handleRefresh}
        refreshing={refreshing}
      />

      <div className="app-body">
        <ActivityBar
          pathname={normalizedPath}
          pendingTasks={pendingTasks}
          pendingShopping={pendingShopping}
          name={data.settings.name}
        />
        <main className="app-main" id="conteudo" ref={mainRef}>
          {pull>0||refreshing?<div className="pull-refresh-indicator" role="status" style={{transform:`translate(-50%, ${refreshing?12:Math.max(-48,pull-60)}px)`}}><RefreshCw size={17} className={refreshing?"spin":""} style={{rotate:refreshing?"0deg":`${pull*3}deg`}}/><span>{refreshing?"Atualizando…":pull>=PULL_THRESHOLD?"Solte para atualizar":"Puxe para atualizar"}</span></div>:null}
          {refreshMessage?<div className="pull-refresh-message" role="alert">{refreshMessage}<button type="button" onClick={()=>setRefreshMessage("")} aria-label="Fechar aviso">×</button></div>:null}
          <div className="content">{children}</div>
        </main>
      </div>

      <StatusBar />
      <nav ref={dockRef} className="mobile-dock" aria-label="Navegação principal">
        {MOBILE_NAV.map((item) => {
          const active = isActivePath(normalizedPath, item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`dock-item${active ? " active" : ""}`}
              aria-current={active ? "page" : undefined}
            >
              <Icon size={21} strokeWidth={active ? 2.2 : 1.7} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
      <Modal open={menuOpen} onClose={() => setMenuOpen(false)} title="Meu espaço" maxWidth={420} icon={<Menu size={20} />}>
        <nav className="mobile-menu-list" aria-label="Menu principal">
          {[...NAV_ITEMS, SETTINGS_ITEM].map((item) => {
            const Icon = item.icon;
            const active = isActivePath(normalizedPath, item.href);
            return <Link key={item.href} href={item.href} onClick={() => setMenuOpen(false)} className={"mobile-menu-link" + (active ? " active" : "")} aria-current={active ? "page" : undefined}><Icon size={20} /><span>{item.label}</span></Link>;
          })}
          <button type="button" className="mobile-menu-link" onClick={() => { setMenuOpen(false); void handleRefresh(); }} disabled={refreshing}><RefreshCw size={20} /><span>Atualizar dados</span></button>
        </nav>
      </Modal>
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
      />
      <CloudOverlay />
    </div>
  );
}
