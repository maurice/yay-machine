import * as stylex from "@stylexjs/stylex";
import type { TapeState } from "@yay-machine/example-machines";
import {
  type FC,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { notContent } from "../../../../components/notContent";
import { ReactYmViz } from "../../../../components/ReactYmViz";
import { useMachine } from "../../../../components/useMachine";
import { VisualizerToggle } from "../../../../components/VisualizerToggle";
import { createDeck, frameCount, framesPerSecond } from "./deck";
import { drawVcr, loadArtwork } from "./drawVcr";

const tickMs = 1000 / framesPerSecond;

const styles = stylex.create({
  deck: {
    position: "relative",
    maxWidth: "568px",
    marginInline: "auto",
  },
  picture: {
    display: "block",
    width: "100%",
    imageRendering: "pixelated",
  },
  controls: {
    position: "absolute",
    top: `${(226 / 268) * 100}%`,
    left: `${(17 / 284) * 100}%`,
    width: `${(250 / 284) * 100}%`,
    height: `${(25 / 268) * 100}%`,
    display: "grid",
    gridTemplateColumns: "repeat(5, 1fr)",
  },
  button: {
    backgroundColor: {
      default: "transparent",
      ":disabled": "#21213722",
      ":hover:not(:disabled)": "#ffffff44",
      ":active": "#21213755",
    },
    cursor: { default: "pointer", ":disabled": "default" },
    borderWidth: 0,
    padding: 0,
    outlineOffset: "2px",
  },
  aspect: {
    position: "absolute",
    top: `${(118 / 268) * 100}%`,
    left: `${(235 / 284) * 100}%`,
    width: `${(24 / 284) * 100}%`,
    height: `${(32 / 268) * 100}%`,
  },
  chart: {
    width: "100%",
    overflowX: "auto",
  },
});

const mapData = ({ speed, position, aspectRatio }: TapeState) => ({
  speed,
  position,
  aspectRatio,
});

const Vcr: FC<{ readonly deck: ReturnType<typeof createDeck> }> = ({
  deck,
}) => {
  const { state, send } = useMachine(deck.machine);
  const [frame, setFrame] = useState(deck.frame);
  const [art, setArt] = useState<Awaited<ReturnType<typeof loadArtwork>>>();
  const [failed, setFailed] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const lastTick = useRef(0);
  const moving = state.speed !== 0;
  const wide = state.aspectRatio === "16x9";
  const atEnd = frame === frameCount;
  const status =
    state.name === "scrubbing"
      ? `${state.speed > 0 ? "Fast forward" : "Rewind"} at ${Math.abs(state.speed)} times normal speed`
      : state.name;

  useEffect(() => {
    void loadArtwork().then(setArt, () => setFailed(true));
  }, []);

  const advance = useCallback(() => {
    const ticks = Math.floor((performance.now() - lastTick.current) / tickMs);
    if (ticks > 0) {
      lastTick.current += ticks * tickMs;
      setFrame(deck.advance(ticks));
    }
  }, [deck]);

  useLayoutEffect(() => {
    if (state.speed === 0) {
      return undefined;
    }
    lastTick.current = performance.now();
    const timer = setInterval(advance, tickMs);
    return () => clearInterval(timer);
  }, [advance, state.speed]);

  useLayoutEffect(() => {
    if (canvas.current && art) {
      drawVcr(canvas.current, art, state, frame, deck.headEngaged);
    }
  }, [art, deck, frame, state]);

  if (failed) {
    return <p role="alert">Unable to load the VCR artwork.</p>;
  }

  const controls = [
    {
      label: "Rewind",
      event: { type: "SCRUB", direction: "backward" },
      disabled: frame === 0,
    },
    { label: "Play", event: { type: "PLAY" }, disabled: atEnd },
    { label: "Pause", event: { type: "PAUSE" }, disabled: !moving },
    {
      label: "Stop",
      event: { type: "STOP" },
      disabled: state.name === "stopped",
    },
    {
      label: "Fast forward",
      event: { type: "SCRUB", direction: "forward" },
      disabled: atEnd,
    },
  ] as const;

  return (
    <div {...stylex.props(styles.deck)} data-demo-loading={!art || undefined}>
      <canvas
        ref={canvas}
        {...stylex.props(styles.picture)}
        width={284}
        height={268}
        role="img"
        aria-label={`Seaside '94: a dog fetching a ball on the beach. ${status}, ${state.position} seconds.${atEnd ? " Rewind to watch again." : ""}`}
      />
      <span className="sr-only" role="status">
        {status}
      </span>
      {art && (
        <>
          <button
            type="button"
            {...stylex.props(styles.button, styles.aspect)}
            aria-label={`Aspect ratio: ${wide ? "16:9" : "4:3"}`}
            title="Switch aspect ratio"
            onClick={() =>
              send({
                type: "SET_ASPECT_RATIO",
                aspectRatio: wide ? "12x9" : "16x9",
              })
            }
          />
          <div {...stylex.props(styles.controls)}>
            {controls.map(({ label, event, disabled }) => (
              <button
                key={label}
                type="button"
                {...stylex.props(styles.button)}
                aria-label={label}
                title={label}
                disabled={disabled}
                onClick={() => {
                  if (moving) {
                    advance();
                  }
                  send(event);
                }}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
};

export const Tape: FC = () => {
  const [deck] = useState(createDeck);

  useEffect(() => {
    deck.machine.start();
    return () => deck.machine.stop();
  }, [deck]);

  return (
    <div {...notContent()} data-testid="tape">
      <Vcr deck={deck} />
      <VisualizerToggle>
        <div {...stylex.props(styles.chart)}>
          <ReactYmViz machine={deck.machine} mapData={mapData} />
        </div>
      </VisualizerToggle>
    </div>
  );
};
