import React from "react";
import { Menu } from "@/ui/Menu";
import { RENDERER_KEYS, RENDERERS } from "@/services/renderer/renderers";
import { useRenderer } from "@/services/renderer/useRenderer";

/** The menu's renderer choice, shown when there is one to make. */
const RendererMenuGroup: React.FC = () => {
  const { renderer, chooseRenderer } = useRenderer();
  if (RENDERER_KEYS.length < 2) return null;
  return (
    <>
      <Menu.RadioGroup value={renderer} onValueChange={chooseRenderer}>
        <Menu.GroupLabel>Renderer</Menu.GroupLabel>
        {RENDERER_KEYS.map((key) => (
          <Menu.RadioItem key={key} value={key}>
            {RENDERERS[key].menuLabel}
          </Menu.RadioItem>
        ))}
      </Menu.RadioGroup>
      <Menu.Separator />
    </>
  );
};

export default RendererMenuGroup;
