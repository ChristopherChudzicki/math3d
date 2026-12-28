import React, { useCallback, useState } from "react";
import {
  defaultDropAnimationSideEffects,
  DndContext,
  DndContextProps,
  DragOverlay,
  DropAnimation,
  UniqueIdentifier,
  useSensor,
  useSensors,
  Active,
  Over,
  Data,
  useDroppable,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
  SortableData,
  hasSortableData,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import classNames from "classnames";
import PointerSensor from "./PointerSensor";
import KeyboardSensor from "./KeyboardSensor";
import isDraggableElement from "./isDraggableElement";

interface SortableItemProps {
  id: UniqueIdentifier;
  /** Accessible name of the item, announced when its drag wrapper has focus. */
  label: string;
  data?: Data;
  /** A disabled item can't be dragged, and its wrapper is a plain element. */
  disabled?: boolean;
  /** Dragged items ignore it: they can't be dropped at its place. */
  noDrop?: boolean;
  draggingClassName?: string;
  className?: string;
  children?: React.ReactNode;
  as?: React.ElementType;
}

const SortableItem: React.FC<SortableItemProps> = (props) => {
  const { as: Component = "div", draggingClassName, className } = props;
  const {
    isDragging,
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
  } = useSortable({
    id: props.id,
    data: props.data,
    disabled: { draggable: props.disabled, droppable: props.noDrop },
    // dnd-kit's default is "button", and WebKit leaves a button's descendants
    // out of the accessibility tree: Safari's screen readers would find none of
    // the controls inside the item.
    attributes: { role: "group" },
  });
  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
    // A double tap that misses a control must not zoom the page.
    touchAction: "manipulation",
  };
  return (
    <Component
      className={classNames(
        className,
        draggingClassName
          ? {
              [draggingClassName]: isDragging,
            }
          : {},
      )}
      ref={setNodeRef}
      style={style}
      // dnd-kit still gives a disabled item a Tab stop, and an `aria-disabled` that
      // makes screen readers announce the working controls inside it as disabled.
      {...(props.disabled ? {} : { ...attributes, "aria-label": props.label })}
      {...listeners}
    >
      {props.children}
    </Component>
  );
};

interface SortableListProps {
  items: UniqueIdentifier[];
  id?: string;
  as?: React.ElementType;
  className?: string;
  children?: React.ReactNode;
}

type KeyedElement = React.ReactElement & { key: string };

const SortableList: React.FC<SortableListProps> = (
  props: SortableListProps,
) => {
  const { as: Component = "div" } = props;
  const children = props.children as KeyedElement[];
  return (
    <SortableContext
      id={props.id}
      strategy={verticalListSortingStrategy}
      items={props.items}
    >
      <Component className={props.className}>{children}</Component>
    </SortableContext>
  );
};

type OnDragStart = NonNullable<DndContextProps["onDragStart"]>;
type OnDragMove = NonNullable<DndContextProps["onDragMove"]>;
type OnDragOver = NonNullable<DndContextProps["onDragOver"]>;
type OnDragEnd = NonNullable<DndContextProps["onDragEnd"]>;
type OnDragCancel = NonNullable<DndContextProps["onDragCancel"]>;

interface MultiContainerDndContextProps {
  children?: React.ReactNode;
  renderActive: (id: UniqueIdentifier) => React.ReactNode;
  onDragStart?: DndContextProps["onDragStart"];
  onDragMove?: DndContextProps["onDragMove"];
  onDragOver?: DndContextProps["onDragOver"];
  onDragEnd?: DndContextProps["onDragEnd"];
  onDragCancel?: DndContextProps["onDragCancel"];
}

const dropAnimationConfig: DropAnimation = {
  sideEffects: defaultDropAnimationSideEffects({
    styles: {
      active: {
        opacity: "0.5",
      },
    },
  }),
};

const MultiContainerDndContext: React.FC<MultiContainerDndContextProps> = ({
  children,
  renderActive,
  onDragStart,
  onDragCancel,
  onDragEnd,
  onDragMove,
  onDragOver,
}) => {
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        tolerance: 1000,
        delay: 150,
      },
      isDraggableElement,
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      isDraggableElement,
    }),
  );
  const [activeItemId, setActiveItemId] = useState<null | UniqueIdentifier>(
    null,
  );
  const handleDragStart: OnDragStart = useCallback(
    (event) => {
      const { id } = event.active;
      setActiveItemId(id);
      if (onDragStart) {
        onDragStart(event);
      }
    },
    [onDragStart],
  );
  const handleDragEnd: OnDragEnd = useCallback(
    (event) => {
      setActiveItemId(null);
      if (onDragEnd) {
        onDragEnd(event);
      }
    },
    [onDragEnd],
  );
  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragMove={onDragMove}
      onDragOver={onDragOver}
      onDragCancel={onDragCancel}
    >
      {children}
      <DragOverlay dropAnimation={dropAnimationConfig}>
        {activeItemId && renderActive(activeItemId)}
      </DragOverlay>
    </DndContext>
  );
};

interface DroppableAreaProps {
  id: UniqueIdentifier;
  data?: Data;
  children: React.ReactNode;
  className?: string;
  noDrag?: boolean;
  noDrop?: boolean;
}

const DroppableArea: React.FC<DroppableAreaProps> = ({
  children,
  data,
  id,
  className,
  noDrag,
  noDrop,
}) => {
  const { setNodeRef } = useDroppable({ id, data, disabled: noDrop });
  return (
    <div data-dndkit-no-drag={noDrag} className={className} ref={setNodeRef}>
      {children}
    </div>
  );
};

export {
  DroppableArea,
  SortableList,
  SortableItem,
  MultiContainerDndContext,
  hasSortableData,
};

export type {
  Data,
  Active,
  Over,
  OnDragStart,
  OnDragMove,
  OnDragOver,
  OnDragEnd,
  OnDragCancel,
  SortableData,
  UniqueIdentifier,
  SortableListProps,
  SortableItemProps,
  MultiContainerDndContextProps,
};
