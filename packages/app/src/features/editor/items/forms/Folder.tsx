import classNames from "classnames";
import { Icon } from "@iconify/react/offline";
import chevronDown from "@iconify-icons/lucide/chevron-down";
import {
  mathItemConfigs as configs,
  MathItemType as MIT,
} from "@math3d/mathitem-configs";
import React, { useCallback } from "react";

import IconButton from "@/ui/IconButton";
import { positioning } from "@/util/styles";
import u from "@/util/styles/utils.module.css";
import ItemTemplate from "@/features/editor/items/templates/ItemTemplate";
import { useMathResults } from "@/store/scene/evaluation/mathScope";
import { useOnWidgetChange } from "@/features/editor/items/FieldWidget";
import { WidgetChangeEvent } from "@/features/editor/items/FieldWidget/types";
import { useMathScope } from "@/store/scene/evaluation/useMathScope";
import styles from "./Folder.module.css";
import { MathItemForm } from "./interfaces";

interface FolderButtonProps {
  onClick: React.MouseEventHandler;
  isCollapsed: boolean;
}

const FolderButton: React.FC<FolderButtonProps> = ({
  onClick,
  isCollapsed,
}) => {
  return (
    <IconButton
      size="sm"
      onClick={onClick}
      className={classNames(
        positioning["absolute-centered"],
        styles.toggleButton,
      )}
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

const EVALUATED_PROPS = ["isCollapsed"];

const Folder: MathItemForm<MIT.Folder> = ({ item }) => {
  const mathScope = useMathScope();
  const evaluated = useMathResults(mathScope, item.id, EVALUATED_PROPS);
  const isCollapsed = !!evaluated.isCollapsed;
  const onWidgetChange = useOnWidgetChange(item);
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
      sideContent={<FolderButton onClick={onClick} isCollapsed={isCollapsed} />}
    />
  );
};

export default Folder;
