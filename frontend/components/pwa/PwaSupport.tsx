'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Share, X } from 'lucide-react';
import VaniLogo from '@/components/brand/VaniLogo';
import { useVisualViewport } from '@/hooks/useVisualViewport';
import { cn } from '@/lib/utils';
import { SPRING } from '@/lib/motion';

const DISMISS_KEY = 'vani-ios-install-dismissed';

function isIosSafariBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  const isIos =
    /iP(hone|ad|od)/i.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  const isSafari =
    /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA/i.test(ua);
  return isSafari;
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true
  );
}

/**
 * Registers the lightweight static-asset service worker in production and
 * shows a one-time dismissible install banner on iOS Safari (outside standalone mode).
 */
export function PwaSupport() {
  const [showPrompt, setShowPrompt] = useState(false);
  const { keyboardInset } = useVisualViewport();

  useEffect(() => {
    if (
      process.env.NODE_ENV !== 'production' ||
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator)
    ) {
      return;
    }
    const { protocol, hostname } = window.location;
    if (
      protocol.startsWith('capacitor') ||
      hostname === 'localhost' ||
      hostname === '127.0.0.1'
    ) {
      return;
    }
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      /* non-fatal — app works cleanly without SW */
    });
  }, []);

  useEffect(() => {
    if (!isIosSafariBrowser() || isStandaloneMode()) return;
    try {
      if (window.localStorage.getItem(DISMISS_KEY) === '1') return;
    } catch {
      return;
    }
    const timer = window.setTimeout(() => {
      if (!isStandaloneMode()) setShowPrompt(true);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  const dismiss = useCallback(() => {
    setShowPrompt(false);
    try {
      window.localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* ignore storage quota/privacy errors */
    }
  }, []);

  const visible = showPrompt && keyboardInset < 80;

  return (
    <AnimatePresence>
      {visible ? (
        <motion.aside
          key="ios-install-prompt"
          role="dialog"
          aria-label="Install VANI AI App"
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.98 }}
          transition={SPRING.snappy}
          className={cn(
            'fixed inset-x-3 z-[88] mx-auto max-w-md md:hidden',
            'bottom-[calc(max(0.75rem,env(safe-area-inset-bottom,0px))+7.25rem)]'
          )}
        >
          <div
            className={cn(
              'flex items-center gap-3 rounded-[20px] px-3.5 py-3',
              'border border-border/80 bg-surface-elevated/95',
              'shadow-[0_12px_36px_rgba(0,0,0,0.4)]',
              'backdrop-blur-[22px] backdrop-saturate-[1.6]'
            )}
          >
            <VaniLogo size="md" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold tracking-[-0.018em] text-foreground">
                Install VANI AI App
              </p>
              <p className="mt-0.5 text-caption leading-snug text-text-secondary">
                Tap{' '}
                <Share
                  size={12}
                  strokeWidth={2}
                  className="mx-0.5 -mt-0.5 inline text-accent"
                  aria-hidden
                />{' '}
                <span className="font-medium text-foreground">Share</span> →{' '}
                <span className="font-medium text-foreground">Add to Home Screen</span>{' '}
                for full-screen native experience.
              </p>
            </div>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss install prompt"
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
                'text-text-tertiary transition-colors hover:bg-surface-hover hover:text-foreground',
                'touch-manipulation'
              )}
            >
              <X size={16} strokeWidth={2} />
            </button>
          </div>
        </motion.aside>
      ) : null}
    </AnimatePresence>
  );
}

export default PwaSupport;
