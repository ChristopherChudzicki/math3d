import React from "react";
import Button from "@/ui/Button";
import AddObjectMenu from "./AddObjectMenu";
import styles from "./AddObjectButton.module.css";

type Props = {
  className?: string;
};

const AddObjectButton: React.FC<Props> = (props) => (
  <div className={props.className}>
    <AddObjectMenu
      trigger={<Button className={styles.trigger}>Add Object</Button>}
    />
  </div>
);

export default AddObjectButton;
