import React from "react";
import Button from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import TextLink from "@/ui/TextLink";
import { CONTACT_EMAIL } from "@/config/contactEmail";
import { ISSUE_URL } from "@/config/issueUrl";
import { legacySceneUrl } from "@/config/legacySceneUrl";
import * as pill from "./CornerPill.module.css";

type LegacyDialogProps = {
  sceneKey: string;
};

/**
 * For a scene made on an old version of Math3d: a corner button, and the
 * dialog it opens. Render with `key={sceneKey}`, so an open dialog closes when
 * the scene changes.
 */
const LegacyDialog: React.FC<LegacyDialogProps> = ({ sceneKey }) => (
  <Dialog.Root>
    <Dialog.Trigger
      render={
        <Button size="sm" className={pill.pill}>
          Older scene
        </Button>
      }
    />
    <Dialog.Popup size="sm">
      <Dialog.Header>
        <Dialog.Title>Old version</Dialog.Title>
      </Dialog.Header>
      <Dialog.Body>
        <p>
          This scene was made on an old version of Math3d. If something looks
          different here, you can{" "}
          <TextLink
            href={legacySceneUrl(sceneKey)}
            target="_blank"
            rel="noreferrer"
          >
            compare it with the old version
          </TextLink>
          . To let us know,{" "}
          <TextLink href={ISSUE_URL} target="_blank" rel="noreferrer">
            report an issue
          </TextLink>{" "}
          or email{" "}
          <TextLink href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</TextLink>.
        </p>
      </Dialog.Body>
      <Dialog.Actions>
        <Dialog.Close render={<Button>OK</Button>} />
      </Dialog.Actions>
    </Dialog.Popup>
  </Dialog.Root>
);

export default LegacyDialog;
export type { LegacyDialogProps };
