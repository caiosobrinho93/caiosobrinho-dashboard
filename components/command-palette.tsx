"use client";

import {
  ArrowDown,
  ArrowUp,
  Cloud,
  CornerDownLeft,
  Download,
  FileText,
  ListTodo,
  LogIn,
  ShoppingCart,
  StickyNote,
  Target,
  Video,
  Wallet,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { NAV_ITEMS, SETTINGS_ITEM } from "@/components/nav";
import { useStore } from "@/lib/store";
import { downloadTextFile, formatBytes } from "@/lib/utils";
import { getSupabaseClient } from "@/lib/supabase/client";
import { searchLibraryFiles } from "@/lib/library/client";

type PaletteItem = {
  id: string;
  label: string;
  group: string;
  hint: string;
  icon: LucideIcon;
  href?: string;
  keywords?: string;
  action?: () => void;
};

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { data, syncNow, pendingCount } = useStore();
  const { user } = useAuth();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [libraryResults, setLibraryResults] = useState<PaletteItem[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const items = useMemo<PaletteItem[]>(() => {
    const navigation = [...NAV_ITEMS, SETTINGS_ITEM].map((item) => ({
      id: `nav-${item.href}`,
      label: item.label,
      group: "Ir para",
      hint: `~${item.href === "/" ? "/dashboard" : item.href}`,
      icon: item.icon,
      href: item.href,
      keywords: item.keywords,
    }));

    const create: PaletteItem[] = [
      {
        id: "new-task",
        label: "Nova tarefa",
        group: "Criar",
        hint: "tarefas.md",
        icon: Plus,
        href: "/tarefas#nova",
        keywords: "adicionar todo",
      },
      {
        id: "new-expense",
        label: "Novo gasto ou receita",
        group: "Criar",
        hint: "financas.db",
        icon: Plus,
        href: "/financas#nova",
        keywords: "transação dinheiro receita despesa",
      },
      {
        id: "new-shopping",
        label: "Novo item de compras",
        group: "Criar",
        hint: "compras.md",
        icon: Plus,
        href: "/compras#nova",
        keywords: "mercado supermercado lista",
      },
      {
        id: "new-media",
        label: "Salvar vídeo ou música",
        group: "Criar",
        hint: "midia.json",
        icon: Plus,
        href: "/midia#nova",
        keywords: "link youtube spotify",
      },
      {
        id: "new-goal",
        label: "Nova meta",
        group: "Criar",
        hint: "metas.goals",
        icon: Plus,
        href: "/metas#nova",
        keywords: "objetivo progresso",
      },
      {
        id: "new-note",
        label: "Nova nota",
        group: "Criar",
        hint: "notas.md",
        icon: Plus,
        href: "/notas#nova",
        keywords: "anotação ideia",
      },
    ];

    const system: PaletteItem[] = [
      {
        id: "account",
        label: user ? "Conta e sincronização" : "Entrar na conta",
        group: "Sistema",
        hint: user ? "configurações" : "nuvem",
        icon: user ? Cloud : LogIn,
        href: user ? "/configuracoes" : "/entrar",
        keywords: "login conta supabase nuvem sincronizar",
      },
      ...(user
        ? [
            {
              id: "sync",
              label: pendingCount > 0 ? `Sincronizar agora (${pendingCount})` : "Sincronizar agora",
              group: "Sistema",
              hint: "nuvem",
              icon: RefreshCw,
              action: () => {
                void syncNow();
              },
              keywords: "atualizar enviar baixar nuvem",
            } satisfies PaletteItem,
          ]
        : []),
      {
        id: "export",
        label: "Exportar backup (.json)",
        group: "Sistema",
        hint: "download",
        icon: Download,
        action: () => {
          downloadTextFile(
            `dashboard-pessoal-${new Date().toISOString().slice(0, 10)}.json`,
            JSON.stringify(data, null, 2),
            "application/json",
          );
        },
        keywords: "baixar dados backup",
      },
    ];

    return [...navigation, ...create, ...system];
  }, [data, pendingCount, syncNow, user]);

  const recordItems = useMemo<PaletteItem[]>(() => [
    ...data.tasks.map((task) => ({
      id: "record-task-" + task.id,
      label: task.title,
      group: "Dados",
      hint: "Tarefa · " + task.list,
      icon: ListTodo,
      href: "/tarefas",
      keywords: task.notes + " " + task.priority + " " + (task.done ? "concluída" : "pendente"),
    })),
    ...data.shopping.map((item) => ({
      id: "record-shopping-" + item.id,
      label: item.name,
      group: "Dados",
      hint: "Compra · " + item.category,
      icon: ShoppingCart,
      href: "/compras",
      keywords: item.category + " " + item.quantity + " " + item.unit,
    })),
    ...data.transactions.map((item) => ({
      id: "record-transaction-" + item.id,
      label: item.description,
      group: "Dados",
      hint: (item.type === "receita" ? "Receita · " : "Despesa · ") + item.category,
      icon: Wallet,
      href: "/financas",
      keywords: item.category + " " + item.date + " " + item.amount,
    })),
    ...data.goals.map((item) => ({
      id: "record-goal-" + item.id,
      label: item.title,
      group: "Dados",
      hint: "Meta",
      icon: Target,
      href: "/metas",
      keywords: item.unit + " " + item.target + " " + item.current,
    })),
    ...data.notes.map((item) => ({
      id: "record-note-" + item.id,
      label: item.title,
      group: "Dados",
      hint: item.pinned ? "Nota · fixada" : "Nota",
      icon: StickyNote,
      href: "/notas",
      keywords: item.body,
    })),
    ...data.media.map((item) => ({
      id: "record-media-" + item.id,
      label: item.title,
      group: "Dados",
      hint: item.kind === "video" ? "Vídeo" : "Música",
      icon: Video,
      href: "/midia",
      keywords: item.url + " " + item.tags.join(" "),
    })),
  ], [data]);

  useEffect(() => {
    const term = query.trim();
    if (!open || !term || !user) {
      setLibraryResults([]);
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setLibraryResults([]);
      return;
    }

    let active = true;
    const timer = window.setTimeout(() => {
      void searchLibraryFiles(client, user.id, term, 6)
        .then((files) => {
          if (!active) return;
          setLibraryResults(files.map((file) => ({
            id: "library-" + file.id,
            label: file.fileName,
            group: "Biblioteca",
            hint: file.category + " · " + formatBytes(file.fileSize),
            icon: FileText,
            href: "/biblioteca?q=" + encodeURIComponent(file.fileName),
            keywords: file.description + " " + file.tags.join(" "),
          })));
        })
        .catch(() => {
          if (active) setLibraryResults([]);
        });
    }, 220);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, query, user]);

  const filtered = useMemo(() => {
    const term = normalize(query.trim());
    if (!term) return items;
    const commands = items.filter((item) =>
      normalize(item.label + " " + item.group + " " + (item.keywords ?? "")).includes(term),
    );
    const records = recordItems.filter((item) =>
      normalize(item.label + " " + (item.keywords ?? "")).includes(term),
    ).slice(0, 12);
    return [...commands, ...records, ...libraryResults].slice(0, 40);
  }, [items, recordItems, libraryResults, query]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const active = listRef.current?.querySelector<HTMLElement>(".palette-item.active");
    active?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  if (!open) return null;

  function run(item: PaletteItem) {
    onClose();
    if (item.action) {
      item.action();
      return;
    }
    if (item.href) router.push(item.href);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, filtered.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = filtered[activeIndex];
      if (item) run(item);
    } else if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    }
  }

  let lastGroup = "";

  return (
    <div
      className="palette-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="palette" role="dialog" aria-modal="true" aria-label="Paleta de comandos">
        <div className="palette-input-row">
          <Search size={15} />
          <input
            ref={inputRef}
            className="palette-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Buscar páginas, registros e arquivos..."
            aria-label="Buscar comandos"
            autoComplete="off"
            spellCheck={false}
          />
          <span className="kbd">esc</span>
        </div>

        <div className="palette-list" ref={listRef}>
          {filtered.length === 0 ? (
            <p className="palette-empty">Nenhum comando encontrado para “{query}”.</p>
          ) : (
            filtered.map((item, index) => {
              const Icon = item.icon;
              const showGroup = item.group !== lastGroup;
              lastGroup = item.group;
              return (
                <div key={item.id}>
                  {showGroup ? <div className="palette-group-label">{item.group}</div> : null}
                  <button
                    type="button"
                    className={`palette-item${index === activeIndex ? " active" : ""}`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => run(item)}
                  >
                    <Icon className="palette-icon" size={14} />
                    <span className="palette-label">{item.label}</span>
                    <span className="palette-hint">{item.hint}</span>
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="palette-foot">
          <span>
            <ArrowUp size={9} />
            <ArrowDown size={9} />
            navegar
          </span>
          <span>
            <CornerDownLeft size={9} />
            abrir
          </span>
          <span className="mono" style={{ marginLeft: "auto" }}>
            dashboard-pessoal
          </span>
        </div>
      </div>
    </div>
  );
}
