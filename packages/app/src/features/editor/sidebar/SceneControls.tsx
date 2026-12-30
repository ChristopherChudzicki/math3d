import React from "react";

import MathItemsList from "@/features/editor/items/MathItemsList/MathItemsList";
import AddObjectButton from "@/features/editor/addObject/AddObjectButton";
import AddAtEnd from "@/features/editor/addObject/AddAtEnd";
import { HeaderMenuProvider } from "@/features/editor/addObject/HeaderMenuContext";
import ControlTabs from "./ControlTabs";
import styles from "./SceneControls.module.css";

type Props = {
  /**
   * Whether the scene is still loading. Scene data-loading lives in
   * `useSceneLoader` (mounted by the page), not here — `SceneControls` is
   * presentation-only and reads scene state from Redux.
   */
  loading: boolean;
};

const SceneControls: React.FC<Props> = ({ loading }) => {
  return (
    <HeaderMenuProvider>
      <ControlTabs
        loading={loading}
        tabBarExtraContent={
          <AddObjectButton className={styles.AddObjectButton} />
        }
        mainContent={
          <>
            <MathItemsList rootId="main" />
            {!loading && <AddAtEnd />}
          </>
        }
        setupContent={<MathItemsList rootId="setup" />}
      />
    </HeaderMenuProvider>
  );
};

export default SceneControls;
