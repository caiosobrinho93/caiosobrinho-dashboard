import type { SupabaseClient } from "@supabase/supabase-js";
import {
  extractSearchableFileText,
  recognizeImageText,
  recognizePdfOcrText,
} from "@/lib/library/extraction";

export const LIBRARY_BUCKET = "private-library";
export const LIBRARY_MAX_FILE_SIZE = 50 * 1024 * 1024;

export type LibraryCategory =
  | "Documento"
  | "Imagem"
  | "Código"
  | "Planilha"
  | "Apresentação"
  | "Compactado"
  | "Áudio e vídeo"
  | "Outros";

export type LibraryFile = {
  id: string;
  userId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  objectPath: string;
  category: LibraryCategory;
  description: string;
  tags: string[];
  extractedText: string;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
};

type LibraryFileRow = {
  id: string;
  user_id: string;
  file_name: string;
  mime_type: string;
  file_size: number | string;
  object_path: string;
  category: string;
  description: string;
  tags: string[] | null;
  extracted_text: string;
  favorite: boolean;
  created_at: string;
  updated_at: string;
};

const SELECT_FIELDS =
  "id,user_id,file_name,mime_type,file_size,object_path,category,description,tags,extracted_text,favorite,created_at,updated_at";

const TEXT_EXTENSIONS = new Set([
  "txt", "md", "markdown", "csv", "tsv", "json", "jsonc", "xml", "yaml", "yml",
  "html", "htm", "css", "scss", "sass", "less", "js", "jsx", "mjs", "cjs",
  "ts", "tsx", "mts", "cts", "sql", "py", "sh", "bash", "zsh", "ps1",
  "bat", "cmd", "java", "kt", "kts", "c", "h", "cpp", "hpp", "cs", "go",
  "rs", "php", "rb", "swift", "dart", "r", "lua", "pl", "pm", "ex", "exs",
  "erl", "hrl", "hs", "lhs", "scala", "sc", "clj", "cljs", "cljc", "edn",
  "fs", "fsx", "vb", "vbs", "ini", "toml", "cfg", "conf", "env", "properties",
  "log", "diff", "patch", "gitignore", "dockerfile", "makefile", "gradle",
  "tf", "hcl", "proto", "graphql", "gql", "vue", "svelte", "astro",
]);

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot > 0 ? fileName.slice(dot + 1).toLowerCase() : "";
}

export function categoryForFile(file: Pick<File, "name" | "type">): LibraryCategory {
  const extension = extensionOf(file.name);
  const mime = file.type.toLowerCase();

  if (mime.startsWith("image/") || ["svg", "heic", "heif", "avif", "webp"].includes(extension)) {
    return "Imagem";
  }
  if (
    ["pdf", "doc", "docx", "odt", "rtf", "epub"].includes(extension) ||
    mime === "application/pdf" ||
    mime.includes("word") ||
    mime.includes("opendocument.text")
  ) {
    return "Documento";
  }
  if (
    ["xls", "xlsx", "xlsm", "ods", "numbers"].includes(extension) ||
    mime.includes("spreadsheet") ||
    mime.includes("excel")
  ) {
    return "Planilha";
  }
  if (
    ["ppt", "pptx", "odp", "key"].includes(extension) ||
    mime.includes("presentation") ||
    mime.includes("powerpoint")
  ) {
    return "Apresentação";
  }
  if (["zip", "rar", "7z", "tar", "gz", "bz2", "xz"].includes(extension)) {
    return "Compactado";
  }
  if (mime.startsWith("audio/") || mime.startsWith("video/")) {
    return "Áudio e vídeo";
  }
  if (TEXT_EXTENSIONS.has(extension) || mime.startsWith("text/")) {
    return "Código";
  }
  return "Outros";
}

function sanitizeFileName(name: string): string {
  const sanitized = name
    .normalize("NFKC")
    .replace(/[\\/]/g, "_")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 180);
  return sanitized || "arquivo";
}

