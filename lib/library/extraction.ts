const MAX_INDEX_BYTES = 20 * 1024 * 1024;
const MAX_INDEX_TEXT = 500_000;
const MAX_ZIP_ENTRIES = 300;
const MAX_XML_BYTES = 4 * 1024 * 1024;
const PDFJS_VERSION = "5.4.530";
const TESSERACT_VERSION = "7.0.0";

type PdfJsItem = { str?: unknown };
type PdfJsPage = {
  getTextContent: () => Promise<{ items: PdfJsItem[] }>;
  getViewport: (options: { scale: number }) => { width: number; height: number };
  render: (options: {
    canvas?: HTMLCanvasElement | null;
    canvasContext: CanvasRenderingContext2D;
    viewport: { width: number; height: number };
  }) => { promise: Promise<void> };
  cleanup?: () => void;
};
type PdfJsDocument = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfJsPage>;
  destroy: () => Promise<void>;
};
type PdfJsModule = {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (options: {
    data: Uint8Array;
    isEvalSupported?: boolean;
    useWorkerFetch?: boolean;
  }) => { promise: Promise<PdfJsDocument> };
};
type OcrWorker = {
  recognize: (image: Blob | HTMLCanvasElement) => Promise<{ data: { text: string } }>;
  terminate: () => Promise<void>;
};
type TesseractModule = {
  createWorker: (
    languages: string,
    oem?: number,
    options?: Record<string, unknown>,
  ) => Promise<OcrWorker>;
};

const decoder = new TextDecoder("utf-8");
const xmlParser = () => new DOMParser();

function trimText(value: string): string {
  return value
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_INDEX_TEXT);
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function parseXml(source: string): Document | null {
  try {
    const doc = xmlParser().parseFromString(source, "application/xml");
    return doc.getElementsByTagName("parsererror").length ? null : doc;
  } catch {
    return null;
  }
}

function elements(doc: Document, localName: string): Element[] {
  return Array.from(doc.getElementsByTagNameNS("*", localName));
}

function paragraphText(doc: Document, paragraphNames: string[]): string {
  const wanted = new Set(paragraphNames);
  return elements(doc, "*")
    .filter((element) => wanted.has(element.localName))
    .map((element) => element.textContent ?? "")
    .filter(Boolean)
    .join("\n");
}

function sanitizeHtml(source: string): string {
  const doc = parseXml(source);
  if (!doc) {
    return trimText(source.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " "));
  }
  for (const node of Array.from(doc.querySelectorAll("script,style,noscript,svg"))) node.remove();
  return trimText(doc.body?.innerText ?? doc.documentElement.textContent ?? "");
}

