import React from "react";

import { useAppSelector } from "@/store/hooks";
import MathItemsList from "@/features/editor/items/MathItemsList/MathItemsList";
import AddObjectButton from "@/features/editor/addObject/AddObjectButton";
import AddAtEnd from "@/features/editor/addObject/AddAtEnd";
import { AddMenuOpenProvider } from "@/features/editor/addObject/AddMenuOpenContext";
import ControlTabs from "./ControlTabs";
import ItemsPlaceholder from "./ItemsPlaceholder";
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
  // Not `loading`: on the way to another scene, the store holds the last one.
  const loaded = useAppSelector((state) => state.scene.loaded);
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
            {loaded ? <MathItemsList rootId="main" /> : <ItemsPlaceholder />}
            {!loading && <AddAtEnd />}
          </>
        }
        setupContent={
          loaded ? <MathItemsList rootId="setup" /> : <ItemsPlaceholder />
        }
      />
    </AddMenuOpenProvider>
  );
};

export default SceneControls;
