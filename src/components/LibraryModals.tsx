import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  Download,
  FileText,
  FolderOpen,
  HardDrive,
  ImagePlus,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Book, BookMetaOverride } from '../types/library';
import type { DriveCloudFileMeta } from '../lib/driveSync';
import { COVER_GRADIENTS } from '../lib/defaults';
import {
  compressCoverImage,
  deleteFileFromDB,
  exportNotesAndQuotes,
  saveFileToDB,
  STORAGE_KEYS,
} from '../lib/storage';
import { BookCover } from './BookCover';

interface ModalShellProps {
  open: boolean;
  onClose: () => void;
  maxWidthClass?: string;
  children: React.ReactNode;
}

const ModalShell: React.FC<ModalShellProps> = ({ open, onClose, maxWidthClass = 'max-w-[440px]', children }) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-modal-backdrop"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`relative w-full ${maxWidthClass} max-h-[90vh] overflow-y-auto rounded-[24px] border border-[var(--border)] shadow-2xl p-6 animate-modal-panel`}
        style={{ background: 'var(--modal-bg)' }}
      >
        <button
          type="button"
          onClick={onClose}
          className="smooth-press absolute top-4 right-4 w-8 h-8 rounded-full inline-flex items-center justify-center bg-[var(--surface-subtle)] text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer"
          aria-label="Закрыть"
        >
          <X className="w-4 h-4" />
        </button>
        {children}
      </div>
    </div>
  );
};

