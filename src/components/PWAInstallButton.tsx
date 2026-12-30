import React, { useEffect, useState } from 'react';
import { MonitorDown, MoreVertical, PlusSquare, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall, type InstallPlatform } from '../lib/usePWAInstall';

const PLATFORM_TABS: Array<{ id: InstallPlatform; label: string }> = [
  { id: 'ios', label: 'iPhone / iPad' },
  { id: 'android', label: 'Android' },
  { id: 'desktop', label: 'ПК' },
];

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, platform, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<InstallPlatform>(
    platform === 'macos-safari' ? 'desktop' : platform
  );

  useEffect(() => {
    setActiveTab(platform === 'macos-safari' ? 'desktop' : platform);
  }, [platform]);

  useEffect(() => {
    if (!guideOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setGuideOpen(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [guideOpen]);

  // Hide when already launched as an installed standalone app
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className="smooth-press w-9 h-9 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--accent)] hover:border-[var(--accent)]/40 hover:bg-[var(--accent-soft)] inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors"
        title="Установить приложение Arbor"
        aria-label="Установить приложение Arbor"
      >
        <MonitorDown className="w-4 h-4" strokeWidth={1.85} />
      </button>

      {guideOpen && (
        <div
          className="fixed inset-0 z-[1050] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-modal-backdrop"
          onClick={e => {
            if (e.target === e.currentTarget) setGuideOpen(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Установить Arbor"
        >
          <div
            className="animate-modal-panel relative w-full max-w-[400px] rounded-[20px] border border-[var(--border-strong)] p-5 shadow-2xl flex flex-col gap-4"
            style={{ background: 'var(--modal-bg)' }}
          >
            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="absolute right-3.5 top-3.5 w-8 h-8 rounded-[9px] bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] text-[var(--text-muted)] hover:text-[var(--text)] inline-flex items-center justify-center cursor-pointer transition-colors"
              aria-label="Закрыть"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Brand Header with user's Arbor logo */}
            <div className="flex items-center gap-3.5 pr-8">
              <img
                src="/pwa-192x192.png"
                alt="Логотип Arbor"
                className="w-14 h-14 rounded-[14px] shadow-md shrink-0 border border-[var(--border)]"
              />
              <div className="min-w-0">
                <h3 className="font-serif-book text-[19px] font-bold text-[var(--text)] m-0 leading-tight">
                  Установить Arbor
                </h3>
                <p className="text-[12px] text-[var(--text-muted)] m-0 mt-0.5 leading-snug">
                  Отдельное окно, иконка на экране и работа без интернета
                </p>
              </div>
            </div>

            {/* Direct install CTA when supported by Chromium */}
            {isInstallable && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await install();
                  if (ok) setGuideOpen(false);
                }}
                className="smooth-press w-full py-2.5 px-4 rounded-[12px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <MonitorDown className="w-4 h-4" />
                Установить сейчас
              </button>
            )}

            {/* Platform Switcher */}
            <div
              className="grid grid-cols-3 gap-1 p-1 rounded-[11px] bg-[var(--surface-subtle)]"
              role="tablist"
              aria-label="Выбор устройства"
            >
              {PLATFORM_TABS.map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-1.5 px-1.5 rounded-[8px] text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap truncate ${
                    activeTab === tab.id
                      ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Step-by-step instructions */}
            {activeTab === 'ios' && (
              <ol className="m-0 pl-0 list-none flex flex-col gap-2.5 text-[12.5px] text-[var(--text)] leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-[7px] bg-[var(--accent-soft)] text-[var(--accent)] inline-flex items-center justify-center shrink-0 mt-0.5">
                    <Share className="w-3.5 h-3.5" />
                  </span>
                  <span>
                    Откройте Arbor в <strong>Safari</strong> и нажмите кнопку <strong>«Поделиться»</strong> внизу экрана (на iPad — вверху справа).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-[7px] bg-[var(--accent-soft)] text-[var(--accent)] inline-flex items-center justify-center shrink-0 mt-0.5">
                    <PlusSquare className="w-3.5 h-3.5" />
                  </span>
                  <span>
                    Прокрутите меню и выберите <strong>«На экран „Домой“»</strong>, затем нажмите <strong>«Добавить»</strong>.
                  </span>
                </li>
              </ol>
            )}

            {activeTab === 'android' && (
              <ol className="m-0 pl-0 list-none flex flex-col gap-2.5 text-[12.5px] text-[var(--text)] leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-[7px] bg-[var(--accent-soft)] text-[var(--accent)] inline-flex items-center justify-center shrink-0 mt-0.5">
                    <MoreVertical className="w-3.5 h-3.5" />
                  </span>
                  <span>
                    В <strong>Chrome</strong> нажмите меню <strong>⋮</strong> в правом верхнем углу браузера.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-[7px] bg-[var(--accent-soft)] text-[var(--accent)] inline-flex items-center justify-center shrink-0 mt-0.5">
                    <Smartphone className="w-3.5 h-3.5" />
                  </span>
                  <span>
                    Выберите <strong>«Установить приложение»</strong> или <strong>«Добавить на главный экран»</strong> и подтвердите.
                  </span>
                </li>
              </ol>
            )}

            {activeTab === 'desktop' && (
              <ol className="m-0 pl-0 list-none flex flex-col gap-2.5 text-[12.5px] text-[var(--text)] leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-[7px] bg-[var(--accent-soft)] text-[var(--accent)] inline-flex items-center justify-center shrink-0 mt-0.5">
                    <MonitorDown className="w-3.5 h-3.5" />
                  </span>
                  <span>
                    <strong>Chrome / Edge / Яндекс:</strong> нажмите иконку установки в правой части адресной строки и подтвердите <strong>«Установить»</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-[7px] bg-[var(--accent-soft)] text-[var(--accent)] inline-flex items-center justify-center shrink-0 mt-0.5">
                    <Share className="w-3.5 h-3.5" />
                  </span>
                  <span>
                    <strong>Safari (macOS):</strong> нажмите <strong>«Файл» → «Добавить в Dock…»</strong>.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="w-full py-2 rounded-[11px] bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] border border-[var(--border)] text-[12.5px] font-semibold text-[var(--text)] cursor-pointer transition-colors"
            >
              Понятно
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      className="fixed bottom-4 left-4 z-[900] inline-flex items-center gap-2 rounded-[11px] border border-[var(--warning)]/40 px-3 py-1.5 text-[12px] font-semibold shadow-lg animate-page-enter"
      style={{ background: 'var(--modal-bg)', color: 'var(--warning)' }}
      role="status"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Нет сети — доступен офлайн-режим</span>
    </div>
  );
};
