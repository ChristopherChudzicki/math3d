import React, { useEffect, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { homeLink } from "@/services/navigation/links";
import { isApiError, useUserMeDelete } from "@math3d/api";
import { useAuthStatus } from "@/services/auth/useAuthStatus";
import { useOverlay } from "@/services/overlays/useOverlay";
import { useSignInDialog } from "@/services/overlays/useSignInDialog";
import type { OverlayProps } from "@/services/overlays/useOverlay";
import { Dialog } from "@/ui/Dialog";
import Alert from "@/ui/Alert";
import Button from "@/ui/Button";
import TextField from "@/ui/TextField";
import { TextButton } from "@/ui/TextLink";
import { useFormSubmit } from "@/util/hooks";
import { useNotifications } from "@/ui/Notifications/NotificationsContext";
import { dismissToast, showToast } from "@/ui/Toast/toasts";
import styles from "./DeleteAccountPage.module.css";

const CONFIRM_PROMPT = "Yes, permanently delete";
const CONFIRM_DESCRIPTION = `To proceed, enter "${CONFIRM_PROMPT}" exactly.`;
const FORBIDDEN_TOAST =
  "Your sign-in couldn’t be verified, so nothing was deleted. Try again.";

type DeleteAccountContentProps = {
  onDelete: () => Promise<void>;
  succeeded: boolean;
  confirmRef: React.Ref<HTMLInputElement>;
  children?: React.ReactNode;
};

/** The form, inside the popup, so the typed phrase resets each time it opens. */
const DeleteAccountContent: React.FC<DeleteAccountContentProps> = ({
  onDelete,
  succeeded,
  confirmRef,
  children,
}) => {
  const { open } = useOverlay();
  const { formProps, error, submitting } = useFormSubmit(onDelete);

  return (
    <>
      <Dialog.Header closeDisabled={submitting}>
        <Dialog.Title>Delete Account</Dialog.Title>
      </Dialog.Header>
      <Dialog.Form {...formProps}>
        <Dialog.Body className={styles.fields}>
          <Alert severity="error" announce={false}>
            This action cannot be undone. Scenes you have saved stay published
            at their existing links, with no account able to edit or remove them
            — delete them from{" "}
            <TextButton onClick={() => open("scenes", { list: "me" })}>
              My Scenes
            </TextButton>{" "}
            first if you don&rsquo;t want that. Signing in with Google again
            later creates a new, empty account.
          </Alert>
          <TextField
            validate={(value) =>
              value === CONFIRM_PROMPT ? null : CONFIRM_DESCRIPTION
            }
            description={CONFIRM_DESCRIPTION}
            label="Confirm"
            name="confirm"
            ref={confirmRef}
          />
          {error ? <Alert severity="error">{error}</Alert> : null}
        </Dialog.Body>
        <Dialog.Actions>
          <Dialog.Close
            render={<Button>Cancel</Button>}
            disabled={submitting}
          />
          <Button
            type="submit"
            variant="solid"
            tone="danger"
            loading={submitting || succeeded}
          >
            Delete Account
          </Button>
        </Dialog.Actions>
      </Dialog.Form>
      {children}
    </>
  );
};

const DeleteAccountPage: React.FC<OverlayProps> = ({ open, children }) => {
  const { close } = useOverlay();
  const { open: openSignIn } = useSignInDialog();
  const isAuthenticated = useAuthStatus();
  // Failures show in the form, or as the 403 toast below.
  const deleteAccount = useUserMeDelete({ meta: { errorToast: false } });
  const { add: addNotification } = useNotifications();
  const navigate = useNavigate();
  const confirmRef = useRef<HTMLInputElement>(null);

  // A successful delete flips auth authenticated → unauthenticated, and that
  // deliberate case has its own flow (the "Account Deleted" notice, then
  // navigate away) which a login redirect would hijack. Anyone else who is
  // unauthenticated here — a hand-typed /?overlay=delete-account while logged
  // out, or a session that expired mid-dialog — is sent to sign in. Sign-in
  // replaces this dialog rather than stacking on it: Google offers the account
  // chooser, and a different account would return to a delete dialog. This
  // runs here, not in the form: without a session the popup never opens.
  useEffect(() => {
    if (
      open &&
      isAuthenticated === "unauthenticated" &&
      !deleteAccount.isSuccess
    ) {
      openSignIn({ replaceOverlay: true });
    }
  }, [open, isAuthenticated, openSignIn, deleteAccount.isSuccess]);

  const onDelete = async () => {
    try {
      await deleteAccount.mutateAsync();
    } catch (err) {
      // Anything else is a genuine failure: the form's generic message and its
      // Sentry event are the right answer.
      if (!isApiError(err, [403])) throw err;
      // mutateAsync awaits onError, which has already cleared the cached
      // identity; when the session is what failed, the effect above switches
      // this dialog to sign-in, under the toast. A CSRF token that did not
      // check out is answered 403 too, so the message names neither cause.
      showToast(FORBIDDEN_TOAST);
      return;
    }
    dismissToast(FORBIDDEN_TOAST);
    // mutateAsync awaits onSuccess, which resets queries, so auth status is
    // already up-to-date.
    addNotification({
      title: "Account Deleted",
      body: "Your account has been deleted.",
      type: "alert",
    });
    void navigate(homeLink);
  };

  // Without a session there is no account to delete, and firing the request
  // anyway would race the redirect above. A 403 resets the identity and
  // re-checks it before the delete settles; the dialog stays, with its typed
  // phrase, until that check says whether the session survived.
  const dialogOpen =
    open &&
    (isAuthenticated === "authenticated" ||
      deleteAccount.isSuccess ||
      (deleteAccount.isPending && isAuthenticated === "loading"));

  return (
    <Dialog.Root
      open={dialogOpen}
      onOpenChange={(isOpen) => {
        // The delete still completes after a close; stay for its outcome.
        if (!isOpen && !deleteAccount.isPending) close();
      }}
      // This component outlives each opening, so a finished delete would
      // otherwise reopen, spinning, from a Back to this entry.
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) deleteAccount.reset();
      }}
    >
      <Dialog.Popup size="md" initialFocus={confirmRef}>
        <DeleteAccountContent
          onDelete={onDelete}
          succeeded={deleteAccount.isSuccess}
          confirmRef={confirmRef}
        >
          {children}
        </DeleteAccountContent>
      </Dialog.Popup>
    </Dialog.Root>
  );
};

export default DeleteAccountPage;
