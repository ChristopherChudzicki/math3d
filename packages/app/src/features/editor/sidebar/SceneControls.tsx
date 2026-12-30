import React from "react";

import MathItemsList from "@/features/editor/items/MathItemsList/MathItemsList";
import AddObjectButton from "@/features/editor/addObject/AddObjectButton";
import AddAtEnd from "@/features/editor/addObject/AddAtEnd";
import { AddMenuOpenProvider } from "@/features/editor/addObject/AddMenuOpenContext";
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
    <AddMenuOpenProvider>
      <ControlTabs
        loading={loading}
        tabBarExtraContent={
          <AddObjectButton
            className={styles.AddObjectButton}
            loading={loading}
          />
        }
        mainContent={
          <>
            <MathItemsList rootId="main" />
            {!loading && <AddAtEnd />}
          </>
        }
        setupContent={<MathItemsList rootId="setup" />}
      />
    </AddMenuOpenProvider>
  );
};

export default SceneControls;
