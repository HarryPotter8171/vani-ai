'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Briefcase,
  Check,
  ChevronDown,
  Code2,
  GraduationCap,
  Laugh,
  Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { DROPDOWN_MOTION, EASE, SPRING } from '@/lib/motion';
import { useIsDesktop } from '@/hooks/useMediaQuery';
import { AI_MODES, getAiModeOption, type AiModeId } from '@/lib/modes';

const MODE_ICONS: Record<AiModeId, typeof Sparkles> = {
  default: Sparkles,
  coding: Code2,
  business: Briefcase,
  tutor: GraduationCap,
  fun: Laugh,
};

export interface ModeSelectorProps {
  value: AiModeId;
  onChange: (mode: AiModeId) => void;
  disabled?: boolean;
}

export default function ModeSelector({
  value,
  onChange,
  disabled,
}: ModeSelectorProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const isDesktop = useIsDesktop();
  const activeMode = getAiModeOption(value);
  const ActiveIcon = MODE_ICONS[value];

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

  const listContent = (
    <div className="space-y-0.5 px-2 py-2">
      {AI_MODES.map((m) => {
        const Icon = MODE_ICONS[m.id];
        const active = m.id === value;
        return (
          <button
            key={m.id}
            type="button"
            role="menuitemradio"
            aria-checked={active}
            onClick={() => {
              onChange(m.id);
              setOpen(false);
            }}
            className={cn(
              'flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-left',
              'max-md:min-h-[48px]',
              'transition-colors duration-150',
              active ? 'bg-accent-muted' : 'hover:bg-surface-hover active:bg-surface-hover'
            )}
          >
            <span
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px]',
                active ? 'bg-accent text-text-on-accent' : 'bg-surface-secondary text-text-secondary'
              )}
            >
              <Icon size={13} strokeWidth={2} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium tracking-[-0.014em] text-foreground">
                {m.label}
              </span>
              <span className="block truncate text-micro text-text-tertiary">
                {m.description}
              </span>
            </span>
            {active ? <Check size={14} className="shrink-0 text-accent" /> : null}
          </button>
        );
      })}
    </div>
  );

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`AI Mode: ${activeMode.label}`}
        data-testid="mode-selector"
        className={cn(
          'inline-flex h-8 items-center gap-1 rounded-full px-2.5',
          'max-md:h-9 max-md:px-2',
          'text-xs font-medium tracking-[-0.01em]',
          'transition-colors duration-150 touch-manipulation',
          value !== 'default'
            ? 'bg-accent-muted text-accent hover:bg-accent/20'
            : 'text-text-secondary hover:bg-surface-hover hover:text-foreground',
          open && 'bg-surface-hover text-foreground',
          'disabled:opacity-50'
        )}
      >
        <ActiveIcon size={12.5} strokeWidth={2} className="shrink-0" />
        <span className="max-w-[5rem] truncate">{activeMode.shortLabel}</span>
        <ChevronDown
          size={11.5}
          strokeWidth={2}
          className={cn(
            'shrink-0 opacity-60 transition-transform duration-150',
            open && 'rotate-180'
          )}
        />
      </button>

      {isDesktop ? (
        <AnimatePresence>
          {open ? (
            <motion.div
              role="menu"
              aria-label="AI Mode"
              {...DROPDOWN_MOTION}
              className="absolute bottom-full right-0 z-50 mb-2 w-[264px] overflow-hidden rounded-[18px] menu-surface backdrop-blur-xl shadow-3"
            >
              <div className="border-b border-divider px-4 py-2.5">
                <p className="text-xs font-semibold tracking-[-0.01em] text-foreground">
                  Persona Mode
                </p>
              </div>
              {listContent}
            </motion.div>
          ) : null}
        </AnimatePresence>
      ) : mounted ? (
        createPortal(
          <AnimatePresence>
            {open ? (
              <div className="fixed inset-0 z-[260] md:hidden" role="presentation">
                <motion.button
                  type="button"
                  aria-label="Close mode selector"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18, ease: EASE.apple }}
                  className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
                  onClick={() => setOpen(false)}
                />
                <motion.div
                  role="menu"
                  aria-label="AI Mode"
                  initial={{ y: '100%' }}
                  animate={{ y: 0 }}
                  exit={{ y: '100%' }}
                  transition={SPRING.snappy}
                  className={cn(
                    'absolute inset-x-0 bottom-0 flex flex-col rounded-t-[24px]',
                    'border border-border/80 border-b-0 bg-surface-elevated shadow-3',
                    'pb-[max(1rem,env(safe-area-inset-bottom,0px))]'
                  )}
                >
                  <div className="flex justify-center pt-3 pb-1" aria-hidden>
                    <span className="h-1 w-9 rounded-full bg-foreground/20" />
                  </div>
                  <div className="border-b border-divider px-5 py-3">
                    <p className="text-title font-semibold tracking-[-0.02em] text-foreground">
                      Persona Mode
                    </p>
                  </div>
                  {listContent}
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
