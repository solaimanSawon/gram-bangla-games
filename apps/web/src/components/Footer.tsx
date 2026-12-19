import { APP_META } from '@gram-bangla/shared';

export function Footer() {
  return (
    <footer className="border-t border-cream-200 bg-paddy-950 text-paddy-100">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-center sm:flex-row sm:px-6 sm:text-left">
        <div>
          <p className="font-display text-lg font-bold text-white">
            {APP_META.brandBn} • {APP_META.brandEn}
          </p>
          <p className="mt-1 text-xs text-paddy-200/80">
            বাংলাদেশের ঐতিহ্যবাহী গ্রামীণ খেলার ডিজিটাল সংরক্ষণ ও আনন্দ
          </p>
        </div>

        <div className="text-xs text-paddy-200/80">
          <p>Phase 1: Project Foundation (v{APP_META.version})</p>
          <p className="mt-0.5 text-marigold-400">সবুজ বাংলা • উষ্ণ স্মৃতি</p>
        </div>
      </div>
    </footer>
  );
}
