import React, { createContext, useContext, useState } from "react";

const IsOpenContext = createContext(false);
const SetIsOpenContext = createContext<(isOpen: boolean) => void>(() => {});

/**
 * Whether the Add Object button's menu is open, so that the list can show
 * where it would add.
 */
const AddMenuOpenProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <SetIsOpenContext.Provider value={setIsOpen}>
      <IsOpenContext.Provider value={isOpen}>{children}</IsOpenContext.Provider>
    </SetIsOpenContext.Provider>
  );
};

const useIsAddMenuOpen = (): boolean => useContext(IsOpenContext);
const useSetIsAddMenuOpen = () => useContext(SetIsOpenContext);

export { AddMenuOpenProvider, useIsAddMenuOpen, useSetIsAddMenuOpen };
