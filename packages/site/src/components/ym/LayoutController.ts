import dagre, { type graphlib } from "@dagrejs/dagre";
import { curveCatmullRom, line } from "d3-shape";
import type { ReactiveController } from "lit";
import type { Point, Points } from "./types";
import type { YmChart } from "./YmChart";

const curveDrawer = line<Point>()
  .x((p) => p.x)
  .y((p) => p.y)
  // passes through every layout point, so edges go through their labels
  .curve(curveCatmullRom.alpha(0.5));

const drawCurve = (p: Points | undefined) => (p && curveDrawer(p)) || "";

const intersectRect = (
  node: { x: number; y: number; width: number; height: number },
  point: Point,
) => {
  const dx = point.x - node.x;
  const dy = point.y - node.y;
  const scale = Math.min(
    dx === 0 ? Number.POSITIVE_INFINITY : node.width / 2 / Math.abs(dx),
    dy === 0 ? Number.POSITIVE_INFINITY : node.height / 2 / Math.abs(dy),
  );
  return { x: node.x + dx * scale, y: node.y + dy * scale };
};

type Box = { x: number; y: number; width: number; height: number };

const SELF_LOOP_GAP = 6;

// Dagre puts a state's self-loop labels in a row beside it (right in TB, below
// in LR). The nearest loop runs straight to its label; each further loop arcs
// over and under the nearer labels, so no loop is hidden behind another label.
const selfLoopPoints = (
  node: Box,
  label: Box,
  direction: "LR" | "TB" | undefined,
  index: number,
): Points => {
  // work in a frame where the labels are to the right of the state
  const flip = direction === "LR";
  const point = (p: Point): Point => (flip ? { x: p.y, y: p.x } : p);
  const box = (b: Box): Box =>
    flip ? { x: b.y, y: b.x, width: b.height, height: b.width } : b;
  const n = box(node);
  const l = box(label);

  const labelLeft = l.x - l.width / 2;
  const right = n.x + n.width / 2;
  if (index === 0) {
    const out = { x: right + SELF_LOOP_GAP, y: l.y - l.height / 4 };
    const back = { x: out.x, y: l.y + l.height / 4 };
    return [
      intersectRect(n, out),
      out,
      { x: labelLeft, y: l.y },
      back,
      intersectRect(n, back),
    ].map(point);
  }

  const offset = l.height / 2 + SELF_LOOP_GAP * index;
  // leave and re-enter a tall state from its side, otherwise from its top and
  // bottom, further in from the corner for each outer loop
  const x = Math.max(n.x, right - 2 * SELF_LOOP_GAP * index);
  const [leave, enter] =
    n.height / 2 > offset
      ? [
          { x: right, y: l.y - offset },
          { x: right, y: l.y + offset },
        ]
      : [
          { x, y: n.y - n.height / 2 },
          { x, y: n.y + n.height / 2 },
        ];
  const near = Math.max(x + SELF_LOOP_GAP, right + SELF_LOOP_GAP / 2);
  return [
    leave,
    { x: near, y: l.y - offset },
    { x: labelLeft - SELF_LOOP_GAP, y: l.y - offset },
    { x: labelLeft, y: l.y },
    { x: labelLeft - SELF_LOOP_GAP, y: l.y + offset },
    { x: near, y: l.y + offset },
    enter,
  ].map(point);
};

const clipPath = (paths: SVGGElement, points: Points) => {
  const [hit, line] = paths.getElementsByTagName("path");
  line.setAttribute("d", drawCurve(points));

  const length = line.getTotalLength();
  const end = line.getPointAtLength(length - 5);
  const newPoints = [...points.slice(0, -1), end];
  const clippedCurve = drawCurve(newPoints);
  line.setAttribute("d", clippedCurve);
  hit.setAttribute("d", clippedCurve);
};

export class LayoutController implements ReactiveController {
  host: YmChart;
  graph: graphlib.Graph | undefined;
  resizeObserver: ResizeObserver = new ResizeObserver(() =>
    this.#invalidateLayout(),
  );

  get width() {
    if (!this.graph || this.graph.graph().width === Number.NEGATIVE_INFINITY) {
      return 0;
    }
    return this.graph.graph()?.width;
  }

  get height() {
    if (!this.graph || this.graph.graph().height === Number.NEGATIVE_INFINITY) {
      return 0;
    }
    return this.graph.graph().height;
  }

  get startCx() {
    return this.graph?.node("start")?.x ?? 0;
  }

  get startCy() {
    return this.graph?.node("start")?.y ?? 0;
  }

  get endCx() {
    return this.graph?.node("end")?.x ?? 0;
  }

  get endCy() {
    return this.graph?.node("end")?.y ?? 0;
  }

  constructor(host: YmChart) {
    (this.host = host).addController(this);
  }

