import { describe, expect, it } from "vitest";
import stronglyConnectedComponents from "./stronglyConnectedComponents";

const scc = (roots: string[], edges: Record<string, string[]>) =>
  stronglyConnectedComponents(roots, (node) => edges[node] ?? []);

const sorted = (components: string[][]) =>
  components
    .map((component) => [...component].sort())
    .sort((a, b) => a.join().localeCompare(b.join()));

describe("stronglyConnectedComponents", () => {
  it("puts each node of an acyclic graph after everything that leads to it", () => {
    const edges = { a: ["b", "c"], b: ["d"], c: ["d"], d: ["e"] };
    const order = scc(["d", "c", "e", "a", "b"], edges).flat();

    expect([...order].sort()).toEqual(["a", "b", "c", "d", "e"]);
    Object.entries(edges).forEach(([from, successors]) => {
      successors.forEach((to) => {
        expect(order.indexOf(from)).toBeLessThan(order.indexOf(to));
      });
    });
  });

  it("groups the nodes of each cycle into one component", () => {
    /**
     *   x ---> y ---> z ---> a ---> b ---> c       s ---> t
     *                        \            /         \    /
     *                         \----<-----/           \-<-
     */
    const edges = {
      x: ["y"],
      y: ["z"],
      z: ["a"],
      a: ["b"],
      b: ["c"],
      c: ["a"],
      s: ["t"],
      t: ["s"],
    };
    const components = scc(["a", "b", "c", "x", "y", "z", "s", "t"], edges);

    expect(sorted(components)).toEqual(
      sorted([["a", "b", "c"], ["x"], ["y"], ["z"], ["s", "t"]]),
    );
  });

  it("orders a cycle's component between what leads to it and what it leads to", () => {
    const edges = { a: ["b"], b: ["c"], c: ["b", "d"] };
    const components = scc(["d", "c", "b", "a"], edges);

    expect(components.map((c) => [...c].sort())).toEqual([
      ["a"],
      ["b", "c"],
      ["d"],
    ]);
  });

  it("finds what a single root reaches, through every successor", () => {
    const edges = { a: ["b", "d"], b: ["c"], c: ["a", "b"] };
    const components = scc(["a"], edges);

    expect(components.map((c) => [...c].sort())).toEqual([
      ["a", "b", "c"],
      ["d"],
    ]);
  });
});
