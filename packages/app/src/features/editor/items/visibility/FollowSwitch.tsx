import type { MathGraphic } from "@math3d/mathitem-configs";
import React, { useId } from "react";
import Switch from "@/ui/Switch";
import { useAppDispatch } from "@/store/hooks";
import { actions } from "@/store/scene/state/scene.slice";
import { visibilityMode } from "@/store/scene/state/util";
import { useOwnVisibility } from "@/store/scene/evaluation/mathScope";
import { useMathScope } from "@/store/scene/evaluation/useMathScope";

/**
 * A "Follow Calculated Visibility" label and switch: whether Calculated
 * Visibility decides. Turning it off leaves the item
 * on or off as it was, even in a hidden folder.
 */
const FollowSwitch: React.FC<{ item: MathGraphic }> = ({ item }) => {
  const dispatch = useAppDispatch();
  const isOn = useOwnVisibility(useMathScope(), item);
  const mode = visibilityMode(item.properties);
  const labelId = useId();
  return (
    <>
      <span id={labelId}>Follow Calculated Visibility</span>
      <Switch
        aria-labelledby={labelId}
        checked={mode === "following"}
        disabled={mode === "none"}
        onCheckedChange={(checked) => {
          dispatch(
            checked
              ? actions.followCalculatedVisibility({ ids: [item.id] })
              : actions.setProperties({
                  id: item.id,
                  type: item.type,
                  properties: {
                    visible: isOn,
                    useCalculatedVisibility: false,
                  },
                }),
          );
        }}
      />
    </>
  );
};

export default FollowSwitch;
