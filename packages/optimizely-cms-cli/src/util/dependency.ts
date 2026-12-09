import { findImportedComponents, generateArguments } from './generate.js';
import type { JsonContent, Manifest } from './manifest.js';

// TYPE DEFINITIONS

export type DependencyGraph = Map<string, Set<string>>;
export type CircularDependencyMap = DependencyGraph;

type StronglyConnectedComponent = Set<string>;

// PUBLIC API

/** Detects circular dependencies between content types using Tarjan's SCC algorithm. Used with isCircular() to check if two types are circular. */
export const buildCircularDependencyMap = (
  contents: JsonContent[],
  manifest: Manifest,
): CircularDependencyMap => {
  const graph = buildDependencyGraph(contents, manifest);
  const components = findStronglyConnectedComponents(graph);
  return componentsToMap(components);
};

/** Checks if two content types form a circular dependency */
export const isCircular = (
  from: string,
  to: string,
  circularMap?: CircularDependencyMap,
): boolean => {
  if (!circularMap) return false;
  return circularMap.get(from)?.has(to) ?? false;
};

// GRAPH CONSTRUCTION

/** Builds a dependency graph from content types by analyzing their references */
export const buildDependencyGraph = (
  contents: JsonContent[],
  manifest: Manifest,
): DependencyGraph =>
  contents.reduce((acc, content) => {
    const args = generateArguments(content);
    const dependencies = findImportedComponents(manifest, args);
    const edges = dependencies.reduce(
      (acc, dep) => (dep.key !== content.key ? acc.add(dep.key) : acc),
      new Set<string>(),
    );

    return acc.set(content.key, edges);
  }, new Map());

// CYCLE DETECTION (TARJAN'S ALGORITHM)

function findStronglyConnectedComponents(
  graph: DependencyGraph,
): StronglyConnectedComponent[] {
  const components: StronglyConnectedComponent[] = [];
  const indices = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];

  // Returns the node's low-link: the smallest index reachable from it on the stack
  const strongConnect = (node: string): number => {
    const nodeIndex = indices.size;
    let lowLink = nodeIndex;

    indices.set(node, nodeIndex);
    stack.push(node);
    onStack.add(node);

    for (const neighbor of graph.get(node) ?? []) {
      const neighborIndex = indices.get(neighbor);

      if (neighborIndex === undefined) {
        lowLink = Math.min(lowLink, strongConnect(neighbor));
      } else if (onStack.has(neighbor)) {
        lowLink = Math.min(lowLink, neighborIndex);
      }
    }

    if (lowLink === nodeIndex) {
      const component = new Set(stack.splice(stack.lastIndexOf(node)));

      for (const member of component) onStack.delete(member);
      if (component.size > 1) components.push(component);
    }

    return lowLink;
  };

  for (const node of graph.keys()) {
    if (!indices.has(node)) strongConnect(node);
  }

  return components;
}

// MAP TRANSFORMATION

const componentsToMap = (
  components: StronglyConnectedComponent[],
): CircularDependencyMap =>
  components.reduce((map, component) => {
    const members = Array.from(component);
    return members.reduce(
      (acc, member) => acc.set(member, new Set(members.filter(it => it !== member))),
      map,
    );
  }, new Map<string, Set<string>>());
