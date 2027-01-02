'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Sparkles, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  AUTO_MODEL_KEY,
  fetchModelsCatalog,
  getCachedModelsCatalog,
  type ModelOption,
} from '@/lib/models';
import { EASE, SPRING, DROPDOWN_MOTION } from '@/lib/motion';
import { Skeleton } from '@/components/ui/Skeleton';
import { useIsDesktop } from '@/hooks/useMediaQuery';
import { useAuthUser } from '@/hooks/useAuthUser';

function capabilityBadges(m: ModelOption): string[] {
  const badges: string[] = [];
  const hay = `${m.key} ${m.id} ${m.displayName}`.toLowerCase();
  const caps = (m.capabilities || []).map((c) => c.toLowerCase());
  if (/flash|lite|mini|luna|haiku|fast/.test(hay)) badges.push('Fast');
  else if (/pro|hydrogen|terra|sonnet|opus|maverick/.test(hay)) badges.push('Pro');
  if (caps.includes('vision') || /vision|gemini|gpt-5|claude|deepseek-v4/.test(hay)) badges.push('Vision');
  if (/reason|hydrogen|r1|o3|o4/.test(hay) || caps.includes('reasoning')) badges.push('Reasoning');
  if (/sonar|perplexity/.test(hay)) badges.push('Search');
  return badges.slice(0, 2);
}

type SectionId = 'google' | 'openai' | 'anthropic' | 'opensource';

const SECTIONS: { id: SectionId; title: string }[] = [
  { id: 'google', title: 'Google' },
  { id: 'openai', title: 'OpenAI' },
  { id: 'anthropic', title: 'Anthropic' },
  { id: 'opensource', title: 'Open Source' },
];

function sectionForModel(m: ModelOption): SectionId | null {
  const hay = `${m.key} ${m.id} ${m.displayName} ${m.provider}`.toLowerCase();
  if (m.provider === 'anthropic' || /\bclaude\b/.test(hay)) return 'anthropic';
  if (m.provider === 'openai' || /\bgpt\b/.test(hay)) return 'openai';
  if (m.provider === 'gemini' || /\bgemini\b/.test(hay)) return 'google';
  if (
    /\bdeepseek\b/.test(hay) ||
    /\bllama\b/.test(hay) ||
    /\bmistral\b/.test(hay) ||
    /\bqwen\b/.test(hay) ||
    m.provider === 'ollama' ||
    m.provider === 'groq'
  ) {
    return 'opensource';
  }
  if (m.provider === 'openrouter') {
    if (/\bclaude\b/.test(hay)) return 'anthropic';
    if (/\bgpt|openai\b/.test(hay)) return 'openai';
    if (/\bgemini\b/.test(hay)) return 'google';
    return 'opensource';
  }
  return null;
}

export interface ModelSelectorProps {
  value: string;
  onChange: (modelKey: string) => void;
  disabled?: boolean;
  projectDefault?: string | null;
}

