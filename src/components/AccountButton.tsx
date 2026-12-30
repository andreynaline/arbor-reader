import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  CloudDownload,
  CloudUpload,
  HardDrive,
  Loader2,
  LogOut,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';

const GoogleGLogo: React.FC<{ className?: string }> = ({ className = 'w-4 h-4 shrink-0' }) => (
  <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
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
);

interface AccountButtonProps {
  user: User | null;
  hasDriveToken: boolean;
  authReady: boolean;
  syncing: boolean;
  syncError: string;
  lastModified: string | null;
  hasRemoteFile: boolean;
  hasUnsavedChanges?: boolean;
  autoSyncEnabled?: boolean;
  onToggleAutoSync?: (enabled: boolean) => void;
  autoCleanupEnabled?: boolean;
  onToggleAutoCleanup?: (enabled: boolean) => void;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSaveToDrive: () => Promise<void>;
  onLoadFromDrive: () => Promise<void>;
  onDeleteFromDrive: () => Promise<void>;
  onOpenCloudFiles?: () => void;
}

function formatModTime(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AccountButton: React.FC<AccountButtonProps> = React.memo(({
  user,
  hasDriveToken,
  authReady,
  syncing,
  syncError,
  lastModified,
  hasRemoteFile,
  hasUnsavedChanges = false,
  autoSyncEnabled = true,
  onToggleAutoSync,
  autoCleanupEnabled = true,
  onToggleAutoCleanup,
  onSignIn,
  onSignOut,
  onSaveToDrive,
  onLoadFromDrive,
  onDeleteFromDrive,
  onOpenCloudFiles,
}) => {
  const [open, setOpen] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!authReady) {
    return (
      <div className="hidden sm:inline-flex items-center gap-2 pl-2.5 pr-3 h-9 rounded-full border border-[var(--border)] bg-[var(--surface)] text-[12px] text-[var(--text-muted)] shrink-0">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <button
        type="button"
        onClick={async () => {
          setSigningIn(true);
          try {
            await onSignIn();
          } finally {
            setSigningIn(false);
          }
        }}
        disabled={signingIn}
        className="smooth-press inline-flex items-center justify-center gap-2 h-9 w-9 sm:w-auto sm:px-3 rounded-full border border-[#dadce0] dark:border-[var(--border-strong)] bg-white dark:bg-[var(--surface)] hover:bg-[#f8f9fa] dark:hover:bg-[var(--surface-subtle)] text-[#3c4043] dark:text-[var(--text)] text-[12.5px] font-semibold cursor-pointer shrink-0 shadow-xs disabled:opacity-60"
        title="Подключить личный Google Диск для синхронизации библиотеки"
      >
        {signingIn ? <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" /> : <GoogleGLogo />}
        <span className="hidden sm:inline">Войти с Google</span>
      </button>
    );
  }

  const displayName = user.displayName?.split(' ')[0] || user.email?.split('@')[0] || 'Читатель';
  const initial = (displayName[0] || 'Ч').toUpperCase();
  const modLabel = formatModTime(lastModified);

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className={`smooth-press relative inline-flex items-center gap-2 h-9 pl-1 pr-1 sm:pr-3 rounded-full border bg-[var(--surface)] hover:bg-[var(--surface-subtle)] text-[13px] font-semibold cursor-pointer ${
          hasDriveToken ? 'border-[var(--border)]' : 'border-amber-400/60'
        }`}
        title={
          hasUnsavedChanges
            ? `${user.email || displayName} — есть несохранённые изменения`
            : user.email || displayName
        }
      >
        {user.photoURL ? (
          <img
            src={user.photoURL}
            alt=""
            className="w-7 h-7 rounded-full object-cover shrink-0"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span
            className="w-7 h-7 rounded-full text-white text-[12px] font-bold inline-flex items-center justify-center shrink-0"
            style={{ background: 'linear-gradient(135deg, #1f4e3d, #35705a)' }}
          >
            {initial}
          </span>
        )}
        <span className="hidden sm:inline max-w-[100px] truncate">{displayName}</span>
        {hasDriveToken && hasUnsavedChanges && (
          <span
            className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-[var(--surface)]"
            aria-label="Есть несохранённые изменения"
          />
        )}
      </button>

      {open && (
        <div
          className="absolute right-0 top-[44px] z-[85] w-[268px] max-w-[calc(100vw-24px)] rounded-[18px] border border-[var(--border-strong)] shadow-2xl p-3 flex flex-col gap-2 animate-popover"
          style={{ background: 'var(--modal-bg)' }}
        >
          <div className="flex items-center gap-2.5 px-1 pb-2 border-b border-[var(--border)]">
            <Cloud className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] font-bold text-[var(--text)] truncate">
                Google Диск
              </div>
              {user.email && (
                <div className="text-[11px] text-[var(--text-muted)] truncate">{user.email}</div>
              )}
              {modLabel && (
                <div className="text-[10.5px] text-[var(--text-muted)] mt-0.5">
                  Обновлено: {modLabel}
                </div>
              )}
            </div>
          </div>

          {syncError && (
            <div className="text-[11px] text-[var(--danger)] bg-red-500/10 rounded-[10px] px-2.5 py-1.5 break-words">
              {syncError}
            </div>
          )}

          {!hasDriveToken ? (
            <button
              type="button"
              onClick={async () => {
                setSigningIn(true);
                try {
                  await onSignIn();
                } finally {
                  setSigningIn(false);
                }
              }}
              disabled={signingIn}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-[11px] border border-[#dadce0] dark:border-[var(--border-strong)] bg-white dark:bg-[var(--surface-subtle)] hover:bg-[#f8f9fa] text-[#3c4043] dark:text-[var(--text)] text-[12px] font-semibold cursor-pointer disabled:opacity-60"
            >
              {signingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <GoogleGLogo />}
              Подключить Google Диск
            </button>
          ) : (
            <div className="flex flex-col gap-1.5">
              {onToggleAutoSync && (
                <button
                  type="button"
                  onClick={() => onToggleAutoSync(!autoSyncEnabled)}
                  role="switch"
                  aria-checked={autoSyncEnabled}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] text-[12px] font-semibold text-[var(--text)] cursor-pointer transition-colors"
                >
                  <span>Автосохранение</span>
                  <span
                    className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center ${
                      autoSyncEnabled ? 'bg-[var(--success)] justify-end' : 'bg-[var(--border-strong)] justify-start'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-white shadow-xs" />
                  </span>
                </button>
              )}

              {onToggleAutoCleanup && (
                <button
                  type="button"
                  onClick={() => onToggleAutoCleanup(!autoCleanupEnabled)}
                  role="switch"
                  aria-checked={autoCleanupEnabled}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[10px] bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] text-[12px] font-semibold text-[var(--text)] cursor-pointer transition-colors"
                >
                  <span>Автоочистка кэша</span>
                  <span
                    className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center ${
                      autoCleanupEnabled ? 'bg-[var(--success)] justify-end' : 'bg-[var(--border-strong)] justify-start'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-white shadow-xs" />
                  </span>
                </button>
              )}

              {hasUnsavedChanges && (
                <div className="text-[11px] font-semibold text-[var(--warning)] bg-[var(--warning-soft)] rounded-[10px] px-2.5 py-1.5">
                  {syncing
                    ? 'Сохраняем изменения на Google Диск...'
                    : autoSyncEnabled
                      ? 'Есть изменения — сохранятся автоматически через пару секунд'
                      : 'Есть несохранённые изменения — сохраните копию на Диск'}
                </div>
              )}

              <button
                type="button"
                onClick={async () => {
                  setOpen(false);
                  await onSaveToDrive();
                }}
                disabled={syncing}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[10px] bg-[var(--accent-soft)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] text-[12px] font-semibold text-[var(--accent)] cursor-pointer transition-colors disabled:opacity-50"
              >
                {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CloudUpload className="w-3.5 h-3.5" />}
                {syncing ? 'Сохранение...' : 'Сохранить сейчас'}
              </button>

              {onOpenCloudFiles && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenCloudFiles();
                  }}
                  disabled={syncing}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[10px] bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] text-[12px] font-semibold text-[var(--text)] cursor-pointer disabled:opacity-50"
                >
                  <HardDrive className="w-3.5 h-3.5" />
                  Файлы в облаке
                </button>
              )}

              {hasRemoteFile && (
                <>
                  <button
                    type="button"
                    onClick={async () => {
                      setOpen(false);
                      await onLoadFromDrive();
                    }}
                    disabled={syncing}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[10px] bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] text-[12px] font-semibold text-[var(--text)] cursor-pointer disabled:opacity-50"
                  >
                    <CloudDownload className="w-3.5 h-3.5" />
                    Загрузить с Google Диска
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      setOpen(false);
                      await onDeleteFromDrive();
                    }}
                    disabled={syncing}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[10px] hover:bg-red-500/10 text-[12px] font-semibold text-[var(--danger)] cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Удалить копию с Диска
                  </button>
                </>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={async () => {
              setOpen(false);
              await onSignOut();
            }}
            className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[10px] border-t border-[var(--border)] pt-2.5 text-[12px] font-semibold text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Выйти
          </button>
        </div>
      )}
    </div>
  );
});
