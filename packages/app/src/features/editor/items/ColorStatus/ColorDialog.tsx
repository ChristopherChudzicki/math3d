import {
  MathGraphic,
  colorsAndGradients,
  colors,
  getColorConfig,
} from "@math3d/mathitem-configs";
import type { ParseableObjs } from "@math3d/parser";
import React, { useCallback, useState } from "react";
import ColorPicker, { OnColorChange } from "@/ui/ColorPicker";
import { Tabs } from "@/ui/Tabs";

// Not from FieldWidget's index: it renders ColorWidget, which renders this.
import { useOnWidgetChange } from "@/features/editor/items/FieldWidget/hooks";
import ErrorTooltip from "@/features/editor/items/FieldWidget/ErrorTooltip";
import rhsError from "@/features/editor/items/FieldWidget/rhsError";
import MathValue from "@/features/editor/items/FieldWidget/MathValue";
import { OnWidgetChange } from "@/features/editor/items/FieldWidget/types";
import { useMathScope } from "@/store/scene/evaluation/useMathScope";
import { useMathErrors } from "@/store/scene/evaluation/mathScope";
import ReadonlyMathField from "@/features/editor/items/FieldWidget/ReadonlyMathField";
import { useSampleFaultErrors } from "@/features/editor/items/forms/useSampleFaultErrors";
import styles from "./ColorDialog.module.css";

type GraphicWithColorExpr = MathGraphic & {
  properties: { colorExpr: ParseableObjs["function"] };
};

const hasColorExpr = (
  graphic: MathGraphic,
): graphic is GraphicWithColorExpr => {
  return "colorExpr" in graphic.properties;
};

interface ColorExprProps {
  onChange: OnWidgetChange<ParseableObjs["function"]>;
  item: GraphicWithColorExpr;
}

const COLOR_EXPR = ["colorExpr"] as const;

const ColorExprInput: React.FC<ColorExprProps> = (props) => {
  const { onChange, item } = props;
  const mathScope = useMathScope();
  const errors = useMathErrors(mathScope, item.id, COLOR_EXPR);
  const faults = useSampleFaultErrors(item, COLOR_EXPR);
  const colorExpr = rhsError(errors.colorExpr) ?? faults.colorExpr;
  const onWidgetChange: OnWidgetChange<string> = useCallback(
    (e) => {
      onChange({
        name: "colorExpr",
        value: {
          ...item.properties.colorExpr,
          rhs: e.value,
        },
      });
    },
    [onChange, item.properties.colorExpr],
  );
  const lhs = `f(${item.properties.colorExpr.params.join(", ")}) =`;
  return (
    <div>
      <ReadonlyMathField value={lhs} />
      <ErrorTooltip error={colorExpr} text={item.properties.colorExpr.rhs}>
        <MathValue
          label="Color Expression"
          name="colorExpr"
          className={styles.expression}
          onChange={onWidgetChange}
          error={colorExpr}
          value={item.properties.colorExpr.rhs}
        />
      </ErrorTooltip>
    </div>
  );
};

/**
 * The colors that values from 0 to 1 take: the gradient, or one color
 * throughout when the surface's color is solid.
 */
const ColorMapBar: React.FC<{ color: string }> = ({ color }) => {
  const config = getColorConfig(color);
  const name = config.label || config.value;
  return (
    <div className={styles.bar}>
      <div
        className={styles.preview}
        style={{ background: config.backgroundPreview }}
        role="img"
        aria-label={
          config.type === "gradient"
            ? `${name}, from 0 to 1`
            : `${name} for every value`
        }
      />
      <div className={styles.ends} aria-hidden="true">
        <span>0</span>
        <span>1</span>
      </div>
    </div>
  );
};

interface ColorDialogProps {
  item: MathGraphic;
  className?: string;
}

const ColorDialog: React.FC<ColorDialogProps> = (props) => {
  const { item } = props;
  const onWidgetChange = useOnWidgetChange(item);
  const onColorChange: OnColorChange = useCallback(
    (event) => onWidgetChange({ name: "color", value: event.value }),
    [onWidgetChange],
  );
  const pickerColors = hasColorExpr(item) ? colorsAndGradients : colors;
  const [tab, setTab] = useState("color");
  return (
    <div className={props.className}>
      {hasColorExpr(item) ? (
        <Tabs.Root value={tab} onValueChange={setTab}>
          <Tabs.List aria-label="Color mode">
            <Tabs.Tab value="color">Color</Tabs.Tab>
            <Tabs.Tab value="colormap">Color Map</Tabs.Tab>
          </Tabs.List>
          {/* Base UI makes panels tab stops; these start with controls. */}
          <Tabs.Panel value="color" className={styles.panel} tabIndex={-1}>
            <ColorPicker
              colors={pickerColors}
              value={item.properties.color}
              onChange={onColorChange}
            />
          </Tabs.Panel>
          <Tabs.Panel value="colormap" className={styles.panel} tabIndex={-1}>
            <ColorMapBar color={item.properties.color} />
            <ColorExprInput item={item} onChange={onWidgetChange} />
          </Tabs.Panel>
        </Tabs.Root>
      ) : (
        <ColorPicker
          colors={pickerColors}
          value={item.properties.color}
          onChange={onColorChange}
        />
      )}
    </div>
  );
};

export default ColorDialog;
