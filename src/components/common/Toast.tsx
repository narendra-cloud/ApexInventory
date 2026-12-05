import React, { useState, useEffect } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface ToastMessage {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
}

// Global emitter
type Listener = (msg: ToastMessage) => void;
const listeners: Listener[] = [];

export const showToast = (title: string, type: ToastType = 'success', message?: string) => {
  const id = Math.random().toString(36).substring(2, 9);
  listeners.forEach(fn => fn({ id, type, title, message }));
};

export const ToastContainer: React.FC = () => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const handleNewToast = (msg: ToastMessage) => {
      setToasts(prev => [...prev, msg]);
      setTimeout(() => {
        setToasts(prev => prev.filter(t => t.id !== msg.id));
      }, 4000);
    };

    listeners.push(handleNewToast);
    return () => {
      const idx = listeners.indexOf(handleNewToast);
      if (idx !== -1) listeners.splice(idx, 1);
    };
  }, []);

  const removeToast = (id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 pointer-events-none max-w-sm w-full px-4 sm:px-0">
      {toasts.map(toast => {
        const icon =
          toast.type === 'success' ? (
            <CheckCircle2 className="h-5 w-5 text-[#2E5918] shrink-0" />
          ) : toast.type === 'error' ? (
            <AlertCircle className="h-5 w-5 text-[#9E3535] shrink-0" />
          ) : toast.type === 'warning' ? (
            <AlertCircle className="h-5 w-5 text-[#8F5808] shrink-0" />
          ) : (
            <Info className="h-5 w-5 text-[#464F82] shrink-0" />
          );

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-start gap-3 rounded-xl border border-[#E5E9DF] bg-white/95 p-4 shadow-lg backdrop-blur transition-all animate-in slide-in-from-bottom-2"
          >
            {icon}
            <div className="flex-1 min-w-0">
              <h4 className="text-sm font-semibold text-[#242820] leading-tight">
                {toast.title}
              </h4>
              {toast.message && (
                <p className="mt-1 text-xs text-[#596054] line-clamp-2">
                  {toast.message}
                </p>
              )}
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => removeToast(toast.id)}
              className="text-[#596054] hover:text-[#242820] p-0.5 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