function decodeRtf(source: string): string {
  return trimText(
    source
      .replace(/\\'[0-9a-f]{2}/gi, (match) => String.fromCharCode(parseInt(match.slice(2), 16)))
      .replace(/\\par[d]?|\\line\b/gi, "\n")
      .replace(/\\tab\b/gi, "\t")
      .replace(/\\u(-?\d+)\??/g, (_match, code: string) => {
        const number = Number(code);
        return String.fromCharCode(number < 0 ? number + 65536 : number);
      })
      .replace(/\\'[0-9a-f]{2}/gi, "")
      .replace(/\\[a-z]+-?\d* ?/gi, "")
      .replace(/[{}]/g, "")
      .replace(/\\([{}\\])/g, "$1"),
  );
}

function readU16(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function readU32(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

type ZipEntry = {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
};

function readZipDirectory(bytes: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minOffset = Math.max(0, bytes.length - 65_557);
  let eocd = -1;

  for (let offset = bytes.length - 22; offset >= minOffset; offset -= 1) {
    if (readU32(view, offset) === 0x06054b50) {
      eocd = offset;
      break;
    }
  }

  if (eocd < 0) throw new Error("Arquivo compactado inválido ou não suportado.");
  const disk = readU16(view, eocd + 4);
  const centralDisk = readU16(view, eocd + 6);
  const diskEntries = readU16(view, eocd + 8);
  const entryCount = readU16(view, eocd + 10);
  const centralSize = readU32(view, eocd + 12);
  const centralOffset = readU32(view, eocd + 16);

  if (disk !== 0 || centralDisk !== 0 || diskEntries !== entryCount) {
    throw new Error("Arquivo compactado dividido em volumes não é suportado.");
  }
  if (
    entryCount === 0xffff ||
    centralSize === 0xffffffff ||
    centralOffset === 0xffffffff
  ) {
    throw new Error("Arquivo ZIP64 não é suportado para indexação.");
  }
  if (entryCount > MAX_ZIP_ENTRIES || centralSize > MAX_XML_BYTES || centralOffset + centralSize > eocd) {
    throw new Error("Arquivo compactado excede os limites seguros de indexação.");
  }

  const directory = new Map<string, ZipEntry>();
  let offset = centralOffset;
  const utf8 = new TextDecoder("utf-8");

  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > bytes.length || readU32(view, offset) !== 0x02014b50) {
      throw new Error("Diretório ZIP inválido.");
    }
    const flags = readU16(view, offset + 8);
    const method = readU16(view, offset + 10);
    const compressedSize = readU32(view, offset + 20);
    const uncompressedSize = readU32(view, offset + 24);
    const nameLength = readU16(view, offset + 28);
    const extraLength = readU16(view, offset + 30);
    const commentLength = readU16(view, offset + 32);
    const localOffset = readU32(view, offset + 42);
    const nameStart = offset + 46;
    const nextOffset = nameStart + nameLength + extraLength + commentLength;

    if (nextOffset > bytes.length || uncompressedSize > MAX_XML_BYTES) {
      offset = nextOffset;
      continue;
    }
    if (flags & 1) {
      offset = nextOffset;
      continue;
    }

    const name = utf8.decode(bytes.subarray(nameStart, nameStart + nameLength)).replace(/\\/g, "/");
    if (name && (method === 0 || method === 8)) {
      directory.set(name, {
        name,
        method,
        compressedSize,
        uncompressedSize,
        localOffset,
      });
    }
    offset = nextOffset;
  }

  return directory;
}

type ZipBudget = { remaining: number };

async function readZipEntry(
  bytes: Uint8Array,
  entry: ZipEntry | undefined,
  budget: ZipBudget,
): Promise<Uint8Array | null> {
  if (
    !entry ||
    entry.uncompressedSize > MAX_XML_BYTES ||
    entry.uncompressedSize > budget.remaining
  ) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = entry.localOffset;
  if (start + 30 > bytes.length || readU32(view, start) !== 0x04034b50) return null;

  const nameLength = readU16(view, start + 26);
  const extraLength = readU16(view, start + 28);
  const dataStart = start + 30 + nameLength + extraLength;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataStart < start || dataEnd > bytes.length || dataEnd < dataStart) return null;

  const payload = bytes.subarray(dataStart, dataEnd);
  if (entry.method === 0) {
    budget.remaining -= payload.byteLength;
    return payload.slice();
  }
  if (entry.method !== 8 || typeof DecompressionStream === "undefined") {
    return null;
  }

  try {
    const compressedBuffer = payload.slice().buffer as ArrayBuffer;
    const stream = new Blob([compressedBuffer]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_XML_BYTES || total > entry.uncompressedSize + 1024) {
        await reader.cancel();
        throw new Error("Conteúdo compactado excede o limite de indexação.");
      }
      chunks.push(value);
    }

    const output = new Uint8Array(total);
    let position = 0;
    for (const chunk of chunks) {
      output.set(chunk, position);
      position += chunk.byteLength;
    }
    budget.remaining -= output.byteLength;
    return output;
  } catch {
    return null;
  }
}

