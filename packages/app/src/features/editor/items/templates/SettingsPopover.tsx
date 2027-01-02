import { Icon } from "@iconify/react/offline";
import settings from "@iconify-icons/lucide/settings";
import { isMathGraphic } from "@math3d/mathitem-configs";
import type {
  MathGraphic,
  MathItem,
  MathItemConfig,
  MathItemType,
  PropertyConfig,
} from "@math3d/mathitem-configs";
import React, { useMemo } from "react";
import invariant from "tiny-invariant";
import Button from "@/ui/Button";
import IconButton from "@/ui/IconButton";
import FollowSwitch from "@/features/editor/items/visibility/FollowSwitch";
import { Popover } from "@/ui/Popover";
import circleHelp from "@iconify-icons/lucide/circle-help";
import FieldWidget, {
  useOnWidgetChange,
} from "@/features/editor/items/FieldWidget";
import { useMathScope } from "@/store/scene/evaluation/useMathScope";
import {
  getMathProperties,
  useMathErrors,
} from "@/store/scene/evaluation/mathScope";
import { OnWidgetChange } from "@/features/editor/items/FieldWidget/types";
import { useAppDispatch, useAppSelector, useAppStore } from "@/store/hooks";
import { actions } from "@/store/scene/state/scene.slice";
import * as select from "@/store/scene/state/selectors";
import CloseButton from "./CloseButton";
import { focusMainField } from "./focusItem";
import styles from "./SettingsPopover.module.css";

interface FormProps<T extends MathItemType> {
  config: MathItemConfig<T>;
  item: MathItem<T>;
}

type SettingsFieldProps = {
  itemId: string;
  field: PropertyConfig<string>;
  value: string;
  error?: Error;
  onWidgetChange: OnWidgetChange;
};
const SettingsField: React.FC<SettingsFieldProps> = ({
  itemId,
  field,
  onWidgetChange,
  ...others
}) => {
  const labelId = `${itemId}-${field.name}`;
  const tipId = `${itemId}-${field.name}-tip`;
  const [showTip, setShowTip] = React.useState(false);
  return (
    <>
      <span id={labelId}>{field.label}</span>
      <FieldWidget
        aria-labelledby={labelId}
        className={styles["settings-item"]}
        {...(showTip ? { "aria-describedby": tipId } : {})}
        itemId={itemId}
        label={field.label}
        widget={field.widget}
        options={field.options}
        name={field.name}
        onChange={onWidgetChange}
        {...others}
      />
      {field.description ? (
        <IconButton
          size="sm"
          label={`Show ${field.label} Description`}
          aria-pressed={showTip}
          onClick={() => setShowTip((current) => !current)}
        >
          <Icon icon={circleHelp} aria-hidden="true" />
        </IconButton>
      ) : (
        <span />
      )}
      {showTip ? (
        <p id={tipId} className={styles["tip-row"]}>
          {field.description}
        </p>
      ) : null}
    </>
  );
};

const SettingsForm = <T extends MathItemType>({
  config,
  item,
}: FormProps<T>) => {
  const onWidgetChange = useOnWidgetChange(item);
  const mathPropNames = useMemo(
    () => getMathProperties(config).map((p) => p.name),
    [config],
  );
  const mathScope = useMathScope();
  const errors = useMathErrors(mathScope, item.id, mathPropNames);
  const fields = useMemo(() => {
    const configs = config.properties as unknown as Record<
      string,
      PropertyConfig<string>
    >;
    const values = item.properties as unknown as Record<string, unknown>;
    return config.settingsProperties.map((name) => {
      const field = configs[name];
      const value = values[name];
      if (typeof value !== "string") {
        throw new Error(
          `properties[${name}] should be a string; received ${typeof value}`,
        );
      }
      return { field, value };
    });
  }, [config, item.properties]);

  return (
    <div className={styles["settings-form"]}>
      {fields.map(({ field, value }) => (
        <React.Fragment key={field.name}>
          <SettingsField
            itemId={item.id}
            field={field}
            value={value}
            error={errors[field.name]}
            onWidgetChange={onWidgetChange}
          />
          {field.name === "calculatedVisibility" && isMathGraphic(item) ? (
            <>
              <FollowSwitch item={item} />
              {/* The help-icon column */}
              <span />
            </>
          ) : null}
        </React.Fragment>
      ))}
    </div>
  );
};

/**
 * Adds a copy of `item` after it, closes the settings and focuses the copy's
 * main field.
 */
const DuplicateButton: React.FC<{ item: MathGraphic }> = ({ item }) => {
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const duplicate = () => {
    // Goes after the selected object, which is `item`: using its settings
    // selects it.
    dispatch(actions.addNewItem(item));
    const { activeItemId } = store.getState().scene;
    invariant(activeItemId, "addNewItem selects the new item");
    // Once its form has rendered. Not the popover's `finalFocus`, which waits
    // for the closing animation: keys typed meanwhile would be lost.
    queueMicrotask(() => focusMainField(activeItemId));
  };
  return (
    <Popover.Close
      render={<Button size="sm">Duplicate</Button>}
      onClick={duplicate}
    />
  );
};

/**
 * With no room beside the gear, as on a phone, the panel moves over it. By
 * default it would open on the gear's other side, which is too narrow.
 */
const BESIDE = { side: "shift", align: "shift" } as const;

interface SettingsPopoverProps {
  config: MathItemConfig;
  item: MathItem;
}

const SettingsPopover: React.FC<SettingsPopoverProps> = ({ config, item }) => {
  const permanent = useAppSelector(select.isPermanent(item.id));
  return (
    <Popover.Root>
      <Popover.Trigger
        render={
          <IconButton
            size="sm"
            label="More Settings"
            className={styles["settings-button"]}
          >
            <Icon icon={settings} aria-hidden="true" />
          </IconButton>
        }
      />
      <Popover.Popup
        side="right"
        align="start"
        collisionAvoidance={BESIDE}
        data-dndkit-no-drag
        data-testid="more-settings-form"
        className={styles.container}
      >
        {/* First, so that it takes focus on opening. If Duplicate did, holding
            Enter on the gear would add a copy. */}
        <Popover.Close
          render={<CloseButton label="Close" className={styles.close} />}
        />
        <div className={styles.header}>
          <Popover.Title>{config.label} Settings</Popover.Title>
          {/* Not for a slider, whose copy would repeat its name, or for Setup's
              objects. */}
          {isMathGraphic(item) && !permanent && <DuplicateButton item={item} />}
        </div>
        <hr className={styles.divider} />
        <SettingsForm item={item} config={config} />
      </Popover.Popup>
    </Popover.Root>
  );
};

export default SettingsPopover;