  hostUpdated = () => {
    if (!this.host.states?.length) {
      return;
    }

    // only run once
    // @ts-expect-error: violates of `exactOptionalPropertyTypes`
    (this as ReactiveController).hostUpdated = undefined;

    // invalidate layout on state element resize
    const states = this.host.states ?? [];
    for (const state of states) {
      this.resizeObserver.observe(state);
    }

    requestAnimationFrame(() => this.#layout());
  };

  #layout() {
    // build graph
    const states = this.host.states ?? [];
    const transitions = this.host.transitions ?? [];

    const g = (this.graph = new dagre.graphlib.Graph({
      multigraph: true,
      directed: true,
    }));
    g.setGraph({
      nodesep: this.host.nodesep,
      edgesep: this.host.edgesep,
      rankdir: this.host.direction,
      align: this.host.align,
      ranker: this.host.ranker,
      marginy: 16,
    });

    for (const state of states) {
      const rect = state.getBoundingClientRect();
      g.setNode(state.name, {
        label: state.name,
        width: rect.width,
        height: rect.height,
      });
    }

    const start = this.host.startNode;
    if (start) {
      const rect = start.getBoundingClientRect();
      g.setNode("start", {
        label: "start",
        width: rect.width,
        height: rect.height,
      });
    }

    const end = this.host.endNode;
    if (end) {
      const rect = end.getBoundingClientRect();
      g.setNode("end", {
        label: "end",
        width: rect.width,
        height: rect.height,
      });
    }

    const selfLoopCount = new Map<string, number>();
    for (const { from, to } of transitions) {
      if (from === to) {
        selfLoopCount.set(from, (selfLoopCount.get(from) ?? 0) + 1);
      }
    }

    for (const transition of transitions) {
      const rect = transition.getBoundingClientRect();
      // reserve room for outer self-loops to arc around the labels
      const loopRoom =
        2 * SELF_LOOP_GAP * ((selfLoopCount.get(transition.from) ?? 1) - 1);
      const lr = this.host.direction === "LR";
      g.setEdge(
        transition.from,
        transition.to,
        {
          label: transition.label,
          width:
            rect.width +
            (transition.from === transition.to && lr ? loopRoom : 0),
          height:
            rect.height +
            (transition.from === transition.to && !lr ? loopRoom : 0),
          labelpos: "c",
        },
        transition.label,
      );
    }

    if (this.host.start) {
      g.setEdge("start", this.host.start, { labelpos: "c" }, "start");
    }

    for (const fromState of this.host.end) {
      g.setEdge(fromState, "end", { labelpos: "c" }, `${fromState}:end`);
    }

    dagre.layout(g);

    for (const state of states) {
      const node = g.node(state.name);
      state.style.top = `${node.y - node.height / 2}px`;
      state.style.left = `${node.x - node.width / 2}px`;
    }

    const edges = g.edges();
    const lines = Array.from(this.host.transitionLines ?? []);

    // order each state's self-loops by how far their label is from the state
    const selfLoopIndex = new Map<number, number>();
    const across = this.host.direction === "LR" ? "y" : "x";
    const selfLoops = new Map<string, number[]>();
    for (const [index, { from, to }] of Array.from(transitions).entries()) {
      if (from === to) {
        selfLoops.set(from, [...(selfLoops.get(from) ?? []), index]);
      }
    }
    for (const loops of selfLoops.values()) {
      loops
        .toSorted((a, b) => g.edge(edges[a])[across] - g.edge(edges[b])[across])
        .forEach((index, order) => selfLoopIndex.set(index, order));
    }

    let i = 0;
    for (; i < transitions.length; i++) {
      const transition = transitions[i];
      const edge = g.edge(edges[i]);
      const rect = transition.getBoundingClientRect();
      const label = {
        x: edge["x"],
        y: edge["y"],
        width: rect.width,
        height: rect.height,
      };
      const loopIndex = selfLoopIndex.get(i);
      if (loopIndex !== undefined) {
        // Dagre 3.1 places self-loop spline points around the label, not the state.
        edge.points = selfLoopPoints(
          g.node(transition.from),
          label,
          this.host.direction,
          loopIndex,
        );
      }
      transition.style.top = `${label.y - label.height / 2}px`;
      transition.style.left = `${label.x - label.width / 2}px`;
      if (
        edge.points.every(
          (it: Point) => !Number.isNaN(it.x) && !Number.isNaN(it.y),
        )
      ) {
        const line = lines[i];
        clipPath(line, edge.points);
      }
    }

    if (this.host.start) {
      const edge = g.edge(edges[i++]);
      if (
        edge.points.every(
          (it: Point) => !Number.isNaN(it.x) && !Number.isNaN(it.y),
        )
      ) {
        const line = lines[i - 1] as SVGPathElement;
        line.setAttribute("d", drawCurve(edge.points));
        clipPath(line, edge.points);
      }
    }

    for (const _ of this.host.end) {
      const edge = g.edge(edges[i++]);
      if (
        edge.points.every(
          (it: Point) => !Number.isNaN(it.x) && !Number.isNaN(it.y),
        )
      ) {
        const line = lines[i - 1] as SVGPathElement;
        line.setAttribute("d", drawCurve(edge.points));
        clipPath(line, edge.points);
      }
    }

    this.host.requestUpdate();
  }

  #invalidateLayout() {
    // we might be able to surgically update just the graph nodes whose corresponding elements resized here?
    this.#layout();
  }
}