function normalizeZipPath(path: string): string {
  const parts: string[] = [];
  for (const part of path.replace(/\\/g, "/").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}

async function zipXml(
  bytes: Uint8Array,
  directory: Map<string, ZipEntry>,
  path: string,
  budget: ZipBudget,
): Promise<Document | null> {
  const data = await readZipEntry(bytes, directory.get(path), budget);
  return data ? parseXml(decoder.decode(data)) : null;
}

async function extractWordDocument(bytes: Uint8Array): Promise<string> {
  const directory = readZipDirectory(bytes);
  const paths = [
    "word/document.xml",
    ...Array.from(directory.keys()).filter((path) =>
      /^word\/(header|footer)\d*\.xml$/i.test(path),
    ),
    "word/footnotes.xml",
    "word/endnotes.xml",
  ];

  const output: string[] = [];
  const budget: ZipBudget = { remaining: 16 * 1024 * 1024 };
  for (const path of paths) {
    const doc = await zipXml(bytes, directory, path, budget);
    if (!doc) continue;
    const paragraphs = elements(doc, "p")
      .map((paragraph) => elementsIn(paragraph, "t").map((node) => node.textContent ?? "").join(""))
      .filter(Boolean);
    output.push(...paragraphs);
  }
  return trimText(output.join("\n"));
}

function elementsIn(root: Document | Element, localName: string): Element[] {
  return Array.from(root.getElementsByTagNameNS("*", localName));
}

async function extractPresentation(bytes: Uint8Array): Promise<string> {
  const directory = readZipDirectory(bytes);
  const slides = Array.from(directory.keys())
    .map((name) => {
      const match = name.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
      return match ? { name, index: Number(match[1]) } : null;
    })
    .filter((item): item is { name: string; index: number } => item !== null)
    .sort((a, b) => a.index - b.index)
    .slice(0, 30);

  const output: string[] = [];
  const budget: ZipBudget = { remaining: 16 * 1024 * 1024 };
  for (const slide of slides) {
    const doc = await zipXml(bytes, directory, slide.name, budget);
    if (!doc) continue;
    const paragraphs = elements(doc, "p")
      .map((paragraph) => elementsIn(paragraph, "t").map((node) => node.textContent ?? "").join(""))
      .filter(Boolean);
    if (paragraphs.length) output.push(paragraphs.join("\n"));
  }
  return trimText(output.join("\n\n"));
}

async function extractSpreadsheet(bytes: Uint8Array): Promise<string> {
  const directory = readZipDirectory(bytes);
  const budget: ZipBudget = { remaining: 16 * 1024 * 1024 };
  const workbook = await zipXml(bytes, directory, "xl/workbook.xml", budget);
  const relationships = await zipXml(bytes, directory, "xl/_rels/workbook.xml.rels", budget);
  if (!workbook || !relationships) return "";

  const relationshipTargets = new Map<string, string>();
  for (const relation of elements(relationships, "Relationship")) {
    const id = relation.getAttribute("Id");
    const target = relation.getAttribute("Target");
    if (id && target) relationshipTargets.set(id, normalizeZipPath("xl/" + target));
  }

  const sharedStringsDoc = await zipXml(bytes, directory, "xl/sharedStrings.xml", budget);
  const sharedStrings = sharedStringsDoc
    ? elements(sharedStringsDoc, "si").map((item) =>
        elementsIn(item, "t").map((node) => node.textContent ?? "").join(""),
      )
    : [];

  const output: string[] = [];
  const sheets = elements(workbook, "sheet").slice(0, 50);
  for (const sheet of sheets.slice(0, 20)) {
    const sheetName = sheet.getAttribute("name") ?? "Planilha";
    const relationshipId =
      sheet.getAttribute("r:id") ??
      sheet.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    const target = relationshipId ? relationshipTargets.get(relationshipId) : null;
    if (!target) continue;
    const doc = await zipXml(bytes, directory, target, budget);
    if (!doc) continue;

    output.push("[" + sheetName + "]");
    for (const row of elements(doc, "row").slice(0, 5_000)) {
      const values: string[] = [];
      for (const cell of elementsIn(row, "c")) {
        const type = cell.getAttribute("t");
        let value = "";
        if (type === "inlineStr") {
          value = elementsIn(cell, "t").map((node) => node.textContent ?? "").join("");
        } else {
          const raw = elementsIn(cell, "v")[0]?.textContent ?? "";
          value = type === "s" ? sharedStrings[Number(raw)] ?? "" : raw;
        }
        if (value) values.push(value);
      }
      if (values.length) output.push(values.join("\t"));
      if (output.join("\n").length >= MAX_INDEX_TEXT) return trimText(output.join("\n"));
    }
  }
  return trimText(output.join("\n"));
}

async function extractOpenDocument(bytes: Uint8Array, fileName: string): Promise<string> {
  const directory = readZipDirectory(bytes);
  const budget: ZipBudget = { remaining: 16 * 1024 * 1024 };
  const doc = await zipXml(bytes, directory, "content.xml", budget);
  if (!doc) return "";

  if (extensionOf(fileName) === "ods") {
    const output: string[] = [];
    for (const table of elements(doc, "table").slice(0, 50)) {
      output.push("[" + (table.getAttribute("name") ?? "Planilha") + "]");
      let rows = 0;
      for (const row of elementsIn(table, "table-row")) {
        if (rows++ >= 5_000) break;
        const values: string[] = [];
        for (const cell of elementsIn(row, "table-cell")) {
          const repeated = Math.max(1, Math.min(20, Number(cell.getAttribute("number-columns-repeated")) || 1));
          const value = elementsIn(cell, "p").map((p) => p.textContent ?? "").join(" ");
          for (let index = 0; index < repeated; index += 1) values.push(value);
        }
        if (values.some(Boolean)) output.push(values.join("\t"));
        if (output.join("\n").length >= MAX_INDEX_TEXT) return trimText(output.join("\n"));
      }
    }
    return trimText(output.join("\n"));
  }

  return trimText(
    elements(doc, "p")
      .map((paragraph) => paragraph.textContent ?? "")
      .filter(Boolean)
      .join("\n"),
  );
}

let pdfModulePromise: Promise<PdfJsModule> | null = null;

async function getPdfJs(): Promise<PdfJsModule> {
  if (!pdfModulePromise) {
    const base = "https://cdn.jsdelivr.net/npm/pdfjs-dist@" + PDFJS_VERSION + "/build";
    pdfModulePromise = import(/* webpackIgnore: true */ (base + "/pdf.min.mjs"))
      .then((module) => {
        const pdfjs = module as unknown as PdfJsModule;
        pdfjs.GlobalWorkerOptions.workerSrc = base + "/pdf.worker.min.mjs";
        return pdfjs;
      })
      .catch((error) => {
        pdfModulePromise = null;
        throw error;
      });
  }
  return pdfModulePromise;
}

async function extractPdfText(
  file: File,
  onPage?: (page: number, total: number) => void,
): Promise<string> {
  const pdfjs = await getPdfJs();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({
    data: bytes,
    isEvalSupported: false,
    useWorkerFetch: false,
  });

  const document = await task.promise;
  const output: string[] = [];
  try {
    const pageCount = Math.min(document.numPages, 200);
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const text = await page.getTextContent();
      const line = text.items
        .map((item) => typeof item.str === "string" ? item.str : "")
        .filter(Boolean)
        .join(" ");
      if (line) output.push(line);
      page.cleanup?.();
      onPage?.(pageNumber, pageCount);
      if (output.join("\n").length >= MAX_INDEX_TEXT) break;
    }
  } finally {
    await document.destroy();
  }
  return trimText(output.join("\n"));
}

