import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Непредвиденная ошибка' };
  }

  componentDidCatch(error: Error) {
    console.error('App ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg)] text-[var(--text)]">
          <div className="lib-card max-w-[420px] w-full p-6 text-center flex flex-col gap-3">
            <h2 className="text-[17px] font-bold m-0">Что-то пошло не так</h2>
            <p className="text-[12.5px] text-[var(--text-muted)] m-0 break-words">
              Попробуйте обновить страницу. Локальные данные библиотеки сохранены.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-1 px-4 py-2 rounded-[11px] bg-[var(--accent)] text-[var(--accent-fg)] text-[13px] font-semibold cursor-pointer"
            >
              Обновить страницу
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
