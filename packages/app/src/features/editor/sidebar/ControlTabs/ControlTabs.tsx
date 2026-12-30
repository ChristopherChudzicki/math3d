import React, { useCallback, useEffect, useRef } from "react";
import { Tabs } from "@/ui/Tabs";
import ScrollingYOverflowX from "@/ui/ScrollingOverflow";
import { useAppSelector } from "@/store/hooks";
import { useDispatch } from "react-redux";
import { actions } from "@/store/scene/state/scene.slice";
import { MAIN_FOLDER, SETTINGS_FOLDER } from "@/store/scene/state/util";
import useKeyboardInset from "@/features/editor/virtualKeyboard/useKeyboardInset";
import { scrollFocusedFieldIntoView } from "@/util/scrollFieldIntoView";
import styles from "./ControlTabs.module.css";

type Props = {
  loading: boolean;
  mainContent: React.ReactNode;
  setupContent: React.ReactNode;
  tabBarExtraContent: React.ReactNode;
};

const ControlTabs: React.FC<Props> = (props) => {
  const activeTab = useAppSelector((state) => state.scene.activeTabId);
  const dispatch = useDispatch();
  const bottomInset = useKeyboardInset();
  const root = useRef<HTMLDivElement>(null);
  const previousInset = useRef(bottomInset);
  // Focusing a math field can open the math keyboard, which then covers it.
  // Only as it opens: as it closes, the user may have scrolled elsewhere.
  useEffect(() => {
    const grew = bottomInset > previousInset.current;
    previousInset.current = bottomInset;
    if (grew && root.current) scrollFocusedFieldIntoView(root.current);
  }, [bottomInset]);
  const handleChange = useCallback(
    (newValue: string) => {
      dispatch(actions.setActiveTab({ id: newValue }));
    },
    [dispatch],
  );
  return (
    <Tabs.Root ref={root} value={activeTab} onValueChange={handleChange}>
      <div className={styles.tabsHeader}>
        <Tabs.List aria-label="Scene controls">
          <Tabs.Tab className={styles.tab} value={MAIN_FOLDER}>
            Main
          </Tabs.Tab>
          <Tabs.Tab className={styles.tab} value={SETTINGS_FOLDER}>
            Setup
          </Tabs.Tab>
        </Tabs.List>
        <div className={styles.tabListExtra}>{props.tabBarExtraContent}</div>
      </div>
      {/* Base UI makes panels tab stops; these start with controls. */}
      <Tabs.Panel
        aria-busy={props.loading && activeTab === MAIN_FOLDER}
        value={MAIN_FOLDER}
        tabIndex={-1}
      >
        <ScrollingYOverflowX
          className={styles.scrollingOverflow}
          bottomInset={bottomInset}
        >
          {props.mainContent}
        </ScrollingYOverflowX>
      </Tabs.Panel>
      <Tabs.Panel
        aria-busy={props.loading && activeTab === SETTINGS_FOLDER}
        value={SETTINGS_FOLDER}
        tabIndex={-1}
      >
        <ScrollingYOverflowX
          className={styles.scrollingOverflow}
          bottomInset={bottomInset}
        >
          {props.setupContent}
        </ScrollingYOverflowX>
      </Tabs.Panel>
    </Tabs.Root>
  );
};

export default ControlTabs;
