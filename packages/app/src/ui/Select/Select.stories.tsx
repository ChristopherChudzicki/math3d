import React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Select } from ".";

const items = [
  { value: "loop", label: "Loop" },
  { value: "bounce", label: "Back and forth" },
  { value: "once", label: "Once" },
];

const PlaybackSelect: React.FC = () => (
  <Select.Root items={items} defaultValue="bounce" defaultOpen>
    <Select.Trigger aria-label="Playback" />
    <Select.Popup aria-label="Playback">
      {items.map(({ value, label }) => (
        <Select.Item key={value} value={value}>
          {label}
        </Select.Item>
      ))}
    </Select.Popup>
  </Select.Root>
);

const meta: Meta<typeof PlaybackSelect> = {
  title: "ui/Select",
  component: PlaybackSelect,
};
export default meta;

export const Open: StoryObj<typeof PlaybackSelect> = {
  parameters: { layout: "padded" },
};