export default function ModelSelector({
  value,
  onChange,
  disabled,
  projectDefault,
}: ModelSelectorProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const { userKey } = useAuthUser();
  const [models, setModels] = useState<ModelOption[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const isDesktop = useIsDesktop();

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const cached = getCachedModelsCatalog(userKey);
    if (cached && cached.models.length > 0) {
      const id = requestAnimationFrame(() => {
        if (!cancelled) setModels(cached.models.filter((m) => m.enabled));
      });
      // Still revalidate silently in the background.
      fetchModelsCatalog(true, userKey)
        .then((catalog) => {
          if (!cancelled) setModels(catalog.models.filter((m) => m.enabled));
        })
        .catch(() => {
          /* keep cached models silently if refresh fails */
        });
      return () => {
        cancelled = true;
        cancelAnimationFrame(id);
      };
    }
    fetchModelsCatalog(false, userKey)
      .then((catalog) => {
        if (cancelled) return;
        setModels(catalog.models.filter((m) => m.enabled));
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err?.message || 'Failed to load models');
      });
    return () => {
      cancelled = true;
    };
  }, [userKey]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (!isDesktop) return;
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const container = listboxRef.current;
        if (!container) return;
        const options = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="option"]'));
        if (options.length === 0) return;
        e.preventDefault();
        const currentIdx = options.indexOf(document.activeElement as HTMLButtonElement);
        const nextIdx =
          e.key === 'ArrowDown'
            ? (currentIdx + 1) % options.length
            : (currentIdx - 1 + options.length) % options.length;
        options[nextIdx]?.focus();
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, isDesktop]);

  const selected =
    value === AUTO_MODEL_KEY
      ? null
      : models.find((m) => m.key === value || m.id === value) || null;

  const label =
    value === AUTO_MODEL_KEY
      ? 'Auto'
      : selected?.displayName || 'Auto';

  const bySection = useMemo(() => {
    const map = new Map<SectionId, ModelOption[]>();
    for (const m of models) {
      const section = sectionForModel(m);
      if (!section) continue;
      const list = map.get(section) || [];
      list.push(m);
      map.set(section, list);
    }
    return map;
  }, [models]);

  const isAuto = value === AUTO_MODEL_KEY;

  const listContent = (
    <>
      {loadError ? (
        <div className="px-4 py-3">
          <p className="mb-2 text-caption text-danger">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setLoadError(null);
              fetchModelsCatalog()
                .then((catalog) =>
                  setModels(catalog.models.filter((m) => m.enabled))
                )
                .catch((err) =>
                  setLoadError(err?.message || 'Failed to load models')
                );
            }}
            className="text-caption font-semibold text-accent hover:underline"
          >
            Retry
          </button>
        </div>
      ) : models.length === 0 ? (
        <div className="space-y-1.5 px-3 py-3" aria-busy="true" aria-label="Loading models">
          {['72%', '60%', '78%', '55%', '66%'].map((w, i) => (
            <div key={i} className="flex items-center gap-3 rounded-[12px] px-2 py-2">
              <Skeleton className="h-8 w-8 shrink-0" rounded="md" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3.5" rounded="sm" style={{ width: w }} />
                <Skeleton className="h-2.5 w-24" rounded="sm" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <>
          <button
            type="button"
            role="option"
            aria-selected={isAuto}
            onClick={() => {
              onChange(AUTO_MODEL_KEY);
              setOpen(false);
            }}
            className={cn(
              'mx-2 mb-1 flex w-[calc(100%-1rem)] items-center gap-3 rounded-[14px] px-3 py-2.5 text-left',
              'max-md:min-h-[52px]',
              'transition-colors duration-150',
              isAuto
                ? 'bg-accent-muted'
                : 'hover:bg-surface-hover active:bg-surface-hover'
            )}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-accent-muted text-accent">
              <Zap size={14} strokeWidth={2} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold tracking-[-0.015em] text-foreground">
                Auto
              </span>
              <span className="mt-0.5 block text-micro font-medium text-text-tertiary">
                Best model for the task
              </span>
            </span>
            {isAuto ? (
              <Check size={15} className="shrink-0 text-accent" />
            ) : null}
          </button>

          {SECTIONS.map((section) => {
            const list = bySection.get(section.id) || [];
            if (list.length === 0) return null;

            return (
              <div key={section.id} className="mt-2 first:mt-0">
                <div className="px-4 pb-1.5 pt-2.5">
                  <p className="text-caption font-semibold tracking-[-0.01em] text-foreground">
                    {section.title}
                  </p>
                </div>
                <div className="space-y-0.5 px-2 pb-1">
                  {list.map((m) => {
                    const active =
                      value === m.key || value === m.id;
                    const isProjectDefault =
                      !!projectDefault &&
                      (m.key === projectDefault ||
                        m.id === projectDefault);

                    return (
                      <button
                        key={m.key}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          onChange(m.key);
                          setOpen(false);
                        }}
                        className={cn(
                          'flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-left',
                          'max-md:min-h-[48px]',
                          'transition-colors duration-150',
                          active
                            ? 'bg-accent-muted'
                            : 'hover:bg-surface-hover active:bg-surface-hover'
                        )}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-medium tracking-[-0.014em] text-foreground">
                              {m.displayName}
                            </span>
                            {capabilityBadges(m).map((badge) => (
                              <span
                                key={badge}
                                className="rounded-full bg-surface-secondary px-1.5 py-[1px] text-[10px] font-semibold tracking-tight text-text-tertiary ring-1 ring-border/70 dark:bg-white/[0.06] dark:ring-white/[0.08]"
                              >
                                {badge}
                              </span>
                            ))}
                            {isProjectDefault ? (
                              <span className="rounded-md bg-accent-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
                                Project
                              </span>
                            ) : null}
                          </span>
                          {m.capabilities?.length ? (
                            <span className="mt-0.5 block truncate text-micro font-medium text-text-tertiary">
                              {m.capabilities.slice(0, 3).join(' · ')}
                            </span>
                          ) : null}
                        </span>
                        {active ? (
                          <Check
                            size={15}
                            className="shrink-0 text-accent"
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </>
      )}
    </>
  );

  return (
    <div ref={rootRef} className="relative max-w-full">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'inline-flex h-8 items-center gap-1.5 rounded-full px-2.5',
          /* Compact Gemini-style model pill on phones */
          'max-md:h-9 max-md:max-w-[11rem] max-md:gap-1 max-md:bg-surface-hover/70 max-md:px-2.5 max-md:text-sm',
          'text-sm font-medium tracking-[-0.01em]',
          'transition-all duration-normal ease-apple',
          'text-text-secondary hover:bg-surface-hover hover:text-foreground',
          'touch-manipulation',
          open && 'bg-surface-hover text-foreground',
          'disabled:opacity-50'
        )}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Select model"
        data-testid="model-selector"
      >
        <Sparkles size={13} strokeWidth={1.75} className="shrink-0 opacity-70" />
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={label}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={SPRING.snappy}
            className="max-w-[9rem] truncate max-md:max-w-[7.25rem]"
          >
            {label}
          </motion.span>
        </AnimatePresence>
        <ChevronDown
          size={13}
          strokeWidth={1.75}
          className={cn(
            'shrink-0 opacity-55 transition-transform duration-normal ease-spring',
            open && 'rotate-180'
          )}
        />
      </button>

      {isDesktop ? (
        <AnimatePresence>
          {open && (
            <motion.div
              ref={listboxRef}
              role="listbox"
              {...DROPDOWN_MOTION}
              className={cn(
                'absolute bottom-full right-0 z-50 mb-2',
                'w-[min(320px,calc(100vw-2rem))] overflow-hidden',
                'rounded-[20px] menu-surface backdrop-blur-xl shadow-3'
              )}
            >
              <div className="border-b border-divider px-4 py-3">
                <p className="text-sm font-semibold tracking-[-0.02em] text-foreground">
                  Models
                </p>
                <p className="mt-0.5 text-micro font-medium text-text-tertiary">
                  Choose a provider and model
                </p>
              </div>
              <div className="max-h-[min(420px,55vh)] overflow-y-auto py-2">
                {listContent}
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
                  aria-label="Close model picker"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: EASE.apple }}
                  className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
                  onClick={() => setOpen(false)}
                />
                <motion.div
                  role="listbox"
                  aria-label="Select model"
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
                    'absolute inset-x-0 bottom-0 flex max-h-[78dvh] flex-col',
                    'rounded-t-[24px] border border-border/80 border-b-0',
                    'bg-surface-elevated shadow-[0_-8px_40px_rgba(0,0,0,0.34)]',
                    'pb-[max(1rem,env(safe-area-inset-bottom,0px))]'
                  )}
                >
                  <div className="flex shrink-0 justify-center pt-3 pb-1" aria-hidden>
                    <span className="h-1 w-9 rounded-full bg-foreground/20" />
                  </div>
                  <div className="shrink-0 border-b border-divider px-5 py-3">
                    <p className="text-title font-semibold tracking-[-0.02em] text-foreground">
                      Models
                    </p>
                    <p className="mt-0.5 text-caption font-medium text-text-tertiary">
                      Choose a provider and model
                    </p>
                  </div>
                  <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-y-contain py-2 [-webkit-overflow-scrolling:touch]">
                    {listContent}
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

