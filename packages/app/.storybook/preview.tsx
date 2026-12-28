import "../src/globals.css";
import "./preview.css";
import type { Preview } from "@storybook/react-vite";
import withRouter from "./withRouter";

const preview: Preview = {
  decorators: [withRouter],
  parameters: {
    // Most stories render a wrapper that takes no props. Storybook would list
    // controls for the component named in the story's title instead, and they
    // would do nothing. Stories that use their args set `disable: false`.
    controls: { disable: true },
  },
};

export default preview;
