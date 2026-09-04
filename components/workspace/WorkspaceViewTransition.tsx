'use client';

import React from 'react';
import { motion, AnimatePresence } from 'motion/react';

interface WorkspaceViewTransitionProps {
  viewKey: string;
  children: React.ReactNode;
}

/**
 * WorkspaceViewTransition provides a smooth cross-fade transition
 * when navigating between different workspace views.
 */
export function WorkspaceViewTransition({ viewKey, children }: WorkspaceViewTransitionProps) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={viewKey}
        id={`workspace-view-${viewKey}`}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{
          duration: 0.18,
          ease: [0.25, 1, 0.5, 1],
        }}
        className="w-full"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
