import type { SelectOption } from "@math3d/mathitem-configs";
import React from "react";
import { Select } from "@/ui/Select";
import type { IWidgetProps } from "./types";

const SelectWidget: React.FC<
  IWidgetProps & { options: readonly SelectOption[] }
> = ({
  options,
  name,
  label,
  value,
  onChange,
  className,
  style,
  "aria-labelledby": labelledBy,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
}) => (
  <Select.Root
    items={options}
    value={value}
    onValueChange={(next) => {
      if (next !== null) onChange({ name, value: next });
    }}
  >
    <Select.Trigger
      aria-label={label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      aria-invalid={invalid}
      className={className}
      style={style}
    />
    <Select.Popup>
      {options.map((option) => (
        <Select.Item key={option.value} value={option.value}>
          {option.label}
        </Select.Item>
      ))}
    </Select.Popup>
  </Select.Root>
);

export default SelectWidget;
