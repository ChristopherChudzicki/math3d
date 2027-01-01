import { validators } from "@math3d/validators";
import { MathItemType, WidgetType } from "../constants";
import type {
  IMathItem,
  IMathItemConfig,
  MathItemGenerator,
} from "../interfaces";
import { description, visible } from "../shared";

interface FolderProperties {
  description: string;
  isCollapsed: string; // eval to boolean;
  /** Whether its graphics are drawn. A graphic must also be on itself. */
  visible: boolean;
}

const defaultValues: FolderProperties = {
  isCollapsed: "false",
  visible: true,
  description: "Folder",
};

const make: MathItemGenerator<MathItemType.Folder, FolderProperties> = (
  id,
) => ({
  id,
  type: MathItemType.Folder,
  properties: { ...defaultValues },
});

type EvaluatedProperties = {
  isCollapsed: boolean;
};

const config: IMathItemConfig<
  MathItemType.Folder,
  FolderProperties,
  EvaluatedProperties
> = {
  type: MathItemType.Folder,
  label: "Folder",
  properties: {
    description,
    isCollapsed: {
      name: "isCollapsed",
      label: "Collapse Folder",
      widget: WidgetType.MathBoolean,
      validate: validators.boolean,
    },
    visible,
  },
  settingsProperties: [],
  make,
};

type Folder = IMathItem<MathItemType.Folder, FolderProperties>;

export type { Folder, FolderProperties, EvaluatedProperties };
export { config };
