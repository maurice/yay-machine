import dagre, { type graphlib } from "@dagrejs/dagre";
import { curveBasis, line } from "d3-shape";
import type { ReactiveController } from "lit";
import type { Direction, Point, Points } from "./types";
import type { YmChart } from "./YmChart";

const curveDrawer = line<Point>()
  .x((p) => p.x)
  .y((p) => p.y)
  .curve(curveBasis);

const drawCurve = (p: Points | undefined) => (p && curveDrawer(p)) || "";

type Box = Point & { readonly width: number; readonly height: number };

const routeThroughLabel = (
  points: Points,
  label: Box,
  direction: Direction,
) => {
  const i = points.findIndex((p) => p.x === label.x && p.y === label.y);
  if (i <= 0 || i === points.length - 1) {
    return points;
  }

  const across = direction === "LR" ? "y" : "x";
  const along = direction === "LR" ? "x" : "y";
  const before = points[i - 1];
  const after = points[i + 1];
  const a = before[across] - label[across];
  const b = after[across] - label[across];
  const size = direction === "LR" ? label.height : label.width;

  // When both neighbours are on the same side, curveBasis cuts the corner.
  // Its 1:4:1 weighting shifts the curve by (a + b) / 6 at the label.
  if (a * b <= 0 || Math.abs((a + b) / 6) <= size / 2) {
    return points;
  }

  // Symmetric neighbours make the curve pass through the center.
  const half = (direction === "LR" ? label.width : label.height) / 2;
  const offset = Math.sign(after[along] - before[along]) * half;
  const center = points[i];
  return points.toSpliced(
    i,
    1,
    { ...center, [along]: center[along] - offset },
    center,
    { ...center, [along]: center[along] + offset },
  );
};

const intersectRect = (node: Box, point: Point) => {
  const dx = point.x - node.x;
  const dy = point.y - node.y;
  const scale = Math.min(
    dx === 0 ? Number.POSITIVE_INFINITY : node.width / 2 / Math.abs(dx),
    dy === 0 ? Number.POSITIVE_INFINITY : node.height / 2 / Math.abs(dy),
  );
  return { x: node.x + dx * scale, y: node.y + dy * scale };
};

const stackedLoopPoints = (
  node: Box,
  label: Box,
  columnLeft: number,
): Points => {
  const side = node.x + node.width / 2;
  const midpoint = (side + label.x) / 2;
  // If the bend would land inside the column, turn in the gap and guide
  // the spline into its own row at the column edge.
  const crowded = midpoint >= columnLeft;
  const x = crowded ? (side + columnLeft) / 2 : midpoint;
  const out = { x, y: label.y - label.height / 2 };
  const back = { x, y: label.y + label.height / 2 };
  return [
    intersectRect(node, out),
    out,
    ...(crowded ? [{ x: columnLeft, y: out.y }] : []),
    { x: label.x, y: label.y - label.height / 3 },
    { x: label.x, y: label.y },
    { x: label.x, y: label.y + label.height / 3 },
    ...(crowded ? [{ x: columnLeft, y: back.y }] : []),
    back,
    intersectRect(node, back),
  ];
};

const selfLoopPoints = (
  node: Box,
  edge: Point,
  direction: Direction,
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

const LOOP_ROW_GAP = 16;

const layoutGraph = (g: graphlib.Graph, direction: Direction) => {
  const groups = [];
  for (const name of g.nodes()) {
    const loops = g.outEdges(name, name) ?? [];
    if (!loops.length) {
      continue;
    }

    const labels = loops.map((loop) => g.edge(loop));
    const stacked =
      direction === "TB" &&
      labels.length >= 3 &&
      labels.every((edge) => edge.label);
    const rowSpacing = stacked
      ? Math.max(...labels.map((edge) => edge.height)) + LOOP_ROW_GAP
      : 0;
    groups.push({ name, labels, rowSpacing, firstHeight: labels[0].height });

    // Reserve vertical space for the column without changing other ranks'
    // horizontal placement or the width of the chart.
    if (stacked) {
      labels[0].height = rowSpacing * labels.length - LOOP_ROW_GAP;
    }
  }

  dagre.layout(g);

  // Dagre 3.1 places self-loop spline points around the label, not the state.
  for (const { name, labels, rowSpacing, firstHeight } of groups) {
    const node = g.node(name);
    if (!rowSpacing) {
      for (const edge of labels) {
        edge.points = selfLoopPoints(node, edge, direction);
      }
      continue;
    }

    labels[0].height = firstHeight;
    // Every label fits in the space Dagre reserved for the widest one.
    const { x, width } = labels.reduce((widest, edge) =>
      edge.width > widest.width ? edge : widest,
    );
    const columnLeft = x - width / 2;
    for (const [i, edge] of labels.entries()) {
      edge.x = x;
      edge.y = node.y + (i - (labels.length - 1) / 2) * rowSpacing;
      edge.points = stackedLoopPoints(node, edge, columnLeft);
    }
  }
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
  readonly #sizes = new WeakMap<Element, Pick<Box, "width" | "height">>();
  readonly #resizeObserver = new ResizeObserver((entries) => {
    // Unlike bounding rects, border box sizes exclude the pop and wiggle
    // transforms that can be in progress when a state changes size.
    for (const { target, borderBoxSize } of entries) {
      const [size] = borderBoxSize;
      this.#sizes.set(target, {
        width: size.inlineSize,
        height: size.blockSize,
      });
    }
    this.#layout();
  });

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

    for (const element of [
      ...this.host.states,
      ...(this.host.transitions ?? []),
    ]) {
      this.#resizeObserver.observe(element, { box: "border-box" });
    }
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
      const rect = this.#sizes.get(state) ?? state.getBoundingClientRect();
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
      const rect =
        this.#sizes.get(transition) ?? transition.getBoundingClientRect();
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

    layoutGraph(g, this.host.direction);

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
      if (transition.from !== transition.to && transition.label) {
        edge.points = routeThroughLabel(edge.points, edge, this.host.direction);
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
}
