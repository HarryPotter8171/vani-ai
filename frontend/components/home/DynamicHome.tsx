'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { Code2, Compass, PenLine, Sparkles } from 'lucide-react';
import { cn, getGreeting } from '@/lib/utils';
import { EASE, SPRING } from '@/lib/motion';
import { useAuthUser } from '@/hooks/useAuthUser';
import VaniOrb from '@/components/brand/VaniOrb';

const QUICK_SUGGESTIONS = [
  {
    label: 'Explain simply',
    prompt: 'Explain quantum computing in simple terms with one everyday analogy.',
    icon: Sparkles,
  },
  {
    label: 'Write & refine',
    prompt: 'Help me write a crisp, confident message asking for a project update.',
    icon: PenLine,
  },
  {
    label: 'Debug code',
    prompt: 'Walk me through debugging a React hydration mismatch step by step.',
    icon: Code2,
  },
  {
    label: 'Deep research',
    prompt: 'Compare the best AI productivity workflows for solo builders in 2026.',
    icon: Compass,
  },
] as const;

export interface DynamicHomeProps {
  onSuggestionClick?: (text: string) => void;
  recentChats?: unknown[];
  recentProjects?: unknown[];
  activeProject?: unknown;
  knowledgeFiles?: string[];
  onSelectChat?: (chatId: string) => void;
  onSelectProject?: (projectId: string) => void;
  onOpenCanvas?: () => void;
  onOpenVoice?: () => void;
  onOpenDashboard?: () => void;
  onOpenMemory?: () => void;
}

/**
 * Empty-home hero — centered brand, greeting, and 4 compact suggestion chips.
 * Hidden once the first user message starts a conversation.
 */
export default function DynamicHome({ onSuggestionClick }: DynamicHomeProps) {
  const { firstName, status } = useAuthUser();
  const name = status === 'authenticated' ? firstName : null;
  const greeting = name ? `${getGreeting()}, ${name}` : getGreeting();

  return (
    <motion.div
      key="dynamic-home"
      initial={{ opacity: 0, y: 0 }}
      animate={{ opacity: 1, y: -12 }}
      transition={{ duration: 0.36, ease: EASE.smooth }}
      className="mx-auto w-full max-w-full px-2 sm:px-0 md:max-w-3xl lg:max-w-[800px]"
    >
      <div className="relative flex flex-col items-center px-2 text-center max-md:pt-2 sm:px-0">
        {/* Ultra-refined ambient radial glow behind VANI mark (tuned for Light & Dark) */}
        <div
          aria-hidden
          className={cn(
            'pointer-events-none absolute -top-12 left-1/2 h-48 w-80 -translate-x-1/2 rounded-full blur-3xl',
            'bg-[radial-gradient(ellipse_at_center,rgba(107,92,255,0.16)_0%,rgba(167,139,250,0.08)_45%,transparent_72%)]',
            'dark:bg-[radial-gradient(ellipse_at_center,rgba(94,77,245,0.28)_0%,rgba(129,140,248,0.12)_48%,transparent_76%)]'
          )}
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ ...SPRING.gentle, delay: 0.02 }}
          className="relative mb-4 max-md:mb-3 md:mb-5"
        >
          <VaniOrb state="idle" size={64} glow />
        </motion.div>

        <motion.p
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: EASE.smooth, delay: 0.05 }}
          className="mb-2.5 font-display text-xs font-semibold tracking-[0.22em] text-text-tertiary"
        >
          VANI
        </motion.p>

        <motion.h1
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: EASE.smooth, delay: 0.08 }}
          className={cn(
            'type-heading text-foreground',
            'max-md:text-[clamp(1.35rem,5.5vw,1.75rem)] max-md:leading-tight'
          )}
        >
          {greeting}
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, ease: EASE.smooth, delay: 0.12 }}
          className="mt-2.5 max-w-md px-2 text-body font-normal leading-relaxed tracking-[-0.015em] text-text-secondary max-md:mt-2 max-md:text-sm"
        >
          What would you like to work on today?
        </motion.p>

        {onSuggestionClick ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.34, ease: EASE.smooth, delay: 0.16 }}
            className="mt-6 flex flex-wrap items-center justify-center gap-2 max-md:mt-5"
            role="group"
            aria-label="Quick prompts"
          >
            {QUICK_SUGGESTIONS.map(({ label, prompt, icon: Icon }) => (
              <button
                key={label}
                type="button"
                onClick={() => onSuggestionClick(prompt)}
                className={cn(
                  'group inline-flex items-center gap-2 rounded-full px-3.5 py-2',
                  'max-md:min-h-[40px] max-md:px-3.5',
                  'border border-border/80 bg-surface-elevated/75 text-sm font-medium tracking-[-0.012em] text-text-secondary',
                  'dark:border-white/[0.08] dark:bg-white/[0.035]',
                  'shadow-[0_1px_2px_rgba(0,0,0,0.03)] backdrop-blur-sm',
                  'transition-[transform,border-color,background-color,color,box-shadow] duration-150 ease-out',
                  'hover:-translate-y-0.5 hover:border-accent/35 hover:bg-surface-elevated hover:text-foreground hover:shadow-1',
                  'dark:hover:bg-white/[0.065]',
                  'active:translate-y-0 active:scale-[0.98]',
                  'touch-manipulation'
                )}
              >
                <Icon
                  size={14}
                  strokeWidth={1.9}
                  className="shrink-0 text-accent/85 transition-colors group-hover:text-accent"
                />
                <span>{label}</span>
              </button>
            ))}
          </motion.div>
        ) : null}
      </div>
    </motion.div>
  );
}
