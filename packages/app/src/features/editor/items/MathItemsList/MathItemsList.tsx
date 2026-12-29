import React, { useMemo, useCallback, useRef } from "react";
import classNames from "classnames";
import { MathItemType, MathItem } from "@math3d/mathitem-configs";
import { useAppSelector, useAppDispatch } from "@/store/hooks";
import {
  MultiContainerDndContext,
  SortableList,
  SortableItem,
  hasSortableData,
  DroppableArea,
} from "@/ui/dnd";
import type {
  SortableData,
  Active,
  Over,
  Data,
  UniqueIdentifier,
  OnDragOver,
  OnDragStart,
  OnDragEnd,
  OnDragCancel,
} from "@/ui/dnd";
import { useCollapsible } from "@/util/hooks";
import invariant from "tiny-invariant";
import MathItemUI from "@/features/editor/items/MathItem";
import itemLabel from "@/store/scene/itemLabel";
import * as select from "@/store/scene/state/selectors";
import { actions } from "@/store/scene/state/scene.slice";
import { useMathScope } from "@/store/scene/evaluation/useMathScope";
import { useMathItemResults } from "@/store/scene/evaluation/mathScope";
import style from "./MathItemsList.module.css";

type TypeData =
  | {
      readonly type: "item" | "folder";
    }
  | {
      readonly type: "placeholder";
      for: string;
    };
const itemData: TypeData = {
  type: "item",
};
const folderData: TypeData = {
  type: "folder",
};

const assertTyped: <T extends Active | Over>(
  target: T,
) => asserts target is T & {
  data: { current: Data<TypeData> };
} = (target) => {
  if (target.data.current && "type" in target.data.current) return;
  throw new Error("Data should have property 'type'");
};

const assertSortable: <T extends Active | Over>(
  target: T,
) => asserts target is T & {
  target: { current: Data<SortableData & TypeData> };
} = (target) => {
  if (!hasSortableData(target)) {
    throw new Error("Should have SortableData");
  }
};

const placeholderId = (folderId: string) => `placeholder-${folderId}`;

interface FolderProps {
  folder: MathItem<MathItemType.Folder>;
  items: MathItem[];
  contentsClassName?: string;
}

const EVALUATED_PROPS = ["isCollapsed"] as const;

const FolderWithContents: React.FC<FolderProps & { permanent?: boolean }> = ({
  folder,
  items,
  contentsClassName,
  permanent,
}) => {
  const mathScope = useMathScope();
  const evaluated = useMathItemResults(mathScope, folder, EVALUATED_PROPS);
  const isOpen = !evaluated.isCollapsed;
  const hasEvaluated = evaluated.isCollapsed !== undefined;
  const collapseRef = useCollapsible(isOpen);
  // Collapsed contents keep their size, unseen, over the folder below. If they
  // took drops, an item dragged there would vanish into this folder.
  const noDrop = !isOpen;
  const itemIds = useMemo(() => items.map((item) => item.id), [items]);
  return (
    <>
      <MathItemUI item={folder} />
      {hasEvaluated && (
        <div
          ref={collapseRef}
          // Collapsing only sets the height to 0, which leaves the hidden
          // controls in the tab order and the accessibility tree.
          inert={!isOpen}
          className={classNames(style.folder, contentsClassName)}
        >
          <SortableList id={folder.id} items={itemIds}>
            {items.length === 0 && (
              <DroppableArea
                data={{
                  type: "placeholder",
                  for: folder.id,
                }}
                noDrag
                noDrop={noDrop}
                accepts={itemData.type}
                className={style.placeholder}
                id={placeholderId(folder.id)}
              >
                <em>Empty folder</em>
              </DroppableArea>
            )}
            {items.map((item) => (
              <SortableItem
                key={item.id}
                id={item.id}
                label={itemLabel(item)}
                disabled={permanent}
                noDrop={noDrop}
                data={itemData}
                draggingClassName={style.dragging}
              >
                <MathItemUI item={item} />
              </SortableItem>
            ))}
          </SortableList>
        </div>
      )}
    </>
  );
};

