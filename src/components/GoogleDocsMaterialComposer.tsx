import React, { useEffect, useRef, useState } from 'react';
import {
  connectGoogleWorkspaceDocs,
  getWorkspaceAccessToken,
} from '../lib/firebase';
import { sanitizePaiArticleHtml } from '../lib/gradingEngine';
import {
  appendNoteToGoogleDoc,
  createTeacherGoogleDoc,
  extractGoogleDocId,
  fetchAndConvertGoogleDoc,
  fetchPublicGoogleDocFallback,
  getGoogleDocEditUrl,
  listTeacherGoogleDocs,
  WorkspaceAuthRequiredError,
  type GoogleDocListItem,
} from '../services/googleDocsService';
import { ConfirmDialog } from './SharedUI';

export function GoogleWorkspaceConnectButton({
  busy,
  label = 'Hubungkan Google Docs & Drive',
  onClick,
}: {
  busy?: boolean;
  label?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="gsi-material-button"
    >
      <div className="gsi-material-button-content-wrapper">
        <div className="gsi-material-button-icon">
          <svg
            version="1.1"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 48 48"
            style={{ display: 'block' }}
          >
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            />
            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            />
            <path
              fill="#FBBC05"
              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
            />
            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            />
            <path fill="none" d="M0 0h48v48H0z" />
          </svg>
        </div>
        <span className="gsi-material-button-contents">
          {busy ? 'Menghubungkan...' : label}
        </span>
      </div>
    </button>
  );
}

/**
 * Editor visual langsung (tanpa kode HTML mentah) untuk menulis atau merapikan materi PAI & Tajwid.
 */
