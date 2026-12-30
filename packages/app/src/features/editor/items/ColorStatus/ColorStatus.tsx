import classNames from "classnames";
import { Icon } from "@iconify/react/offline";
import { getColorConfig, MathItemType } from "@math3d/mathitem-configs";
import type { MathGraphic } from "@math3d/mathitem-configs";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useToggle } from "@/util/hooks";
import { useLongAndShortClick } from "@/util/hooks/useLongAndShortClick";

import { positioning } from "@/util/styles";
import { Popover } from "@/ui/Popover";
import type { PopoverRootProps } from "@/ui/Popover";
import { Tooltip } from "@/ui/Tooltip";
import { showNotice } from "@/ui/Toast/toasts";
import { shallowEqual } from "react-redux";
import { useAppDispatch, useAppSelector, useAppStore } from "@/store/hooks";
import { actions } from "@/store/scene/state/scene.slice";
import { useMathScope } from "@/store/scene/evaluation/useMathScope";
import { useOwnVisibility } from "@/store/scene/evaluation/mathScope";
import itemIcons from "@/features/editor/items/itemIcons";
import VisibilityBadge from "@/features/editor/items/visibility/VisibilityBadge";
import { hiddenFolderOf } from "@/store/scene/state/selectors";
import type { SceneState } from "@/store/scene/state/interfaces";
import { graphicsIn, visibilityMode } from "@/store/scene/state/util";
import ColorPopup from "./ColorPopup";
import needsDarkIcon from "./needsDarkIcon";
import styles from "./ColorStatus.module.css";

const TOOLTIP_DELAY = 800;

const setFolderVisible = (id: string, visible: boolean) =>
  actions.setProperties({
    id,
    type: MathItemType.Folder,
    properties: { visible },
  });

/** A folder and its graphics, except `itemId`, to see whether any changed. */
const restOfFolder = (scene: SceneState, folderId: string, itemId: string) => [
  scene.items[folderId],
  ...graphicsIn(scene, folderId).filter(({ id }) => id !== itemId),
];

interface Props {
  item: MathGraphic;
}

const ColorStatus: React.FC<Props> = (props) => {
  const { item } = props;
  const [dialogVisible, setDialogVisible] = useToggle(false);
  const [buttonEl, setButtonEl] = useState<HTMLElement | null>(null);
  const { color } = item.properties;
  const mathScope = useMathScope();
  const isOn = useOwnVisibility(mathScope, item);
  const hiddenFolder = useAppSelector(hiddenFolderOf(item.id));
  const isDrawn = isOn && hiddenFolder === undefined;
  const mode = visibilityMode(item.properties);
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const loadCount = useAppSelector((state) => state.scene.loadCount);
  const closeNotice = useRef<() => void>(undefined);
  // Rows can survive a scene switch (the next scene may reuse ids), so a load
  // closes the notice too.
  useEffect(() => () => closeNotice.current?.(), [loadCount]);
  // Once the item isn't manual, there's nothing left to undo.
  useEffect(() => {
    if (mode !== "manual") closeNotice.current?.();
  }, [mode]);
  const colorAndStyle = useMemo(() => getColorConfig(color), [color]);
  const style = useMemo(
    () =>
      ({
        "--indicator-color": colorAndStyle.backgroundPreview,
      }) as React.CSSProperties,
    [colorAndStyle],
  );

  const handleButtonClick = useCallback(() => {
    if (dialogVisible) {
      setDialogVisible.off();
      return;
    }
    closeNotice.current?.();
    if (hiddenFolder !== undefined) {
      dispatch(setFolderVisible(hiddenFolder, true));
      if (isOn) return;
    }
    // Flip `isOn`, not `visible`, which the expression may be overriding.
    dispatch(
      actions.setProperties({
        id: item.id,
        type: item.type,
        properties: { visible: !isOn, useCalculatedVisibility: false },
      }),
    );
    if (mode !== "following" || !buttonEl) return;
    const { visible } = item.properties;
    const rest = () =>
      hiddenFolder === undefined
        ? undefined
        : restOfFolder(store.getState().scene, hiddenFolder, item.id);
    const restAfterClick = rest();
    closeNotice.current = showNotice({
      description: isOn ? "Hidden by hand." : "Shown by hand.",
      anchor: buttonEl,
      action: {
        label: "Undo",
        // The notice closes if the expression is cleared or the item removed.
        onClick: () => {
          dispatch(
            actions.setProperties({
              id: item.id,
              type: item.type,
              properties: { visible, useCalculatedVisibility: true },
            }),
          );
          // Not if it was used since: that would hide more than this click showed.
          if (
            hiddenFolder !== undefined &&
            shallowEqual(rest(), restAfterClick)
          ) {
            dispatch(setFolderVisible(hiddenFolder, false));
          }
        },
      },
    });
  }, [
    dialogVisible,
    setDialogVisible,
    dispatch,
    store,
    item,
    isOn,
    hiddenFolder,
    mode,
    buttonEl,
  ]);
  const handleOpenChange: PopoverRootProps["onOpenChange"] = (
    open,
    eventDetails,
  ) => {
    // Leave a press on the dot to handleButtonClick, which closes the
    // popover instead of toggling visibility.
    if (
      eventDetails.reason === "outside-press" &&
      eventDetails.event.target instanceof Node &&
      buttonEl?.contains(eventDetails.event.target)
    ) {
      eventDetails.cancel();
      return;
    }
    setDialogVisible(open);
  };
  const longAndShortClick = useLongAndShortClick({
    onLongClick: setDialogVisible.on,
    onClick: handleButtonClick,
  });

  return (
    <span className={classNames(styles.dot, positioning["absolute-centered"])}>
      <Tooltip.Root disabled={dialogVisible}>
        <Tooltip.Trigger
          delay={TOOLTIP_DELAY}
          render={
            <button
              type="button"
              style={style}
              ref={setButtonEl}
              aria-pressed={isDrawn}
              aria-label="Show Graphic"
              className={classNames(styles.circle, {
                [styles.empty]: !isDrawn,
              })}
              {...longAndShortClick.handlers}
            >
              {isDrawn ? (
                <Icon
                  icon={itemIcons[item.type]}
                  aria-hidden="true"
                  className={classNames(
                    styles.icon,
                    positioning["absolute-centered"],
                    {
                      [styles.onGradient]: colorAndStyle.type === "gradient",
                      [styles.dark]:
                        colorAndStyle.type === "color" &&
                        needsDarkIcon(colorAndStyle.backgroundPreview),
                    },
                  )}
                />
              ) : null}
            </button>
          }
        />
        <Tooltip.Popup>
          {hiddenFolder === undefined
            ? `Click to ${isDrawn ? "hide" : "show"}.`
            : "Folder is hidden. Click to show this object and the folder."}{" "}
          <br />
          Press and hold to change color.
        </Tooltip.Popup>
      </Tooltip.Root>
      <VisibilityBadge item={item} />
      <Popover.Root
        open={dialogVisible}
        onOpenChange={handleOpenChange}
        modal="trap-focus"
      >
        <ColorPopup item={item} anchor={buttonEl} />
      </Popover.Root>
    </span>
  );
};

export default ColorStatus;
