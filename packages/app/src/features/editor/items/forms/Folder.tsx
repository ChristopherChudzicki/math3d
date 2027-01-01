import classNames from "classnames";
import { Icon } from "@iconify/react/offline";
import chevronDown from "@iconify-icons/lucide/chevron-down";
import folderOutline from "@iconify-icons/lucide/folder";
import {
  mathItemConfigs as configs,
  MathItemType as MIT,
} from "@math3d/mathitem-configs";
import React, { useCallback } from "react";

import IconButton from "@/ui/IconButton";
import { Tooltip } from "@/ui/Tooltip";
import { positioning } from "@/util/styles";
import u from "@/util/styles/utils.module.css";
import itemIcons from "@/features/editor/items/itemIcons";
import ItemTemplate from "@/features/editor/items/templates/ItemTemplate";
import { useMathResults } from "@/store/scene/evaluation/mathScope";
import { useOnWidgetChange } from "@/features/editor/items/FieldWidget";
import { WidgetChangeEvent } from "@/features/editor/items/FieldWidget/types";
import { useMathScope } from "@/store/scene/evaluation/useMathScope";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { actions } from "@/store/scene/state/scene.slice";
import { folderIsOn } from "@/store/scene/state/selectors";
import styles from "./Folder.module.css";
import { MathItemForm } from "./interfaces";

interface CollapseButtonProps {
  onClick: React.MouseEventHandler;
  isCollapsed: boolean;
}

const CollapseButton: React.FC<CollapseButtonProps> = ({
  onClick,
  isCollapsed,
}) => {
  return (
    <IconButton
      size="sm"
      onClick={onClick}
      className={styles.collapseButton}
      label="Folder contents"
      aria-expanded={!isCollapsed}
    >
      <span
        className={classNames(
          {
            [styles["rotate-90"]]: isCollapsed,
            [styles["rotate-0"]]: !isCollapsed,
          },
          u.dFlex,
          u.alignItemsCenter,
          u.justifyContentCenter,
        )}
      >
        <Icon icon={chevronDown} aria-hidden="true" />
      </span>
    </IconButton>
  );
};

/**
 * Turns the folder's graphics all off if any is on (`isOnForFolder`), and
 * otherwise all on. The icon is filled while any is on.
 */
const VisibilityButton: React.FC<{ id: string; isOn: boolean }> = ({
  id,
  isOn,
}) => {
  const dispatch = useAppDispatch();
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        render={
          <IconButton
            label="Show folder graphics"
            aria-pressed={isOn}
            className={classNames(
              positioning["absolute-centered"],
              styles.visibilityButton,
            )}
            onClick={() => dispatch(actions.toggleFolderGraphics({ id }))}
          >
            <Icon
              icon={isOn ? itemIcons[MIT.Folder] : folderOutline}
              aria-hidden="true"
            />
          </IconButton>
        }
      />
      <Tooltip.Popup>Show or hide this folder&apos;s graphics</Tooltip.Popup>
    </Tooltip.Root>
  );
};

const EVALUATED_PROPS = ["isCollapsed"];

const Folder: MathItemForm<MIT.Folder> = ({ item }) => {
  const mathScope = useMathScope();
  const evaluated = useMathResults(mathScope, item.id, EVALUATED_PROPS);
  const isCollapsed = !!evaluated.isCollapsed;
  const onWidgetChange = useOnWidgetChange(item);
  const isOn = useAppSelector(folderIsOn(item.id));
  const onClick = useCallback(() => {
    const value = String(!isCollapsed);
    const event: WidgetChangeEvent = {
      value,
      name: "isCollapsed",
    };
    onWidgetChange(event);
  }, [isCollapsed, onWidgetChange]);
  return (
    <ItemTemplate
      item={item}
      childItem={false}
      config={configs[MIT.Folder]}
      showAlignmentBar={false}
      sideContent={
        isOn !== undefined && <VisibilityButton id={item.id} isOn={isOn} />
      }
      titleStart={
        <CollapseButton onClick={onClick} isCollapsed={isCollapsed} />
      }
    />
  );
};

export default Folder;