export function VisualArticleEditor({
  html,
  onChange,
  uploadingImage,
  onUploadInlineImage,
}: {
  html: string;
  onChange: (nextHtml: string) => void;
  uploadingImage: boolean;
  onUploadInlineImage: (file: File) => Promise<string | null>;
}) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastAppliedHtmlRef = useRef<string>('');

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const sanitized = sanitizePaiArticleHtml(html || '');
    if (sanitized !== lastAppliedHtmlRef.current && el.innerHTML !== sanitized) {
      el.innerHTML = sanitized || '<p></p>';
      lastAppliedHtmlRef.current = el.innerHTML;
    }
  }, [html]);

  const emitCurrentHtml = () => {
    const el = editorRef.current;
    if (!el) return;
    const clean = sanitizePaiArticleHtml(el.innerHTML);
    lastAppliedHtmlRef.current = clean;
    onChange(clean);
  };

  const runCommand = (cmd: string, value?: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(cmd, false, value);
    emitCurrentHtml();
  };

  const insertHtmlFragment = (fragment: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand('insertHTML', false, fragment);
    emitCurrentHtml();
  };

  const applyTajwidHighlight = (tajwidClass: string, label: string) => {
    const el = editorRef.current;
    if (!el) return;
    const selection = window.getSelection();
    const selectedText = selection?.toString().trim();
    if (selectedText) {
      const spanHtml = `<span class="${tajwidClass}">${selectedText
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')}</span>`;
      insertHtmlFragment(spanHtml);
    } else {
      insertHtmlFragment(`<span class="${tajwidClass}">[${label}]</span>&nbsp;`);
    }
  };

  const handleImagePick = async (file: File) => {
    const imgUrl = await onUploadInlineImage(file);
    if (imgUrl) {
      insertHtmlFragment(`<p><img src="${imgUrl}" alt="${file.name.replace(/"/g, '')}" /></p>`);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#14274e]/12 bg-[#f4efdf]/80 p-2.5">
        <button
          type="button"
          onClick={() => runCommand('formatBlock', 'h2')}
          className="min-h-[36px] rounded-xl border border-[#14274e]/15 bg-white px-2.5 text-xs font-bold text-[#14274e] hover:bg-[#f4efdf] active:scale-95"
        >
          Subjudul
        </button>
        <button
          type="button"
          onClick={() => runCommand('formatBlock', 'p')}
          className="min-h-[36px] rounded-xl border border-[#14274e]/15 bg-white px-2.5 text-xs font-semibold text-[#14274e] hover:bg-[#f4efdf] active:scale-95"
        >
          Paragraf
        </button>
        <button
          type="button"
          onClick={() => runCommand('bold')}
          className="min-h-[36px] min-w-[36px] rounded-xl border border-[#14274e]/15 bg-white px-2.5 text-xs font-black text-[#14274e] hover:bg-[#f4efdf] active:scale-95"
          title="Tebal"
        >
          B
        </button>
        <button
          type="button"
          onClick={() => runCommand('italic')}
          className="min-h-[36px] min-w-[36px] rounded-xl border border-[#14274e]/15 bg-white px-2.5 text-xs font-bold italic text-[#14274e] hover:bg-[#f4efdf] active:scale-95"
          title="Miring"
        >
          I
        </button>
        <button
          type="button"
          onClick={() => runCommand('insertUnorderedList')}
          className="min-h-[36px] rounded-xl border border-[#14274e]/15 bg-white px-2.5 text-xs font-semibold text-[#14274e] hover:bg-[#f4efdf] active:scale-95"
        >
          • Poin
        </button>
        <button
          type="button"
          onClick={() => runCommand('insertOrderedList')}
          className="min-h-[36px] rounded-xl border border-[#14274e]/15 bg-white px-2.5 text-xs font-semibold text-[#14274e] hover:bg-[#f4efdf] active:scale-95"
        >
          1. Nomor
        </button>
        <button
          type="button"
          onClick={() =>
            insertHtmlFragment(
              '<blockquote dir="rtl">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</blockquote><p><br /></p>'
            )
          }
          className="min-h-[36px] rounded-xl border border-[#14274e]/20 bg-white px-2.5 text-xs font-bold text-[#14274e] hover:bg-[#f4efdf] active:scale-95"
        >
          + Ayat Arab
        </button>
        <label className="inline-flex min-h-[36px] cursor-pointer items-center rounded-xl border border-[#14274e]/20 bg-white px-2.5 text-xs font-bold text-[#14274e] hover:bg-[#f4efdf]">
          {uploadingImage ? 'Mengunggah...' : '+ Gambar'}
          <input
            type="file"
            accept="image/jpeg,image/png"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImagePick(f);
              e.target.value = '';
            }}
          />
        </label>

        <div className="flex flex-wrap items-center gap-1 border-l border-[#14274e]/15 pl-2">
          <span className="text-[11px] font-bold text-[#14274e]/60">Tajwid:</span>
          <button
            type="button"
            onClick={() => applyTajwidHighlight('tajwid-ikhfa', 'Ikhfa')}
            className="rounded-lg bg-[#059669]/15 px-2 py-1 text-[11px] font-bold text-[#047857]"
          >
            Ikhfa
          </button>
          <button
            type="button"
            onClick={() => applyTajwidHighlight('tajwid-idgham', 'Idgham')}
            className="rounded-lg bg-purple-100 px-2 py-1 text-[11px] font-bold text-purple-900"
          >
            Idgham
          </button>
          <button
            type="button"
            onClick={() => applyTajwidHighlight('tajwid-iqlab', 'Iqlab')}
            className="rounded-lg bg-sky-100 px-2 py-1 text-[11px] font-bold text-sky-900"
          >
            Iqlab
          </button>
          <button
            type="button"
            onClick={() => applyTajwidHighlight('tajwid-qalqalah', 'Qalqalah')}
            className="rounded-lg bg-red-100 px-2 py-1 text-[11px] font-bold text-red-900"
          >
            Qalqalah
          </button>
          <button
            type="button"
            onClick={() => applyTajwidHighlight('tajwid-mad', 'Mad')}
            className="rounded-lg bg-amber-100 px-2 py-1 text-[11px] font-bold text-amber-900"
          >
            Mad
          </button>
        </div>
      </div>

      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={emitCurrentHtml}
        onBlur={emitCurrentHtml}
        className="pai-article-content min-h-[210px] w-full rounded-2xl border border-[#14274e]/15 bg-white p-4 text-sm text-[#14274e] shadow-inner focus:border-[#059669] focus:ring-4 focus:ring-[#059669]/12 focus:outline-none"
      />
      <p className="text-[11px] text-[#14274e]/65">
        Ketik langsung seperti menulis catatan biasa—tampilan di atas sudah sama persis dengan yang dibaca siswa. Untuk menandai hukum tajwid, blok huruf Arab lalu klik tombol warna tajwid.
      </p>
    </div>
  );
}

