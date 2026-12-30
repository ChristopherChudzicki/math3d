import React, { useState } from "react";
import Button from "@/ui/Button";
import AddObjectMenu from "./AddObjectMenu";
import { useSetIsHeaderMenuOpen } from "./HeaderMenuContext";
import styles from "./AddObjectButton.module.css";

type Props = {
  className?: string;
};

const AddObjectButton: React.FC<Props> = (props) => {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const setIsOpen = useSetIsHeaderMenuOpen();
  return (
    <div ref={setAnchor} className={props.className}>
      <AddObjectMenu
        anchor={anchor}
        onOpenChange={setIsOpen}
        trigger={<Button className={styles.trigger}>Add Object</Button>}
      />
    </div>
  );
};

export default AddObjectButton;