function mapRow(row: LibraryFileRow): LibraryFile {
  const categories: LibraryCategory[] = [
    "Documento", "Imagem", "Código", "Planilha", "Apresentação",
    "Compactado", "Áudio e vídeo", "Outros",
  ];
  return {
    id: row.id,
    userId: row.user_id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    fileSize: Number(row.file_size) || 0,
    objectPath: row.object_path,
    category: categories.includes(row.category as LibraryCategory)
      ? (row.category as LibraryCategory)
      : "Outros",
    description: row.description ?? "",
    tags: Array.isArray(row.tags) ? row.tags.filter((tag): tag is string => typeof tag === "string") : [],
    extractedText: row.extracted_text ?? "",
    favorite: Boolean(row.favorite),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listLibraryFiles(
  client: SupabaseClient,
  userId: string,
): Promise<LibraryFile[]> {
  const pageSize = 500;
  const rows: LibraryFileRow[] = [];

  for (let page = 0; page < 100; page += 1) {
    const from = page * pageSize;
    const { data, error } = await client
      .from("library_files")
      .select(SELECT_FIELDS)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + pageSize - 1);

    if (error) throw error;
    const batch = (data ?? []) as unknown as LibraryFileRow[];
    rows.push(...batch);
    if (batch.length < pageSize) return rows.map(mapRow);
  }

  throw new Error("A biblioteca ultrapassou 50.000 arquivos. Refine a busca por categoria.");
}

export async function searchLibraryFiles(
  client: SupabaseClient,
  userId: string,
  query: string,
  limit = 8,
): Promise<LibraryFile[]> {
  const normalized = query.trim();
  if (!normalized) return [];

  const { data, error } = await client
    .from("library_files")
    .select(SELECT_FIELDS)
    .eq("user_id", userId)
    .textSearch("search_document", normalized, {
      type: "websearch",
      config: "simple",
    })
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return ((data ?? []) as unknown as LibraryFileRow[]).map(mapRow);
}

export async function uploadLibraryFile(
  client: SupabaseClient,
  userId: string,
  file: File,
  description: string,
  tags: string[],
): Promise<LibraryFile> {
  if (file.size <= 0) throw new Error("O arquivo está vazio.");
  if (file.size > LIBRARY_MAX_FILE_SIZE) {
    throw new Error("Cada arquivo pode ter no máximo 50 MB.");
  }

  const id = crypto.randomUUID();
  const fileName = sanitizeFileName(file.name);
  const objectPath = `${userId}/${id}/${fileName}`;
  const mimeType = file.type || "application/octet-stream";
  const extractedText = await extractSearchableFileText(file);
  const category = categoryForFile(file);

  const { error: uploadError } = await client.storage
    .from(LIBRARY_BUCKET)
    .upload(objectPath, file, {
      contentType: mimeType,
      cacheControl: "3600",
      upsert: false,
    });

  if (uploadError) throw uploadError;

  const { data, error: insertError } = await client
    .from("library_files")
    .insert({
      id,
      user_id: userId,
      file_name: fileName,
      mime_type: mimeType,
      file_size: file.size,
      object_path: objectPath,
      category,
      description: description.trim().slice(0, 2000),
      tags: [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))].slice(0, 20),
      extracted_text: extractedText,
    })
    .select(SELECT_FIELDS)
    .single();

  if (insertError) {
    await client.storage.from(LIBRARY_BUCKET).remove([objectPath]);
    throw insertError;
  }

  return mapRow(data as unknown as LibraryFileRow);
}

export async function downloadLibraryFile(
  client: SupabaseClient,
  file: LibraryFile,
): Promise<void> {
  const { data, error } = await client.storage
    .from(LIBRARY_BUCKET)
    .download(file.objectPath);

  if (error) throw error;

  const url = URL.createObjectURL(data);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.fileName;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function deleteLibraryFile(
  client: SupabaseClient,
  file: LibraryFile,
  userId: string,
): Promise<void> {
  const { error: storageError } = await client.storage
    .from(LIBRARY_BUCKET)
    .remove([file.objectPath]);

  if (storageError) throw storageError;

  const { error: rowError } = await client
    .from("library_files")
    .delete()
    .eq("id", file.id)
    .eq("user_id", userId);

  if (rowError) {
    throw new Error("O arquivo foi removido do armazenamento, mas o registro não foi atualizado. Atualize a biblioteca para corrigir.");
  }
}

export async function indexLibraryPdf(
  client: SupabaseClient,
  file: LibraryFile,
  userId: string,
  onProgress?: (page: number, total: number) => void,
): Promise<string> {
  if (file.category !== "Documento" || extensionOf(file.fileName) !== "pdf") {
    throw new Error("O OCR de páginas está disponível para arquivos PDF.");
  }

  const { data, error: downloadError } = await client.storage
    .from(LIBRARY_BUCKET)
    .download(file.objectPath);
  if (downloadError) throw downloadError;

  const extractedText = await recognizePdfOcrText(
    new File([data], file.fileName, { type: "application/pdf" }),
    onProgress,
  );
  if (!extractedText) {
    throw new Error("O OCR terminou, mas não encontrou texto legível nas primeiras páginas.");
  }

  const { error: updateError } = await client
    .from("library_files")
    .update({ extracted_text: extractedText })
    .eq("id", file.id)
    .eq("user_id", userId);
  if (updateError) throw updateError;

  return extractedText;
}

export async function indexLibraryImage(
  client: SupabaseClient,
  file: LibraryFile,
  userId: string,
  onProgress?: (progress: number) => void,
): Promise<string> {
  if (file.category !== "Imagem") {
    throw new Error("O OCR está disponível para arquivos de imagem.");
  }

  const { data, error: downloadError } = await client.storage
    .from(LIBRARY_BUCKET)
    .download(file.objectPath);
  if (downloadError) throw downloadError;

  const extractedText = await recognizeImageText(data, onProgress);
  if (!extractedText) {
    throw new Error("O OCR terminou, mas não encontrou texto legível nesta imagem.");
  }

  const { error: updateError } = await client
    .from("library_files")
    .update({ extracted_text: extractedText })
    .eq("id", file.id)
    .eq("user_id", userId);
  if (updateError) throw updateError;

  return extractedText;
}

export async function toggleLibraryFavorite(
  client: SupabaseClient,
  file: LibraryFile,
  userId: string,
): Promise<void> {
  const { error } = await client
    .from("library_files")
    .update({ favorite: !file.favorite })
    .eq("id", file.id)
    .eq("user_id", userId);

  if (error) throw error;
}