/**
 * Panel Integrasi Google Docs untuk membuat, memilih, menyinkronkan, dan meninjau materi langsung dari Google Docs.
 */
export function GoogleDocsMaterialPanel({
  chapterTitle,
  matTitle,
  matHtml,
  linkedDocUrl,
  onChangeTitle,
  onChangeHtml,
  onChangeLinkedDocUrl,
  onNotify,
}: {
  chapterTitle: string;
  matTitle: string;
  matHtml: string;
  linkedDocUrl: string;
  onChangeTitle: (nextTitle: string) => void;
  onChangeHtml: (nextHtml: string) => void;
  onChangeLinkedDocUrl: (nextUrl: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [hasToken, setHasToken] = useState<boolean>(() => Boolean(getWorkspaceAccessToken()));
  const [connectedEmail, setConnectedEmail] = useState('');
  const [connecting, setConnecting] = useState(false);

  const [docsList, setDocsList] = useState<GoogleDocListItem[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [searchText, setSearchText] = useState('');

  const [creatingDoc, setCreatingDoc] = useState(false);
  const [syncingDoc, setSyncingDoc] = useState(false);
  const [pasteDocInput, setPasteDocInput] = useState('');
  const [linkedDocName, setLinkedDocName] = useState('');

  // Tambah catatan balik ke Google Docs (harus konfirmasi dulu!)
  const [appendDrawerOpen, setAppendDrawerOpen] = useState(false);
  const [appendNoteText, setAppendNoteText] = useState('');
  const [confirmAppendOpen, setConfirmAppendOpen] = useState(false);
  const [appendingDoc, setAppendingDoc] = useState(false);

  const linkedDocId = extractGoogleDocId(linkedDocUrl);

  const loadRecentDocs = async (tokenOverride?: string, queryOverride?: string) => {
    const token = tokenOverride || getWorkspaceAccessToken();
    if (!token) {
      setHasToken(false);
      return;
    }
    setLoadingDocs(true);
    try {
      const items = await listTeacherGoogleDocs(token, queryOverride ?? searchText);
      setDocsList(items);
    } catch (err) {
      if (err instanceof WorkspaceAuthRequiredError) {
        setHasToken(false);
        onNotify('info', err.message);
      } else {
        onNotify(
          'error',
          err instanceof Error ? err.message : 'Gagal memuat daftar Google Docs.'
        );
      }
    } finally {
      setLoadingDocs(false);
    }
  };

  useEffect(() => {
    const token = getWorkspaceAccessToken();
    setHasToken(Boolean(token));
    if (token && !linkedDocId) {
      void loadRecentDocs(token, '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedDocId]);

  const handleConnect = async () => {
    setConnecting(true);
    try {
      const res = await connectGoogleWorkspaceDocs();
      setHasToken(true);
      setConnectedEmail(res.email);
      onNotify('success', 'Google Docs & Drive berhasil terhubung.');
      if (!linkedDocId) {
        await loadRecentDocs(res.accessToken, searchText);
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = err instanceof Error ? err.message : String(err);
      if (code === 'auth/popup-closed-by-user' || msg.includes('auth/popup-closed-by-user')) return;
      if (code === 'auth/cancelled-popup-request' || msg.includes('auth/cancelled-popup-request')) return;
      if (code === 'auth/user-mismatch' || msg.includes('auth/user-mismatch')) {
        onNotify(
          'error',
          'Sesi pemilihan akun Google belum selesai. Silakan coba pilih akun Google Drive Anda kembali.'
        );
        return;
      }
      if (code === 'auth/popup-blocked' || msg.includes('auth/popup-blocked')) {
        onNotify(
          'error',
          'Pop-up diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba lagi, atau gunakan kolom Tempel Tautan Google Docs di bawah.'
        );
        return;
      }
      if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
        onNotify(
          'error',
          'Domain ini belum terdaftar di Firebase Authorized Domains. Gunakan kolom Tempel Tautan Google Docs yang dibagikan di bawah sebagai alternatif.'
        );
        return;
      }
      onNotify(
        'error',
        `Gagal menghubungkan Google Docs (${code || msg || 'izin ditolak'}). Pastikan pop-up diizinkan, atau tempel tautan dokumen yang sudah dibagikan di bawah.`
      );
    } finally {
      setConnecting(false);
    }
  };

  const handleCreateNewDoc = async () => {
    const token = getWorkspaceAccessToken();
    if (!token) {
      setHasToken(false);
      onNotify('info', 'Hubungkan Google Docs terlebih dahulu.');
      return;
    }
    const desiredTitle =
      matTitle.trim() || (chapterTitle ? `Materi ${chapterTitle}` : 'Materi Pembelajaran PAI');
    setCreatingDoc(true);
    try {
      const created = await createTeacherGoogleDoc(token, desiredTitle, {
        chapterTitle,
        includePaiStarter: true,
      });
      if (!matTitle.trim()) {
        onChangeTitle(created.title);
      }
      setLinkedDocName(created.title);
      onChangeLinkedDocUrl(created.editUrl);

      const parsed = await fetchAndConvertGoogleDoc(token, created.documentId);
      onChangeHtml(parsed.html);
      onNotify(
        'success',
        'Dokumen Google Docs baru berhasil dibuat! Klik "Buka & Tulis di Google Docs" untuk mulai menulis.'
      );
    } catch (err) {
      if (err instanceof WorkspaceAuthRequiredError) {
        setHasToken(false);
        onNotify('info', err.message);
      } else {
        onNotify(
          'error',
          err instanceof Error ? err.message : 'Gagal membuat dokumen Google Docs.'
        );
      }
    } finally {
      setCreatingDoc(false);
    }
  };

  const handleImportDocByIdOrUrl = async (docIdOrUrl: string, titleHint?: string) => {
    const token = getWorkspaceAccessToken();
    setSyncingDoc(true);
    try {
      const parsed = token
        ? await fetchAndConvertGoogleDoc(token, docIdOrUrl)
        : await fetchPublicGoogleDocFallback(docIdOrUrl);
      onChangeLinkedDocUrl(parsed.editUrl);
      setLinkedDocName(titleHint || parsed.title);
      if (!matTitle.trim() && parsed.title) {
        onChangeTitle(parsed.title);
      }
      onChangeHtml(parsed.html);
      setPasteDocInput('');
      onNotify(
        'success',
        parsed.plainTextLength > 0
          ? `Isi "${parsed.title}" berhasil dimuat dari Google Docs.`
          : `Dokumen "${parsed.title}" terhubung (belum berisi teks). Tulis di Google Docs lalu klik Muat Ulang.`
      );
    } catch (err) {
      if (err instanceof WorkspaceAuthRequiredError) {
        setHasToken(false);
        // Retry once via public-link importer in case document is shared
        try {
          const fallbackParsed = await fetchPublicGoogleDocFallback(docIdOrUrl);
          onChangeLinkedDocUrl(fallbackParsed.editUrl);
          setLinkedDocName(titleHint || fallbackParsed.title);
          if (!matTitle.trim() && fallbackParsed.title) {
            onChangeTitle(fallbackParsed.title);
          }
          onChangeHtml(fallbackParsed.html);
          setPasteDocInput('');
          onNotify(
            'success',
            `Isi "${fallbackParsed.title}" berhasil dimuat dari tautan Google Docs.`
          );
          return;
        } catch {
          onNotify('info', err.message);
        }
      } else {
        onNotify(
          'error',
          err instanceof Error ? err.message : 'Gagal mengambil isi Google Docs.'
        );
      }
    } finally {
      setSyncingDoc(false);
    }
  };

  const handleConfirmedAppendToDoc = async () => {
    setConfirmAppendOpen(false);
    if (!linkedDocId || !appendNoteText.trim()) return;
    const token = getWorkspaceAccessToken();
    if (!token) {
      setHasToken(false);
      onNotify('info', 'Hubungkan ulang Google Docs terlebih dahulu.');
      return;
    }
    setAppendingDoc(true);
    try {
      await appendNoteToGoogleDoc(token, linkedDocId, appendNoteText);
      const parsed = await fetchAndConvertGoogleDoc(token, linkedDocId);
      onChangeHtml(parsed.html);
      setAppendNoteText('');
      setAppendDrawerOpen(false);
      onNotify('success', 'Catatan berhasil ditambahkan ke Google Docs dan disinkronkan.');
    } catch (err) {
      if (err instanceof WorkspaceAuthRequiredError) {
        setHasToken(false);
        onNotify('info', err.message);
      } else {
        onNotify(
          'error',
          err instanceof Error ? err.message : 'Gagal memperbarui dokumen Google Docs.'
        );
      }
    } finally {
      setAppendingDoc(false);
    }
  };

  const formatShortDate = (iso?: string) => {
    if (!iso) return '';
    try {
      return new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return '';
    }
  };

  return (
    <div className="space-y-4">
      {!hasToken ? (
        <div className="rounded-[22px] border border-[#059669]/25 bg-gradient-to-br from-[#ecfdf5]/80 via-white to-[#f4efdf]/60 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-xl">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#059669]">
                Integrasi Google Docs
              </p>
              <h4 className="mt-1 text-base font-extrabold text-[#14274e]">
                Tulis Materi Lebih Nyaman di Google Docs
              </h4>
              <p className="mt-1 text-xs leading-relaxed text-[#14274e]/80">
                Tidak perlu menulis kode rumit. Buat atau pilih dokumen dari Google Docs Anda, ketik
                materi (beserta ayat Arab, tabel, atau gambar), lalu klik muat agar langsung rapi di
                halaman belajar siswa.
              </p>
            </div>
            <div className="shrink-0">
              <GoogleWorkspaceConnectButton busy={connecting} onClick={handleConnect} />
            </div>
          </div>

          {linkedDocId && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#14274e]/12 bg-white/90 px-4 py-3 text-xs">
              <span className="font-semibold text-[#14274e]">
                Materi ini sudah tertaut ke Google Docs. Hubungkan akun Google atau klik Muat Isi
                jika dokumen dibagikan.
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={syncingDoc}
                  onClick={() => void handleImportDocByIdOrUrl(linkedDocId)}
                  className="rounded-xl bg-[#059669]/12 px-3 py-1.5 font-bold text-[#047857] hover:bg-[#059669]/20 disabled:opacity-50"
                >
                  {syncingDoc ? 'Memuat...' : 'Muat Isi Docs'}
                </button>
                <a
                  href={getGoogleDocEditUrl(linkedDocId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-[#059669] underline"
                >
                  Buka di Google Docs ↗
                </a>
              </div>
            </div>
          )}

          {/* Jalur Alternatif Tanpa Pop-up OAuth: Tempel tautan dokumen Google Docs yang dibagikan */}
          <div className="mt-4 rounded-2xl border border-[#14274e]/12 bg-white/85 p-3.5">
            <p className="text-xs font-extrabold text-[#14274e]">
              Alternatif Cepat: Tempel Tautan Google Docs (Tanpa Pop-up)
            </p>
            <p className="mt-0.5 text-[11px] text-[#14274e]/75">
              Bila pop-up izin Google diblokir perangkat, atur akses dokumen Google Docs ke{' '}
              <strong>&ldquo;Siapa saja yang memiliki link (Pelihat)&rdquo;</strong> lalu tempel
              tautannya di sini.
            </p>
            <div className="mt-2.5 flex gap-2">
              <input
                type="url"
                value={pasteDocInput}
                onChange={(e) => setPasteDocInput(e.target.value)}
                placeholder="https://docs.google.com/document/d/..."
                className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-[#14274e]/15 bg-[#f4efdf]/30 px-3 text-xs focus:border-[#059669] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                disabled={syncingDoc || !pasteDocInput.trim()}
                onClick={() => void handleImportDocByIdOrUrl(pasteDocInput)}
                className="min-h-[42px] shrink-0 rounded-xl bg-[#14274e] px-4 text-xs font-extrabold text-[#f4efdf] disabled:opacity-40"
              >
                {syncingDoc ? 'Memuat...' : 'Muat'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3.5">
          {/* Bar Status Koneksi */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#059669]/20 bg-[#ecfdf5]/70 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2 font-bold text-[#047857]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#059669]" />
              <span>
                Google Docs Terhubung{connectedEmail ? ` (${connectedEmail})` : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={handleConnect}
              disabled={connecting}
              className="rounded-xl border border-[#059669]/25 bg-white px-3 py-1 text-[11px] font-bold text-[#047857] hover:bg-[#ecfdf5]"
            >
              {connecting ? 'Memproses...' : 'Perbarui Izin'}
            </button>
          </div>

          {linkedDocId ? (
            <div className="rounded-[22px] border border-[#059669]/25 bg-white p-4 shadow-[0_4px_18px_rgba(20,39,78,0.05)]">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#059669]">
                    Dokumen Google Docs Tertaut
                  </p>
                  <p className="mt-0.5 text-sm font-extrabold text-[#14274e]">
                    {linkedDocName || matTitle || 'Dokumen Materi PAI'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#14274e]/65">
                    1. Edit di Google Docs → 2. Kembali ke sini & klik{' '}
                    <strong>Ambil Isi Terbaru</strong>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onChangeLinkedDocUrl('');
                    setLinkedDocName('');
                    setAppendDrawerOpen(false);
                  }}
                  className="self-start rounded-xl border border-[#14274e]/15 bg-[#f4efdf]/55 px-3 py-1.5 text-xs font-bold text-[#14274e] hover:bg-[#f4efdf]"
                >
                  Ganti Dokumen
                </button>
              </div>

              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                <a
                  href={getGoogleDocEditUrl(linkedDocId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-2xl bg-[#14274e] px-5 text-xs font-extrabold text-[#f4efdf] shadow-[0_4px_12px_rgba(20,39,78,0.18)] transition-colors duration-100 hover:bg-[#1e3a6e] active:scale-[0.97]"
                >
                  Buka & Tulis di Google Docs ↗
                </a>
                <button
                  type="button"
                  onClick={() => handleImportDocByIdOrUrl(linkedDocId)}
                  disabled={syncingDoc}
                  className="min-h-[44px] rounded-2xl bg-[#059669] px-5 text-xs font-extrabold text-white shadow-[0_6px_16px_rgba(5,150,105,0.22)] transition-colors duration-100 hover:bg-[#047857] active:scale-[0.97] disabled:opacity-50"
                >
                  {syncingDoc ? 'Mengambil Isi...' : 'Ambil Isi Terbaru dari Docs'}
                </button>
                <button
                  type="button"
                  onClick={() => setAppendDrawerOpen((prev) => !prev)}
                  className="min-h-[44px] rounded-2xl border border-[#14274e]/15 bg-white px-4 text-xs font-bold text-[#14274e] hover:bg-[#f4efdf]"
                >
                  {appendDrawerOpen ? 'Tutup Catatan Cepat' : '+ Tambah Catatan ke Docs'}
                </button>
              </div>

              {appendDrawerOpen && (
                <div className="mt-3.5 rounded-2xl border border-[#14274e]/12 bg-[#f4efdf]/45 p-3.5">
                  <label className="mb-1 block text-xs font-bold text-[#14274e]">
                    Tambahkan paragraf/catatan baru ke bagian akhir Google Docs ini:
                  </label>
                  <textarea
                    rows={3}
                    value={appendNoteText}
                    onChange={(e) => setAppendNoteText(e.target.value)}
                    placeholder="Contoh: Tugas Refleksi: Tuliskan 3 contoh perilaku berkompetisi dalam kebaikan di sekolah..."
                    className="w-full rounded-xl border border-[#14274e]/15 bg-white p-3 text-xs text-[#14274e] focus:border-[#059669] focus:outline-none"
                  />
                  <div className="mt-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setAppendDrawerOpen(false)}
                      className="min-h-[38px] rounded-xl border border-[#14274e]/15 bg-white px-3.5 text-xs font-bold text-[#14274e]"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={appendingDoc || !appendNoteText.trim()}
                      onClick={() => setConfirmAppendOpen(true)}
                      className="min-h-[38px] rounded-xl bg-[#059669] px-4 text-xs font-bold text-white disabled:opacity-50"
                    >
                      {appendingDoc ? 'Mengirim...' : 'Tambahkan ke Google Docs'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3.5">
              {/* Pilihan 1 & 2: Buat Baru atau Tempel Link */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col justify-between rounded-[22px] border border-[#059669]/25 bg-[#ecfdf5]/45 p-4">
                  <div>
                    <p className="text-xs font-extrabold text-[#047857]">
                      Cara 1: Buat Dokumen Baru
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[#14274e]/80">
                      Otomatis membuat file Google Docs baru lengkap dengan kerangka materi PAI
                      (Basmalah, Ayat/Dalil, Uraian, &amp; Rangkuman).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCreateNewDoc}
                    disabled={creatingDoc}
                    className="mt-3 min-h-[44px] w-full rounded-2xl bg-[#059669] px-4 text-xs font-extrabold text-white shadow-[0_6px_16px_rgba(5,150,105,0.22)] transition-colors duration-100 hover:bg-[#047857] active:scale-[0.97] disabled:opacity-50"
                  >
                    {creatingDoc ? 'Membuat Google Doc...' : '+ Buat Dokumen Google Docs Baru'}
                  </button>
                </div>

                <div className="flex flex-col justify-between rounded-[22px] border border-[#14274e]/12 bg-[#f4efdf]/40 p-4">
                  <div>
                    <p className="text-xs font-extrabold text-[#14274e]">
                      Cara 2: Tempel Tautan Google Docs
                    </p>
                    <p className="mt-1 text-xs text-[#14274e]/75">
                      Sudah membuka dokumen di tab lain? Tempel alamat URL Google Docs-nya di sini.
                    </p>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <input
                      type="url"
                      value={pasteDocInput}
                      onChange={(e) => setPasteDocInput(e.target.value)}
                      placeholder="https://docs.google.com/document/d/..."
                      className="min-h-[44px] min-w-0 flex-1 rounded-2xl border border-[#14274e]/15 bg-white px-3 text-xs focus:border-[#059669] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={syncingDoc || !pasteDocInput.trim()}
                      onClick={() => handleImportDocByIdOrUrl(pasteDocInput)}
                      className="min-h-[44px] shrink-0 rounded-2xl bg-[#14274e] px-4 text-xs font-extrabold text-[#f4efdf] disabled:opacity-40"
                    >
                      {syncingDoc ? '...' : 'Muat'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Cara 3: Daftar Google Docs Milik Guru */}
              <div className="rounded-[22px] border border-[#14274e]/12 bg-white p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs font-extrabold text-[#14274e]">
                    Cara 3: Pilih dari Google Docs Anda
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void loadRecentDocs(undefined, searchText);
                        }
                      }}
                      placeholder="Cari judul dokumen..."
                      className="min-h-[38px] w-44 rounded-xl border border-[#14274e]/15 bg-[#f4efdf]/35 px-3 text-xs focus:border-[#059669] focus:bg-white focus:outline-none sm:w-52"
                    />
                    <button
                      type="button"
                      onClick={() => void loadRecentDocs(undefined, searchText)}
                      disabled={loadingDocs}
                      className="min-h-[38px] rounded-xl border border-[#14274e]/15 bg-[#f4efdf]/70 px-3 text-xs font-bold text-[#14274e] hover:bg-[#f4efdf]"
                    >
                      {loadingDocs ? 'Memuat...' : 'Cari / Segarkan'}
                    </button>
                  </div>
                </div>

                {loadingDocs ? (
                  <p className="py-6 text-center text-xs font-semibold text-[#14274e]/60">
                    Mengambil daftar Google Docs Anda...
                  </p>
                ) : docsList.length === 0 ? (
                  <p className="py-5 text-center text-xs text-[#14274e]/65">
                    Tidak ada dokumen Google Docs yang ditemukan. Klik{' '}
                    <strong>+ Buat Dokumen Google Docs Baru</strong> di atas untuk memulai.
                  </p>
                ) : (
                  <div className="mt-3 max-h-56 divide-y divide-[#14274e]/10 overflow-y-auto rounded-xl border border-[#14274e]/10">
                    {docsList.map((docItem) => (
                      <div
                        key={docItem.id}
                        className="flex flex-col gap-2 px-3.5 py-2.5 hover:bg-[#f4efdf]/35 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-[#14274e]">
                            {docItem.name}
                          </p>
                          {docItem.modifiedTime && (
                            <p className="text-[11px] text-[#14274e]/60">
                              Diubah {formatShortDate(docItem.modifiedTime)}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={syncingDoc}
                          onClick={() => handleImportDocByIdOrUrl(docItem.id, docItem.name)}
                          className="min-h-[36px] shrink-0 rounded-xl bg-[#059669]/12 px-3.5 text-xs font-extrabold text-[#047857] hover:bg-[#059669] hover:text-white active:scale-95"
                        >
                          {syncingDoc ? 'Memuat...' : 'Pilih & Muat Isi'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Pratinjau Tampilan Siswa (selalu bersih tanpa tag HTML mentah) */}
      <div className="rounded-[22px] border border-[#14274e]/12 bg-[#f4efdf]/55 p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-xs font-extrabold text-[#059669]">
            Pratinjau Tampilan Siswa
          </p>
          {matHtml.trim() && (
            <span className="text-[11px] font-semibold text-[#14274e]/60">
              Siap dibaca siswa di kelas
            </span>
          )}
        </div>
        {matHtml.trim() ? (
          <div
            className="pai-article-content max-h-72 overflow-y-auto rounded-2xl border border-[#14274e]/10 bg-white p-4 text-sm text-[#14274e]"
            dangerouslySetInnerHTML={{ __html: sanitizePaiArticleHtml(matHtml) }}
          />
        ) : (
          <div className="rounded-2xl border border-dashed border-[#14274e]/15 bg-white/80 p-5 text-center text-xs text-[#14274e]/65">
            Belum ada isi materi yang dimuat. Buat dokumen baru atau pilih dokumen dari Google Docs
            Anda di atas.
          </div>
        )}
      </div>

      {/* Dialog Konfirmasi Wajib Sebelum Memodifikasi Dokumen Google Docs */}
      <ConfirmDialog
        open={confirmAppendOpen}
        title="Tambahkan Catatan ke Google Docs?"
        description={`Aplikasi akan menambahkan catatan Anda ke bagian akhir dokumen Google Docs "${
          linkedDocName || matTitle || 'Dokumen Materi'
        }". Lanjutkan?`}
        confirmLabel="Ya, Tambahkan ke Docs"
        onConfirm={() => void handleConfirmedAppendToDoc()}
        onCancel={() => setConfirmAppendOpen(false)}
      />
    </div>
  );
}
