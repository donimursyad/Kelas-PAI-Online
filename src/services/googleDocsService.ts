import { clearWorkspaceAccessToken } from '../lib/firebase';
import { sanitizePaiArticleHtml } from '../lib/gradingEngine';

export class WorkspaceAuthRequiredError extends Error {
  constructor(message = 'Sesi Google Docs perlu dihubungkan ulang.') {
    super(message);
    this.name = 'WorkspaceAuthRequiredError';
  }
}

export interface GoogleDocListItem {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
  ownerName?: string;
}

export interface ParsedGoogleDoc {
  documentId: string;
  title: string;
  editUrl: string;
  viewUrl: string;
  html: string;
  revisionId?: string;
  plainTextLength: number;
}

const ARABIC_SCRIPT_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;

export function containsArabicText(text: string): boolean {
  return ARABIC_SCRIPT_REGEX.test(text);
}

export function extractGoogleDocId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/);
  if (match && match[1]) return match[1];
  if (/^[a-zA-Z0-9_-]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

export function getGoogleDocEditUrl(docId: string): string {
  return `https://docs.google.com/document/d/${encodeURIComponent(docId)}/edit`;
}

export function getGoogleDocPreviewUrl(docId: string): string {
  return `https://docs.google.com/document/d/${encodeURIComponent(docId)}/preview`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function fetchWorkspaceJson<T>(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (res.status === 401) {
    clearWorkspaceAccessToken();
    throw new WorkspaceAuthRequiredError(
      'Izin Google Docs Anda sudah kedaluwarsa. Silakan hubungkan kembali akun Google Docs.'
    );
  }

  if (res.status === 403) {
    const errBody = (await res.json().catch(() => ({}))) as {
      error?: { message?: string; status?: string };
    };
    const msg = errBody?.error?.message || '';
    if (
      msg.toLowerCase().includes('insufficient') ||
      msg.toLowerCase().includes('scope') ||
      msg.toLowerCase().includes('permission')
    ) {
      clearWorkspaceAccessToken();
      throw new WorkspaceAuthRequiredError(
        'Izin akses Google Docs & Drive diperlukan. Klik tombol Hubungkan Google Docs.'
      );
    }
    throw new Error(msg || 'Akses ke dokumen Google Docs ditolak (403).');
  }

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    throw new Error(
      errBody?.error?.message || `Permintaan Google Docs gagal (HTTP ${res.status}).`
    );
  }

  return (await res.json()) as T;
}

/**
 * Daftar Google Docs milik guru dari Google Drive API v3 (urut terbaru diubah).
 */
export async function listTeacherGoogleDocs(
  accessToken: string,
  searchQuery = ''
): Promise<GoogleDocListItem[]> {
  const qParts = [
    "mimeType='application/vnd.google-apps.document'",
    'trashed=false',
  ];
  const cleanedSearch = searchQuery.trim().replace(/['\\]/g, '');
  if (cleanedSearch) {
    qParts.push(`name contains '${cleanedSearch}'`);
  }

  const params = new URLSearchParams({
    q: qParts.join(' and '),
    orderBy: 'modifiedTime desc',
    pageSize: '25',
    fields: 'files(id,name,modifiedTime,webViewLink,owners(displayName))',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const data = await fetchWorkspaceJson<{
    files?: Array<{
      id?: string;
      name?: string;
      modifiedTime?: string;
      webViewLink?: string;
      owners?: Array<{ displayName?: string }>;
    }>;
  }>(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, accessToken);

  return (data.files || [])
    .filter((f): f is { id: string; name?: string; modifiedTime?: string; webViewLink?: string; owners?: Array<{ displayName?: string }> } =>
      Boolean(f.id)
    )
    .map((f) => ({
      id: f.id,
      name: f.name || 'Dokumen Tanpa Judul',
      modifiedTime: f.modifiedTime,
      webViewLink: f.webViewLink || getGoogleDocEditUrl(f.id),
      ownerName: f.owners?.[0]?.displayName,
    }));
}

/**
 * Buat Google Doc baru melalui Google Docs API v1 dan isi kerangka materi PAI bila diminta.
 */
export async function createTeacherGoogleDoc(
  accessToken: string,
  title: string,
  options?: { chapterTitle?: string; includePaiStarter?: boolean }
): Promise<{ documentId: string; title: string; editUrl: string }> {
  const safeTitle = title.trim() || 'Materi Pembelajaran PAI';
  const created = await fetchWorkspaceJson<{ documentId: string; title?: string }>(
    'https://docs.googleapis.com/v1/documents',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ title: safeTitle }),
    }
  );

  const documentId = created.documentId;
  const editUrl = getGoogleDocEditUrl(documentId);

  if (options?.includePaiStarter !== false) {
    const heading = safeTitle;
    const chapterLine = options?.chapterTitle ? `Bab: ${options.chapterTitle}\n\n` : '';
    const starterBody =
      `${heading}\n` +
      chapterLine +
      `بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ\n\n` +
      `1. Tujuan Pembelajaran\n` +
      `Tuliskan tujuan pembelajaran materi ini...\n\n` +
      `2. Ayat Al-Qur'an / Dalil Pokok\n` +
      `Tempelkan teks ayat Arab beserta terjemahan dan penjelasannya di sini...\n\n` +
      `3. Uraian Materi\n` +
      `Tuliskan pembahasan utama secara ringkas dan mudah dipahami siswa...\n\n` +
      `4. Rangkuman & Nilai Teladan\n` +
      `Tuliskan kesimpulan sikap dan penerapan dalam kehidupan sehari-hari...\n`;

    const headingEnd = 1 + heading.length + 1;
    try {
      await fetchWorkspaceJson<unknown>(
        `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({
            requests: [
              {
                insertText: {
                  location: { index: 1 },
                  text: starterBody,
                },
              },
              {
                updateParagraphStyle: {
                  range: { startIndex: 1, endIndex: headingEnd },
                  paragraphStyle: { namedStyleType: 'HEADING_1' },
                  fields: 'namedStyleType',
                },
              },
            ],
          }),
        }
      );
    } catch {
      // Dokumen tetap sudah terbuat meskipun starter template gagal disisipkan
    }
  }

  return {
    documentId,
    title: created.title || safeTitle,
    editUrl,
  };
}

interface DocsTextRun {
  content?: string;
  textStyle?: {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    strikethrough?: boolean;
    link?: { url?: string };
  };
}

interface DocsParagraphElement {
  textRun?: DocsTextRun;
  horizontalRule?: Record<string, unknown>;
  inlineObjectElement?: { inlineObjectId?: string };
}

interface DocsParagraph {
  elements?: DocsParagraphElement[];
  paragraphStyle?: {
    namedStyleType?: string;
    direction?: string;
    alignment?: string;
  };
  bullet?: {
    listId?: string;
    nestingLevel?: number;
  };
}

interface DocsStructuralElement {
  paragraph?: DocsParagraph;
  table?: {
    tableRows?: Array<{
      tableCells?: Array<{
        content?: DocsStructuralElement[];
      }>;
    }>;
  };
}

interface DocsDocumentResponse {
  documentId: string;
  title?: string;
  revisionId?: string;
  body?: {
    content?: DocsStructuralElement[];
  };
  lists?: Record<
    string,
    {
      listProperties?: {
        nestingLevels?: Array<{
          glyphType?: string;
          glyphSymbol?: string;
        }>;
      };
    }
  >;
  inlineObjects?: Record<
    string,
    {
      inlineObjectProperties?: {
        embeddedObject?: {
          title?: string;
          description?: string;
          imageProperties?: {
            contentUri?: string;
            sourceUri?: string;
          };
        };
      };
    }
  >;
}

function renderParagraphInline(
  elements: DocsParagraphElement[],
  inlineObjects: DocsDocumentResponse['inlineObjects']
): { html: string; plainText: string } {
  let html = '';
  let plainText = '';

  for (const el of elements) {
    if (el.horizontalRule) {
      html += '<hr />';
      continue;
    }

    if (el.inlineObjectElement?.inlineObjectId && inlineObjects) {
      const obj = inlineObjects[el.inlineObjectElement.inlineObjectId];
      const embedded = obj?.inlineObjectProperties?.embeddedObject;
      const src =
        embedded?.imageProperties?.contentUri || embedded?.imageProperties?.sourceUri;
      if (src) {
        const alt = escapeHtml(embedded?.title || embedded?.description || 'Gambar Materi');
        html += `<img src="${escapeHtml(src)}" alt="${alt}" />`;
      }
      continue;
    }

    const run = el.textRun;
    if (!run || !run.content) continue;

    // Strip trailing newline at end of paragraph; preserve internal soft breaks (\v)
    const raw = run.content.replace(/\n$/, '');
    if (!raw) continue;

    plainText += raw;
    let fragment = escapeHtml(raw).replace(/\u000b/g, '<br />');

    const style = run.textStyle;
    if (style?.bold) fragment = `<strong>${fragment}</strong>`;
    if (style?.italic) fragment = `<em>${fragment}</em>`;
    if (style?.underline && !style?.link?.url) fragment = `<u>${fragment}</u>`;
    if (style?.strikethrough) fragment = `<s>${fragment}</s>`;
    if (style?.link?.url) {
      const href = escapeHtml(style.link.url);
      fragment = `<a href="${href}" target="_blank" rel="noopener noreferrer">${fragment}</a>`;
    }

    html += fragment;
  }

  return { html, plainText };
}

function isOrderedList(
  lists: DocsDocumentResponse['lists'],
  listId: string,
  nestingLevel = 0
): boolean {
  const level = lists?.[listId]?.listProperties?.nestingLevels?.[nestingLevel];
  const glyphType = level?.glyphType || '';
  return [
    'DECIMAL',
    'ZERO_DECIMAL',
    'UPPER_ALPHA',
    'ALPHA',
    'UPPER_ROMAN',
    'ROMAN',
  ].includes(glyphType);
}

function convertStructuralElementsToHtml(
  elements: DocsStructuralElement[],
  lists: DocsDocumentResponse['lists'],
  inlineObjects: DocsDocumentResponse['inlineObjects']
): { html: string; plainTextLength: number } {
  const chunks: string[] = [];
  let plainTextLength = 0;
  let openListTag: 'ul' | 'ol' | null = null;
  let openListId: string | null = null;

  const closeOpenList = () => {
    if (openListTag) {
      chunks.push(`</${openListTag}>`);
      openListTag = null;
      openListId = null;
    }
  };

  for (const el of elements) {
    if (el.paragraph) {
      const p = el.paragraph;
      const { html: innerHtml, plainText } = renderParagraphInline(
        p.elements || [],
        inlineObjects
      );
      plainTextLength += plainText.trim().length;

      // Skip totally empty trailing paragraphs unless inside a list
      if (!innerHtml.trim()) {
        closeOpenList();
        continue;
      }

      const rtlAttr =
        p.paragraphStyle?.direction === 'RIGHT_TO_LEFT' || containsArabicText(plainText)
          ? ' dir="rtl"'
          : '';

      if (p.bullet?.listId) {
        const listId = p.bullet.listId;
        const desiredTag: 'ol' | 'ul' = isOrderedList(
          lists,
          listId,
          p.bullet.nestingLevel || 0
        )
          ? 'ol'
          : 'ul';

        if (openListTag !== desiredTag || openListId !== listId) {
          closeOpenList();
          openListTag = desiredTag;
          openListId = listId;
          chunks.push(`<${desiredTag}>`);
        }
        chunks.push(`<li${rtlAttr}>${innerHtml}</li>`);
        continue;
      }

      closeOpenList();

      const namedStyle = p.paragraphStyle?.namedStyleType || 'NORMAL_TEXT';
      if (namedStyle === 'TITLE' || namedStyle === 'HEADING_1') {
        chunks.push(`<h2${rtlAttr}>${innerHtml}</h2>`);
      } else if (namedStyle === 'HEADING_2' || namedStyle === 'HEADING_3') {
        chunks.push(`<h3${rtlAttr}>${innerHtml}</h3>`);
      } else if (
        namedStyle === 'HEADING_4' ||
        namedStyle === 'HEADING_5' ||
        namedStyle === 'HEADING_6'
      ) {
        chunks.push(`<h4${rtlAttr}>${innerHtml}</h4>`);
      } else if (
        rtlAttr &&
        plainText.trim().length > 0 &&
        !/[a-zA-Z0-9]{4,}/.test(plainText)
      ) {
        // Pure Arabic verse/hadith paragraph styled cleanly inside quote box
        chunks.push(`<blockquote dir="rtl">${innerHtml}</blockquote>`);
      } else {
        chunks.push(`<p${rtlAttr}>${innerHtml}</p>`);
      }
      continue;
    }

    if (el.table?.tableRows && el.table.tableRows.length > 0) {
      closeOpenList();
      const rows = el.table.tableRows;
      const useHeader = rows.length > 1;
      let tableHtml = '<table>';

      rows.forEach((row, rowIdx) => {
        if (useHeader && rowIdx === 0) tableHtml += '<thead>';
        if (useHeader && rowIdx === 1) tableHtml += '<tbody>';
        if (!useHeader && rowIdx === 0) tableHtml += '<tbody>';

        tableHtml += '<tr>';
        for (const cell of row.tableCells || []) {
          const cellInner = convertStructuralElementsToHtml(
            cell.content || [],
            lists,
            inlineObjects
          );
          plainTextLength += cellInner.plainTextLength;
          const cellTag = useHeader && rowIdx === 0 ? 'th' : 'td';
          tableHtml += `<${cellTag}>${cellInner.html || '&nbsp;'}</${cellTag}>`;
        }
        tableHtml += '</tr>';

        if (useHeader && rowIdx === 0) tableHtml += '</thead>';
      });

      tableHtml += '</tbody></table>';
      chunks.push(tableHtml);
    }
  }

  closeOpenList();
  return { html: chunks.join('\n'), plainTextLength };
}

/**
 * Ambil isi Google Docs melalui Docs API v1 lalu konversi menjadi HTML bersih aman untuk siswa.
 */
export async function fetchAndConvertGoogleDoc(
  accessToken: string,
  documentIdOrUrl: string
): Promise<ParsedGoogleDoc> {
  const docId = extractGoogleDocId(documentIdOrUrl);
  if (!docId) {
    throw new Error('Tautan atau ID Google Docs tidak valid.');
  }

  const doc = await fetchWorkspaceJson<DocsDocumentResponse>(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}`,
    accessToken
  );

  const converted = convertStructuralElementsToHtml(
    doc.body?.content || [],
    doc.lists,
    doc.inlineObjects
  );

  const cleanHtml = sanitizePaiArticleHtml(converted.html);
  return {
    documentId: doc.documentId || docId,
    title: doc.title || 'Materi Google Docs',
    editUrl: getGoogleDocEditUrl(doc.documentId || docId),
    viewUrl: getGoogleDocPreviewUrl(doc.documentId || docId),
    html: cleanHtml,
    revisionId: doc.revisionId,
    plainTextLength: converted.plainTextLength,
  };
}

/**
 * Perbarui atau tambahkan teks ke Google Docs yang sudah ada (hanya dipanggil setelah konfirmasi guru!).
 */
export async function appendNoteToGoogleDoc(
  accessToken: string,
  documentId: string,
  noteText: string
): Promise<void> {
  const cleanText = noteText.trim();
  if (!cleanText) return;

  const doc = await fetchWorkspaceJson<{
    body?: { content?: Array<{ endIndex?: number }> };
  }>(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`, accessToken);

  const contentList = doc.body?.content || [];
  const lastEnd = contentList[contentList.length - 1]?.endIndex || 2;
  const insertAt = Math.max(1, lastEnd - 1);

  await fetchWorkspaceJson<unknown>(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: insertAt },
              text: `\n${cleanText}\n`,
            },
          },
        ],
      }),
    }
  );
}

/**
 * Fallback memuat isi Google Docs yang dibagikan ("Siapa saja yang memiliki link") melalui server tanpa pop-up OAuth.
 */
export async function fetchPublicGoogleDocFallback(
  documentIdOrUrl: string
): Promise<ParsedGoogleDoc> {
  const docId = extractGoogleDocId(documentIdOrUrl);
  if (!docId) {
    throw new Error('Tautan atau ID Google Docs tidak valid.');
  }

  const res = await fetch('/api/docs/import-public', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ docUrlOrId: documentIdOrUrl }),
  });

  const rawText = await res.text();
  let body: {
    status?: string;
    message?: string;
    data?: {
      documentId: string;
      title: string;
      editUrl: string;
      viewUrl: string;
      html: string;
    };
  } = {};
  try {
    body = JSON.parse(rawText);
  } catch {
    throw new Error(`Server mengembalikan respons tidak terduga (HTTP ${res.status}).`);
  }

  if (!res.ok || body.status !== 'ok' || !body.data) {
    throw new Error(body.message || `Gagal memuat tautan Google Docs (HTTP ${res.status}).`);
  }

  const cleanHtml = sanitizePaiArticleHtml(body.data.html);
  const plainTextLength = cleanHtml.replace(/<[^>]+>/g, '').trim().length;

  return {
    documentId: body.data.documentId || docId,
    title: body.data.title || 'Materi Google Docs',
    editUrl: body.data.editUrl || getGoogleDocEditUrl(docId),
    viewUrl: body.data.viewUrl || getGoogleDocPreviewUrl(docId),
    html: cleanHtml,
    plainTextLength,
  };
}
