import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  maxWidthClass?: string;
  closeDisabled?: boolean;
  children: ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  maxWidthClass = 'max-w-lg',
  closeDisabled = false,
  children,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !closeDisabled) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose, closeDisabled]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <div
        className="fixed inset-0 bg-[#0A2540]/45 backdrop-blur-[2px] transition-opacity"
        onClick={() => {
          if (!closeDisabled) onClose();
        }}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={title ?? 'Thông báo'}
        className={`relative z-10 w-full ${maxWidthClass} stripe-card-elevated overflow-hidden bg-white`}
      >
        {!closeDisabled && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="absolute right-4 top-4 rounded-lg p-1.5 text-[#697386] transition hover:bg-[#EFF3F9] hover:text-[#0A2540] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        )}

        {children}
      </div>
    </div>
  );
}
