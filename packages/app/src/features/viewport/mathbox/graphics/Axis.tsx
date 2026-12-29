import React, { useMemo } from "react";
import * as MB from "mathbox-react";
import { MathItemType } from "@math3d/mathitem-configs";
import {
  useFinalVisibility,
  useMathItemResults,
} from "@/store/scene/evaluation/mathScope";
import { useMathScope } from "@/store/scene/evaluation/useMathScope";
import { useDefaultZOrder } from "@/store/scene/evaluation/zOrders";
import useAxesInfo, {
  AXIS_INDEX,
} from "@/features/viewport/shared/useAxesInfo";
import { GraphicComponent } from "./interfaces";

const props = [
  "labelVisible",
  "ticksVisible",
  "opacity",
  "width",
  "zIndex",
  "zBias",
  "zOrder",
  "start",
  "end",
  "size",
  "divisions",
] as const;

const LABEL_OFFSET = [0, 30, 0];
const Axis: GraphicComponent<MathItemType.Axis> = ({ item }) => {
  const scope = useMathScope();
  const defaultZOrder = useDefaultZOrder(item.id);
  const { color, axis, label } = item.properties;
  const {
    opacity,
    width,
    zIndex,
    zBias,
    zOrder = defaultZOrder,
    start,
    end,
    size,
    divisions,
    ticksVisible,
    labelVisible,
  } = useMathItemResults(scope, item, props);
  const { range } = useAxesInfo();
  const [, max] = range[AXIS_INDEX[axis]];
  const finalVisibility = useFinalVisibility(scope, item);
  const tickLabelProps = axis === "z" ? { offset: [20, 0, 0] } : {};
  const labelPosData = useMemo(() => {
    if (axis === "x") return [max, 0, 0];
    if (axis === "y") return [0, max, 0];
    if (axis === "z") return [0, 0, max];
    return [];
  }, [axis, max]);
  return !finalVisibility ? null : (
    <MB.Group>
      <MB.Axis
        axis={axis}
        color={color}
        width={width}
        opacity={opacity}
        zIndex={zIndex}
        zBias={zBias}
        zOrder={zOrder}
        end={end}
        start={start}
        size={size}
      />
      <MB.Scale axis={axis} divide={divisions} zero={false} />
      {ticksVisible && (
        <MB.Group>
          <MB.Ticks color={color} width={2} zOrder={zOrder} />
          <MB.Format digits={2} />
          <MB.Label {...tickLabelProps} zOrder={zOrder} />
        </MB.Group>
      )}
      {labelVisible && (
        <MB.Group>
          <MB.Array live={false} channels={3} data={labelPosData} />
          <MB.Text live={false} data={[label]} />
          <MB.Label offset={LABEL_OFFSET} zOrder={zOrder} />
        </MB.Group>
      )}
    </MB.Group>
  );
};

export default Axis;
