import type { SupabaseClient } from "@supabase/supabase-js";
import {
  extractSearchableFileText,
  recognizeImageText,
} from "@/lib/library/extraction";

export const LIBRARY_BUCKET = "private-library";
export const LIBRARY_MAX_FILE_SIZE = 50 * 1024 * 1024;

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
