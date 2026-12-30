'use client';

import React from 'react';
import { Menu, SquarePen } from 'lucide-react';
import { cn } from '@/lib/utils';
import { VaniMark } from '@/components/brand/VaniLogo';

export interface HeaderProps {
  /** Toggles the sidebar: mobile drawer open/close, desktop expand/collapse. */
  onToggleSidebar?: () => void;
  /** Starts a fresh conversation from the mobile app bar. */
  onNewChat?: () => void;
}

/**
 * Native-style top app bar on mobile (<768px): Menu left, VANI centered, New Chat right.
 * Compact floating hamburger on desktop (md+), keeping the desktop canvas open.
 */
export default function Header({ onToggleSidebar, onNewChat }: HeaderProps) {
  return (
    <header
      className={cn(
        /* Mobile: full-bleed translucent app bar clearing Dynamic Island / Notch */
        'fixed inset-x-0 top-0 z-30 flex items-center justify-between px-3 pb-2',
        'pt-[max(0.5rem,env(safe-area-inset-top,0px))]',
        'bg-background/80 backdrop-blur-[20px] backdrop-saturate-[1.5]',
        'border-b border-border/40',
        /* Desktop: minimal floating hamburger only */
        'md:pointer-events-none md:absolute md:inset-x-auto md:left-3 md:top-3',
        'md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none'
      )}
    >
      <button
        type="button"
        onClick={onToggleSidebar}
        className={cn(
          'pointer-events-auto inline-flex items-center justify-center rounded-full',
          /* 44×44 touch target on mobile; compact floating button on desktop */
          'h-11 w-11 md:h-9 md:w-9',
          'text-foreground/85 hover:bg-surface-hover hover:text-foreground',
          'md:bg-surface-input md:text-muted-foreground',
          'md:backdrop-blur-[22px] md:border md:border-border',
          'md:shadow-[0_1px_3px_rgba(0,0,0,0.06)]',
          'md:dark:shadow-[0_1px_4px_rgba(0,0,0,0.35)]',
          'transition-[background-color,color,transform] duration-fast ease-apple',
          'active:scale-[0.95] pressable',
          'touch-manipulation'
        )}
        aria-label="Toggle sidebar"
      >
        <Menu size={20} strokeWidth={1.75} className="md:h-4 md:w-4" />
      </button>

      <div
        className="pointer-events-none flex items-center gap-1.5 md:hidden"
        aria-hidden
      >
        <VaniMark size={18} className="text-accent" />
        <span className="text-title font-semibold tracking-[-0.025em] text-foreground">
          VANI
        </span>
      </div>

      {onNewChat ? (
        <button
          type="button"
          onClick={onNewChat}
          className={cn(
            'pointer-events-auto inline-flex h-11 w-11 items-center justify-center rounded-full md:hidden',
            'text-foreground/85 hover:bg-surface-hover hover:text-foreground',
            'transition-[background-color,color,transform] duration-fast ease-apple',
            'active:scale-[0.95] pressable',
            'touch-manipulation'
          )}
          aria-label="New chat"
        >
          <SquarePen size={19} strokeWidth={1.75} />
        </button>
      ) : (
        <div className="h-11 w-11 md:hidden" aria-hidden />
      )}
    </header>
  );
}

