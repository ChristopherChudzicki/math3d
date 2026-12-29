import React from "react";
import Header, { Wordmark } from "@/ui/Header";
import Anchor from "@/ui/Anchor";

import lightbulb from "@iconify-icons/lucide/lightbulb";
import info from "@iconify-icons/lucide/info";
import SceneActions from "@/features/sceneActions/SceneActions";

import { RENDERER_SETTING_ID } from "@/services/renderer/focusRendererSetting";
import { useAuthStatus } from "@/services/auth/useAuthStatus";
import { DISPLAY_AUTH_FLOWS } from "@/config/displayAuthFlows";
import type { AuthStatus } from "@/services/auth/useAuthStatus";
import { useOverlay } from "@/services/overlays/useOverlay";
import { useSignInDialog } from "@/services/overlays/useSignInDialog";
import Button from "@/ui/Button";
import circleUser from "@iconify-icons/lucide/circle-user";
import trash2 from "@iconify-icons/lucide/trash-2";
import list from "@iconify-icons/lucide/list";
import { useUserMe } from "@math3d/api";
import sigma from "@iconify-icons/lucide/sigma";
import { Icon } from "@iconify/react/offline";
import folderOpen from "@iconify-icons/lucide/folder-open";
import { Menu } from "@/ui/Menu";
import { OPEN_SCENES_BUTTON_ID } from "@/features/library/constants";

import UserMenu from "@/features/auth/UserMenu";
import RendererMenuGroup from "./RendererMenuGroup";
import styles from "./Header.module.css";

const LoginButtons: React.FC<{
  isAuthenticated: AuthStatus;
}> = ({ isAuthenticated }) => {
  const signIn = useSignInDialog();
  if (isAuthenticated !== "unauthenticated" || !DISPLAY_AUTH_FLOWS) return null;
  return (
    <Button
      className={styles["sign-in"]}
      variant="ghost"
      onClick={() => signIn.open()}
    >
      <Icon icon={circleUser} aria-hidden="true" />
      Sign in
    </Button>
  );
};

const UserMenuItems: React.FC<{ authStatus: AuthStatus }> = ({
  authStatus,
}) => {
  const { open } = useOverlay();
  const { open: openSignIn } = useSignInDialog();
  const isAuthenticated = authStatus === "authenticated";
  return (
    <>
      {/* Not `!isAuthenticated`: while the me-query is still in flight the
          answer is unknown, and offering to sign in is the wrong guess for a
          user who already has a session. */}
      {authStatus === "unauthenticated" && DISPLAY_AUTH_FLOWS && (
        <Menu.Item
          icon={<Icon icon={circleUser} aria-hidden="true" />}
          onClick={() => openSignIn()}
        >
          Sign in
        </Menu.Item>
      )}
      {(isAuthenticated || DISPLAY_AUTH_FLOWS) && (
        <Menu.Item
          icon={<Icon icon={list} aria-hidden="true" />}
          onClick={() => open("scenes", { list: "me" })}
        >
          My Scenes
        </Menu.Item>
      )}
      <Menu.Item
        icon={<Icon icon={lightbulb} aria-hidden="true" />}
        onClick={() => open("scenes", { list: "examples" })}
      >
        Examples
      </Menu.Item>
      <Menu.LinkItem
        icon={<Icon icon={sigma} aria-hidden="true" />}
        render={<Anchor to="/app/help/reference" target="_blank" />}
      >
        Function Reference
      </Menu.LinkItem>
      <Menu.Separator />
      <RendererMenuGroup />
      <Menu.Item
        icon={<Icon icon={info} aria-hidden="true" />}
        onClick={() => open("about")}
      >
        About
      </Menu.Item>
      {isAuthenticated && (
        <Menu.Item
          icon={<Icon icon={trash2} aria-hidden="true" />}
          tone="danger"
          onClick={() => open("delete-account")}
        >
          Delete Account
        </Menu.Item>
      )}
      {isAuthenticated && (
        <Menu.Item
          icon={<Icon icon={circleUser} aria-hidden="true" />}
          onClick={() => open("logout")}
        >
          Sign out
        </Menu.Item>
      )}
    </>
  );
};

type AppHeaderProps = {
  title: React.ReactNode;
};

const OpenScenesButton: React.FC<{ authStatus: AuthStatus }> = ({
  authStatus,
}) => {
  const { open } = useOverlay();
  return (
    <Button
      id={OPEN_SCENES_BUTTON_ID}
      variant="ghost"
      aria-label="Math3d, open scenes"
      className={styles["open-scenes"]}
      onClick={() =>
        open("scenes", {
          list: authStatus === "authenticated" ? "me" : "examples",
        })
      }
    >
      <Icon icon={folderOpen} aria-hidden="true" />
      <Wordmark />
    </Button>
  );
};

const AppHeader: React.FC<AppHeaderProps> = (props) => {
  const authStatus = useAuthStatus();
  const userQuery = useUserMe();
  return (
    <Header
      brand={<OpenScenesButton authStatus={authStatus} />}
      title={props.title}
      nav={
        <>
          <SceneActions />
          <LoginButtons isAuthenticated={authStatus} />
          <UserMenu
            authStatus={authStatus}
            email={userQuery.data?.email}
            triggerId={RENDERER_SETTING_ID}
          >
            <UserMenuItems authStatus={authStatus} />
          </UserMenu>
        </>
      }
    />
  );
};

export default AppHeader;
