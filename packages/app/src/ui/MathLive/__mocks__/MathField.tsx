import React from "react";

import composeRefs from "@/util/composeRefs";
import { MathfieldProps } from "@/ui/MathLive";

/**
 * The piece toolbar's focus and selection sync, and the Tab/Enter handler,
 * ask a field where its caret is through `getElementInfo`; on this mock,
 * which holds no `cases`, it answers nothing.
 */
const addElementInfo = (el: HTMLTextAreaElement | null) => {
  if (el) Object.assign(el, { getElementInfo: () => undefined });
};

const MockMathField = (
  props: MathfieldProps & {
    ref?: React.Ref<HTMLTextAreaElement>;
  },
) => {
  const {
    value: children,
    onChange = () => {
      // React(?) throws an error for textarea with value but no onChange
      // Add this to avoid the error and warn about unexpected onChange calls
      throw new Error("Unexpected onChange call");
    },
    className,
    options,
    onGrammarBreach,
    ref,
    ...others
  } = props;
  const composedRef = React.useMemo(
    () => composeRefs(ref, addElementInfo),
    [ref],
  );
  return (
    // eslint-disable-next-line jsx-a11y/role-supports-aria-props
    <textarea
      {...others}
      ref={composedRef}
      // Real fields are role=group; specs find this mock by role "math".
      // eslint-disable-next-line jsx-a11y/no-interactive-element-to-noninteractive-role
      role="math"
      data-mathfield
      className={className}
      value={children}
      aria-label={props["aria-label"]}
      aria-invalid={props["aria-invalid"]}
      // @ts-expect-error for e.target should be MathfieldElement but is Textarea
      onChange={onChange}
      readOnly={options?.readOnly}
    />
  );
};

export default MockMathField;
