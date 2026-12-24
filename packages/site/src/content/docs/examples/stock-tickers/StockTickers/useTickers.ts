import {
  type TickersEvent,
  type TickersState,
  tickerMachine,
} from "@yay-machine/example-machines";
import { useEffect, useMemo, useState } from "react";
import type { MachineInstanceOf } from "yay-machine";
import type { createPriceSocketLoopback } from "./priceSocket";

type TickerMachine = MachineInstanceOf<typeof tickerMachine>;
type PriceSocketLoopback = ReturnType<typeof createPriceSocketLoopback>;

export interface Tickers {
  readonly machine?: TickerMachine | undefined;
  readonly state?: TickersState | undefined;
  readonly event?: TickersEvent | undefined;
  readonly send?: TickerMachine["send"] | undefined;
  readonly feedError?: string | undefined;
}

const getInitialState = (): TickersState => ({
  name: "disconnected",
  url: `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/api/stock-prices`,
});

export const useTickers = (): Tickers => {
  const [withPriceSocket, setWithPriceSocket] = useState<PriceSocketLoopback>();
  const [feedError, setFeedError] = useState<string>();
  const [tickers, setTickers] = useState<Tickers>({});
  const { machine } = tickers;

  useEffect(() => {
    const machine = tickerMachine
      .newInstance({ initialState: getInitialState() })
      .start();
    const unsubscribe = machine.subscribe(({ state, event }) => {
      setTickers({ machine, state, event });
    });

    return () => {
      unsubscribe();
      machine.stop();
    };
  }, []);

  const send = useMemo(
    () =>
      machine && withPriceSocket
        ? (event: TickersEvent) => {
            // the machine opens its socket when it receives `CONNECT`
            withPriceSocket(machine.state.url, () => machine.send(event));
          }
        : undefined,
    [machine, withPriceSocket],
  );

  useEffect(() => {
    let active = true;

    void import("./priceSocket").then(
      ({ createPriceSocketLoopback }) => {
        if (active) {
          setWithPriceSocket(() => createPriceSocketLoopback());
        }
      },
      (error: unknown) => {
        if (active) {
          setFeedError(error instanceof Error ? error.message : String(error));
        }
      },
    );

    return () => {
      active = false;
    };
  }, []);

  return { ...tickers, send, feedError };
};
