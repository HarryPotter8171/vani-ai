'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Camera,
  Check,
  FlaskConical,
  Globe,
  ImageIcon,
  LayoutTemplate,
  Plus,
  Upload,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { DROPDOWN_MOTION, EASE, SPRING } from '@/lib/motion';
import { useIsDesktop } from '@/hooks/useMediaQuery';

export interface ComposerPlusMenuProps {
  disabled?: boolean;
  webSearchEnabled?: boolean;
  deepResearchEnabled?: boolean;
  onUpload: () => void;
  onCamera: () => void;
  onImage: () => void;
  onCanvas?: () => void;
  onToggleWebSearch?: (value: boolean) => void;
  onToggleDeepResearch?: (value: boolean) => void;
  /** @deprecated Voice lives on the composer mic — ignored. */
  onVoice?: () => void;
}

type MenuItem = {
  id: string;
  label: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
  onSelect: () => void;
  active?: boolean;
};

export default function ComposerPlusMenu({
  disabled,
  webSearchEnabled = false,
  deepResearchEnabled = false,
  onUpload,
  onCamera,
  onImage,
  onCanvas,
  onToggleWebSearch,
  onToggleDeepResearch,
}: ComposerPlusMenuProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const isDesktop = useIsDesktop();

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (!isDesktop) return;
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, isDesktop]);

  const closeAnd = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  const uploadItems: MenuItem[] = [
    {
      id: 'upload',
      label: 'Upload',
      icon: Upload,
      onSelect: closeAnd(onUpload),
    },
    {
      id: 'camera',
      label: 'Camera',
      icon: Camera,
      onSelect: closeAnd(onCamera),
    },
    {
      id: 'image',
      label: 'Image',
      icon: ImageIcon,
      onSelect: closeAnd(onImage),
    },
  ];

  const toolItems: MenuItem[] = [
    ...(onCanvas
      ? [
          {
            id: 'canvas',
            label: 'Canvas',
            icon: LayoutTemplate,
            onSelect: closeAnd(onCanvas),
          } satisfies MenuItem,
        ]
      : []),
    ...(onToggleDeepResearch
      ? [
          {
            id: 'deep-research',
            label: 'Deep Research',
            icon: FlaskConical,
            active: deepResearchEnabled,
            onSelect: closeAnd(() => onToggleDeepResearch(!deepResearchEnabled)),
          } satisfies MenuItem,
        ]
      : []),
    ...(onToggleWebSearch
      ? [
          {
            id: 'web-search',
            label: 'Web Search',
            icon: Globe,
            active: webSearchEnabled,
            onSelect: closeAnd(() => onToggleWebSearch(!webSearchEnabled)),
          } satisfies MenuItem,
        ]
      : []),
  ];

  const sections = [uploadItems, toolItems].filter((s) => s.length > 0);
  const allItems = [...uploadItems, ...toolItems];
  const hasActiveTool = webSearchEnabled || deepResearchEnabled;

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'hover-lift flex h-8 w-8 items-center justify-center rounded-full max-md:h-10 max-md:w-10',
          'transition-all duration-normal ease-out touch-manipulation',
          open || hasActiveTool
            ? 'bg-surface-hover text-foreground'
            : 'text-muted-foreground/70 hover:bg-surface-hover hover:text-foreground',
          'disabled:cursor-not-allowed disabled:opacity-40'
        )}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Add attachments and tools"
        data-testid="composer-plus-menu"
      >
        <Plus
          size={19}
          strokeWidth={1.75}
          className={cn('transition-transform duration-normal ease-spring md:h-[18px] md:w-[18px]', open && 'rotate-45')}
        />
      </button>

      {isDesktop ? (
        <AnimatePresence>
          {open && (
            <motion.div
              role="menu"
              {...DROPDOWN_MOTION}
              className={cn(
                'absolute bottom-full left-0 z-50 mb-2.5 w-[min(220px,calc(100vw-2rem))] overflow-hidden',
                'rounded-[18px] menu-surface shadow-token-lg'
              )}
            >
              <div className="py-1.5">
                {sections.map((section, sectionIndex) => (
                  <React.Fragment key={sectionIndex}>
                    {sectionIndex > 0 ? (
                      <div className="my-1.5 border-t border-border" />
                    ) : null}
                    {section.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="menuitem"
                          disabled={disabled}
                          onClick={item.onSelect}
                          className={cn(
                            'flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left',
                            'transition-colors duration-fast ease-apple',
                            item.active
                              ? 'bg-accent-muted text-accent'
                              : 'text-foreground hover:bg-surface-hover',
                            'disabled:cursor-not-allowed disabled:opacity-40'
                          )}
                        >
                          <span
                            className={cn(
                              'inline-flex h-7 w-7 items-center justify-center rounded-[10px]',
                              item.active
                                ? 'bg-accent/15 text-accent'
                                : 'bg-surface-hover text-text-secondary'
                            )}
                          >
                            <Icon size={14} strokeWidth={1.75} />
                          </span>
                          <span className="min-w-0 flex-1 text-sm font-medium tracking-[-0.014em]">
                            {item.label}
                          </span>
                          {item.active ? <Check size={14} className="text-accent" /> : null}
                        </button>
                      );
                    })}
                  </React.Fragment>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      ) : mounted ? (
        createPortal(
          <AnimatePresence>
            {open ? (
              <div className="fixed inset-0 z-[260] md:hidden" role="presentation">
                <motion.button
                  type="button"
                  aria-label="Close attachments menu"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: EASE.apple }}
                  className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
                  onClick={() => setOpen(false)}
                />
                <motion.div
                  role="menu"
                  aria-label="Add attachments and tools"
                  initial={{ y: '100%' }}
                  animate={{ y: 0 }}
                  exit={{ y: '100%' }}
                  transition={SPRING.snappy}
                  drag="y"
                  dragConstraints={{ top: 0, bottom: 0 }}
                  dragElastic={{ top: 0.04, bottom: 0.55 }}
                  onDragEnd={(_, info) => {
                    if (info.offset.y > 72 || info.velocity.y > 500) setOpen(false);
                  }}
                  className={cn(
                    'absolute inset-x-0 bottom-0 touch-none',
                    'rounded-t-[24px] border border-border/80 border-b-0',
                    'bg-surface-elevated shadow-[0_-8px_40px_rgba(0,0,0,0.34)]',
                    'pb-[max(1rem,env(safe-area-inset-bottom,0px))]'
                  )}
                >
                  <div className="flex justify-center pt-3 pb-2" aria-hidden>
                    <span className="h-1 w-9 rounded-full bg-foreground/20" />
                  </div>
                  <div className="px-5 pb-3">
                    <p className="text-title font-semibold tracking-[-0.02em] text-foreground">
                      Add to chat
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5 px-4 pb-2">
                    {allItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="menuitem"
                          disabled={disabled}
                          onClick={item.onSelect}
                          className={cn(
                            'flex min-h-[84px] flex-col items-center justify-center gap-2 rounded-[18px] px-2 py-3',
                            'transition-colors duration-150 touch-manipulation',
                            item.active
                              ? 'bg-accent-muted text-accent ring-1 ring-accent/30'
                              : 'bg-surface-hover/75 text-foreground active:bg-surface-hover',
                            'disabled:pointer-events-none disabled:opacity-40'
                          )}
                        >
                          <span
                            className={cn(
                              'flex h-10 w-10 items-center justify-center rounded-full',
                              item.active
                                ? 'bg-accent text-text-on-accent'
                                : 'bg-surface-elevated text-foreground/85'
                            )}
                          >
                            <Icon size={18} strokeWidth={1.75} />
                          </span>
                          <span className="text-center text-caption font-medium leading-tight tracking-[-0.012em]">
                            {item.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              </div>
            ) : null}
          </AnimatePresence>,
          document.body
        )
      ) : null}
    </div>
  );
}

