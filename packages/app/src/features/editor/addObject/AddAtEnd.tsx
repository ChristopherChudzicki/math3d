import React from "react";
import Button from "@/ui/Button";
import AddObjectMenu from "./AddObjectMenu";
import styles from "./AddAtEnd.module.css";

/** The row after the last object. Adds there, whatever is selected. */
const AddAtEnd: React.FC = () => (
  <AddObjectMenu
    at="end"
    side="right"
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
);

export default AddAtEnd;
