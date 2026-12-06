"use client";

import {
  AlertCircle, Download, File as FileGlyph, FileArchive, FileCode2, FileImage,
  FileSpreadsheet, FileText, FolderOpen, Link2, LoaderCircle, Plus, Search,
  ShieldCheck, Star, ScanText, Trash2, X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/components/auth-provider";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { EmptyState } from "@/components/ui/empty-state";
import { Modal } from "@/components/ui/modal";
import { Panel } from "@/components/ui/panel";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useStore } from "@/lib/store";
import { formatBytes, formatRelativeTime } from "@/lib/utils";
import {
  deleteLibraryFile, downloadLibraryFile, indexLibraryImage, indexLibraryPdf, listLibraryFiles,
  toggleLibraryFavorite, uploadLibraryFile,
  type LibraryCategory, type LibraryFile,
} from "@/lib/library/client";

const FILTERS: Array<"Tudo" | "Links" | "Torrents" | LibraryCategory> = [
  "Tudo", "Links", "Torrents", "Documento", "Imagem", "Código", "Planilha",
  "Apresentação", "Compactado", "Áudio e vídeo", "Outros",
];

function isSavedLink(file: LibraryFile) {
  return file.tags.includes("link-salvo") && file.fileName.endsWith(".url.txt");
}

function isTorrent(file: LibraryFile) {
  return file.fileName.toLowerCase().endsWith(".torrent") || (isSavedLink(file) && file.tags.includes("torrent"));
}

