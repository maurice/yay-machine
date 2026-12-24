import dagre, { type graphlib } from "@dagrejs/dagre";
import { curveBasis, line } from "d3-shape";
import type { ReactiveController } from "lit";
import type { Point, Points } from "./types";
import type { YmChart } from "./YmChart";

const curveDrawer = line<Point>()
  .x((p) => p.x)
  .y((p) => p.y)
  .curve(curveBasis);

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

const selfLoopPoints = (
  node: { x: number; y: number; width: number; height: number },
  edge: { x: number; y: number },
  direction: "LR" | "TB" | undefined,
): Points => {
  if (direction === "LR") {
    const side = node.y + node.height / 2;
    const distance = edge.y - side;
    const halfWidth = node.width / 2;
    const first = {
      x: node.x - halfWidth,
      y: side + (2 * distance) / 3,
    };
    const second = {
      x: node.x - halfWidth,
      y: side + (5 * distance) / 6,
    };
    const third = {
      x: node.x + halfWidth,
      y: side + (5 * distance) / 6,
    };
    const fourth = {
      x: node.x + halfWidth,
      y: side + (2 * distance) / 3,
    };
    return [
      intersectRect(node, first),
      first,
      second,
      { x: node.x, y: edge.y },
      third,
      fourth,
      intersectRect(node, fourth),
    ];
  }

  const side = node.x + node.width / 2;
  const distance = edge.x - side;
  const halfHeight = node.height / 2;
  const first = {
    x: side + (2 * distance) / 3,
    y: node.y - halfHeight,
  };
  const second = {
    x: side + (5 * distance) / 6,
    y: node.y - halfHeight,
  };
  const third = {
    x: side + (5 * distance) / 6,
    y: node.y + halfHeight,
  };
  const fourth = {
    x: side + (2 * distance) / 3,
    y: node.y + halfHeight,
  };
  return [
    intersectRect(node, first),
    first,
    second,
    { x: edge.x, y: node.y },
    third,
    fourth,
    intersectRect(node, fourth),
  ];
};

// the arrow marker extends 6px past the end of its line, and its tip should
// stop short of the 3px focus ring around the current state
const ARROW_GAP = 6 + 3;

const clipPath = (paths: SVGGElement, points: Points) => {
  const [hit, line] = paths.getElementsByTagName("path");
  line.setAttribute("d", drawCurve(points));

  const length = line.getTotalLength();
  const end = line.getPointAtLength(length - ARROW_GAP);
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

    for (const transition of transitions) {
      const rect = transition.getBoundingClientRect();
      g.setEdge(
        transition.from,
        transition.to,
        {
          label: transition.label,
          width: rect.width,
          height: rect.height,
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
    let i = 0;
    for (; i < transitions.length; i++) {
      const transition = transitions[i];
      const edge = g.edge(edges[i]);
      if (transition.from === transition.to) {
        // Dagre 3.1 places self-loop spline points around the label, not the state.
        edge.points = selfLoopPoints(
          g.node(transition.from),
          edge,
          this.host.direction,
        );
      }
      transition.style.top = `${edge["y"] - edge["height"] / 2}px`;
      transition.style.left = `${edge["x"] - edge["width"] / 2}px`;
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
