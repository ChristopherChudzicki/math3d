import React, { createContext, useContext, useState } from "react";

const IsOpenContext = createContext(false);
const SetIsOpenContext = createContext<(isOpen: boolean) => void>(() => {});

/** Lets the list show where the open Add Object menu would add. */
const HeaderMenuProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <SetIsOpenContext.Provider value={setIsOpen}>
      <IsOpenContext.Provider value={isOpen}>{children}</IsOpenContext.Provider>
    </SetIsOpenContext.Provider>
  );
};

const useIsHeaderMenuOpen = (): boolean => useContext(IsOpenContext);
const useSetIsHeaderMenuOpen = () => useContext(SetIsOpenContext);

export { HeaderMenuProvider, useIsHeaderMenuOpen, useSetIsHeaderMenuOpen };
