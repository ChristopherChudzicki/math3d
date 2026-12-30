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
  Active,
  Over,
  UniqueIdentifier,
  OnDragOver,
  OnDragStart,
  OnDragEnd,
  OnDragCancel,
} from "@/ui/dnd";
import { useCollapsible } from "@/util/hooks";
import { scrollFocusedFieldIntoView } from "@/util/scrollFieldIntoView";
import invariant from "tiny-invariant";
import MathItemUI from "@/features/editor/items/MathItem";
import { itemGroupName } from "@/store/scene/itemLabel";
import * as select from "@/store/scene/state/selectors";
import { actions } from "@/store/scene/state/scene.slice";
import { useMathScope } from "@/store/scene/evaluation/useMathScope";
import { useMathItemResults } from "@/store/scene/evaluation/mathScope";
import useDragAnnouncements from "./useDragAnnouncements";
import style from "./MathItemsList.module.css";

const ITEM = "item";
const FOLDER = "folder";

/** A place in a list: a folder's items, or the root's folders. */
type Place = { containerId: UniqueIdentifier; index: number };

/** Where a drop on `over` puts an item: at its place, or first in an empty folder. */
const placeOf = (over: Over): Place | null => {
  if (hasSortableData(over)) return over.data.current.sortable;
  const emptyFolder: unknown = over.data.current?.emptyFolder;
  return typeof emptyFolder === "string"
    ? { containerId: emptyFolder, index: 0 }
    : null;
};

const moveTo = (active: Active, place: Place) =>
  actions.move({
    id: String(active.id),
    newParent: String(place.containerId),
    newIndex: place.index,
  });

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
  // An object added to a collapsed folder takes focus while the folder is still
  // opening, out of view.
  const collapseRef = useCollapsible(isOpen, scrollFocusedFieldIntoView);
  // Collapsed contents keep their size, unseen, over the folder below. If they
  // took drops, an item dragged there would vanish into this folder.
  const noDrop = !isOpen;
  const numbers = useAppSelector(select.itemNumbers);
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
                data={{ emptyFolder: folder.id }}
                noDrag
                noDrop={noDrop}
                accepts={ITEM}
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
                label={itemGroupName(item, numbers[item.id])}
                disabled={permanent}
                noDrop={noDrop}
                type={ITEM}
                className={style.sortable}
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
    start: Place;
    movedAt?: { x: number; y: number };
  } | null>(null);

  const handleDragStart: OnDragStart = useCallback(({ active }) => {
    if (!hasSortableData(active)) return;
    const { containerId, index } = active.data.current.sortable;
    dragRef.current = { start: { containerId, index } };
  }, []);
  const handleDragOver: OnDragOver = useCallback(
    ({ active, over, delta }) => {
      const drag = dragRef.current;
      const place = over && placeOf(over);
      if (!drag || !place || !hasSortableData(active)) return;
      const from = active.data.current.sortable.containerId;

      // Within a list, dnd-kit shows the new order, and the drop stores it.
      if (from === place.containerId) return;

      // An item among the folders throws when drawn. `SortableItem`'s `type`
      // turns such targets off, but only from the render after a drag starts.
      if ((from === rootId) !== (place.containerId === rootId)) return;

      // Changing lists shifts the ones below, which can put the dragged item
      // over its old list again. Without this limit of one change per pointer
      // position, it can go back and forth until React throws.
      if (drag.movedAt?.x === delta.x && drag.movedAt.y === delta.y) return;
      drag.movedAt = delta;

      dispatch(moveTo(active, place));
    },
    [dispatch, rootId],
  );
  const handleDragEnd: OnDragEnd = useCallback(
    ({ active, over }) => {
      dragRef.current = null;
      // An item deleted during the drag has no sortable data, and moving it
      // would throw.
      if (!over || !hasSortableData(active)) return;
      const current = active.data.current.sortable;
      const target = placeOf(over);
      // A target in another list is one the item didn't move to, so it stays.
      if (target?.containerId !== current.containerId) return;
      // Already there, and any move, even to the same place, marks the scene
      // unsaved.
      if (target.index === current.index) return;
      dispatch(moveTo(active, target));
    },
    [dispatch],
  );
  const handleDragCancel: OnDragCancel = useCallback(
    ({ active }) => {
      const drag = dragRef.current;
      dragRef.current = null;
      // Only a change of lists has moved the item in the store.
      if (!drag?.movedAt || !hasSortableData(active)) return;
      dispatch(moveTo(active, drag.start));
    },
    [dispatch],
  );
  const announcements = useDragAnnouncements();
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
      announcements={announcements}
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
              label={itemGroupName(folderItem)}
              type={FOLDER}
              className={style.sortable}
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
