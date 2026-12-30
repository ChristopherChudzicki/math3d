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
  useDndContext,
  useDroppable,
  CollisionDetection,
  Announcements,
  closestCenter,
  rectIntersection,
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

/** Whether the dragged item has a different `type`; false if none is given. */
const useIsOtherTypeDragged = (type?: string) => {
  const { active } = useDndContext();
  return !!active && !!type && active.data.current?.type !== type;
};

interface SortableItemProps {
  id: UniqueIdentifier;
  /** Accessible name of the item, announced when its drag wrapper has focus. */
  label: string;
  /** If set, only items of the same type can be dropped at its place. */
  type?: string;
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
  const { type } = props;
  const isOtherTypeDragged = useIsOtherTypeDragged(type);
  const {
    isDragging,
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
  } = useSortable({
    id: props.id,
    data: { type },
    disabled: {
      draggable: props.disabled,
      droppable: props.noDrop || isOtherTypeDragged,
    },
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

const SortableList: React.FC<SortableListProps> = (props) => {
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
  /** What screen readers say during a drag. Each is asked for after its handler above. */
  announcements?: Announcements;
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

/**
 * The target under the dragged box or, when it's over none, the nearest one
 * directly above or below. Off to the side of them all there is no target, so
 * a drop there changes nothing.
 */
const detectCollisions: CollisionDetection = (args) => {
  const collisions = rectIntersection(args);
  if (collisions.length > 0) return collisions;
  const { left, right } = args.collisionRect;
  return closestCenter({
    ...args,
    droppableContainers: args.droppableContainers.filter(({ id }) => {
      const rect = args.droppableRects.get(id);
      return !!rect && rect.left < right && rect.right > left;
    }),
  });
};

const MultiContainerDndContext: React.FC<MultiContainerDndContextProps> = ({
  children,
  renderActive,
  onDragStart,
  onDragCancel,
  onDragEnd,
  onDragMove,
  onDragOver,
  announcements,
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
  const handleDragCancel: OnDragCancel = useCallback(
    (event) => {
      setActiveItemId(null);
      if (onDragCancel) {
        onDragCancel(event);
      }
    },
    [onDragCancel],
  );
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={detectCollisions}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragMove={onDragMove}
      onDragOver={onDragOver}
      onDragCancel={handleDragCancel}
      accessibility={{ announcements }}
    >
      {children}
      <DragOverlay dropAnimation={dropAnimationConfig}>
        {activeItemId === null ? null : renderActive(activeItemId)}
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
  /** Only items of this `type` can be dropped here. */
  accepts?: string;
}

const DroppableArea: React.FC<DroppableAreaProps> = ({
  children,
  data,
  id,
  className,
  noDrag,
  noDrop,
  accepts,
}) => {
  const isOtherTypeDragged = useIsOtherTypeDragged(accepts);
  const { setNodeRef } = useDroppable({
    id,
    data,
    disabled: noDrop || isOtherTypeDragged,
  });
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
  Announcements as DragAnnouncements,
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