function savedUrl(file: LibraryFile): string | null {
  if (!isSavedLink(file)) return null;
  try {
    const url = new URL(file.extractedText.trim());
    return ["https:", "http:", "magnet:"].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}

function FileIcon({ category }: { category: LibraryCategory }) {
  const common = { size: 19, strokeWidth: 1.7 };
  switch (category) {
    case "Imagem": return <FileImage {...common} />;
    case "Código": return <FileCode2 {...common} />;
    case "Planilha": return <FileSpreadsheet {...common} />;
    case "Compactado": return <FileArchive {...common} />;
    case "Documento":
    case "Apresentação": return <FileText {...common} />;
    default: return <FileGlyph {...common} />;
  }
}

export function BibliotecaPage() {
  const { user } = useAuth();
  const { cloudConfigured } = useStore();
  const [files, setFiles] = useState<LibraryFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkTitle, setLinkTitle] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkTags, setLinkTags] = useState("");
  const [savingLink, setSavingLink] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [ocrFileId, setOcrFileId] = useState<string | null>(null);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("Tudo");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [description, setDescription] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const supabase = useMemo(
    () => (cloudConfigured && user ? getSupabaseClient() : null),
    [cloudConfigured, user],
  );

  const refresh = useCallback(async () => {
    if (!supabase || !user) {
      setFiles([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      setFiles(await listLibraryFiles(supabase, user.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar a biblioteca.");
    } finally {
      setLoading(false);
    }
  }, [supabase, user]);

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    if (!supabase || !user) return;

    let timer: number | null = null;
    const channel = supabase
      .channel("library-live-" + user.id)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "library_files",
          filter: "user_id=eq." + user.id,
        },
        () => {
          if (timer !== null) window.clearTimeout(timer);
          timer = window.setTimeout(() => {
            timer = null;
            void refresh();
          }, 350);
        },
      )
      .subscribe();

    return () => {
      if (timer !== null) window.clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [supabase, user, refresh]);

  useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get("q");
    if (initial) setQuery(initial);
  }, []);

  const visibleFiles = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("pt-BR");
    return files.filter((item) => {
      if (filter === "Links" && !isSavedLink(item)) return false;
      if (filter === "Torrents" && !isTorrent(item)) return false;
      if (filter !== "Tudo" && filter !== "Links" && filter !== "Torrents" && item.category !== filter) return false;
      if (!term) return true;
      const searchable = [
        item.fileName, item.category, item.description,
        item.tags.join(" "), item.extractedText,
      ].join(" ").toLocaleLowerCase("pt-BR");
      return searchable.includes(term);
    });
  }, [files, filter, query]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of files) {
      counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
      if (isSavedLink(item)) counts.set("Links", (counts.get("Links") ?? 0) + 1);
      if (isTorrent(item)) counts.set("Torrents", (counts.get("Torrents") ?? 0) + 1);
    }
    return counts;
  }, [files]);

  async function handleSaveLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !user || savingLink) return;
    setLinkError("");
    const raw = linkUrl.trim();
    let url: URL;
    try {
      url = new URL(raw);
      if (!["https:", "http:", "magnet:"].includes(url.protocol)) throw new Error();
      if (url.protocol === "magnet:" && !url.searchParams.get("xt")) throw new Error();
    } catch {
      setLinkError("Informe uma URL HTTP, HTTPS ou magnet válida.");
      return;
    }
    const title = linkTitle.trim() || (url.protocol === "magnet:" ? url.searchParams.get("dn") || "Torrent" : url.hostname);
    const tags = ["link-salvo", ...(url.protocol === "magnet:" || url.pathname.toLowerCase().endsWith(".torrent") ? ["torrent"] : []), ...linkTags.split(",").map((tag) => tag.trim()).filter(Boolean)];
    setSavingLink(true);
    try {
      await uploadLibraryFile(supabase, user.id, new File([url.href], title.slice(0, 140) + ".url.txt", { type: "text/plain" }), "", tags);
      setLinkTitle("");
      setLinkUrl("");
      setLinkTags("");
      setLinkOpen(false);
      setMessage("Link salvo na biblioteca.");
      await refresh();
    } catch (cause) {
      setLinkError(cause instanceof Error ? cause.message : "Não foi possível salvar o link.");
    } finally {
      setSavingLink(false);
    }
  }

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !user || selectedFiles.length === 0) return;

    setUploading(true);
    setError("");
    setMessage("");
    let uploaded = 0;
    const tags = tagsInput.split(",").map((tag) => tag.trim()).filter(Boolean);

    try {
      for (const file of selectedFiles) {
        await uploadLibraryFile(supabase, user.id, file, description, tags);
        uploaded += 1;
      }
      setSelectedFiles([]);
      setDescription("");
      setTagsInput("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      setMessage(
        uploaded + " arquivo" + (uploaded === 1 ? "" : "s") +
        " adicionado" + (uploaded === 1 ? "" : "s") + " à biblioteca.",
      );
      setUploadOpen(false);
      await refresh();
    } catch (cause) {
      setError(
        (cause instanceof Error ? cause.message : "Não foi possível enviar os arquivos.") +
        (uploaded > 0 ? " " + uploaded + " arquivo(s) já foram enviados." : ""),
      );
      if (uploaded > 0) await refresh();
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(file: LibraryFile) {
    if (!supabase) return;
    setBusyFileId(file.id);
    setError("");
    try {
      await downloadLibraryFile(supabase, file);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível baixar o arquivo.");
    } finally {
      setBusyFileId(null);
    }
  }

  async function handleFavorite(file: LibraryFile) {
    if (!supabase || !user) return;
    setBusyFileId(file.id);
    setError("");
    try {
      await toggleLibraryFavorite(supabase, file, user.id);
      setFiles((current) => current.map((item) =>
        item.id === file.id ? { ...item, favorite: !item.favorite } : item
      ));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível atualizar o favorito.");
    } finally {
      setBusyFileId(null);
    }
  }

  async function handleOcr(file: LibraryFile) {
    if (!supabase || !user) return;
    setBusyFileId(file.id);
    setOcrFileId(file.id);
    setOcrProgress(0);
    setError("");
    setMessage("");
    try {
      const extractedText = await indexLibraryImage(
        supabase,
        file,
        user.id,
        (progress) => setOcrProgress(Math.round(progress * 100)),
      );
      setFiles((current) => current.map((item) =>
        item.id === file.id ? { ...item, extractedText } : item,
      ));
      setMessage("Texto reconhecido e adicionado ao índice de busca.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível reconhecer o texto da imagem.");
    } finally {
      setBusyFileId(null);
      setOcrFileId(null);
      setOcrProgress(0);
    }
  }

  async function handlePdfOcr(file: LibraryFile) {
    if (!supabase || !user) return;
    setBusyFileId(file.id);
    setOcrFileId(file.id);
    setOcrProgress(0);
    setError("");
    setMessage("");
    try {
      const extractedText = await indexLibraryPdf(
        supabase,
        file,
        user.id,
        (page, total) => setOcrProgress(Math.round((page / total) * 100)),
      );
      setFiles((current) => current.map((item) =>
        item.id === file.id ? { ...item, extractedText } : item,
      ));
      setMessage("Texto das páginas reconhecido e adicionado à busca.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível reconhecer o texto do PDF.");
    } finally {
      setBusyFileId(null);
      setOcrFileId(null);
      setOcrProgress(0);
    }
  }

  async function handleDelete(file: LibraryFile) {
    if (!supabase || !user) return;
    setBusyFileId(file.id);
    setError("");
    try {
      await deleteLibraryFile(supabase, file, user.id);
      setFiles((current) => current.filter((item) => item.id !== file.id));
      setConfirmDeleteId(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível excluir o arquivo.");
    } finally {
      setBusyFileId(null);
    }
  }

  const isAvailable = Boolean(user && cloudConfigured && supabase);

  return (
    <div className="page library-page">
      <div className="page-header">
        <div className="page-heading">
          <Breadcrumb segments={[{ label: "biblioteca" }]} />
          <h1 className="page-title">Biblioteca</h1>
          <p className="page-subtitle">
            Guarde links, magnets, torrents e referências para acessar depois.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary compact-add" aria-label="Salvar link" title="Salvar link" disabled={!isAvailable} onClick={() => { setLinkError(""); setLinkOpen(true); }}>
            <Plus size={20} aria-hidden="true" /> <span className="add-label">Salvar link</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary compact-add"
            aria-label="Adicionar arquivos" title="Adicionar arquivos"
            onClick={() => {
              setError("");
              setUploadOpen(true);
            }}
            disabled={!isAvailable || uploading}
          >
            <FolderOpen size={19} aria-hidden="true" /> <span className="add-label">Adicionar arquivos</span>
          </button>
        </div>
      </div>

      <div className="shop-summary library-summary">
        <div className="shop-summary-item">
          <div className="shop-summary-label">Links</div>
          <div className="shop-summary-value">{files.filter(isSavedLink).length}</div>
        </div>
        <div className="shop-summary-item">
          <div className="shop-summary-label">Favoritos</div>
          <div className="shop-summary-value">{files.filter((item) => item.favorite).length}</div>
        </div>
        <div className="shop-summary-item">
          <div className="shop-summary-label">Torrents</div>
          <div className="shop-summary-value">{files.filter(isTorrent).length}</div>
        </div>
      </div>

      {!isAvailable ? (
        <Panel title="Biblioteca privada" dotColor="var(--accent)">
          <div className="library-notice">
            <ShieldCheck size={18} />
            <div>
              <strong>Entre na sua conta para usar a biblioteca</strong>
              <p>
                Os arquivos são armazenados em um bucket privado e vinculados à sua conta.
                Ative a sincronização do Supabase para acessar a biblioteca no PC e no Android.
              </p>
            </div>
          </div>
        </Panel>
      ) : null}

      <Modal open={linkOpen && isAvailable} onClose={() => { if (!savingLink) setLinkOpen(false); }} title="Salvar link" subtitle="Sites, referências e links magnet" icon={<Link2 size={18} />} maxWidth={560}
        footer={<><button type="button" className="btn btn-secondary" disabled={savingLink} onClick={() => setLinkOpen(false)}>Cancelar</button><button type="submit" form="library-link-form" className="btn btn-primary" disabled={savingLink || !linkUrl.trim()}>{savingLink ? "Salvando..." : "Salvar link"}</button></>}>
        <form id="library-link-form" className="library-upload-form" onSubmit={handleSaveLink}>
          <label className="label" htmlFor="library-link-url">URL ou magnet</label>
          <textarea id="library-link-url" className="input library-textarea" required value={linkUrl} onChange={(event) => setLinkUrl(event.target.value)} placeholder="https://... ou magnet:?xt=..." maxLength={16000} rows={3} />
          <label className="label" htmlFor="library-link-title">Título (opcional)</label>
          <input id="library-link-title" className="input" value={linkTitle} onChange={(event) => setLinkTitle(event.target.value)} maxLength={140} />
          <label className="label" htmlFor="library-link-tags">Tags (separadas por vírgula)</label>
          <input id="library-link-tags" className="input" value={linkTags} onChange={(event) => setLinkTags(event.target.value)} maxLength={500} />
          {linkError ? <div className="library-feedback error" role="alert">{linkError}</div> : null}
        </form>
      </Modal>

      <Modal
        open={uploadOpen && isAvailable}
        onClose={() => {
          if (!uploading) setUploadOpen(false);
        }}
        title="Adicionar à biblioteca"
        subtitle="Armazenamento privado · até 50 MB por arquivo"
        icon={<FolderOpen size={18} />}
        maxWidth={680}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setUploadOpen(false)}
              disabled={uploading}
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="library-upload-form"
              className="btn btn-primary"
              disabled={uploading || selectedFiles.length === 0}
            >
              {uploading ? <LoaderCircle size={14} className="spin" /> : <Plus size={14} />}
              {uploading ? "Enviando..." : "Enviar arquivos"}
            </button>
          </>
        }
      >
        <form id="library-upload-form" className="library-upload-form" onSubmit={handleUpload}>
          <label
            className={"library-dropzone" + (isDraggingFiles ? " is-dragging" : "")}
            htmlFor="library-files"
            onDragEnter={(event) => {
              event.preventDefault();
              if (!uploading) setIsDraggingFiles(true);
            }}
            onDragOver={(event) => {
              event.preventDefault();
              if (!uploading) event.dataTransfer.dropEffect = "copy";
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setIsDraggingFiles(false);
              }
            }}
            onDrop={(event) => {
              event.preventDefault();
              setIsDraggingFiles(false);
              if (!uploading) setSelectedFiles(Array.from(event.dataTransfer.files));
            }}
          >
            <span className="library-drop-icon"><FolderOpen size={21} /></span>
            <strong>
              {selectedFiles.length > 0
                ? selectedFiles.length + " arquivo" + (selectedFiles.length === 1 ? "" : "s") + " selecionado" + (selectedFiles.length === 1 ? "" : "s")
                : "Selecione arquivos para guardar"}
            </strong>
            <span>Arraste os arquivos até aqui ou clique para selecionar · todos os formatos comuns</span>
            <input
              ref={fileInputRef}
              id="library-files"
              type="file"
              multiple
              onChange={(event) => setSelectedFiles(Array.from(event.currentTarget.files ?? []))}
              disabled={uploading}
            />
          </label>

          {selectedFiles.length > 0 ? (
            <div className="library-selected-files">
              {selectedFiles.slice(0, 4).map((file) => (
                <span key={file.name + "-" + file.lastModified}>
                  {file.name} <small>{formatBytes(file.size)}</small>
                </span>
              ))}
              {selectedFiles.length > 4 ? <span>+{selectedFiles.length - 4} outros</span> : null}
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setSelectedFiles([]);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                aria-label="Limpar seleção"
              >
                <X size={13} />
              </button>
            </div>
          ) : null}

          <div className="library-upload-fields">
            <label>
              <span>Descrição (opcional)</span>
              <textarea
                className="input library-textarea"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={2000}
                placeholder="Contexto, conteúdo ou observações sobre os arquivos..."
                rows={2}
              />
            </label>
            <label>
              <span>Tags (separadas por vírgula)</span>
              <input
                className="input"
                value={tagsInput}
                onChange={(event) => setTagsInput(event.target.value)}
                placeholder="trabalho, estudos, referência..."
                maxLength={500}
              />
            </label>
          </div>
          {error ? (
            <div className="library-feedback error" role="alert">
              <AlertCircle size={14} /> {error}
            </div>
          ) : null}
          <p className="library-upload-hint">
            O conteúdo de formatos compatíveis é indexado para a busca global.
          </p>
        </form>
      </Modal>

      {error ? (
        <div className="library-feedback error" role="alert">
          <AlertCircle size={14} /> {error}
        </div>
      ) : null}
      {message ? (
        <div className="library-feedback success" role="status">
          <ShieldCheck size={14} /> {message}
        </div>
      ) : null}

      <div className="library-toolbar">
        <div className="chips scroll" role="group" aria-label="Filtrar arquivos por tipo">
          {FILTERS.map((option) => (
            <button
              key={option}
              type="button"
              className={"chip" + (filter === option ? " active" : "")}
              onClick={() => setFilter(option)}
              aria-pressed={filter === option}
            >
              {option}
              <span className="chip-count">
                {option === "Tudo" ? files.length : (categoryCounts.get(option) ?? 0)}
              </span>
            </button>
          ))}
        </div>
        <div className="search-field library-search">
          <Search size={13} />
          <input
            className="input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar arquivos, tags e conteúdo..."
            aria-label="Buscar na biblioteca"
          />
        </div>
      </div>

      <div className="library-results-head">
        <span>{visibleFiles.length} de {files.length} arquivo{files.length === 1 ? "" : "s"}</span>
        <button type="button" className="link-btn" onClick={() => void refresh()} disabled={loading}>
          {loading ? <LoaderCircle size={12} className="spin" /> : null}
          Atualizar lista
        </button>
      </div>

      {loading ? (
        <div className="library-loading"><LoaderCircle size={18} className="spin" /> Carregando biblioteca...</div>
      ) : visibleFiles.length > 0 ? (
        <div className="library-grid">
          {visibleFiles.map((file) => (
            <article className="library-file-card" key={file.id}>
              <div className="library-file-top">
                <span className={"library-file-icon category-" + file.category.toLowerCase().replace(/[^a-z0-9]+/g, "-")}>
                  {isSavedLink(file) ? <Link2 size={19} /> : <FileIcon category={file.category} />}
                </span>
                <div className="library-file-heading">
                  <strong title={file.fileName}>{isSavedLink(file) ? file.fileName.slice(0, -8) : file.fileName}</strong>
                  <span>{isTorrent(file) ? "Torrent" : isSavedLink(file) ? "Link" : file.category} · {formatBytes(file.fileSize)}</span>
                </div>
                <button
                  type="button"
                  className={"library-icon-action" + (file.favorite ? " favorite" : "")}
                  onClick={() => void handleFavorite(file)}
                  disabled={busyFileId === file.id}
                  aria-label={file.favorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
                  aria-pressed={file.favorite}
                >
                  <Star size={14} fill={file.favorite ? "currentColor" : "none"} />
                </button>
              </div>

              {file.description ? <p className="library-file-description">{file.description}</p> : null}

              {file.tags.length > 0 ? (
                <div className="library-tags">
                  {file.tags.filter((tag) => tag !== "link-salvo").slice(0, 5).map((tag) => <span key={tag}>{tag}</span>)}
                </div>
              ) : null}

              <div className="library-file-bottom">
                <span>{formatRelativeTime(file.createdAt)}</span>
                <span>{file.extractedText ? "Conteúdo indexado" : "Busca por metadados"}</span>
              </div>

              <div className="library-file-actions">
                {savedUrl(file) ? <a className="btn btn-sm btn-primary" href={savedUrl(file)!} target="_blank" rel="noopener noreferrer"><Link2 size={12} /> Abrir link</a> : null}
                <button type="button" className="btn btn-sm btn-secondary" onClick={() => void handleDownload(file)} disabled={busyFileId === file.id}>
                  {busyFileId === file.id ? <LoaderCircle size={12} className="spin" /> : <Download size={12} />}
                  Baixar
                </button>
                {file.category === "Imagem" ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => void handleOcr(file)}
                    disabled={busyFileId === file.id}
                    title="Reconhecer texto na imagem localmente"
                  >
                    {busyFileId === file.id ? <LoaderCircle size={12} className="spin" /> : <ScanText size={12} />}
                    {ocrFileId === file.id ? "OCR " + ocrProgress + "%" : file.extractedText ? "Refazer OCR" : "OCR"}
                  </button>
                ) : file.category === "Documento" && file.fileName.toLowerCase().endsWith(".pdf") ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => void handlePdfOcr(file)}
                    disabled={busyFileId === file.id}
                    title="Reconhecer texto das primeiras 12 páginas deste PDF"
                  >
                    {busyFileId === file.id ? <LoaderCircle size={12} className="spin" /> : <ScanText size={12} />}
                    {ocrFileId === file.id ? "PDF " + ocrProgress + "%" : file.extractedText ? "Refazer OCR PDF" : "OCR PDF"}
                  </button>
                ) : null}
                {confirmDeleteId === file.id ? (
                  <>
                    <button type="button" className="btn btn-sm btn-danger" onClick={() => void handleDelete(file)} disabled={busyFileId === file.id}>
                      Confirmar exclusão
                    </button>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirmDeleteId(null)}>
                      Cancelar
                    </button>
                  </>
                ) : (
                  <button type="button" className="library-icon-action danger" onClick={() => setConfirmDeleteId(file.id)} aria-label={"Excluir " + file.fileName}>
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<FolderOpen size={18} />}
          title={query || filter !== "Tudo" ? "Nenhum arquivo encontrado" : "Sua biblioteca está vazia"}
          text={query || filter !== "Tudo"
            ? "Experimente outra busca ou escolha outro tipo de arquivo."
            : "Salve seu primeiro link, magnet ou arquivo para manter tudo organizado."}
          action={!query && filter === "Tudo" && isAvailable ? (
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => {
              setLinkError("");
              setLinkOpen(true);
            }}>
              <Link2 size={12} /> Salvar link
            </button>
          ) : undefined}
        />
      )}
    </div>
  );
}
