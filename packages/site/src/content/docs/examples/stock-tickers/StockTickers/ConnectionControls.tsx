import * as stylex from "@stylexjs/stylex";
import { type FC, useContext } from "react";
import { TickersContext } from "./TickersContext";

const styles = stylex.create({
  startStop: {
    display: "flex",
    gap: "10px",
    justifyContent: "center",
  },
});

export const ConnectionControls: FC = () => {
  const { state, send, feedError } = useContext(TickersContext) ?? {};

  return (
    <div
      {...stylex.props(styles.startStop)}
      data-demo-loading={(!send && !feedError) || undefined}
    >
      <button
        type="button"
        disabled={!send || state?.name !== "disconnected"}
        onClick={() => send?.({ type: "CONNECT" })}
      >
        Connect
      </button>
      <button
        type="button"
        disabled={!send || state?.name === "disconnected"}
        onClick={() => send?.({ type: "DISCONNECT" })}
      >
        Disconnect
      </button>
      {state?.name === "disconnected" && state.errorMessage !== undefined && (
        <p role="alert">{state.errorMessage}</p>
      )}
      {feedError !== undefined && (
        <p role="alert">
          Unable to load the simulated price feed. Reload to try again.{" "}
          {feedError}
        </p>
      )}
    </div>
  );
};
