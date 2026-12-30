import { useMemo, useRef } from "react";
import { hasSortableData } from "@/ui/dnd";
import type { Active, DragAnnouncements, Over } from "@/ui/dnd";
import { useAppStore } from "@/store/hooks";
import { itemReference } from "@/store/scene/itemLabel";
import * as select from "@/store/scene/state/selectors";
import { getParent } from "@/store/scene/state/util";

/** Whether `over` is an item of the list that the dragged item is in. */
const isInSameList = (active: Active, over: Over) =>
  hasSortableData(active) &&
  hasSortableData(over) &&
  active.data.current.sortable.containerId ===
    over.data.current.sortable.containerId;

/**
 * What a screen reader says as an item is dragged. By default, dnd-kit reads
 * out the items' ids.
 *
 * dnd-kit asks for each text right after `MathItemsList` has handled the same
 * event, so the store already has any move that event made.
 */
const useDragAnnouncements = (): DragAnnouncements => {
  const store = useAppStore();
  const drag = useRef({ said: "", homeId: "", hasLeftHome: false });
  return useMemo(() => {
    /**
     * Where a drop on `over` leaves the dragged item or, without `over`, where
     * it is; undefined if it was deleted during the drag.
     */
    const place = (active: Active, over?: Over | null) => {
      const state = store.getState();
      const { items, order } = state.scene;
      const id = String(active.id);
      if (!items[id]) return undefined;
      // Within a list, the store changes only on the drop, which puts the item
      // at the target's position.
      const at = over && isInSameList(active, over) ? String(over.id) : id;
      const parentId = getParent(order, id);
      const siblings = order[parentId];
      const number = select.itemNumber(at)(state);
      const position =
        number === undefined
          ? `folder ${siblings.indexOf(at) + 1} of ${siblings.length}`
          : `object ${number}`;
      return { position, parentId };
    };

    return {
      onDragStart: ({ active }) => {
        const state = store.getState();
        const id = String(active.id);
        const start = place(active);
        if (!start) return undefined;
        drag.current = {
          said: `Now ${start.position}`,
          homeId: start.parentId,
          hasLeftHome: false,
        };
        return `Picked up ${itemReference(state.scene.items[id], select.itemNumber(id)(state))}`;
      },
      onDragOver: ({ active, over }) => {
        const now = over && place(active, over);
        if (!now) return undefined;
        const { said, homeId } = drag.current;
        // Once out of its first folder, every text names the folder: one key
        // press can move an item to a folder and then along it, and the second
        // text cuts off the first.
        const hasLeftHome = drag.current.hasLeftHome || now.parentId !== homeId;
        const folder = store.getState().scene.items[now.parentId];
        const where = hasLeftHome ? `, in ${itemReference(folder)}` : "";
        const text = `Now ${now.position}${where}`;
        // dnd-kit reports the item over itself as a drag starts, which would
        // cut off "Picked up".
        if (text === said) return undefined;
        drag.current = { said: text, homeId, hasLeftHome };
        return text;
      },
      onDragEnd: ({ active }) => {
        const now = place(active);
        return now && `Dropped. Now ${now.position}`;
      },
      onDragCancel: ({ active }) => {
        const now = place(active);
        return now && `Move cancelled. Back to ${now.position}`;
      },
    };
  }, [store]);
};

export default useDragAnnouncements;
