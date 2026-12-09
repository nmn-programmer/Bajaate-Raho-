'use client';

/*
 * Render the Sortable List interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/queue/QueueList.tsx`; imports `lib/hooks/useReducedMotion.ts`.
 */

import React, { useState, useMemo } from 'react';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  TouchSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  DragOverlay,
  DragStartEvent,
  DragEndEvent,
  DragOverEvent,
  Modifier,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useReducedMotion } from '@/lib/hooks/useReducedMotion';

export interface SortableItemCtx {
  index: number;
  isDragging: boolean;
  isOverlay: boolean;
  handleProps: React.HTMLAttributes<HTMLElement> & { ref?: React.Ref<HTMLElement> };
}

export interface SortableListProps<T> {
  items: T[];
  getId: (item: T, index: number) => string;
  onReorder: (from: number, to: number) => void;
  renderItem: (item: T, ctx: SortableItemCtx) => React.ReactNode;
  disabled?: boolean;
  ariaLabel: string;
  className?: string;
  itemClassName?: string;
  scrollParentRef?: React.RefObject<HTMLElement | null>;
  getItemLabel?: (item: T, index: number) => string;
}

/**
 * Production inline modifier: restricts dragging to the vertical axis and clamps within parent container if available.
 * Avoids extra @dnd-kit/modifiers dependency.
 */
const restrictToVerticalAxisAndParent: Modifier = ({ transform, draggingNodeRect, containerNodeRect }) => {
  const value = { ...transform, x: 0 };
  if (!draggingNodeRect || !containerNodeRect) {
    return value;
  }
  const minY = containerNodeRect.top - draggingNodeRect.top;
  const maxY = containerNodeRect.bottom - draggingNodeRect.bottom;
  value.y = Math.min(Math.max(value.y, minY), maxY);
  return value;
};

interface InnerSortableRowProps<T> {
  id: string;
  item: T;
  index: number;
  activeId: string | null;
  overId: string | null;
  activeIndex: number;
  disabled?: boolean;
  renderItem: (item: T, ctx: SortableItemCtx) => React.ReactNode;
  itemClassName?: string;
  getItemLabel?: (item: T, index: number) => string;
  reduceMotion: boolean;
}

function InnerSortableRow<T>({
  id,
  item,
  index,
  activeId,
  overId,
  activeIndex,
  disabled,
  renderItem,
  itemClassName = '',
  getItemLabel,
  reduceMotion,
}: InnerSortableRowProps<T>) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id,
    disabled,
  });

  const label = getItemLabel ? getItemLabel(item, index) : `item ${index + 1}`;

  const handleProps: React.HTMLAttributes<HTMLElement> = {
    ...attributes,
    ...listeners,
    'aria-label': `Reorder ${label}`,
    role: 'button',
    tabIndex: disabled ? -1 : 0,
  };

  const isOver = overId === id && activeId !== null && activeId !== id;
  const showDropLineBefore = isOver && activeIndex > index;
  const showDropLineAfter = isOver && activeIndex < index;

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition: reduceMotion ? undefined : transition,
    contentVisibility: 'auto',
    containIntrinsicSize: 'auto 56px',
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`relative select-none ${
        isDragging ? 'opacity-30 border border-dashed border-orange-500/50 rounded-2xl bg-orange-500/5' : ''
      } ${itemClassName}`}
    >
      {/* 2px glowing orange drop-line indicators */}
      {showDropLineBefore && (
        <div
          aria-hidden="true"
          className="absolute -top-1 left-2 right-2 h-0.5 rounded-full bg-orange-500 shadow-[0_0_8px_rgba(249,115,22,0.9)] z-30 pointer-events-none"
        />
      )}

      {renderItem(item, {
        index,
        isDragging,
        isOverlay: false,
        handleProps,
      })}

      {showDropLineAfter && (
        <div
          aria-hidden="true"
          className="absolute -bottom-1 left-2 right-2 h-0.5 rounded-full bg-orange-500 shadow-[0_0_8px_rgba(249,115,22,0.9)] z-30 pointer-events-none"
        />
      )}
    </div>
  );
}

export function SortableList<T>({
  items,
  getId,
  onReorder,
  renderItem,
  disabled = false,
  ariaLabel,
  className = '',
  itemClassName = '',
  scrollParentRef,
  getItemLabel,
}: SortableListProps<T>): React.JSX.Element {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();

  const itemIds = useMemo(() => items.map((item, idx) => getId(item, idx)), [items, getId]);

  const activeIndex = useMemo(() => {
    if (!activeId) return -1;
    return itemIds.indexOf(activeId);
  }, [activeId, itemIds]);

  const activeItem = useMemo(() => {
    if (activeIndex === -1) return null;
    return items[activeIndex] ?? null;
  }, [activeIndex, items]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 160, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragStart = (event: DragStartEvent) => {
    if (disabled) return;
    setActiveId(event.active.id as string);
  };

  const handleDragOver = (event: DragOverEvent) => {
    if (disabled) return;
    setOverId((event.over?.id as string) || null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
    setOverId(null);

    if (!over || active.id === over.id || disabled) return;

    const oldIndex = itemIds.indexOf(active.id as string);
    const newIndex = itemIds.indexOf(over.id as string);

    if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
      onReorder(oldIndex, newIndex);
    }
  };

  const handleDragCancel = () => {
    setActiveId(null);
    setOverId(null);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxisAndParent]}
      autoScroll={{
        threshold: { x: 0, y: 0.2 },
      }}
      accessibility={{
        announcements: {
          onDragStart({ active }) {
            const idx = itemIds.indexOf(active.id as string);
            const label = getItemLabel && items[idx] ? getItemLabel(items[idx], idx) : `Item ${idx + 1}`;
            return `Picked up ${label}. Position ${idx + 1} of ${items.length}. Use arrow keys to reorder, Space or Enter to drop, Escape to cancel.`;
          },
          onDragOver({ active, over }) {
            if (!over) return '';
            const overIdx = itemIds.indexOf(over.id as string);
            return `Moved to position ${overIdx + 1} of ${items.length}`;
          },
          onDragEnd({ active, over }) {
            if (!over) return 'Dropped item.';
            const overIdx = itemIds.indexOf(over.id as string);
            return `Dropped at position ${overIdx + 1} of ${items.length}`;
          },
          onDragCancel() {
            return 'Reordering cancelled';
          },
        },
      }}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div
        role="list"
        aria-label={ariaLabel}
        className={className}
      >
        <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
          {items.map((item, index) => {
            const id = itemIds[index];
            return (
              <InnerSortableRow
                key={id}
                id={id}
                item={item}
                index={index}
                activeId={activeId}
                overId={overId}
                activeIndex={activeIndex}
                disabled={disabled}
                renderItem={renderItem}
                itemClassName={itemClassName}
                getItemLabel={getItemLabel}
                reduceMotion={reduceMotion}
              />
            );
          })}
        </SortableContext>
      </div>

      <DragOverlay adjustScale={false} dropAnimation={reduceMotion ? null : undefined} zIndex={100}>
        {activeItem && activeIndex !== -1 ? (
          <div
            className={`shadow-2xl rounded-2xl cursor-grabbing ${
              reduceMotion ? '' : 'scale-[1.02]'
            } border border-orange-500/60 bg-slate-900/98 ring-2 ring-orange-500/20`}
          >
            {renderItem(activeItem, {
              index: activeIndex,
              isDragging: true,
              isOverlay: true,
              handleProps: {},
            })}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
