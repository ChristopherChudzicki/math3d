import classNames from "classnames";
import {
  isMathGraphic,
  MathItem,
  MathItemConfig,
  MathItemType as MIT,
  WidgetType,
} from "@math3d/mathitem-configs";
import React, { useCallback, useRef } from "react";
import { useAppDispatch, useAppSelector, useAppStore } from "@/store/hooks";

import * as u from "@/util/styles/utils.module.css";
import ColorStatus from "@/features/editor/items/ColorStatus";
import FieldWidget, {
  useOnWidgetChange,
} from "@/features/editor/items/FieldWidget";
import AddAfterItem from "@/features/editor/addObject/AddAfterItem";
import { itemFormName } from "@/store/scene/itemLabel";
import { actions } from "@/store/scene/state/scene.slice";
import * as select from "@/store/scene/state/selectors";
import CloseButton from "./CloseButton";
import { focusItem } from "./focusItem";
import styles from "./ItemTemplate.module.css";
import SettingsPopover from "./SettingsPopover";

/**
 * Keeps math-field focus when a control in a widened item is pressed; otherwise
 * the item narrows and the control slides out from under the pointer.
 */
const keepMathFocus: React.MouseEventHandler<HTMLFormElement> = (e) => {
  const form = e.currentTarget;
  if (
    e.target instanceof Element &&
    // Base UI renders Switch and Checkbox as spans.
    e.target.closest("button, [role=switch], [role=checkbox]") &&
    // A narrow form is its sizer's width minus its 2px of side margins.
    form.offsetWidth > (form.parentElement?.clientWidth ?? Infinity)
  ) {
    e.preventDefault();
  }
};

type Props<T extends MIT> = {
  showAlignmentBar?: boolean;
  sideContent?: React.ReactNode;
  /** Goes before the description, on its line. */
  titleStart?: React.ReactNode;
  item: MathItem<T>;
  config: MathItemConfig<T>;
  /** The object's fields. The first math field takes focus when it is added. */
  children?: React.ReactNode;
  childItem?: boolean;
};

const ItemTemplate = <T extends MIT>({
  item,
  config,
  children,
  sideContent,
  titleStart,
  showAlignmentBar = true,
  childItem = true,
}: Props<T>) => {
  const onWidgetChange = useOnWidgetChange(item);

  const dispatch = useAppDispatch();
  const store = useAppStore();
  const isActive = useAppSelector(select.isActive(item.id));
  const hasChildren = useAppSelector(select.hasChildren(item.id));
  const remove = useCallback(
    (event: React.MouseEvent) => {
      const nextId = select.focusAfterRemoving(item.id)(store.getState());
      // A pointer's next click may be on the button that is now under it.
      const preventScroll = event.detail > 0;
      dispatch(actions.remove({ id: item.id }));
      // Otherwise focus is lost with the button. Waits for the render, so that
      // speech reads the next item's new number.
      queueMicrotask(() => focusItem(nextId, { preventScroll }));
    },
    [dispatch, store, item.id],
  );

  const selectItem = useCallback(() => {
    dispatch(actions.setActiveItem({ id: item.id }));
  }, [item.id, dispatch]);
  const sizer = useRef<HTMLDivElement>(null);

  const number = useAppSelector(select.itemNumber(item.id));
  const permanent = useAppSelector(select.isPermanent(item.id));
  const addsAfter = useAppSelector(select.insertAfterId) === item.id;

  return (
    <div
      ref={sizer}
      className={classNames(styles.sizer, { [styles.raised]: addsAfter })}
    >
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- onMouseDown only selects the object, as focus does, and keeps focus for the buttons inside */}
      <form
        data-testid={`settings-${item.id}`}
        data-item-id={item.id}
        aria-label={itemFormName(item, number)}
        className={classNames(styles.container, {
          [styles.childItem]: childItem,
        })}
        onFocus={selectItem}
        onMouseDown={(event) => {
          // A press on a blank part focuses nothing in the form. Not on click,
          // which would select an object that its Remove button just removed.
          selectItem();
          keepMathFocus(event);
        }}
      >
        <div
          className={classNames(
            styles["grid-left-gutter"],
            styles["left-gutter"],
            u.positionRelative,
            u.dFlex,
            {
              [styles["item-active"]]: isActive,
            },
          )}
        >
          {showAlignmentBar && <div className={styles["vertical-line"]} />}
          {number !== undefined && (
            // Hidden from screen readers, since the form's name has it.
            <span className={styles.number} aria-hidden="true">
              {number}
            </span>
          )}
          {sideContent}
          {isMathGraphic(item) && <ColorStatus item={item} />}
        </div>
        <div className={styles["grid-center-top"]}>
          {titleStart}
          <div className={styles.title}>
            <FieldWidget
              widget={WidgetType.AutosizeText}
              label={config.properties.description.label}
              name="description"
              value={item.properties.description}
              onChange={onWidgetChange}
              className={styles.description}
            />
          </div>
        </div>
        <div className={styles["grid-center-bottom"]}>{children}</div>
        <div
          className={classNames(
            styles["grid-right-gutter-top"],
            u.dFlex,
            u.justifyContentEnd,
          )}
        >
          <CloseButton
            disabled={permanent || hasChildren}
            className={classNames({
              [styles.hidden]: permanent,
            })}
            onClick={remove}
            label="Remove Object"
          />
        </div>
        <div
          className={classNames(
            styles["grid-right-gutter-bottom"],
            u.dFlex,
            u.justifyContentEnd,
          )}
        >
          {config.settingsProperties.length > 0 && (
            <SettingsPopover item={item} config={config} />
          )}
        </div>
      </form>
      {addsAfter && <AddAfterItem item={item} number={number} anchor={sizer} />}
    </div>
  );
};

export default ItemTemplate;
