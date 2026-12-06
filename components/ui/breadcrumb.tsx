"use client";

type BreadcrumbSegment = {
  label: string;
  current?: boolean;
};

type BreadcrumbProps = {
  segments: BreadcrumbSegment[];
};

const PAGE_LABELS: Record<string, string> = {
  "inicio.tsx": "Início",
  "tarefas.md": "Tarefas",
  "compras.md": "Compras",
  "financas.db": "Finanças",
  "midia.json": "Mídia",
  biblioteca: "Biblioteca",
  "metas.goals": "Metas",
  "notas.md": "Notas",
  "settings.json": "Configurações",
};

function humanizeSegment(label: string): string {
  return PAGE_LABELS[label] ?? label.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]/g, " ");
}

export function Breadcrumb({ segments }: BreadcrumbProps) {
  const items: BreadcrumbSegment[] = [
    { label: "Meu espaço" },
    ...segments.map((segment, index) => ({
      ...segment,
      label: humanizeSegment(segment.label),
      current: index === segments.length - 1,
    })),
  ];

  return (
    <nav aria-label="Caminho da página" className="breadcrumb">
      {items.map((item, index) => (
        <span key={item.label}>
          {index > 0 ? <span className="slash" aria-hidden="true">/</span> : null}
          <span
            className={item.current ? "current" : undefined}
            aria-current={item.current ? "page" : undefined}
          >
            {item.label}
          </span>
        </span>
      ))}
    </nav>
  );
}