export async function extractSearchableFileText(file: File): Promise<string> {
  if (file.size <= 0 || file.size > MAX_INDEX_BYTES) return "";
  const extension = extensionOf(file.name);
  const mime = file.type.toLowerCase();

  try {
    if (mime === "application/pdf" || extension === "pdf") {
      return await extractPdfText(file);
    }

    if (extension === "rtf" || mime === "application/rtf") {
      return decodeRtf(await file.text());
    }

    if (
      extension === "html" ||
      extension === "htm" ||
      mime === "text/html"
    ) {
      return sanitizeHtml(await file.text());
    }

    if (extension === "docx") {
      return await extractWordDocument(new Uint8Array(await file.arrayBuffer()));
    }

    if (extension === "pptx") {
      return await extractPresentation(new Uint8Array(await file.arrayBuffer()));
    }

    if (extension === "xlsx" || extension === "xlsm") {
      return await extractSpreadsheet(new Uint8Array(await file.arrayBuffer()));
    }

    if (["ods", "odt"].includes(extension)) {
      return await extractOpenDocument(new Uint8Array(await file.arrayBuffer()), file.name);
    }

    const isPlainText =
      mime.startsWith("text/") ||
      ["json", "jsonc", "xml", "yaml", "yml", "toml", "ini", "sql", "csv", "tsv"].includes(extension) ||
      TEXT_EXTENSIONS.has(extension);

    if (isPlainText) {
      return trimText(await file.text());
    }
  } catch {
    // Indexação é uma etapa opcional; um erro no extrator não pode impedir o upload.
    return "";
  }

  return "";
}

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

