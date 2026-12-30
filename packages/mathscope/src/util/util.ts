import { AnonAssignmentNode, AnonMathNode, FullDiff } from "../interfaces";

const isAssignmentNode = <N extends AnonMathNode>(
  node: N,
): node is N & AnonAssignmentNode => node.name !== undefined;

const assertIsAssignmentNode: <N extends AnonMathNode>(
  node: N,
) => asserts node is N & AnonAssignmentNode = (node) => {
  if (isAssignmentNode(node)) return;
  throw new Error("Node should be an assignment node.");
};

const assertIsError: (err: unknown) => asserts err is Error = (err) => {
  if (err instanceof Error) return;
  throw new Error(`${String(err)} should be an Error instance.`);
};

/**
 * Returns the union of input sets.
 */
const setUnion = <T>(...sets: Set<T>[]): Set<T> => {
  const result = new Set<T>();
  if (sets.length === 0) return result;
  sets.forEach((set) => {
    set.forEach((item) => result.add(item));
  });
  return result;
};

/**
 * Returns a - b for sets a and b.
 */
const setDifference = <T>(a: Set<T>, b: Set<T>): Set<T> => {
  const result = new Set([...a]);
  b.forEach((item) => result.delete(item));
  return result;
};

const diff = <T, U>(x: Map<T, U>, y: Map<T, U>): FullDiff<T> => {
  const result = {
    added: new Set<T>(),
    updated: new Set<T>(),
    deleted: new Set<T>(),
    unchanged: new Set<T>(),
    touched: new Set<T>(),
  };
  x.forEach((value, key) => {
    if (y.has(key)) {
      if (value === y.get(key)) {
        result.unchanged.add(key);
      } else {
        result.updated.add(key);
        result.touched.add(key);
      }
    } else {
      result.added.add(key);
      result.touched.add(key);
    }
  });
  y.forEach((_value, key) => {
    if (!x.has(key)) {
      result.deleted.add(key);
      result.touched.add(key);
    }
  });
  return result;
};

const isNotNil = <T>(x: T): x is NonNullable<T> => {
  if (x === null || x === undefined) return false;
  return true;
};

export {
  assertIsAssignmentNode,
  assertIsError,
  diff,
  isAssignmentNode,
  isNotNil,
  setDifference,
  setUnion,
};