const MathItemsList: React.FC<{ rootId: string }> = ({ rootId }) => {
  const root = useAppSelector((state) => select.subtree(state, rootId));
  const permanent = useAppSelector(select.isPermanent(rootId));
  const { children: folders = [] } = root;
  const mathItems = useAppSelector(select.mathItems);
  const dispatch = useAppDispatch();
  const itemsByFolder: Map<string, MathItem[]> = useMemo(() => {
    const entries = folders.map((subtree) => {
      const items = subtree.children?.map(({ id }) => mathItems[id]) ?? [];
      return [subtree.id, items] as const;
    });
    return new Map(entries);
  }, [folders, mathItems]);
  const renderActive = useCallback(
    (activeId: UniqueIdentifier) => {
      const item = mathItems[activeId];
      // The rest of the page still works during a keyboard drag, so the dragged
      // item can be deleted.
      if (!item) return null;
      if (item.type === MathItemType.Folder) {
        const childItems = itemsByFolder.get(item.id) ?? [];
        return (
          <FolderWithContents key={item.id} folder={item} items={childItems} />
        );
      }
      return <MathItemUI key={item.id} item={item} />;
    },
    [mathItems, itemsByFolder],
  );

  /** Where the drag began, and how far it had gone when it last changed lists. */
  const dragRef = useRef<{
    start: ReturnType<typeof actions.move>;
    movedAt?: { x: number; y: number };
  } | null>(null);

  const handleDragStart: OnDragStart = useCallback(({ active }) => {
    if (!hasSortableData(active)) return;
    const { containerId, index } = active.data.current.sortable;
    dragRef.current = {
      start: actions.move({
        id: String(active.id),
        newParent: String(containerId),
        newIndex: index,
      }),
    };
  }, []);
  const handleDragOver: OnDragOver = useCallback(
    ({ active, over, delta }) => {
      if (!over || !dragRef.current || !hasSortableData(active)) return;
      assertTyped(over);
      if (typeof active.id !== "string" || typeof over.id !== "string") {
        throw new Error("ids should be strings");
      }

      const activeContainer = active.data.current.sortable.containerId;

      let newContainer: string;
      let newIndex: number;
      if (over.data.current.type === "placeholder") {
        newContainer = over.data.current.for;
        newIndex = 0;
      } else {
        assertSortable(over);
        const { containerId, index } = over.data.current.sortable;
        newContainer = String(containerId);
        newIndex = index;
      }

      // Within a list, dnd-kit shows the new order, and the drop stores it.
      if (activeContainer === newContainer) return;

      // Changing lists shifts the ones below, which can put the dragged item
      // over its old list again. Without this limit of one change per pointer
      // position, it can go back and forth until React throws.
      const { movedAt } = dragRef.current;
      if (movedAt?.x === delta.x && movedAt.y === delta.y) return;
      dragRef.current.movedAt = delta;

      dispatch(
        actions.move({ id: active.id, newParent: newContainer, newIndex }),
      );
    },
    [dispatch],
  );
  const handleDragEnd: OnDragEnd = useCallback(
    ({ active, over }) => {
      dragRef.current = null;
      if (!over || !hasSortableData(active) || !hasSortableData(over)) return;
      // Already there, and any move, even to the same place, marks the scene
      // unsaved.
      if (active.id === over.id) return;
      const { containerId, index } = over.data.current.sortable;
      if (active.data.current.sortable.containerId !== containerId) return;
      dispatch(
        actions.move({
          id: String(active.id),
          newParent: String(containerId),
          newIndex: index,
        }),
      );
    },
    [dispatch],
  );
  const handleDragCancel: OnDragCancel = useCallback(
    ({ active }) => {
      if (dragRef.current?.movedAt && hasSortableData(active)) {
        dispatch(dragRef.current.start);
      }
      dragRef.current = null;
    },
    [dispatch],
  );
  const folderIds = useMemo(
    () => folders.map((folder) => folder.id),
    [folders],
  );
  return (
    <MultiContainerDndContext
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
      renderActive={renderActive}
    >
      <SortableList id={rootId} items={folderIds}>
        {folders.map((folder, folderIndex) => {
          const childItems = itemsByFolder.get(folder.id) ?? [];
          const folderItem = mathItems[folder.id];
          invariant(folderItem.type === MathItemType.Folder);
          return (
            <SortableItem
              disabled={permanent}
              key={folderItem.id}
              id={folderItem.id}
              label={itemLabel(folderItem)}
              data={folderData}
              draggingClassName={style.dragging}
            >
              <FolderWithContents
                contentsClassName={classNames({
                  [style["last-folder"]]: folderIndex === folders.length - 1,
                })}
                folder={folderItem}
                items={childItems}
                permanent={permanent}
              />
            </SortableItem>
          );
        })}
      </SortableList>
    </MultiContainerDndContext>
  );
};

export default MathItemsList;
