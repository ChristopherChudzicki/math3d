import React, { useRef } from "react";
import Alert from "@/ui/Alert";
import TextField from "@/ui/TextField";
import { useFormSubmit } from "@/util/hooks";
import { UNTITLED } from "@/store/scene/sceneTitle";
import styles from "./useTitleForm.module.css";

type TitleValues = { title: string };

type UseTitleFormOptions = {
  defaultTitle: string;
  /** Gets the title trimmed; a blank title means untitled. */
  onSubmit: (title: string) => Promise<void>;
  /** The message for a rejected `onSubmit`; defaults to `failureMessage`. */
  describeFailure?: (error: unknown) => string;
};

/**
 * A scene-title form. The dialog renders `Dialog.Form`, with `formProps`,
 * around the fields and its submit button.
 */
const useTitleForm = ({
  defaultTitle,
  onSubmit,
  describeFailure,
}: UseTitleFormOptions) => {
  /** The title input, for the dialog's initial focus. */
  const titleRef = useRef<HTMLInputElement>(null);
  const { formProps, error, submitting } = useFormSubmit(
    ({ title }: TitleValues) => onSubmit(title.trim()),
    describeFailure,
  );

  /** `note` is shown above the title field. */
  const renderFields = (note?: React.ReactNode) => (
    <div className={styles.fields}>
      {note}
      <TextField
        label="Title"
        name="title"
        placeholder={UNTITLED}
        defaultValue={defaultTitle}
        ref={titleRef}
      />
      {error ? <Alert severity="error">{error}</Alert> : null}
    </div>
  );

  return { titleRef, formProps, submitting, renderFields };
};

export default useTitleForm;
