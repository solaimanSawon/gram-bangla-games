import type Phaser from 'phaser';
import { useEffect, useRef, useState } from 'react';

interface PhaserStageModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function PhaserStageModal({ isOpen, onClose }: PhaserStageModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isLoadingEngine, setIsLoadingEngine] = useState(false);

  useEffect(() => {
    if (!isOpen || !containerRef.current) {
      return;
    }

    let cancelled = false;
    let game: Phaser.Game | undefined;
    setIsLoadingEngine(true);

    void import('../phaser/createPreviewGame').then(({ createPreviewGame }) => {
      if (cancelled || !containerRef.current) {
        return;
      }
      game = createPreviewGame(containerRef.current);
      setIsLoadingEngine(false);
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      cancelled = true;
      window.removeEventListener('keydown', handleKeyDown);
      game?.destroy(true);
    };
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-paddy-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="phaser-stage-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl overflow-hidden rounded-3xl border border-cream-200 bg-cream-50 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-cream-200 bg-white px-5 py-4">
          <div>
            <h3
              id="phaser-stage-title"
              className="font-display text-lg font-extrabold text-paddy-950 sm:text-xl"
            >
              সাত চারা (Seven Stones) — Phaser 3 প্রিভিউ স্টেজ
            </h3>
            <p className="text-xs text-soil-500">
              Phase 1 ফাউন্ডেশন যাচাই: গেম ইঞ্জিন প্রস্তুত, মূল গেমপ্লে Phase 2-এ যুক্ত হবে
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-cream-200 bg-cream-50 text-lg font-bold text-soil-700 transition hover:bg-terracotta-100 hover:text-terracotta-700"
            aria-label="বন্ধ করুন"
          >
            ×
          </button>
        </div>

        <div className="p-4 sm:p-6">
          <div className="relative overflow-hidden rounded-2xl border-2 border-paddy-200 bg-marigold-100 shadow-inner">
            {isLoadingEngine && (
              <div className="absolute inset-0 flex items-center justify-center bg-marigold-100/90 text-sm font-semibold text-paddy-900">
                Phaser 3 ইঞ্জিন লোড হচ্ছে...
              </div>
            )}
            <div ref={containerRef} className="aspect-video w-full" />
          </div>

          <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-paddy-200/70 bg-paddy-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs leading-relaxed text-paddy-900 sm:text-sm">
              <strong>Phase 1 নোট:</strong> এই স্টেজটি প্রমাণ করে React + TypeScript + Phaser 3 সঠিকভাবে লোড ও রিসাইজ হচ্ছে। বল ছোড়া, ফিজিক্স এবং স্কোরিং Phase 2-এ বাস্তবায়িত হবে।
            </p>
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 cursor-pointer rounded-xl bg-paddy-800 px-4 py-2 text-sm font-bold text-white transition hover:bg-paddy-900"
            >
              হোমপেজে ফিরুন
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
