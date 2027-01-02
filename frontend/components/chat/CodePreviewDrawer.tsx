'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Code2, Copy, Download, Eye, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { EASE, SPRING } from '@/lib/motion';
import { Spinner } from '@/components/ui/Spinner';
import { useToastOptional } from '@/components/ui/Toast';
import type { ArtifactLanguage } from '@/lib/artifacts';

const ArtifactPreview = dynamic(
  () => import('@/components/artifacts/ArtifactPreview'),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center text-muted-foreground">
        <Spinner size={18} />
      </div>
    ),
  }
);

export interface CodePreviewDrawerProps {
  open: boolean;
  onClose: () => void;
  language: string;
  code: string;
}

const PREVIEWABLE_MAP: Record<string, ArtifactLanguage> = {
  html: 'html',
  htm: 'html',
  svg: 'svg',
  jsx: 'jsx',
  tsx: 'tsx',
  react: 'jsx',
  mermaid: 'mermaid',
};

export function mapPreviewLanguage(raw?: string): ArtifactLanguage | null {
  if (!raw) return null;
  return PREVIEWABLE_MAP[raw.toLowerCase()] ?? null;
}

function toDownloadHtml(language: ArtifactLanguage, code: string): string {
  if (language === 'html' && /<html[\s>]/i.test(code)) return code;
  if (language === 'svg') {
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VANI Preview</title><style>body{margin:0;display:grid;place-items:center;min-height:100vh;background:#0c0c0f}</style></head><body>${code}</body></html>`;
  }
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VANI Preview</title></head><body>${code}</body></html>`;
}

export default function CodePreviewDrawer({
  open,
  onClose,
  language,
  code,
}: CodePreviewDrawerProps) {
  const [mounted, setMounted] = useState(false);
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const [copied, setCopied] = useState(false);
  const toast = useToastOptional();
  const artifactLang = mapPreviewLanguage(language) || 'html';

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const handleCopy = () => {
    void navigator.clipboard.writeText(code);
    setCopied(true);
    toast?.toastSuccess('Code copied', { duration: 1800 });
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadHtml = () => {
    const html = toDownloadHtml(artifactLang, code);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vani-preview-${Date.now()}.html`;
    a.click();
    URL.revokeObjectURL(url);
    toast?.toastSuccess('HTML downloaded', { duration: 1800 });
  };

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open ? (
        <div
          className="fixed inset-0 z-[270] flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Live code preview"
        >
          <motion.button
            type="button"
            aria-label="Close preview"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: EASE.apple }}
            onClick={onClose}
            className="absolute inset-0 bg-black/45 backdrop-blur-[3px]"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={SPRING.snappy}
            className={cn(
              'relative z-10 flex h-full w-full flex-col sm:w-[min(56vw,760px)]',
              'border-l border-border bg-surface-elevated/95 backdrop-blur-xl shadow-3'
            )}
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-divider px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))]">
              <div className="flex min-w-0 items-center gap-2">
                <div className="inline-flex rounded-full bg-surface-secondary p-0.5 ring-1 ring-border/70">
                  <button
                    type="button"
                    onClick={() => setTab('preview')}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors',
                      tab === 'preview'
                        ? 'bg-surface-elevated text-foreground shadow-1'
                        : 'text-text-tertiary hover:text-foreground'
                    )}
                  >
                    <Eye size={13} strokeWidth={2} />
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('code')}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors',
                      tab === 'code'
                        ? 'bg-surface-elevated text-foreground shadow-1'
                        : 'text-text-tertiary hover:text-foreground'
                    )}
                  >
                    <Code2 size={13} strokeWidth={2} />
                    Code
                  </button>
                </div>
                <span className="hidden rounded-md bg-surface-secondary px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-text-tertiary sm:inline-flex">
                  {language}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border/80 bg-surface-secondary/70 px-3 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground active:scale-95"
                >
                  {copied ? (
                    <>
                      <Check size={13} strokeWidth={2.5} className="text-emerald-500" />
                      <span className="text-emerald-500">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy size={13} strokeWidth={2} />
                      <span>Copy</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadHtml}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border/80 bg-surface-secondary/70 px-3 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-foreground active:scale-95"
                  aria-label="Download HTML"
                >
                  <Download size={13} strokeWidth={2} />
                  <span className="hidden sm:inline">Download HTML</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close preview panel"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-text-tertiary transition-colors hover:bg-surface-hover hover:text-foreground active:scale-95"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-hidden pb-[env(safe-area-inset-bottom,0px)]">
              {tab === 'preview' ? (
                <ArtifactPreview
                  language={artifactLang}
                  content={code}
                  title="VANI Live Preview"
                  className="h-full w-full"
                />
              ) : (
                <pre className="custom-scrollbar h-full overflow-auto bg-[var(--code-bg)] p-4 font-mono text-[0.8125rem] leading-[1.65] text-[var(--code-text)]">
                  <code>{code}</code>
                </pre>
              )}
            </div>
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
