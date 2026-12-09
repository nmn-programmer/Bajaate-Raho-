'use client';

/*
 * Render the Icon Button interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/ui/BatchSelectionDock.tsx`, `components/ui/SelectionBar.tsx`; imports `components/ui/Button.tsx`, `components/ui/Tooltip.tsx`.
 */

import React from 'react';
import { Button, ButtonProps } from './Button';
import { Tooltip } from './Tooltip';
import { cn } from '@/lib/utils';

export interface IconButtonProps extends ButtonProps {
  icon?: React.ReactNode;
  'aria-label': string;
  tooltip?: string;
  tooltipSide?: 'top' | 'bottom' | 'left' | 'right';
  active?: boolean;
}

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ icon, children, className, size = 'icon', variant = 'ghost', active, 'aria-label': ariaLabel, tooltip, tooltipSide = 'top', ...props }, ref) => {
    const button = (
      <Button
        ref={ref}
        size={size}
        variant={active ? 'primary' : variant}
        aria-label={ariaLabel}
        aria-pressed={active !== undefined ? active : undefined}
        title={tooltip || ariaLabel}
        className={cn('shrink-0', className)}
        {...props}
      >
        {icon || children}
      </Button>
    );

    if (tooltip) {
      return (
        <Tooltip content={tooltip} side={tooltipSide}>
          {button}
        </Tooltip>
      );
    }

    return button;
  }
);

IconButton.displayName = 'IconButton';
