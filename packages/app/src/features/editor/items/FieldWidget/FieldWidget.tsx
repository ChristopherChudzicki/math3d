import { WidgetType } from "@math3d/mathitem-configs";
import type { SelectOption } from "@math3d/mathitem-configs";
import React from "react";
import invariant from "tiny-invariant";

import AutosizeText from "./AutosizeText";
import ColorWidget from "./ColorWidget";
import MathBoolean from "./MathBoolean";
import MathValue from "./MathValue";
import SelectWidget from "./SelectWidget";
import TextInput from "./TextInput";
import { IWidgetProps } from "./types";
import ErrorTooltip from "./ErrorTooltip";

type WidgetProps = IWidgetProps & {
  widget: WidgetType;
  /** The choices of a `WidgetType.Select` field. */
  options?: readonly SelectOption[];
};

const getWidgetComponent = ({ widget, options, ...props }: WidgetProps) => {
  if (widget === WidgetType.MathValue) return <MathValue {...props} />;
  if (widget === WidgetType.MathBoolean) return <MathBoolean {...props} />;
  if (widget === WidgetType.Color) return <ColorWidget {...props} />;
  if (widget === WidgetType.AutosizeText) return <AutosizeText {...props} />;
  if (widget === WidgetType.Text) return <TextInput {...props} />;
  if (widget === WidgetType.Select) {
    invariant(options, `Select field "${props.name}" has no options`);
    return <SelectWidget {...props} options={options} />;
  }
  throw new Error(`Unrecognized form widget`);
};

const FieldWidget: React.FC<WidgetProps> = (props) => {
  const widgetComponent = getWidgetComponent(props);
  return (
    <ErrorTooltip error={props.error} text={props.value}>
      {widgetComponent}
    </ErrorTooltip>
  );
};

export default FieldWidget;
export type { WidgetProps };