let tesseractModulePromise: Promise<TesseractModule> | null = null;

async function getTesseract(): Promise<TesseractModule> {
  if (!tesseractModulePromise) {
    const moduleUrl =
      "https://cdn.jsdelivr.net/npm/tesseract.js@" + TESSERACT_VERSION + "/dist/tesseract.esm.min.js";
    tesseractModulePromise = import(/* webpackIgnore: true */ moduleUrl)
      .then((module) => module as unknown as TesseractModule)
      .catch((error) => {
        tesseractModulePromise = null;
        throw error;
      });
  }
  return tesseractModulePromise;
}

export async function recognizePdfOcrText(
  file: File,
  onProgress?: (page: number, total: number) => void,
): Promise<string> {
  if (file.size <= 0 || file.size > 50 * 1024 * 1024) {
    throw new Error("Para OCR, o PDF precisa ter até 50 MB.");
  }

  const [pdfjs, tesseract] = await Promise.all([getPdfJs(), getTesseract()]);
  const workerBase = "https://cdn.jsdelivr.net/npm/tesseract.js@" + TESSERACT_VERSION;
  const worker = await tesseract.createWorker("por+eng", 1, {
    workerPath: workerBase + "/dist/worker.min.js",
    langPath: "https://tessdata.projectnaptha.com/4.0.0",
    corePath: "https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0",
  });

  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
    useWorkerFetch: false,
  });

  let document: PdfJsDocument | null = null;
  try {
    document = await task.promise;
    const pageCount = Math.min(document.numPages, 12);
    const output: string[] = [];

    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const longestSide = Math.max(baseViewport.width, baseViewport.height, 1);
      const scale = Math.min(1.5, 2200 / longestSide);
      const viewport = page.getViewport({ scale });
      const canvas = window.document.createElement("canvas");
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));

      try {
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Não foi possível preparar a página do PDF para OCR.");

        await page.render({
          canvas: null,
          canvasContext: context,
          viewport,
        }).promise;

        const result = await worker.recognize(canvas);
        const text = trimText(result.data.text);
        if (text) output.push(text);
      } finally {
        canvas.width = 0;
        canvas.height = 0;
        page.cleanup?.();
      }

      onProgress?.(pageNumber, pageCount);
      if (output.join("\n").length >= MAX_INDEX_TEXT) break;
    }

    return trimText(output.join("\n\n"));
  } finally {
    await worker.terminate();
    await document?.destroy();
  }
}

export async function recognizeImageText(
  image: Blob,
  onProgress?: (progress: number) => void,
): Promise<string> {
  if (image.size <= 0 || image.size > 20 * 1024 * 1024) {
    throw new Error("Para OCR, a imagem precisa ter até 20 MB.");
  }

  const tesseract = await getTesseract();
  const base = "https://cdn.jsdelivr.net/npm/tesseract.js@" + TESSERACT_VERSION;
  const core = "https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0";
  const worker = await tesseract.createWorker("por+eng", 1, {
    workerPath: base + "/dist/worker.min.js",
    langPath: "https://tessdata.projectnaptha.com/4.0.0",
    corePath: core,
    logger: (event: { status?: string; progress?: number }) => {
      if (typeof event.progress === "number") onProgress?.(event.progress);
    },
  });

  try {
    const result = await worker.recognize(image);
    return trimText(result.data.text);
  } finally {
    await worker.terminate();
  }
}
