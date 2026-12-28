import { DetailedAssignmentError } from "@math3d/parser";

/**
 * The error to show on a field that edits only a definition's right side:
 * that side's error, or the left side's when only the left has one.
 */
const rhsError = (error?: Error): Error | undefined =>
  error instanceof DetailedAssignmentError ? (error.rhs ?? error.lhs) : error;

export default rhsError;