/* Book Detail Card Modal */
export const BookDetailModal: React.FC<{
  book: Book | null;
  categories: string[];
  driveConnected?: boolean;
  cloudBusyBookId?: string | null;
  onClose: () => void;
  onRead: (book: Book) => void;
  onUpdateMeta: (bookId: string, patch: BookMetaOverride) => void;
  onToggleFinished: (book: Book) => void;
  onDeleteBook: (bookId: string) => void;
  onAttachFile?: (book: Book, file: File) => Promise<void>;
  onDetachFile?: (book: Book) => Promise<void>;
  onUploadLocalFileToDrive?: (book: Book) => Promise<void>;
  onDownloadFileFromDrive?: (book: Book) => Promise<void>;
}> = ({
  book,
  categories,
  driveConnected = false,
  cloudBusyBookId = null,
  onClose,
  onRead,
  onUpdateMeta,
  onToggleFinished,
  onDeleteBook,
  onAttachFile,
  onDetachFile,
  onUploadLocalFileToDrive,
  onDownloadFileFromDrive,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const [fileStatus, setFileStatus] = useState('');
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editAuthor, setEditAuthor] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editGradient, setEditGradient] = useState(COVER_GRADIENTS[0]);
  const [editCoverUrl, setEditCoverUrl] = useState<string | null>(null);

  useEffect(() => {
    setFileStatus('');
    setEditing(false);
    if (book) {
      setEditTitle(book.title);
      setEditAuthor(book.author);
      setEditDesc(book.desc || '');
      setEditGradient(book.gradient || COVER_GRADIENTS[0]);
      setEditCoverUrl(book.coverUrl || null);
    }
  }, [book?.id]);

  if (!book) return null;
  const pct = Math.min(100, Math.max(0, Number(book.progress) || 0));
  const isFinished = pct >= 100;
  const isCloudBusy = cloudBusyBookId === book.id;

  const handleAttachFile = async (file: File) => {
    if (onAttachFile) {
      setFileStatus(driveConnected ? 'Сохранение и загрузка на Google Диск...' : 'Сохранение файла...');
      try {
        await onAttachFile(book, file);
        setFileStatus(
          driveConnected
            ? `Файл в облаке: ${file.name}. Сохраните библиотеку в меню аккаунта для синхронизации.`
            : `Файл прикреплён: ${file.name}`
        );
      } catch (err) {
        setFileStatus(
          `Файл сохранён локально, но на Диск не загружен: ${
            err instanceof Error ? err.message : 'ошибка сети'
          }`
        );
      }
      return;
    }
    await saveFileToDB(book.id, file);
    onUpdateMeta(book.id, { fileName: file.name });
    setFileStatus(`Файл прикреплён: ${file.name}`);
  };

  const handleDetachFile = async () => {
    if (onDetachFile) {
      await onDetachFile(book);
      setFileStatus('');
      return;
    }
    await deleteFileFromDB(book.id);
    onUpdateMeta(book.id, { fileName: null });
    setFileStatus('Файл отвязан');
  };

  return (
    <ModalShell open={Boolean(book)} onClose={onClose} maxWidthClass="max-w-[540px]">
      <div className="flex gap-4 items-start pr-8">
        <BookCover
          title={editing ? editTitle || book.title : book.title}
          author={editing ? editAuthor || book.author : book.author}
          gradient={editing ? editGradient : book.gradient}
          coverUrl={editing ? editCoverUrl : book.coverUrl}
          size="lg"
          hasFile={Boolean(book.fileName)}
          fileName={book.fileName}
        />

        <div className="min-w-0 flex-1 flex flex-col gap-1.5">
          {editing ? (
            <div className="flex flex-col gap-2">
              <input
                value={editTitle}
                onChange={e => setEditTitle(e.target.value)}
                placeholder="Название книги"
                className="lib-input w-full px-2.5 py-1.5 text-[13px] font-semibold"
              />
              <input
                value={editAuthor}
                onChange={e => setEditAuthor(e.target.value)}
                placeholder="Автор"
                className="lib-input w-full px-2.5 py-1.5 text-[12.5px]"
              />
              <textarea
                value={editDesc}
                onChange={e => setEditDesc(e.target.value)}
                placeholder="Описание книги"
                className="lib-input w-full px-2.5 py-1.5 text-[12px] min-h-[60px] resize-y"
              />
              <div className="flex gap-1.5 flex-wrap items-center">
                {COVER_GRADIENTS.map(g => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setEditGradient(g)}
                    className={`w-6 h-6 rounded-[7px] border-2 cursor-pointer transition-transform ${
                      editGradient === g ? 'border-[var(--text)] scale-110' : 'border-transparent'
                    }`}
                    style={{ background: g }}
                    aria-label="Выбрать цвет обложки"
                  />
                ))}
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={async e => {
                    const imgFile = e.target.files?.[0];
                    e.target.value = '';
                    if (!imgFile) return;
                    try {
                      const compressed = await compressCoverImage(imgFile);
                      setEditCoverUrl(compressed);
                    } catch (err) {
                      setFileStatus(err instanceof Error ? err.message : 'Не удалось загрузить обложку');
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => coverInputRef.current?.click()}
                  className="lib-btn-subtle px-2 py-1 rounded-[7px] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ml-1"
                >
                  <ImagePlus className="w-3 h-3" />
                  Обложка
                </button>
                {editCoverUrl && (
                  <button
                    type="button"
                    onClick={() => setEditCoverUrl(null)}
                    className="text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer bg-transparent border-0 p-1"
                  >
                    Сбросить
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    const t = editTitle.trim();
                    const a = editAuthor.trim();
                    if (!t || !a) return;
                    onUpdateMeta(book.id, {
                      title: t,
                      author: a,
                      desc: editDesc.trim(),
                      gradient: editGradient,
                      coverUrl: editCoverUrl,
                    });
                    setEditing(false);
                  }}
                  className="px-3 py-1 rounded-[9px] bg-[var(--accent)] text-[var(--accent-fg)] text-[11.5px] font-semibold hover:bg-[var(--accent-hover)] cursor-pointer"
                >
                  Сохранить
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditTitle(book.title);
                    setEditAuthor(book.author);
                    setEditDesc(book.desc || '');
                    setEditGradient(book.gradient || COVER_GRADIENTS[0]);
                    setEditCoverUrl(book.coverUrl || null);
                    setEditing(false);
                  }}
                  className="lib-btn-subtle px-3 py-1 rounded-[9px] text-[11.5px] font-semibold cursor-pointer"
                >
                  Отмена
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-serif-book text-[19px] font-bold text-[var(--text)] m-0 leading-snug">
                  {book.title}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setEditTitle(book.title);
                    setEditAuthor(book.author);
                    setEditDesc(book.desc || '');
                    setEditGradient(book.gradient || COVER_GRADIENTS[0]);
                    setEditCoverUrl(book.coverUrl || null);
                    setEditing(true);
                  }}
                  className="w-7 h-7 rounded-[9px] bg-[var(--surface-subtle)] hover:bg-[var(--accent-soft)] text-[var(--text-muted)] hover:text-[var(--accent)] inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                  title="Редактировать книгу"
                  aria-label="Редактировать книгу"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="text-[13px] font-semibold text-[var(--text-muted)]">{book.author}</div>

              <div className="flex items-center gap-2 flex-wrap mt-1">
                <select
                  value={book.genre}
                  onChange={e => onUpdateMeta(book.id, { genre: e.target.value })}
                  className="lib-input px-2.5 py-1 text-[11.5px] font-semibold"
                >
                  {categories.map(c => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map(s => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => onUpdateMeta(book.id, { rating: s })}
                      className={`text-[16px] leading-none cursor-pointer bg-transparent border-0 p-0.5 ${
                        s <= (book.rating || 0) ? 'text-[#f59e0b]' : 'text-[var(--text-muted)] opacity-35'
                      }`}
                      title={`Оценка ${s} из 5`}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>

              {book.finishedAt && isFinished && (
                <div className="text-[11px] font-semibold text-[var(--success)] mt-0.5">
                  Прочитано: {new Date(book.finishedAt).toLocaleDateString('ru-RU')}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {book.desc && (
        <p className="text-[13px] leading-relaxed text-[var(--text-muted)] mt-4 mb-0">
          {book.desc}
        </p>
      )}

      {/* Manual Progress Slider */}
      <div className="mt-4 p-3 rounded-[14px] bg-[var(--surface-subtle)] flex flex-col gap-2">
        <div className="flex items-center justify-between text-[12px] font-semibold">
          <span className="text-[var(--text)]">Прогресс чтения</span>
          <span
            className="tabular-nums font-bold"
            style={{ color: isFinished ? 'var(--success)' : 'var(--accent)' }}
          >
            {pct}%{book.totalPages ? ` · ${book.totalPages} стр.` : ''}
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={pct}
          onChange={e => {
            const val = Number(e.target.value);
            onUpdateMeta(book.id, {
              progress: val,
              finishedAt: val >= 100 ? book.finishedAt || new Date().toISOString() : null,
            });
          }}
          className="w-full cursor-pointer"
          style={{ accentColor: isFinished ? '#16a34a' : 'var(--accent)' }}
        />
      </div>

      {/* Attached File */}
      <div className="mt-3 p-3 rounded-[14px] bg-[var(--surface-subtle)] flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <Paperclip className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            <span className="text-[12px] font-semibold text-[var(--text)] truncate">
              {book.fileName || 'Файл книги не прикреплён'}
            </span>
            {book.driveFileId && (
              <span
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[var(--success-soft)] text-[var(--success)] text-[10px] font-bold shrink-0"
                title="Файл синхронизируется через ваш Google Диск"
              >
                <Cloud className="w-2.5 h-2.5" />
                В облаке
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.epub,.txt,.md,.fb2,.html,.htm,.xml,.json,.csv,.rtf"
              hidden
              onChange={e => {
                const f = e.target.files?.[0];
                if (f) void handleAttachFile(f);
                e.target.value = '';
              }}
            />
            {book.fileName && !book.driveFileId && driveConnected && onUploadLocalFileToDrive && (
              <button
                type="button"
                disabled={isCloudBusy}
                onClick={async () => {
                  setFileStatus('Загрузка на Google Диск...');
                  try {
                    await onUploadLocalFileToDrive(book);
                    setFileStatus('Файл загружен на Google Диск. Сохраните библиотеку в меню аккаунта.');
                  } catch (err) {
                    setFileStatus(
                      err instanceof Error ? err.message : 'Не удалось загрузить файл на Google Диск'
                    );
                  }
                }}
                className="px-2.5 py-1 rounded-[9px] border border-[var(--accent)]/30 bg-[var(--accent-soft)] text-[11.5px] font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
              >
                {isCloudBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CloudUpload className="w-3.5 h-3.5" />}
                На Диск
              </button>
            )}
            {book.driveFileId && driveConnected && onDownloadFileFromDrive && (
              <button
                type="button"
                disabled={isCloudBusy}
                onClick={async () => {
                  setFileStatus('Скачивание с Google Диска...');
                  try {
                    await onDownloadFileFromDrive(book);
                    setFileStatus('Файл сохранён на это устройство');
                  } catch (err) {
                    setFileStatus(
                      err instanceof Error ? err.message : 'Не удалось скачать файл с Google Диска'
                    );
                  }
                }}
                className="px-2.5 py-1 rounded-[9px] border border-[var(--border)] bg-[var(--surface)] text-[11.5px] font-semibold text-[var(--text)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                title="Скачать копию файла с Google Диска на это устройство"
              >
                {isCloudBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CloudDownload className="w-3.5 h-3.5" />}
                Скачать
              </button>
            )}
            <button
              type="button"
              disabled={isCloudBusy}
              onClick={() => fileRef.current?.click()}
              className="px-2.5 py-1 rounded-[9px] border border-[var(--border)] bg-[var(--surface)] text-[11.5px] font-semibold text-[var(--text)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
            >
              {isCloudBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FolderOpen className="w-3.5 h-3.5" />}
              {book.fileName ? 'Заменить' : 'Прикрепить файл'}
            </button>
            {book.fileName && (
              <button
                type="button"
                disabled={isCloudBusy}
                onClick={() => void handleDetachFile()}
                className="w-7 h-7 rounded-[9px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--danger)] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                title="Отвязать файл"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
        {fileStatus && <div className="text-[11px] text-[var(--success)] font-medium">{fileStatus}</div>}
      </div>

      {/* Actions */}
      <div className="mt-4 flex items-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => {
            onRead(book);
            onClose();
          }}
          className="flex-1 min-w-[140px] py-2.5 px-4 rounded-[12px] bg-[var(--accent)] text-[var(--accent-fg)] text-[13px] font-semibold hover:bg-[var(--accent-hover)] cursor-pointer inline-flex items-center justify-center gap-2"
        >
          <BookOpen className="w-4 h-4" />
          Читать
        </button>

        <button
          type="button"
          onClick={() => onToggleFinished(book)}
          className={`py-2.5 px-3.5 rounded-[12px] border text-[12.5px] font-semibold cursor-pointer inline-flex items-center gap-1.5 transition-colors ${
            isFinished
              ? 'bg-[var(--success-soft)] text-[var(--success)] border-[var(--success)]/30'
              : 'bg-[var(--surface-subtle)] text-[var(--text)] border-[var(--border)] hover:bg-[var(--success-soft)] hover:text-[var(--success)]'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          {isFinished ? 'Прочитана' : 'Прочитано'}
        </button>

        <button
          type="button"
          onClick={() => {
            onDeleteBook(book.id);
            onClose();
          }}
          className="w-10 h-10 rounded-[12px] border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-red-500/10 inline-flex items-center justify-center cursor-pointer shrink-0"
          title="Удалить книгу"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </ModalShell>
  );
};

/* Backup & Export Modal */
export const BackupModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const [status, setStatus] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleExport = () => {
    const data: Record<string, string> = {};
    Object.values(STORAGE_KEYS).forEach(k => {
      const v = localStorage.getItem(k);
      if (v !== null) data[k] = v;
    });
    const blob = new Blob([JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), data }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arbor-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('Резервная копия JSON скачана');
  };

  const handleImport = async (file: File) => {
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setStatus('Некорректный формат резервной копии');
        return;
      }
      const root = parsed as Record<string, unknown>;
      const candidate =
        root.data && typeof root.data === 'object' && !Array.isArray(root.data)
          ? (root.data as Record<string, unknown>)
          : root;
      const allowedKeys = new Set<string>(Object.values(STORAGE_KEYS));
      let restored = 0;
      Object.entries(candidate).forEach(([k, v]) => {
        if (allowedKeys.has(k) && typeof v === 'string') {
          localStorage.setItem(k, v);
          restored += 1;
        }
      });
      if (restored === 0) {
        setStatus('В файле не найдено подходящих данных');
        return;
      }
      setStatus(`Восстановлено ключей: ${restored}. Перезагружаем...`);
      setTimeout(() => window.location.reload(), 800);
    } catch {
      setStatus('Ошибка чтения JSON-файла');
    }
  };

  return (
    <ModalShell open={open} onClose={onClose} maxWidthClass="max-w-[440px]">
      <h3 className="text-[17px] font-bold text-[var(--text)] m-0 mb-2">Резервная копия и экспорт</h3>
      <p className="text-[12.5px] text-[var(--text-muted)] m-0 mb-4 leading-relaxed">
        Сохраняйте данные библиотеки в JSON или выгрузите все цитаты, заметки и закладки в читаемый конспект. Загруженные файлы книг (PDF/EPUB) хранятся локально в этом браузере.
      </p>

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center justify-center gap-2 rounded-[12px] py-2.5 px-4 text-[13px] font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Скачать резервную копию (JSON)
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json"
          hidden
          onChange={e => {
            const f = e.target.files?.[0];
            if (f) void handleImport(f);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="inline-flex items-center justify-center gap-2 rounded-[12px] py-2.5 px-4 text-[13px] font-semibold border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer"
        >
          <Upload className="w-4 h-4" />
          Восстановить из JSON
        </button>

        <div className="h-px bg-[var(--border)] my-1.5" />
        <div className="text-[11.5px] font-semibold text-[var(--text-muted)]">Экспорт цитат, заметок и закладок</div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              exportNotesAndQuotes('md');
              setStatus('Конспект скачан (.md)');
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-[11px] py-2 px-3 text-[12.5px] font-semibold border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            Markdown (.md)
          </button>
          <button
            type="button"
            onClick={() => {
              exportNotesAndQuotes('txt');
              setStatus('Конспект скачан (.txt)');
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-[11px] py-2 px-3 text-[12.5px] font-semibold border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            Текст (.txt)
          </button>
        </div>

        {status && <div className="text-[12px] text-[var(--text-muted)] text-center mt-1">{status}</div>}
      </div>
    </ModalShell>
  );
};

/* Unified Library & Categories Manager Modal (Drag & Drop) */
export const ManageLibraryModal: React.FC<{
  open: boolean;
  onClose: () => void;
  books: Book[];
  categories: string[];
  activeCategory: string;
  onSelectCategory: (cat: string) => void;
  onAddCategory: (cat: string) => void;
  onDeleteCategory: (cat: string) => void;
  onUpdateBookGenre: (bookId: string, genre: string) => void;
  onUpdateBookRating: (bookId: string, rating: number) => void;
  onDeleteBook: (bookId: string) => void;
  onOpenAddBook: () => void;
  onOpenBookDetail: (book: Book) => void;
}> = ({
  open,
  onClose,
  books,
  categories,
  activeCategory,
  onSelectCategory,
  onAddCategory,
  onDeleteCategory,
  onUpdateBookGenre,
  onUpdateBookRating,
  onDeleteBook,
  onOpenAddBook,
  onOpenBookDetail,
}) => {
  const [catDraft, setCatDraft] = useState('');
  const [search, setSearch] = useState('');
  const [viewFilter, setViewFilter] = useState<'all' | 'finished' | 'category'>(
    activeCategory === 'Все книги' ? 'all' : 'category'
  );
  const [fileFilter, setFileFilter] = useState<'all' | 'withFile' | 'cloud'>('all');
  const [sortBy, setSortBy] = useState<'default' | 'title' | 'author' | 'rating' | 'progress' | 'finished'>('default');
  const [dragOverCat, setDragOverCat] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setViewFilter(prev =>
        prev === 'finished' ? 'finished' : activeCategory === 'Все книги' ? 'all' : 'category'
      );
    }
  }, [open, activeCategory]);

  const q = search.trim().toLowerCase();
  const finishedCount = books.filter(b => (Number(b.progress) || 0) >= 100).length;
  const filteredBooks = books
    .filter(b => {
      const matchesQ =
        !q || b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q);
      if (!matchesQ) return false;
      if (viewFilter === 'finished' && (Number(b.progress) || 0) < 100) return false;
      if (viewFilter === 'category' && b.genre !== activeCategory) return false;
      if (fileFilter === 'withFile' && !b.fileName) return false;
      if (fileFilter === 'cloud' && !b.driveFileId) return false;
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title, 'ru');
      if (sortBy === 'author') return a.author.localeCompare(b.author, 'ru');
      if (sortBy === 'rating') return (b.rating || 0) - (a.rating || 0);
      if (sortBy === 'progress') return (Number(b.progress) || 0) - (Number(a.progress) || 0);
      if (sortBy === 'finished' || viewFilter === 'finished') {
        return (b.finishedAt || '').localeCompare(a.finishedAt || '');
      }
      return 0;
    });

  return (
    <ModalShell open={open} onClose={onClose} maxWidthClass="max-w-[940px]">
      <div className="flex items-start justify-between gap-3 flex-wrap pr-10">
        <div>
          <h3 className="text-[18px] font-bold text-[var(--text)] m-0">Библиотека и категории</h3>
          <p className="text-[12px] text-[var(--text-muted)] m-0 mt-1">
            Управляйте категориями слева, перетаскивайте книги между ними и редактируйте оценки
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAddBook}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[11px] bg-[var(--accent)] text-[var(--accent-fg)] text-[12.5px] font-semibold hover:bg-[var(--accent-hover)] cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Добавить книгу
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)] gap-4 mt-4 min-h-[340px]">
        <div className="flex flex-col gap-2 md:border-r md:border-[var(--border)] md:pr-3">
          <form
            onSubmit={e => {
              e.preventDefault();
              const val = catDraft.trim();
              if (!val) return;
              onAddCategory(val);
              setCatDraft('');
            }}
            className="flex gap-1.5"
          >
            <input
              value={catDraft}
              onChange={e => setCatDraft(e.target.value)}
              placeholder="Новая категория..."
              className="lib-input flex-1 min-w-0 px-2.5 py-1.5 text-[12px]"
            />
            <button
              type="submit"
              className="px-2.5 py-1.5 rounded-[10px] bg-[var(--surface-subtle)] border border-[var(--border)] text-[var(--text)] hover:bg-[var(--accent-soft)] cursor-pointer"
              title="Добавить категорию"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              onSelectCategory('Все книги');
              setViewFilter('all');
            }}
            className={`flex items-center justify-between px-3 py-2 rounded-[11px] text-[12.5px] font-semibold cursor-pointer border transition-colors ${
              viewFilter === 'all'
                ? 'border-transparent bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-transparent bg-[var(--surface-subtle)] text-[var(--text)] hover:bg-[var(--surface-hover)]'
            }`}
          >
            <span>Все книги</span>
            <span className="text-[11px] tabular-nums opacity-75">{books.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setViewFilter('finished')}
            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-[11px] text-[12.5px] font-semibold cursor-pointer border transition-colors ${
              viewFilter === 'finished'
                ? 'border-transparent bg-[var(--success-soft)] text-[var(--success)]'
                : 'border-transparent bg-[var(--surface-subtle)] text-[var(--text)] hover:bg-[var(--surface-hover)]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Прочитанные</span>
            </span>
            <span className="text-[11px] tabular-nums opacity-80 shrink-0">{finishedCount}</span>
          </button>

          <div className="h-px bg-[var(--border)] my-0.5" />

          <ul className="list-none m-0 p-0 flex flex-col gap-1 max-h-[260px] overflow-y-auto">
            {categories.map(cat => {
              const count = books.filter(b => b.genre === cat).length;
              const isSelected = cat === activeCategory;
              return (
                <li
                  key={cat}
                  onClick={() => {
                    onSelectCategory(cat);
                    setViewFilter('category');
                  }}
                  onDragOver={e => {
                    e.preventDefault();
                    setDragOverCat(cat);
                  }}
                  onDragLeave={() => setDragOverCat(null)}
                  onDrop={e => {
                    e.preventDefault();
                    setDragOverCat(null);
                    const bId = e.dataTransfer.getData('text/plain');
                    if (bId) onUpdateBookGenre(bId, cat);
                  }}
                  className={`group flex items-center justify-between gap-1.5 px-3 py-2 rounded-[11px] text-[12.5px] font-semibold cursor-pointer border transition-[background-color,border-color,color,transform] duration-150 ${
                    dragOverCat === cat
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] scale-[1.02]'
                      : isSelected && viewFilter === 'category'
                        ? 'border-transparent bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-transparent bg-[var(--surface-subtle)] text-[var(--text)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <span className="truncate flex-1">{cat}</span>
                  <span className="text-[11px] tabular-nums text-[var(--text-muted)] shrink-0">{count}</span>
                  {categories.length > 1 && (
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        onDeleteCategory(cat);
                      }}
                      className="text-[var(--text-muted)] opacity-50 group-hover:opacity-100 hover:text-[var(--danger)] cursor-pointer p-0.5 shrink-0"
                      title="Удалить категорию"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="flex flex-col gap-3 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <input
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Фильтр по названию или автору..."
              className="lib-input flex-1 min-w-[180px] px-3 py-2"
            />
            <select
              value={sortBy}
              onChange={e =>
                setSortBy(
                  e.target.value as 'default' | 'title' | 'author' | 'rating' | 'progress' | 'finished'
                )
              }
              className="lib-input px-2.5 py-2 text-[12px] font-semibold"
              aria-label="Сортировка книг"
            >
              <option value="default">По порядку</option>
              <option value="title">По названию</option>
              <option value="author">По автору</option>
              <option value="rating">По оценке</option>
              <option value="progress">По прогрессу</option>
              <option value="finished">По дате прочтения</option>
            </select>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                ['all', 'Все'],
                ['withFile', 'С файлом'],
                ['cloud', 'В облаке'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFileFilter(id)}
                className={`px-2.5 py-1 rounded-[9px] text-[11.5px] font-semibold cursor-pointer border transition-colors ${
                  fileFilter === id
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]/25'
                    : 'bg-[var(--surface-subtle)] text-[var(--text-muted)] border-transparent hover:text-[var(--text)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
            {filteredBooks.length === 0 ? (
              <div className="col-span-full text-center text-[12.5px] text-[var(--text-muted)] py-10">
                {viewFilter === 'finished'
                  ? 'Прочитанных книг пока нет — книги со 100% прогрессом появятся здесь'
                  : viewFilter === 'category'
                    ? 'В этой категории пока нет книг'
                    : 'Книги не найдены'}
              </div>
            ) : (
              filteredBooks.map(b => (
                <div
                  key={b.id}
                  draggable
                  onDragStart={e => e.dataTransfer.setData('text/plain', b.id)}
                  className="flex flex-col gap-2 p-3 rounded-[16px] bg-[var(--surface)] border border-[var(--border)] cursor-grab active:cursor-grabbing"
                >
                  <div
                    onClick={() => {
                      onClose();
                      onOpenBookDetail(b);
                    }}
                    className="flex items-center gap-2.5 cursor-pointer group"
                  >
                    <div className="w-9 h-12 rounded-[6px] shrink-0" style={{ background: b.gradient }} />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-bold text-[var(--text)] group-hover:text-[var(--accent)] truncate transition-colors">
                        {b.title}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">{b.author}</div>
                      {b.fileName && (
                        <div className="text-[10px] text-[var(--success)] truncate mt-0.5 inline-flex items-center gap-1">
                          <Paperclip className="w-2.5 h-2.5" />
                          {b.fileName}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <select
                      value={b.genre}
                      onChange={e => onUpdateBookGenre(b.id, e.target.value)}
                      className="lib-input flex-1 min-w-0 px-2 py-1 text-[11.5px]"
                    >
                      {categories.map(c => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => onDeleteBook(b.id)}
                      className="w-7 h-7 rounded-[8px] inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-red-500/10 cursor-pointer shrink-0"
                      title="Удалить книгу"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map(s => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => onUpdateBookRating(b.id, s)}
                          className={`text-[15px] leading-none cursor-pointer bg-transparent border-0 p-0.5 ${
                            s <= (b.rating || 0) ? 'text-[#f59e0b]' : 'text-[var(--text-muted)] opacity-40'
                          }`}
                        >
                          ★
                        </button>
                      ))}
                    </div>
                    <span
                      className="text-[11px] font-bold tabular-nums"
                      style={{ color: b.progress >= 100 ? 'var(--success)' : 'var(--text-muted)' }}
                    >
                      {b.progress >= 100 && b.finishedAt
                        ? `Прочитано · ${new Date(b.finishedAt).toLocaleDateString('ru-RU', {
                            day: 'numeric',
                            month: 'short',
                          })}`
                        : `${Math.min(100, Number(b.progress) || 0)}%`}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </ModalShell>
  );
};

/* Add Book Modal */
export const AddBookModal: React.FC<{
  open: boolean;
  onClose: () => void;
  categories: string[];
  activeCategory: string;
  initialTitle?: string;
  driveConnected?: boolean;
  onAddBook: (book: Book, file?: File) => void;
}> = ({ open, onClose, categories, activeCategory, initialTitle = '', driveConnected = false, onAddBook }) => {
  const [title, setTitle] = useState(initialTitle);
  const [author, setAuthor] = useState('');
  const [genre, setGenre] = useState(activeCategory);
  const [desc, setDesc] = useState('');
  const [gradient, setGradient] = useState(COVER_GRADIENTS[0]);
  const [file, setFile] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setTitle(initialTitle);
      setAuthor('');
      setDesc('');
      setFile(null);
      setGradient(COVER_GRADIENTS[0]);
      setGenre(categories.includes(activeCategory) ? activeCategory : categories[0] || activeCategory);
    }
  }, [open, initialTitle, activeCategory, categories]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !author.trim()) return;
    const id = `cb_${Date.now()}`;
    if (file) {
      await saveFileToDB(id, file);
    }
    onAddBook(
      {
        id,
        title: title.trim(),
        author: author.trim(),
        genre: genre || activeCategory,
        rating: 5,
        progress: 0,
        gradient,
        desc: desc.trim(),
        fileName: file?.name || null,
      },
      file || undefined
    );
    setTitle('');
    setAuthor('');
    setDesc('');
    setFile(null);
    onClose();
  };

  return (
    <ModalShell open={open} onClose={onClose} maxWidthClass="max-w-[440px]">
      <h3 className="text-[17px] font-bold text-[var(--text)] m-0 mb-4">Добавить книгу</h3>
      <form onSubmit={e => void handleSubmit(e)} className="flex flex-col gap-3">
        <div>
          <label className="block text-[12px] font-semibold text-[var(--text-muted)] mb-1">Название *</label>
          <input value={title} onChange={e => setTitle(e.target.value)} required className="lib-input w-full px-3 py-2" />
        </div>
        <div>
          <label className="block text-[12px] font-semibold text-[var(--text-muted)] mb-1">Автор *</label>
          <input value={author} onChange={e => setAuthor(e.target.value)} required className="lib-input w-full px-3 py-2" />
        </div>
        <div>
          <label className="block text-[12px] font-semibold text-[var(--text-muted)] mb-1">Категория</label>
          <select value={genre} onChange={e => setGenre(e.target.value)} className="lib-input w-full px-3 py-2">
            {categories.map(c => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[12px] font-semibold text-[var(--text-muted)] mb-1">Краткое описание</label>
          <textarea
            value={desc}
            onChange={e => setDesc(e.target.value)}
            className="lib-input w-full px-3 py-2 min-h-[70px] resize-y"
          />
        </div>
        <div>
          <label className="block text-[12px] font-semibold text-[var(--text-muted)] mb-1">Файл книги (необязательно)</label>
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.epub,.txt,.md,.fb2,.html,.htm,.xml,.json,.csv,.rtf"
            hidden
            onChange={e => setFile(e.target.files?.[0] || null)}
          />
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] text-[12px] font-semibold text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Выбрать файл
            </button>
            <span className="text-[12px] text-[var(--text-muted)] truncate max-w-[200px]">
              {file
                ? `${file.name}${driveConnected ? ' (загрузится на Диск)' : ''}`
                : 'Файл не выбран'}
            </span>
          </div>
        </div>
        <div>
          <label className="block text-[12px] font-semibold text-[var(--text-muted)] mb-1.5">Цвет обложки</label>
          <div className="flex gap-2 flex-wrap">
            {COVER_GRADIENTS.map(g => (
              <button
                key={g}
                type="button"
                onClick={() => setGradient(g)}
                className={`w-7 h-7 rounded-[10px] border-2 cursor-pointer transition-transform ${
                  gradient === g ? 'border-[var(--text)] scale-110' : 'border-transparent'
                }`}
                style={{ background: g }}
              />
            ))}
          </div>
        </div>
        <button
          type="submit"
          className="mt-2 py-2.5 px-4 rounded-[12px] bg-[var(--accent)] text-[var(--accent-fg)] text-[13px] font-semibold hover:bg-[var(--accent-hover)] cursor-pointer"
        >
          + Сохранить книгу
        </button>
      </form>
    </ModalShell>
  );
};

/* In-Progress Picker Modal */
export const InProgressModal: React.FC<{
  open: boolean;
  onClose: () => void;
  books: Book[];
  inProgressIds: string[];
  onToggleInProgress: (bookId: string) => void;
}> = ({ open, onClose, books, inProgressIds, onToggleInProgress }) => (
  <ModalShell open={open} onClose={onClose} maxWidthClass="max-w-[420px]">
    <h3 className="text-[17px] font-bold text-[var(--text)] m-0 mb-1">Книги «В процессе»</h3>
    <p className="text-[12px] text-[var(--text-muted)] m-0 mb-3">
      Отметьте книги — последняя открытая всегда будет первой
    </p>
    <ul className="list-none m-0 p-0 flex flex-col gap-1.5 max-h-[300px] overflow-y-auto">
      {books
        .filter(b => b.progress < 100 || inProgressIds.includes(b.id))
        .map(b => {
          const active = inProgressIds.includes(b.id);
          return (
            <li
              key={b.id}
              onClick={() => onToggleInProgress(b.id)}
              className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-[12px] text-[13px] font-semibold cursor-pointer transition-colors ${
                active
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'bg-[var(--surface-subtle)] text-[var(--text)] hover:bg-[var(--surface-hover)]'
              }`}
            >
              <span className="truncate">{b.title}</span>
              {active ? <Check className="w-4 h-4 shrink-0" /> : <Plus className="w-4 h-4 shrink-0 opacity-60" />}
            </li>
          );
        })}
    </ul>
  </ModalShell>
);

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 КБ';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
  return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
}

/* Google Drive Cloud Files Manager Modal */
export const CloudFilesModal: React.FC<{
  open: boolean;
  onClose: () => void;
  files: DriveCloudFileMeta[];
  loading: boolean;
  error: string;
  books: Book[];
  localCacheStats?: { count: number; totalBytes: number };
  cleanupBusy?: boolean;
  cleanupNotice?: string;
  onRefresh: () => void;
  onCleanupNow?: () => void;
  onRequestDelete: (file: DriveCloudFileMeta) => void;
}> = ({
  open,
  onClose,
  files,
  loading,
  error,
  books,
  localCacheStats,
  cleanupBusy = false,
  cleanupNotice = '',
  onRefresh,
  onCleanupNow,
  onRequestDelete,
}) => {
  const totalBytes = files.reduce((sum, f) => sum + (Number(f.size) || 0), 0);
  const activeDriveIds = new Set(books.map(b => b.driveFileId).filter(Boolean));
  const staleCount = files.filter(f => !activeDriveIds.has(f.id)).length;

  return (
    <ModalShell open={open} onClose={onClose} maxWidthClass="max-w-[580px]">
      <div className="flex items-start justify-between gap-3 pr-8 flex-wrap">
        <div>
          <h3 className="text-[17px] font-bold text-[var(--text)] m-0 inline-flex items-center gap-2">
            <HardDrive className="w-4.5 h-4.5 text-[var(--accent)]" />
            Файлы и кэш
          </h3>
          <p className="text-[12px] text-[var(--text-muted)] m-0 mt-1 tabular-nums">
            Диск: {files.length} файл. · {formatBytes(totalBytes)}
            {staleCount > 0 ? ` (${staleCount} неактуал.)` : ''}
            {localCacheStats && (
              <>
                <span className="mx-1.5" aria-hidden="true">
                  ·
                </span>
                Кэш браузера: {localCacheStats.count} файл. · {formatBytes(localCacheStats.totalBytes)}
              </>
            )}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {onCleanupNow && (
            <button
              type="button"
              onClick={onCleanupNow}
              disabled={loading || cleanupBusy}
              className="px-2.5 py-1.5 rounded-[10px] text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] transition-colors disabled:opacity-50"
            >
              {cleanupBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              Очистить
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading || cleanupBusy}
            className="lib-btn-subtle px-2.5 py-1.5 rounded-[10px] text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Обновить
          </button>
        </div>
      </div>

      {cleanupNotice && (
        <div className="mt-3 text-[12px] font-medium text-[var(--success)] bg-[var(--success-soft)] rounded-[10px] px-3 py-2">
          {cleanupNotice}
        </div>
      )}

      {error && (
        <div className="mt-3 text-[12px] text-[var(--danger)] bg-red-500/10 rounded-[10px] px-3 py-2">
          {error}
        </div>
      )}

      <div className="mt-4 flex flex-col divide-y divide-[var(--border)] max-h-[340px] overflow-y-auto pr-1">
        {loading && files.length === 0 ? (
          <div className="py-10 flex items-center justify-center gap-2 text-[12.5px] text-[var(--text-muted)]">
            <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
            Загрузка списка файлов...
          </div>
        ) : files.length === 0 ? (
          <div className="py-10 text-center text-[12.5px] text-[var(--text-muted)]">
            На Google Диске пока нет загруженных файлов книг
          </div>
        ) : (
          files.map(f => {
            const linkedBook = books.find(b => b.driveFileId === f.id);
            const dateStr = f.modifiedTime
              ? new Date(f.modifiedTime).toLocaleDateString('ru-RU', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })
              : '';
            return (
              <div key={f.id} className="flex items-center gap-3 py-2.5 first:pt-1 last:pb-1">
                <div className="flex-1 min-w-0">
                  <div className="text-[12.5px] font-semibold text-[var(--text)] truncate">
                    {f.name}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5 tabular-nums">
                    <span className={linkedBook ? '' : 'text-[var(--warning)]'}>
                      {linkedBook ? linkedBook.title : 'Неактуальный файл (не привязан)'}
                    </span>
                    <span className="mx-1.5" aria-hidden="true">
                      ·
                    </span>
                    {formatBytes(Number(f.size) || 0)}
                    {dateStr && (
                      <>
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        {dateStr}
                      </>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRequestDelete(f)}
                  className="w-8 h-8 rounded-[9px] text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                  title="Удалить файл с Google Диска"
                  aria-label={`Удалить «${f.name}»`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </ModalShell>
  );
};
