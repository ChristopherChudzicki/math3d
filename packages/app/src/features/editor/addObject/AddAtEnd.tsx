import React from "react";
import Button from "@/ui/Button";
import { useAppSelector } from "@/store/hooks";
import * as select from "@/store/scene/state/selectors";
import AddObjectMenu from "./AddObjectMenu";
import NewObjectMarker from "./NewObjectMarker";
import styles from "./AddAtEnd.module.css";

/** The row after the last object. Adds there, whatever is selected. */
const AddAtEnd: React.FC = () => {
  const addsAtEnd = useAppSelector(select.addsAtEnd);
  return (
    <>
      <div className={styles.end}>{addsAtEnd && <NewObjectMarker />}</div>
      <AddObjectMenu
        at="end"
        trigger={
          <Button
            variant="ghost"
            className={styles.button}
            aria-label="Add object at end of list"
          >
            + Add object
          </Button>
        }
      />
    </>
  );
};

export default AddAtEnd;
